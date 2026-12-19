"use server";

import { isCity } from "@/lib/cities/list";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { protectedAction } from "@/lib/authz/guard";
import { AccessDeniedError, InputError } from "@/lib/authz/types";
import type { ScopedDb } from "@/lib/db/scoped";
import {
  FIELDS_BY_KEY,
  FIELD_KEYS,
  matchKey,
  suggestColumns,
  type ColumnMapping,
  type FieldKey,
  type SavedMapping,
} from "@/lib/import/fields";
import { applyDuplicate, dismissDuplicate } from "@/lib/import/duplicates";
import { ImportFileError, detectHeaderRow, headersOf } from "@/lib/import/read";
import {
  columnsOf,
  confirmBatch,
  loadGrid,
  loadSheet,
  missingFields,
  valuesOf,
} from "@/lib/import/service";

/**
 * Import actions: correct the mapping, confirm, or cancel.
 * Each finds the batch through the scoped client first, so an agent can only
 * act on imports they started, and nobody on another organization's.
 */

const batchOnly = z.object({ batchId: z.string().min(1) });

async function openBatch(db: ScopedDb, batchId: string) {
  // Not visible (another organization, or another agent's import): refused and logged.
  const batch = await db.importBatch.findFirst({ where: { id: batchId } });
  if (!batch) throw new AccessDeniedError();
  // Already confirmed or cancelled: nothing left to do.
  if (batch.status !== "PREVIEW") throw new InputError({ _form: "notFound" });
  return batch;
}

/**
 * Form fields: sheet (workbooks only); headerRow; col_<index> = field key or ""; for unknown words,
 * word_<field>_<n> = the word and wordval_<field>_<n> = the register value.
 */
const mappingSchema = z
  .object({
    batchId: z.string().min(1),
    sheet: z.string().max(200).optional(),
    headerRow: z.coerce.number().int().min(0).max(19),
  })
  .catchall(z.string());

export const updateMappingAction = protectedAction(
  "updateImportMapping",
  "import:run",
  mappingSchema,
  async ({ db, input }) => {
    const batch = await openBatch(db, input.batchId);
    const extra = input as unknown as Record<string, string>;

    let columns: ColumnMapping = {};
    let sheetName = batch.sheetName;
    let headerRow = input.headerRow;
    if (input.sheet !== undefined && input.sheet !== "" && input.sheet !== batch.sheetName) {
      // Another sheet: find its header row and suggest its columns afresh.
      let sheet;
      try {
        sheet = await loadSheet(batch, input.sheet);
      } catch (err) {
        if (err instanceof ImportFileError) throw new InputError({ _form: "emptySheet" });
        throw err;
      }
      if (sheet.sheetName !== input.sheet) throw new InputError({ _form: "invalid" });
      sheetName = sheet.sheetName;
      headerRow = detectHeaderRow(sheet.rows);
      const saved = await db.importMapping.findFirst({ select: { columns: true } });
      columns = suggestColumns(
        headersOf(sheet.rows, headerRow),
        (saved ?? undefined) as SavedMapping | undefined,
      );
    } else if (input.headerRow !== batch.headerRow) {
      // A new header row means new column names: suggest again from them.
      const grid = await loadGrid(batch);
      columns = suggestColumns(headersOf(grid, input.headerRow));
    } else {
      const used = new Set<FieldKey>();
      for (const [name, value] of Object.entries(extra)) {
        const m = /^col_(\d{1,3})$/.exec(name);
        if (!m) continue;
        if (value === "") {
          columns[Number(m[1])] = null;
          continue;
        }
        if (!FIELD_KEYS.includes(value as FieldKey)) throw new InputError({ _form: "invalid" });
        if (used.has(value as FieldKey)) throw new InputError({ _form: "mappedTwice" });
        used.add(value as FieldKey);
        columns[Number(m[1])] = value as FieldKey;
      }
    }

    // Words the user translated; "" leaves the word as an error.
    const values = valuesOf(batch);
    for (const [name, word] of Object.entries(extra)) {
      const m = /^word_([A-Za-z]+)_(\d{1,3})$/.exec(name);
      if (!m) continue;
      const field = m[1] as FieldKey;
      const value = extra[`wordval_${m[1]}_${m[2]}`] ?? "";
      const def = FIELDS_BY_KEY[field];
      if (!def?.values || value === "") continue;
      if (!(value in def.values)) throw new InputError({ _form: "invalid" });
      const own = { ...(values[field] ?? {}) };
      for (const w of Object.keys(own)) if (matchKey(w) === matchKey(word)) delete own[w];
      own[word.trim().slice(0, 100)] = value;
      values[field] = own;
    }

    // City for every row of a file without a city column; "" clears it.
    const city = extra.defaultCity;
    if (city !== undefined && city !== "" && !isCity(city)) {
      throw new InputError({ _form: "invalid" });
    }
    const defaultCity = city === undefined ? batch.defaultCity : city || null;

    await db.importBatch.update({
      where: { id: batch.id },
      data: { sheetName, headerRow, columns, values, defaultCity } as never,
    });
    revalidatePath(`/import/${batch.id}`);
  },
);

export const confirmImportAction = protectedAction(
  "confirmImport",
  "import:run",
  batchOnly,
  async ({ db, user, input }) => {
    const batch = await openBatch(db, input.batchId);
    if (missingFields(columnsOf(batch)).length > 0) throw new InputError({ _form: "missing" });
    await confirmBatch(db, user, batch);
    revalidatePath("/assets");
    revalidatePath("/import");
    redirect(`/import/${batch.id}`);
  },
);

export const cancelImportAction = protectedAction(
  "cancelImport",
  "import:run",
  batchOnly,
  async ({ db, input }) => {
    const batch = await openBatch(db, input.batchId);
    await db.importBatch.update({ where: { id: batch.id }, data: { status: "CANCELLED" } });
    revalidatePath("/import");
    redirect("/import");
  },
);

// ---------------------------------------------------------------------------
// Duplicates (portfolio manager only)
// ---------------------------------------------------------------------------

const duplicateOnly = z.object({ duplicateId: z.string().min(1) });

export const applyDuplicateAction = protectedAction(
  "applyDuplicate",
  "import:duplicates",
  duplicateOnly,
  async ({ db, user, input }) => {
    await applyDuplicate(db, user.userId, input.duplicateId);
    revalidatePath("/import/duplicates");
    revalidatePath("/assets");
    return "applied";
  },
);

export const dismissDuplicateAction = protectedAction(
  "dismissDuplicate",
  "import:duplicates",
  duplicateOnly,
  async ({ db, user, input }) => {
    await dismissDuplicate(db, user.userId, input.duplicateId);
    revalidatePath("/import/duplicates");
    return "dismissed";
  },
);
