import { randomUUID } from "node:crypto";
import { Prisma } from "@/generated/prisma/client";
import type { AssetType } from "@/generated/prisma/enums";
import { zodFieldErrors } from "@/lib/authz/field-errors";
import { AccessDeniedError, InputError, type UserContext } from "@/lib/authz/types";
import type { ScopedDb } from "@/lib/db/scoped";
import { toFormValues } from "@/lib/register/format";
import { createAssetDetails, upsertAssetDetails } from "@/lib/register/details";
import { priorityCategories } from "@/lib/register/queries";
import {
  buildingFields,
  restHouseFields,
  createAssetSchema,
  landFields,
  splitAsset,
  updateAssetSchema,
  warehouseFields,
} from "@/lib/register/schemas";
import { assertMayEdit } from "@/lib/review/status";
import { getStorage, sha256 } from "@/lib/storage";
import { detectFileType, maxUploadBytes } from "@/lib/storage/file-type";

/**
 * Field intake (Phase 6, FR-04). Every entry, from the phone form now and
 * from WhatsApp later, becomes one Submission record. Its values are written
 * into the asset straight away, its files are attached to the asset, and the
 * asset joins the review queue (decided 15 December 2026).
 *
 * The phone gives each entry its own request id. Sending the same entry again
 * (after a dropped connection) returns the first result and changes nothing.
 *
 * For an existing asset only the fields the agent filled in change; blank
 * fields keep what the register already holds. That way an entry made offline
 * never wipes data someone else entered in the meantime.
 */

export const INTAKE_KINDS = ["DEED", "PHOTO", "LEASE", "OTHER"] as const;
export type IntakeKind = (typeof INTAKE_KINDS)[number];
export const MAX_FILES = 20;

export type IntakeEntry = {
  clientRequestId: string;
  /** An assigned asset to fill in, or null with newAsset for a new one. */
  assetId: string | null;
  newAsset: { ownerId: string; type: AssetType } | null;
  /** Form values as text, by field name. Blank means "leave as is". */
  values: Record<string, string>;
};
export type IntakeFile = { kind: string; name: string; bytes: Buffer };
export type IntakeResult = { submissionId: string; assetId: string; repeated: boolean };

const COMMON_FIELDS = [
  "code",
  "deedNumber",
  "city",
  "district",
  "latitude",
  "longitude",
  "areaSqm",
  // Not on the phone form; listed so an entry keeps the value already saved.
  "purchasePrice",
  "technicalCondition",
  "underDispute",
  "disputeNote",
];
const TYPE_FIELDS: Record<AssetType, string[]> = {
  LAND: Object.keys(landFields),
  WAREHOUSE: Object.keys(warehouseFields),
  BUILDING: Object.keys(buildingFields),
  REST_HOUSE: Object.keys(restHouseFields),
};

/** The fields an entry may set for an asset of this type. */
export function intakeFields(type: AssetType) {
  return [...COMMON_FIELDS, ...TYPE_FIELDS[type]];
}

const REQUEST_ID = /^[A-Za-z0-9-]{8,64}$/;

/** Only known fields, only filled-in values, trimmed. */
function enteredValues(type: AssetType, values: Record<string, string>) {
  const out: Record<string, string> = {};
  for (const field of intakeFields(type)) {
    const v = values[field];
    if (typeof v === "string" && v.trim() !== "") out[field] = v.trim();
  }
  return out;
}

function checkFiles(files: IntakeFile[]) {
  if (files.length > MAX_FILES) throw new InputError({ files: "tooMany" });
  const limit = maxUploadBytes();
  return files.map((f) => {
    if (!INTAKE_KINDS.includes(f.kind as IntakeKind)) throw new InputError({ files: "kind" });
    if (f.bytes.length === 0) throw new InputError({ files: "file" });
    if (f.bytes.length > limit) throw new InputError({ files: "tooLarge" });
    const type = detectFileType(f.bytes);
    if (!type) throw new InputError({ files: "fileType" });
    return { ...f, kind: f.kind as IntakeKind, type };
  });
}

/** Keeps the original name for display only; it is never used as a path. */
function cleanFileName(name: string, ext: string) {
  const base = name
    .split(/[\\/]/)
    .pop()!
    .replace(/[\u0000-\u001f\u007f]/g, "")
    .trim();
  return (base || `file.${ext}`).slice(0, 200);
}

function isUniqueViolation(err: unknown, field?: string) {
  if (!(err instanceof Prisma.PrismaClientKnownRequestError) || err.code !== "P2002") return false;
  if (!field) return true;
  return JSON.stringify(err.meta ?? {}).includes(field);
}

async function previous(db: ScopedDb, user: UserContext, clientRequestId: string) {
  const found = await db.submission.findFirst({
    where: { clientRequestId, submittedById: user.userId },
    select: { id: true, assetId: true },
  });
  return found?.assetId ? { submissionId: found.id, assetId: found.assetId, repeated: true } : null;
}

/** The reviewer set for the sending agent, if it is still an active reviewer. */
async function agentReviewer(db: ScopedDb, user: UserContext): Promise<string | null> {
  if (user.role !== "AGENT" || !user.agentId) return null;
  const agent = await db.agent.findFirst({
    where: { id: user.agentId },
    select: { defaultReviewerId: true },
  });
  if (!agent?.defaultReviewerId) return null;
  const reviewer = await db.user.findFirst({
    where: { id: agent.defaultReviewerId, role: "REVIEWER", active: true },
    select: { id: true },
  });
  return reviewer?.id ?? null;
}

export async function submitEntry(
  db: ScopedDb,
  user: UserContext,
  entry: IntakeEntry,
  files: IntakeFile[],
): Promise<IntakeResult> {
  if (!REQUEST_ID.test(entry.clientRequestId)) throw new InputError({ _form: "invalid" });
  const again = await previous(db, user, entry.clientRequestId);
  if (again) return again;

  const checkedFiles = checkFiles(files);

  // 1. Check the values exactly as the register forms do, before writing anything.
  let existing: { id: string; type: AssetType; reviewerId: string | null } | null = null;
  let parsed;
  let entered: Record<string, string>;
  if (entry.assetId) {
    const asset = await db.asset.findFirst({ where: { id: entry.assetId } });
    if (!asset) throw new AccessDeniedError("Asset not found or not permitted");
    assertMayEdit(user, asset.reviewStatus);
    existing = { id: asset.id, type: asset.type, reviewerId: asset.reviewerId };
    const [land, warehouse, building, restHouse] = await Promise.all([
      db.landDetails.findFirst({ where: { assetId: asset.id } }),
      db.warehouseDetails.findFirst({ where: { assetId: asset.id } }),
      db.buildingDetails.findFirst({ where: { assetId: asset.id } }),
      db.restHouseDetails.findFirst({ where: { assetId: asset.id } }),
    ]);
    entered = enteredValues(asset.type, entry.values);
    const current = toFormValues(land, warehouse, building, restHouse, asset);
    const merged: Record<string, string> = { type: asset.type, assetId: asset.id };
    for (const f of intakeFields(asset.type)) merged[f] = entered[f] ?? current[f] ?? "";
    const result = updateAssetSchema.safeParse(merged);
    if (!result.success) throw new InputError(zodFieldErrors(result.error));
    parsed = result.data;
  } else if (entry.newAsset) {
    const owner = await db.owner.findFirst({
      where: { id: entry.newAsset.ownerId },
      select: { id: true },
    });
    if (!owner) throw new AccessDeniedError("Owner not found or not permitted");
    entered = enteredValues(entry.newAsset.type, entry.values);
    const result = createAssetSchema.safeParse({
      ...entered,
      type: entry.newAsset.type,
      ownerId: entry.newAsset.ownerId,
    });
    if (!result.success) throw new InputError(zodFieldErrors(result.error));
    parsed = result.data;
  } else {
    throw new InputError({ _form: "invalid" });
  }
  const { common, details } = splitAsset(parsed);
  if (parsed.type === "LAND" && details.priorityCategory != null) {
    const allowed = (await priorityCategories(db))[common.city] ?? [];
    if (!allowed.includes(details.priorityCategory as number)) {
      throw new InputError({ priorityCategory: "invalid" });
    }
  }

  // A new asset from the field goes to the sending agent's reviewer, if the
  // manager set one (decided 17 Dec 2026); otherwise it waits for the manager.
  const reviewerId = existing ? existing.reviewerId : await agentReviewer(db, user);

  // 2. Claim the request id. A retry that arrives meanwhile finds this record.
  let submissionId: string;
  try {
    const submission = await db.submission.create({
      data: {
        assetId: existing?.id ?? null,
        source: "WEB_FORM",
        clientRequestId: entry.clientRequestId,
        submittedById: user.userId,
        enteredValues: entry.newAsset ? { ...entered, ...entry.newAsset } : entered,
        reviewerId,
        status: "PENDING",
      } as Prisma.SubmissionUncheckedCreateInput,
      select: { id: true },
    });
    submissionId = submission.id;
  } catch (err) {
    if (isUniqueViolation(err, "clientRequestId")) {
      const found = await previous(db, user, entry.clientRequestId);
      if (found) return found;
      throw new InputError({ _form: "invalid" });
    }
    throw err;
  }

  // 3. Write the asset, then the files. Undo the claim if the asset write fails.
  const stored: string[] = [];
  try {
    const sent = {
      reviewStatus: "PENDING" as const,
      submittedAt: new Date(),
      submittedById: user.userId,
    };
    let assetId: string;
    if (existing) {
      assetId = existing.id;
      await db.asset.update({ where: { id: assetId }, data: { ...common, ...sent } });
      await upsertAssetDetails(db, assetId, parsed.type, details);
    } else {
      const asset = await db.asset.create({
        data: {
          ...common,
          type: parsed.type,
          ownerId: entry.newAsset!.ownerId,
          // A new asset from the field belongs to the agent who found it.
          agentId: user.role === "AGENT" ? user.agentId : null,
          reviewerId,
          ...sent,
        } as Prisma.AssetUncheckedCreateInput,
        select: { id: true },
      });
      assetId = asset.id;
      await createAssetDetails(db, assetId, parsed.type, details);
      await db.submission.update({ where: { id: submissionId }, data: { assetId } });
    }

    const storage = getStorage();
    for (const f of checkedFiles) {
      const key = `org/${user.organizationId}/assets/${assetId}/${randomUUID()}.${f.type.ext}`;
      await storage.put(key, f.bytes);
      stored.push(key);
      await db.attachment.create({
        data: {
          assetId,
          submissionId,
          kind: f.kind,
          storageKey: key,
          fileName: cleanFileName(f.name, f.type.ext),
          mimeType: f.type.mime,
          sizeBytes: f.bytes.length,
          checksumSha256: sha256(f.bytes),
          uploadedById: user.userId,
        } as never,
      });
    }
    return { submissionId, assetId, repeated: false };
  } catch (err) {
    for (const key of stored) await getStorage().remove(key);
    if (stored.length === 0) {
      await db.submission.delete({ where: { id: submissionId } }).catch(() => undefined);
    }
    if (isUniqueViolation(err, "code")) throw new InputError({ code: "duplicate" });
    throw err;
  }
}
