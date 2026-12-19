import "server-only";
import ExcelJS from "exceljs";
import { Prisma } from "@/generated/prisma/client";
import { can } from "@/lib/authz/permissions";
import type { UserContext } from "@/lib/authz/types";
import { takenAssetCodes, type ScopedDb } from "@/lib/db/scoped";
import { createAssetDetails } from "@/lib/register/details";
import { splitAsset } from "@/lib/register/schemas";
import { getStorage, sha256 } from "@/lib/storage";
import {
  FIELDS_BY_KEY,
  REQUIRED_FIELDS,
  matchKey,
  type ColumnMapping,
  type FieldKey,
  type SavedMapping,
  type ValueMapping,
} from "./fields";
import { cellText } from "./normalize";
import { buildPlan, type ImportPlan, type PlannedAsset, type RowResult } from "./plan";
import { headersOf, readSpreadsheet, type Grid, type SheetFile } from "./read";

/**
 * Server side of the import: loads the stored file, builds the plan with the
 * current register, saves a confirmed import, and writes the rejected rows
 * back out as a workbook. All reads and writes go through the scoped client.
 */

export type BatchRow = {
  id: string;
  fileName: string;
  storageKey: string;
  checksumSha256: string;
  sheetName: string | null;
  headerRow: number;
  columns: unknown;
  values: unknown;
  defaultCity: string | null;
};

export class ImportStoreError extends Error {}

/**
 * The uploaded file, after checking it is the file we stored. Reads the given
 * sheet, else the batch's sheet, else the best-matching one.
 */
export async function loadSheet(batch: BatchRow, sheetName?: string): Promise<SheetFile> {
  const bytes = await getStorage().get(batch.storageKey);
  if (!bytes || sha256(bytes) !== batch.checksumSha256) {
    throw new ImportStoreError("The stored import file is missing or changed");
  }
  return readSpreadsheet(new Uint8Array(bytes), sheetName ?? batch.sheetName);
}

/** The batch's sheet as a grid. */
export async function loadGrid(batch: BatchRow): Promise<Grid> {
  return (await loadSheet(batch)).rows;
}

export function columnsOf(batch: BatchRow): ColumnMapping {
  return (batch.columns ?? {}) as ColumnMapping;
}
export function valuesOf(batch: BatchRow): ValueMapping {
  return (batch.values ?? {}) as ValueMapping;
}

/** Required fields that no column is mapped to. */
export function missingFields(columns: ColumnMapping): FieldKey[] {
  const mapped = new Set(Object.values(columns));
  return REQUIRED_FIELDS.filter((f) => !mapped.has(f));
}

/** Asset codes in the code column, as written. */
function codesInFile(grid: Grid, headerRow: number, columns: ColumnMapping): string[] {
  const index = Object.entries(columns).find(([, f]) => f === "code")?.[0];
  if (index === undefined) return [];
  const codes = new Set<string>();
  for (let r = headerRow + 1; r < grid.length; r++) {
    const code = cellText(grid[r]?.[Number(index)] ?? null);
    if (code) codes.add(code);
  }
  return [...codes];
}

export type BatchPlan = {
  grid: Grid;
  /** The sheet read, and every sheet in the workbook (empty for CSV). */
  sheetName: string | null;
  sheetNames: string[];
  headers: string[];
  plan: ImportPlan;
  /** Codes this import already saved (an earlier confirm stopped part way). */
  alreadySaved: Set<string>;
  /** Choice words the mapping does not know yet, per field. */
  unknownWords: Partial<Record<FieldKey, string[]>>;
};

/** Builds the plan for a batch against the register as it is now. */
export async function planBatch(db: ScopedDb, user: UserContext, batch: BatchRow) {
  const sheet = await loadSheet(batch);
  const grid = sheet.rows;
  const columns = columnsOf(batch);
  const codes = codesInFile(grid, batch.headerRow, columns);

  const savedHere = await db.asset.findMany({
    where: { importBatchId: batch.id },
    select: { code: true },
  });
  const alreadySaved = new Set(savedHere.map((a) => a.code.toUpperCase()));
  const taken = [...(await takenAssetCodes(user, codes))].filter(
    (c) => !alreadySaved.has(c.toUpperCase()),
  );
  const owners = await db.owner.findMany({ select: { id: true, name: true } });

  const plan = buildPlan(grid, {
    headerRow: batch.headerRow,
    columns,
    values: valuesOf(batch),
    existingCodes: new Set(taken),
    owners,
    defaultCity: batch.defaultCity,
  });

  const unknownWords: BatchPlan["unknownWords"] = {};
  for (const row of plan.rows) {
    for (const issue of row.issues) {
      if (issue.message !== "unknownWord" || !issue.field || issue.value === undefined) continue;
      const list = (unknownWords[issue.field] ??= []);
      if (!list.some((w) => matchKey(w) === matchKey(issue.value!))) list.push(issue.value);
    }
  }

  return {
    grid,
    sheetName: sheet.sheetName,
    sheetNames: sheet.sheetNames,
    headers: headersOf(grid, batch.headerRow),
    plan,
    alreadySaved,
    unknownWords,
  } satisfies BatchPlan;
}

// ---------------------------------------------------------------------------
// Saving
// ---------------------------------------------------------------------------

/** What the confirmed import stored, for the report screen and the rejected-rows file. */
export type ImportResult = {
  counts: ImportPlan["counts"] & { owners: number; duplicatesListed: number };
  rows: RowResult[];
  newOwners: string[];
  assetIds: string[];
};

async function saveAsset(
  db: ScopedDb,
  user: UserContext,
  batchId: string,
  planned: PlannedAsset,
  ownerId: string,
) {
  const { common, details } = splitAsset(planned.asset);
  // Agent imports are assigned to that agent; the portfolio manager assigns later.
  const assignment = can(user.role, "asset:assign")
    ? { agentId: null, reviewerId: null }
    : { agentId: user.agentId, reviewerId: null };
  const asset = await db.asset.create({
    data: {
      ...common,
      type: planned.asset.type,
      ownerId,
      ...assignment,
      importBatchId: batchId,
      // Confirming an import sends its assets straight to the review queue
      // (decided 15 December 2026). Each is still approved one by one.
      reviewStatus: "PENDING",
      submittedAt: new Date(),
      submittedById: user.userId,
    } as Prisma.AssetUncheckedCreateInput,
  });
  await createAssetDetails(db, asset.id, planned.asset.type, details);
  for (const unit of planned.units) {
    const data = {
      code: unit.code,
      type: unit.type,
      areaSqm: unit.areaSqm,
      occupancy: unit.occupancy,
      vacancyStartDate: unit.vacancyStartDate ? new Date(unit.vacancyStartDate) : null,
    };
    if (planned.asset.type === "REST_HOUSE") {
      // The built-in unit exists already; the row's occupancy fills it.
      await db.unit.updateMany({ where: { assetId: asset.id, code: unit.code }, data });
      continue;
    }
    await db.unit.create({
      data: { assetId: asset.id, ...data } as Prisma.UnitUncheckedCreateInput,
    });
  }
  return asset.id;
}

const isUniqueError = (err: unknown) =>
  err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002";

/**
 * Saves the import. Each asset is saved with its details and units, tagged
 * with this import; if saving stops part way, confirming again skips what is
 * already saved instead of making copies.
 */
export async function confirmBatch(
  db: ScopedDb,
  user: UserContext,
  batch: BatchRow,
): Promise<ImportResult> {
  const { plan, alreadySaved, headers } = await planBatch(db, user, batch);
  const columns = columnsOf(batch);

  // Owners the register does not know yet (decided 15 Dec 2026: the import creates them).
  const ownerIds = new Map<string, string>();
  for (const name of plan.newOwners) {
    const owner = await db.owner.create({ data: { name } as never });
    ownerIds.set(matchKey(name), owner.id);
  }

  const duplicates = [...plan.duplicates];
  const assetIds: string[] = [];
  for (const planned of plan.assets) {
    if (alreadySaved.has(planned.asset.code.toUpperCase())) continue;
    const ownerId = planned.ownerId ?? ownerIds.get(matchKey(planned.ownerName))!;
    try {
      assetIds.push(await saveAsset(db, user, batch.id, planned, ownerId));
    } catch (err) {
      // Someone saved the same code since the preview: list it as a duplicate.
      if (!isUniqueError(err)) throw err;
      duplicates.push({ ...planned, ownerId, reason: "existing" });
      for (const row of plan.rows) if (planned.rows.includes(row.row)) row.status = "duplicate";
    }
  }

  if (duplicates.length > 0) {
    await db.importDuplicate.createMany({
      data: duplicates.map((d) => ({
        batchId: batch.id,
        code: d.asset.code,
        reason: d.reason,
        data: d as unknown as Prisma.InputJsonValue,
      })) as never,
    });
  }

  // Remember the mapping for the organization's next import.
  const saved: SavedMapping = { columns: {}, values: valuesOf(batch) };
  headers.forEach((h, i) => {
    if (h !== "" && i in columns) saved.columns[h] = columns[i] ?? null;
  });
  await db.importMapping.upsert({
    where: { organizationId: user.organizationId },
    create: { columns: saved.columns, values: saved.values } as never,
    update: { columns: saved.columns, values: saved.values } as never,
  });

  const count = (s: RowResult["status"]) => plan.rows.filter((r) => r.status === s).length;
  const result: ImportResult = {
    counts: {
      ...plan.counts,
      accepted: count("accepted"),
      duplicate: count("duplicate"),
      assets: assetIds.length,
      owners: plan.newOwners.length,
      duplicatesListed: duplicates.length,
    },
    rows: plan.rows,
    newOwners: plan.newOwners,
    assetIds,
  };
  await db.importBatch.update({
    where: { id: batch.id },
    data: {
      status: "CONFIRMED",
      confirmedAt: new Date(),
      result: result as unknown as Prisma.InputJsonValue,
    },
  });
  return result;
}

// ---------------------------------------------------------------------------
// Rejected rows as a workbook
// ---------------------------------------------------------------------------

/**
 * The header row and each rejected row as they were in the file, with a
 * reason column at the end, so the owner can fix them and send them again.
 */
export async function rejectedWorkbook(
  grid: Grid,
  headerRow: number,
  rows: RowResult[],
  reasonHeader: string,
  reason: (row: RowResult) => string,
): Promise<Buffer> {
  const workbook = new ExcelJS.Workbook();
  const sheet = workbook.addWorksheet("rejected", { views: [{ rightToLeft: true }] });
  const width = Math.max(0, ...grid.map((r) => r.length));
  const header = Array.from({ length: width }, (_, i) => cellText(grid[headerRow]?.[i] ?? null));
  sheet.addRow([...header, reasonHeader]).font = { bold: true };
  for (const row of rows) {
    if (row.status !== "rejected") continue;
    const cells = Array.from({ length: width }, (_, i) => {
      const c = grid[row.row - 1]?.[i] ?? null;
      return c instanceof Date || typeof c === "number" ? c : cellText(c);
    });
    sheet.addRow([...cells, reason(row)]);
  }
  sheet.columns.forEach((c) => (c.width = 18));
  return Buffer.from(await workbook.xlsx.writeBuffer());
}

/** Field label key for the message files. */
export function fieldLabelKey(field: FieldKey) {
  return `import.fields.${FIELDS_BY_KEY[field].key}`;
}
