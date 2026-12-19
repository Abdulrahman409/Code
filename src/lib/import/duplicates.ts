import "server-only";
import type { Prisma } from "@/generated/prisma/client";
import { AccessDeniedError, InputError } from "@/lib/authz/types";
import type { ScopedDb } from "@/lib/db/scoped";
import { upsertAssetDetails } from "@/lib/register/details";
import { splitAsset } from "@/lib/register/schemas";
import type { PlannedDuplicate } from "./plan";

/**
 * The portfolio manager's duplicates list (decided 15 December 2026).
 *
 * A duplicate is an imported asset whose code was already in the register,
 * or earlier in the same file. The manager sees the register values next to
 * the file values, then applies the file values or dismisses them.
 *
 * Applying: values the file has replace the register's; blank cells in the
 * file leave the register value as it is; units are matched by code, added
 * when new and never removed. The owner and the asset type are not changed.
 * The asset goes back to draft and every change is in the audit log.
 */

export type ExistingAsset = {
  id: string;
  code: string;
  type: string;
  ownerName: string;
  fields: Record<string, unknown>;
  units: Record<string, Record<string, unknown>>;
};

export type CompareRow = { field: string; register: string; file: string; differs: boolean };

export type DuplicateView = {
  id: string;
  code: string;
  reason: string;
  fileName: string;
  rows: number[];
  existing: ExistingAsset | null;
  /** Why Apply is not possible, as a message key, or null. */
  blocked: "assetMissing" | "typeChanged" | null;
  compare: CompareRow[];
};

const ASSET_FIELDS = [
  "name",
  "deedNumber",
  "district",
  "areaSqm",
  "purchasePrice",
  "latitude",
  "longitude",
  "technicalCondition",
];
const DETAIL_FIELDS: Record<string, string[]> = {
  LAND: ["insideUrbanBoundary", "use", "estimatedValue", "pricePerSqm"],
  WAREHOUSE: ["marketValue"],
  BUILDING: ["marketValue", "floors", "yearBuilt"],
  REST_HOUSE: ["marketValue"],
};
const UNIT_FIELDS = ["type", "areaSqm", "occupancy", "vacancyStartDate"];

/** A value as text for display and comparison: numbers compared by value, dates as yyyy-mm-dd. */
export function show(value: unknown): string {
  if (value === null || value === undefined || value === "") return "";
  if (value instanceof Date) return value.toISOString().slice(0, 10);
  if (typeof value === "boolean") return value ? "yes" : "no";
  const text = String(value);
  if (/^-?\d+(\.\d+)?$/.test(text)) return String(Number(text));
  return text;
}

function compareRows(data: PlannedDuplicate, existing: ExistingAsset | null): CompareRow[] {
  const { common, details } = splitAsset(data.asset);
  const fileFields: Record<string, unknown> = { ...common, ...details };
  const rows: CompareRow[] = [];
  const add = (field: string, register: unknown, file: unknown) => {
    const r = show(register);
    const f = show(file);
    // A blank file cell changes nothing, so it is not a difference.
    rows.push({ field, register: r, file: f, differs: f !== "" && r !== f });
  };
  add("ownerName", existing?.ownerName, data.ownerName);
  add("type", existing?.type, data.asset.type);
  for (const k of [...ASSET_FIELDS, ...(DETAIL_FIELDS[data.asset.type] ?? [])]) {
    add(k, existing?.fields[k], fileFields[k]);
  }
  for (const unit of data.units) {
    const current = existing?.units[unit.code.toUpperCase()];
    for (const k of UNIT_FIELDS) {
      add(`unit:${unit.code}:${k}`, current?.[k], (unit as Record<string, unknown>)[k]);
    }
  }
  return rows;
}

/** Pending duplicates with the register values next to the file values. */
export async function pendingDuplicates(db: ScopedDb): Promise<DuplicateView[]> {
  const pending = await db.importDuplicate.findMany({
    where: { status: "PENDING" },
    orderBy: { createdAt: "asc" },
    take: 100,
  });
  if (pending.length === 0) return [];

  const batches = await db.importBatch.findMany({
    where: { id: { in: [...new Set(pending.map((d) => d.batchId))] } },
    select: { id: true, fileName: true },
  });
  const codes = [...new Set(pending.map((d) => d.code))];
  const assets = await db.asset.findMany({
    where: { OR: codes.map((code) => ({ code: { equals: code, mode: "insensitive" as const } })) },
  });
  const ids = assets.map((a) => a.id);
  const [owners, land, warehouse, building, restHouse, units] = await Promise.all([
    db.owner.findMany({
      where: { id: { in: assets.map((a) => a.ownerId) } },
      select: { id: true, name: true },
    }),
    db.landDetails.findMany({ where: { assetId: { in: ids } } }),
    db.warehouseDetails.findMany({ where: { assetId: { in: ids } } }),
    db.buildingDetails.findMany({ where: { assetId: { in: ids } } }),
    db.restHouseDetails.findMany({ where: { assetId: { in: ids } } }),
    db.unit.findMany({ where: { assetId: { in: ids } } }),
  ]);
  const details = new Map<string, Record<string, unknown>>(
    [...land, ...warehouse, ...building, ...restHouse].map((d) => [
      d.assetId,
      d as Record<string, unknown>,
    ]),
  );

  const byCode = new Map<string, ExistingAsset>();
  for (const a of assets) {
    const own = units.filter((u) => u.assetId === a.id);
    byCode.set(a.code.toUpperCase(), {
      id: a.id,
      code: a.code,
      type: a.type,
      ownerName: owners.find((o) => o.id === a.ownerId)?.name ?? "",
      fields: { ...(a as Record<string, unknown>), ...(details.get(a.id) ?? {}) },
      units: Object.fromEntries(
        own.map((u) => [u.code.toUpperCase(), u as unknown as Record<string, unknown>]),
      ),
    });
  }

  return pending.map((d) => {
    const data = d.data as unknown as PlannedDuplicate;
    const existing = byCode.get(d.code.toUpperCase()) ?? null;
    return {
      id: d.id,
      code: d.code,
      reason: d.reason,
      fileName: batches.find((b) => b.id === d.batchId)?.fileName ?? "",
      rows: data.rows,
      existing,
      blocked: !existing
        ? "assetMissing"
        : existing.type !== data.asset.type
          ? "typeChanged"
          : null,
      compare: compareRows(data, existing),
    };
  });
}

const filled = (o: Record<string, unknown>) =>
  Object.fromEntries(
    Object.entries(o).filter(([, v]) => v !== null && v !== undefined && v !== ""),
  );

/** Applies the file values to the register asset. Throws InputError when it cannot. */
export async function applyDuplicate(db: ScopedDb, userId: string, duplicateId: string) {
  const dup = await findPending(db, duplicateId);
  const data = dup.data as unknown as PlannedDuplicate;
  const asset = await db.asset.findFirst({
    where: { code: { equals: dup.code, mode: "insensitive" } },
    select: { id: true, type: true },
  });
  if (!asset) throw new InputError({ _form: "assetMissing" });
  if (asset.type !== data.asset.type) throw new InputError({ _form: "typeChanged" });

  const { common, details } = splitAsset(data.asset);
  // The code is how the duplicate was found; it stays as it is.
  const assetValues: Record<string, unknown> = { ...common };
  delete assetValues.code;
  await db.asset.update({
    where: { id: asset.id },
    data: {
      ...filled(assetValues),
      // Like the import itself, an applied row goes straight to the review
      // queue (decided 15 December 2026).
      reviewStatus: "PENDING",
      submittedAt: new Date(),
      submittedById: userId,
    } as Prisma.AssetUncheckedUpdateInput,
  });

  const detailValues = filled(details);
  if (Object.keys(detailValues).length > 0) {
    await upsertAssetDetails(db, asset.id, asset.type, detailValues);
  }

  for (const unit of data.units) {
    const values = filled({
      type: unit.type,
      areaSqm: unit.areaSqm,
      occupancy: unit.occupancy,
      vacancyStartDate: unit.vacancyStartDate ? new Date(unit.vacancyStartDate) : null,
    });
    const current = await db.unit.findFirst({
      where: { assetId: asset.id, code: { equals: unit.code, mode: "insensitive" } },
      select: { id: true },
    });
    if (current) {
      await db.unit.update({ where: { id: current.id }, data: values as never });
    } else {
      await db.unit.create({ data: { assetId: asset.id, code: unit.code, ...values } as never });
    }
  }

  await resolve(db, dup.id, userId, "APPLIED");
  return asset.id;
}

export async function dismissDuplicate(db: ScopedDb, userId: string, duplicateId: string) {
  const dup = await findPending(db, duplicateId);
  await resolve(db, dup.id, userId, "DISMISSED");
}

async function findPending(db: ScopedDb, id: string) {
  const dup = await db.importDuplicate.findFirst({ where: { id } });
  // Not visible (another organization, or not the portfolio manager): refused and logged.
  if (!dup) throw new AccessDeniedError();
  if (dup.status !== "PENDING") throw new InputError({ _form: "alreadyResolved" });
  return dup;
}

async function resolve(db: ScopedDb, id: string, userId: string, status: "APPLIED" | "DISMISSED") {
  await db.importDuplicate.update({
    where: { id },
    data: { status, resolvedById: userId, resolvedAt: new Date() } as never,
  });
}
