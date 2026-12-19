import "server-only";
import type { UserContext } from "@/lib/authz/types";
import type { ScopedDb } from "@/lib/db/scoped";
import { cellText } from "@/lib/import/normalize";
import { headersOf, readSpreadsheet, type SheetFile } from "@/lib/import/read";
import { fromDbDate, toDbDate } from "@/lib/leases/dates";
import { fromHalalas, toHalalas } from "@/lib/leases/money";
import { getStorage, sha256 } from "@/lib/storage";
import {
  STATEMENT_HEADERS,
  buildStatementPlan,
  type KnownBooking,
  type KnownUnit,
  type SavedStatementMapping,
  type StatementColumns,
  type StatementPlan,
  type StatusWords,
} from "./statement";

/**
 * Server side of booking statements (item 11, step 2): loads the stored file,
 * builds the plan against the units and bookings as they are now, saves a
 * confirmed upload, and removes the file once it is no longer needed.
 */

export type StatementBatchRow = {
  id: string;
  storageKey: string;
  checksumSha256: string;
  fileRemoved: boolean;
  sheetName: string | null;
  headerRow: number;
  columns: unknown;
  statuses: unknown;
  defaultPlatform: string | null;
};

export class StatementStoreError extends Error {}

export const columnsOfBatch = (b: StatementBatchRow) => (b.columns ?? {}) as StatementColumns;
export const statusesOfBatch = (b: StatementBatchRow) => (b.statuses ?? {}) as StatusWords;

export async function loadStatementSheet(
  batch: StatementBatchRow,
  sheetName?: string,
): Promise<SheetFile> {
  const bytes = batch.fileRemoved ? null : await getStorage().get(batch.storageKey);
  if (!bytes || sha256(bytes) !== batch.checksumSha256) {
    throw new StatementStoreError("The stored statement is missing or changed");
  }
  return readSpreadsheet(new Uint8Array(bytes), sheetName ?? batch.sheetName, STATEMENT_HEADERS);
}

/** The values in one mapped column, as written. */
function columnValues(sheet: SheetFile, headerRow: number, index: number | undefined) {
  if (index === undefined) return [];
  const out = new Set<string>();
  for (let r = headerRow + 1; r < sheet.rows.length; r++) {
    const v = cellText(sheet.rows[r]?.[index] ?? null);
    if (v) out.add(v);
  }
  return [...out];
}

/** Units and saved bookings the file could touch. */
async function contextFor(db: ScopedDb, sheet: SheetFile, batch: StatementBatchRow) {
  const columns = columnsOfBatch(batch);
  const indexOf = (f: string) => {
    const hit = Object.entries(columns).find(([, v]) => v === f);
    return hit ? Number(hit[0]) : undefined;
  };
  const codes = columnValues(sheet, batch.headerRow, indexOf("assetCode"));
  const references = columnValues(sheet, batch.headerRow, indexOf("reference"));

  const assets = codes.length
    ? await db.asset.findMany({
        where: { code: { in: codes, mode: "insensitive" } },
        select: { id: true, code: true },
      })
    : [];
  const assetCode = new Map(assets.map((a) => [a.id, a.code]));
  const unitRows = assets.length
    ? await db.unit.findMany({
        where: { assetId: { in: assets.map((a) => a.id) } },
        select: { id: true, assetId: true, code: true },
      })
    : [];
  const unitIds = unitRows.map((u) => u.id);
  const periods = unitIds.length
    ? await db.shortTermPeriod.findMany({
        where: { unitId: { in: unitIds } },
        select: { unitId: true, startDate: true, endDate: true },
        orderBy: { startDate: "asc" },
      })
    : [];
  const units: KnownUnit[] = unitRows.map((u) => ({
    unitId: u.id,
    assetId: u.assetId,
    assetCode: assetCode.get(u.assetId)!,
    unitCode: u.code,
    periods: periods
      .filter((p) => p.unitId === u.id)
      .map((p) => ({
        startDate: fromDbDate(p.startDate),
        endDate: p.endDate ? fromDbDate(p.endDate) : null,
      })),
  }));

  const saved = await db.booking.findMany({
    where: {
      OR: [
        ...(unitIds.length ? [{ unitId: { in: unitIds } }] : []),
        ...(references.length ? [{ reference: { in: references } }] : []),
      ],
    },
    select: {
      id: true,
      unitId: true,
      platform: true,
      reference: true,
      checkIn: true,
      checkOut: true,
      grossAmount: true,
      commission: true,
      status: true,
    },
  });
  const bookings: KnownBooking[] = saved.map((b) => ({
    id: b.id,
    unitId: b.unitId,
    platform: b.platform,
    reference: b.reference,
    checkIn: fromDbDate(b.checkIn),
    checkOut: fromDbDate(b.checkOut),
    gross: toHalalas(b.grossAmount),
    commission: toHalalas(b.commission),
    cancelled: b.status === "CANCELLED",
  }));
  return { units, bookings };
}

export type PlannedStatement = {
  sheet: SheetFile;
  headers: string[];
  plan: StatementPlan;
};

export async function planStatement(
  db: ScopedDb,
  batch: StatementBatchRow,
): Promise<PlannedStatement> {
  const sheet = await loadStatementSheet(batch);
  const { units, bookings } =
    Object.keys(columnsOfBatch(batch)).length > 0
      ? await contextFor(db, sheet, batch)
      : { units: [], bookings: [] };
  const plan = buildStatementPlan(sheet.rows, {
    headerRow: batch.headerRow,
    columns: columnsOfBatch(batch),
    statuses: statusesOfBatch(batch),
    defaultPlatform: batch.defaultPlatform,
    units,
    bookings,
  });
  return { sheet, headers: headersOf(sheet.rows, batch.headerRow), plan };
}

/** Removes the stored file: it may hold guest names, and is not needed after the preview. */
async function removeFile(db: ScopedDb, batch: StatementBatchRow) {
  if (batch.fileRemoved) return;
  await getStorage().remove(batch.storageKey);
  await db.statementBatch.updateMany({ where: { id: batch.id }, data: { fileRemoved: true } });
}

export type StatementResult = Pick<StatementPlan, "counts" | "rows">;

/** Saves the accepted rows as the preview showed them, and remembers the mapping. */
export async function confirmStatement(
  db: ScopedDb,
  user: UserContext,
  batch: StatementBatchRow,
): Promise<StatementResult> {
  const { plan, headers } = await planStatement(db, batch);
  for (const row of plan.rows) {
    const b = row.booking;
    if (!b || row.status === "unchanged" || row.status === "rejected") continue;
    const data = {
      unitId: b.unitId,
      assetId: b.assetId,
      checkIn: toDbDate(b.checkIn),
      checkOut: toDbDate(b.checkOut),
      grossAmount: fromHalalas(b.gross),
      commission: fromHalalas(b.commission),
      status: b.cancelled ? ("CANCELLED" as const) : ("CONFIRMED" as const),
      batchId: batch.id,
    };
    if (b.replaces) {
      await db.booking.updateMany({ where: { id: b.replaces }, data });
    } else {
      await db.booking.create({
        data: {
          ...data,
          organizationId: user.organizationId,
          platform: b.platform,
          reference: b.reference,
          createdById: user.userId,
        },
      });
    }
  }

  // Remember the mapping for the organization's next statement.
  const columns = columnsOfBatch(batch);
  const mapping: SavedStatementMapping = { columns: {}, statuses: statusesOfBatch(batch) };
  headers.forEach((h, i) => {
    if (h !== "" && i in columns) mapping.columns[h] = columns[i] ?? null;
  });
  const existing = await db.statementMapping.findFirst({ select: { id: true } });
  if (existing) {
    await db.statementMapping.updateMany({
      where: { id: existing.id },
      data: { columns: mapping.columns, statuses: mapping.statuses },
    });
  } else {
    await db.statementMapping.create({
      data: {
        organizationId: user.organizationId,
        columns: mapping.columns,
        statuses: mapping.statuses,
      },
    });
  }

  const result: StatementResult = { counts: plan.counts, rows: plan.rows };
  await db.statementBatch.updateMany({
    where: { id: batch.id },
    data: { status: "CONFIRMED", confirmedAt: new Date(), result: result as never },
  });
  await removeFile(db, batch);
  return result;
}

export async function cancelStatement(db: ScopedDb, batch: StatementBatchRow) {
  await db.statementBatch.updateMany({ where: { id: batch.id }, data: { status: "CANCELLED" } });
  await removeFile(db, batch);
}
