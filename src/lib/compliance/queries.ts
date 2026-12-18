import type { ScopedDb } from "@/lib/db/scoped";
import { fromDbDate, type DateText } from "@/lib/leases/dates";
import { listDocumentTypes, type DocumentTypeRow } from "./document-types";
import {
  compareAlerts,
  documentState,
  findMissing,
  holdingKey,
  isRequired,
  type AlertKind,
  type DocumentState,
} from "./rules";

/**
 * Compliance lists, worked out from the data each time they are read (like
 * the lease alerts), through the scoped client: each user sees only their
 * own scope. A type that is switched off neither alerts nor counts as missing;
 * its records stay visible on the property.
 */

const DOC_SELECT = {
  id: true,
  assetId: true,
  unitId: true,
  documentTypeId: true,
  number: true,
  authority: true,
  issueDate: true,
  expiryDate: true,
  note: true,
  renewalAppliedAt: true,
  renewalNote: true,
  replacedById: true,
  replacedAt: true,
  createdAt: true,
} as const;

type DocRow = {
  id: string;
  assetId: string;
  unitId: string | null;
  documentTypeId: string;
  number: string | null;
  authority: string | null;
  issueDate: Date | null;
  expiryDate: Date | null;
  note: string | null;
  renewalAppliedAt: Date | null;
  renewalNote: string | null;
  replacedById: string | null;
  replacedAt: Date | null;
  createdAt: Date;
};

const day = (d: Date | null) => (d ? fromDbDate(d) : null);

export type AlertRow = {
  key: string;
  kind: AlertKind;
  daysLeft: number | null;
  assetId: string;
  assetCode: string;
  unitId: string | null;
  unitCode: string | null;
  typeName: string;
  documentId: string | null;
  expiryDate: DateText | null;
  renewalAppliedAt: DateText | null;
  renewalNote: string | null;
};

/** Expired, missing and due-soon documents in the caller's scope, worst first. */
export async function complianceAlerts(db: ScopedDb, today: DateText) {
  const [types, docs, assets, units] = await Promise.all([
    listDocumentTypes(db, true),
    db.complianceDocument.findMany({
      where: { replacedById: null },
      select: DOC_SELECT,
    }) as Promise<DocRow[]>,
    db.asset.findMany({ select: { id: true, code: true, type: true, reviewStatus: true } }),
    db.unit.findMany({ select: { id: true, code: true, type: true, assetId: true } }),
  ]);
  const typeById = new Map(types.map((t) => [t.id, t]));
  const assetById = new Map(assets.map((a) => [a.id, a]));
  const unitById = new Map(units.map((u) => [u.id, u]));
  const rows: AlertRow[] = [];

  for (const doc of docs) {
    const type = typeById.get(doc.documentTypeId);
    const asset = assetById.get(doc.assetId);
    if (!type || !asset) continue;
    const { state, daysLeft } = documentState(type, day(doc.expiryDate), today);
    if (state === "VALID") continue;
    rows.push({
      key: doc.id,
      kind: state,
      daysLeft,
      assetId: asset.id,
      assetCode: asset.code,
      unitId: doc.unitId,
      unitCode: doc.unitId ? (unitById.get(doc.unitId)?.code ?? null) : null,
      typeName: type.name,
      documentId: doc.id,
      expiryDate: day(doc.expiryDate),
      renewalAppliedAt: day(doc.renewalAppliedAt),
      renewalNote: doc.renewalNote,
    });
  }

  const held = new Set(docs.map((d) => holdingKey(d.documentTypeId, d.assetId, d.unitId)));
  const missing = findMissing(
    types,
    assets.map((a) => ({
      id: a.id,
      type: a.type,
      approved: a.reviewStatus === "APPROVED",
      units: units.filter((u) => u.assetId === a.id),
    })),
    held,
  );
  for (const m of missing) {
    const asset = assetById.get(m.assetId)!;
    rows.push({
      key: `missing:${holdingKey(m.typeId, m.assetId, m.unitId)}`,
      kind: "MISSING",
      daysLeft: null,
      assetId: asset.id,
      assetCode: asset.code,
      unitId: m.unitId,
      unitCode: m.unitId ? (unitById.get(m.unitId)?.code ?? null) : null,
      typeName: typeById.get(m.typeId)!.name,
      documentId: null,
      expiryDate: null,
      renewalAppliedAt: null,
      renewalNote: null,
    });
  }

  rows.sort(
    (a, b) =>
      compareAlerts(a, b) ||
      a.assetCode.localeCompare(b.assetCode) ||
      (a.unitCode ?? "").localeCompare(b.unitCode ?? ""),
  );
  return {
    rows,
    counts: {
      expired: rows.filter((r) => r.kind === "EXPIRED").length,
      missing: rows.filter((r) => r.kind === "MISSING").length,
      dueSoon: rows.filter((r) => r.kind === "DUE_SOON").length,
    },
  };
}

export type FileRow = { id: string; fileName: string; mimeType: string };

export type HeldRow = {
  type: DocumentTypeRow;
  /** Null when the property or unit should hold this type and does not. */
  current: (ReturnType<typeof toDoc> & { state: DocumentState; daysLeft: number | null }) | null;
  history: ReturnType<typeof toDoc>[];
};

function toDoc(doc: DocRow, filesByDoc: Map<string, FileRow[]>) {
  return {
    id: doc.id,
    number: doc.number,
    authority: doc.authority,
    issueDate: day(doc.issueDate),
    expiryDate: day(doc.expiryDate),
    note: doc.note,
    renewalAppliedAt: day(doc.renewalAppliedAt),
    renewalNote: doc.renewalNote,
    replacedAt: doc.replacedAt,
    createdAt: doc.createdAt,
    files: filesByDoc.get(doc.id) ?? [],
  };
}

/**
 * The compliance section of a property (property-level types) or of one
 * unit (unit-level types): each type it holds, or must hold, with its
 * current record, state and history. Null when the property is out of scope.
 */
export async function complianceFor(
  db: ScopedDb,
  target: { assetId: string; unitId: string | null },
  today: DateText,
): Promise<HeldRow[] | null> {
  const asset = await db.asset.findFirst({
    where: { id: target.assetId },
    select: { id: true, type: true, reviewStatus: true },
  });
  if (!asset) return null;
  const unit = target.unitId
    ? await db.unit.findFirst({
        where: { id: target.unitId, assetId: asset.id },
        select: { id: true, type: true },
      })
    : null;
  if (target.unitId && !unit) return null;
  const level = unit ? "UNIT" : "PROPERTY";

  const [types, docs] = await Promise.all([
    listDocumentTypes(db),
    db.complianceDocument.findMany({
      where: { assetId: asset.id, unitId: unit?.id ?? null },
      select: DOC_SELECT,
      orderBy: { createdAt: "desc" },
    }) as Promise<DocRow[]>,
  ]);
  const attachments = docs.length
    ? await db.attachment.findMany({
        where: { complianceDocumentId: { in: docs.map((d) => d.id) } },
        select: { id: true, fileName: true, mimeType: true, complianceDocumentId: true },
        orderBy: { uploadedAt: "asc" },
      })
    : [];
  const filesByDoc = new Map<string, FileRow[]>();
  for (const a of attachments) {
    const list = filesByDoc.get(a.complianceDocumentId!) ?? [];
    list.push({ id: a.id, fileName: a.fileName, mimeType: a.mimeType });
    filesByDoc.set(a.complianceDocumentId!, list);
  }

  const approved = asset.reviewStatus === "APPROVED";
  const out: HeldRow[] = [];
  for (const type of types) {
    if (type.level !== level) continue;
    const mine = docs.filter((d) => d.documentTypeId === type.id);
    const current = mine.find((d) => d.replacedById === null) ?? null;
    const required =
      approved && isRequired(type, unit ? { unitType: unit.type } : { assetType: asset.type });
    if (!current && mine.length === 0 && !required) continue;
    const state = current ? documentState(type, day(current.expiryDate), today) : null;
    out.push({
      type,
      current: current && state ? { ...toDoc(current, filesByDoc), ...state } : null,
      history: mine.filter((d) => d.replacedById !== null).map((d) => toDoc(d, filesByDoc)),
    });
  }
  return out;
}
