"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { protectedAction } from "@/lib/authz/guard";
import { AccessDeniedError, InputError } from "@/lib/authz/types";
import type { ScopedDb } from "@/lib/db/scoped";
import { matchKey } from "@/lib/import/fields";
import { ImportFileError, detectHeaderRow, headersOf } from "@/lib/import/read";
import {
  STATEMENT_FIELD_KEYS,
  STATEMENT_HEADERS,
  missingStatementFields,
  suggestStatementColumns,
  type SavedStatementMapping,
  type StatementColumns,
  type StatementField,
  type StatusWords,
} from "@/lib/shortterm/statement";
import {
  cancelStatement,
  columnsOfBatch,
  confirmStatement,
  loadStatementSheet,
  statusesOfBatch,
} from "@/lib/shortterm/statement-service";

/**
 * Booking statement actions (item 11, step 2): correct the mapping, confirm
 * or cancel. Each finds the upload through the scoped client first, so only
 * the portfolio manager of the same company reaches it.
 */

async function openBatch(db: ScopedDb, batchId: string) {
  const batch = await db.statementBatch.findFirst({ where: { id: batchId } });
  if (!batch) throw new AccessDeniedError();
  if (batch.status !== "PREVIEW") throw new InputError({ _form: "notFound" });
  return batch;
}

/**
 * Form fields: sheet (workbooks only); headerRow; col_<index> = field or "";
 * defaultPlatform; for unknown status words, word_<n> = the word and
 * wordval_<n> = CONFIRMED, CANCELLED or "".
 */
const mappingSchema = z
  .object({
    batchId: z.string().min(1),
    sheet: z.string().max(200).optional(),
    headerRow: z.coerce.number().int().min(0).max(19),
    defaultPlatform: z.string().trim().max(60).optional(),
  })
  .catchall(z.string());

export const updateStatementMappingAction = protectedAction(
  "updateStatementMapping",
  "shortterm:write",
  mappingSchema,
  async ({ db, input }) => {
    const batch = await openBatch(db, input.batchId);
    const extra = input as unknown as Record<string, string>;

    let columns: StatementColumns = {};
    let sheetName = batch.sheetName;
    let headerRow = input.headerRow;
    const saved = (await db.statementMapping.findFirst({
      select: { columns: true, statuses: true },
    })) as SavedStatementMapping | null;
    if (input.sheet !== undefined && input.sheet !== "" && input.sheet !== batch.sheetName) {
      let sheet;
      try {
        sheet = await loadStatementSheet(batch, input.sheet);
      } catch (err) {
        if (err instanceof ImportFileError) throw new InputError({ _form: "emptySheet" });
        throw err;
      }
      if (sheet.sheetName !== input.sheet) throw new InputError({ _form: "invalid" });
      sheetName = sheet.sheetName;
      headerRow = detectHeaderRow(sheet.rows, STATEMENT_HEADERS);
      columns = suggestStatementColumns(headersOf(sheet.rows, headerRow), saved ?? undefined);
    } else if (input.headerRow !== batch.headerRow) {
      const sheet = await loadStatementSheet(batch);
      columns = suggestStatementColumns(headersOf(sheet.rows, input.headerRow));
    } else {
      const used = new Set<StatementField>();
      for (const [name, value] of Object.entries(extra)) {
        const m = /^col_(\d{1,3})$/.exec(name);
        if (!m) continue;
        if (value === "") {
          columns[Number(m[1])] = null;
          continue;
        }
        if (!STATEMENT_FIELD_KEYS.includes(value as StatementField)) {
          throw new InputError({ _form: "invalid" });
        }
        if (used.has(value as StatementField)) throw new InputError({ _form: "mappedTwice" });
        used.add(value as StatementField);
        columns[Number(m[1])] = value as StatementField;
      }
    }

    const statuses: StatusWords = { ...statusesOfBatch(batch) };
    for (const [name, word] of Object.entries(extra)) {
      const m = /^word_(\d{1,3})$/.exec(name);
      if (!m) continue;
      const value = extra[`wordval_${m[1]}`] ?? "";
      if (value === "") continue;
      if (value !== "CONFIRMED" && value !== "CANCELLED") {
        throw new InputError({ _form: "invalid" });
      }
      for (const w of Object.keys(statuses)) if (matchKey(w) === matchKey(word)) delete statuses[w];
      statuses[word.trim().slice(0, 100)] = value;
    }

    const defaultPlatform =
      input.defaultPlatform === undefined ? batch.defaultPlatform : input.defaultPlatform || null;

    await db.statementBatch.updateMany({
      where: { id: batch.id },
      data: { sheetName, headerRow, columns, statuses, defaultPlatform },
    });
    revalidatePath(`/short-term/statements/${batch.id}`);
  },
);

const batchOnly = z.object({ batchId: z.string().min(1) });

export const confirmStatementAction = protectedAction(
  "confirmStatement",
  "shortterm:write",
  batchOnly,
  async ({ db, user, input }) => {
    const batch = await openBatch(db, input.batchId);
    if (missingStatementFields(columnsOfBatch(batch), batch.defaultPlatform).length > 0) {
      throw new InputError({ _form: "missing" });
    }
    await confirmStatement(db, user, batch);
    revalidatePath("/short-term/statements");
    redirect(`/short-term/statements/${batch.id}`);
  },
);

export const cancelStatementAction = protectedAction(
  "cancelStatement",
  "shortterm:write",
  batchOnly,
  async ({ db, input }) => {
    const batch = await openBatch(db, input.batchId);
    await cancelStatement(db, batch);
    revalidatePath("/short-term/statements");
    redirect("/short-term/statements");
  },
);
