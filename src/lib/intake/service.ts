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
 * An entry counts as arrived only once every file is saved (completedAt). If
 * an earlier try stopped half way, the next one finishes it: it adds the
 * files that are missing and never repeats what was already written. The
 * phone keeps its copy until then.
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
export type IntakeResult = {
  submissionId: string;
  assetId: string;
  repeated: boolean;
  /** False when the entry only added files to an approved asset, which stays approved. */
  review: boolean;
};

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

/** Another try of the same entry is still being written: the phone waits and tries again. */
export class IntakeBusyError extends Error {}

/** A try with no result after this long has stopped; the next one takes over. */
const STALE_MS = 60_000;

type Claim = { id: string; assetId: string | null; completedAt: Date | null; createdAt: Date };

async function findClaim(db: ScopedDb, user: UserContext, clientRequestId: string) {
  return (await db.submission.findFirst({
    where: { clientRequestId, submittedById: user.userId },
    select: { id: true, assetId: true, completedAt: true, createdAt: true },
  })) as Claim | null;
}

async function hasDetails(db: ScopedDb, assetId: string, type: AssetType) {
  const where = { where: { assetId }, select: { assetId: true } } as never;
  if (type === "LAND") return !!(await db.landDetails.findFirst(where));
  if (type === "WAREHOUSE") return !!(await db.warehouseDetails.findFirst(where));
  if (type === "BUILDING") return !!(await db.buildingDetails.findFirst(where));
  return !!(await db.restHouseDetails.findFirst(where));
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
  let claim = await findClaim(db, user, entry.clientRequestId);
  if (claim?.completedAt && claim.assetId) {
    // The entry sent its asset to review if the asset was last sent by it.
    const sent = await db.asset.findFirst({
      where: {
        id: claim.assetId,
        submittedById: user.userId,
        submittedAt: { gte: claim.createdAt },
      },
      select: { id: true },
    });
    return { submissionId: claim.id, assetId: claim.assetId, repeated: true, review: !!sent };
  }
  if (claim && Date.now() - claim.createdAt.getTime() < STALE_MS) throw new IntakeBusyError();
  if (claim && !claim.assetId && entry.assetId) {
    // Cannot happen for an entry on an existing asset; start it again cleanly.
    await db.submission.delete({ where: { id: claim.id } });
    claim = null;
  }

  const checkedFiles = checkFiles(files);

  // 1. Check the values exactly as the register forms do, before writing anything.
  let existing: { id: string; type: AssetType; reviewerId: string | null } | null = null;
  let valuesWritten = false;
  // Photos alone on an approved asset: a file changes nothing in the review
  // (src/lib/review/status.ts), so the asset stays approved and in the totals.
  let filesOnly = false;
  let parsed;
  let entered: Record<string, string>;
  if (entry.assetId) {
    const asset = await db.asset.findFirst({ where: { id: entry.assetId } });
    if (!asset) throw new AccessDeniedError("Asset not found or not permitted");
    // An earlier try of this entry already wrote the values and sent the asset to review.
    valuesWritten =
      !!claim &&
      asset.submittedById === user.userId &&
      !!asset.submittedAt &&
      asset.submittedAt >= claim.createdAt;
    if (!valuesWritten) assertMayEdit(user, asset.reviewStatus);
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
    filesOnly =
      asset.reviewStatus === "APPROVED" &&
      Object.keys(entered).every((f) => entered[f] === (current[f] ?? ""));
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
  let assetId: string | null = claim?.assetId ?? null;
  if (claim) {
    submissionId = claim.id;
  } else {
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
      // Another try claimed it a moment ago and is still writing.
      if (isUniqueViolation(err, "clientRequestId")) throw new IntakeBusyError();
      throw err;
    }
  }

  // 3. Write the asset, then the files, then mark the entry complete. Each
  // step is skipped if an earlier try already did it.
  try {
    const sent = {
      reviewStatus: "PENDING" as const,
      submittedAt: new Date(),
      submittedById: user.userId,
    };
    if (existing) {
      assetId = existing.id;
      if (!valuesWritten && !filesOnly) {
        await db.asset.update({ where: { id: assetId }, data: { ...common, ...sent } });
        await upsertAssetDetails(db, assetId, parsed.type, details);
      }
    } else {
      if (!assetId && claim && common.code) {
        // The earlier try may have stopped between creating the asset and noting it here.
        const made = await db.asset.findFirst({
          where: {
            code: common.code as string,
            submittedById: user.userId,
            createdAt: { gte: claim.createdAt },
          },
          select: { id: true },
        });
        assetId = made?.id ?? null;
        if (assetId) await db.submission.update({ where: { id: submissionId }, data: { assetId } });
      }
      if (!assetId) {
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
        // Noted at once, so a later try finds this asset instead of making a second one.
        await db.submission.update({ where: { id: submissionId }, data: { assetId } });
      }
      if (!(await hasDetails(db, assetId, parsed.type))) {
        await createAssetDetails(db, assetId, parsed.type, details);
      }
    }

    const saved = await db.attachment.findMany({
      where: { submissionId },
      select: { kind: true, checksumSha256: true },
    });
    // How many of each file an earlier try already saved. Counted, not a set:
    // one entry may carry the same image twice, as two kinds or two photos.
    const have = new Map<string, number>();
    for (const a of saved) {
      const k = `${a.kind}:${a.checksumSha256}`;
      have.set(k, (have.get(k) ?? 0) + 1);
    }
    const storage = getStorage();
    for (const f of checkedFiles) {
      const checksum = sha256(f.bytes);
      const already = have.get(`${f.kind}:${checksum}`) ?? 0;
      if (already > 0) {
        have.set(`${f.kind}:${checksum}`, already - 1);
        continue;
      }
      const key = `org/${user.organizationId}/assets/${assetId}/${randomUUID()}.${f.type.ext}`;
      await storage.put(key, f.bytes);
      try {
        await db.attachment.create({
          data: {
            assetId,
            submissionId,
            kind: f.kind,
            storageKey: key,
            fileName: cleanFileName(f.name, f.type.ext),
            mimeType: f.type.mime,
            sizeBytes: f.bytes.length,
            checksumSha256: checksum,
            uploadedById: user.userId,
          } as never,
        });
      } catch (err) {
        // Only the file with no record is removed; files already recorded stay.
        await storage.remove(key).catch(() => undefined);
        throw err;
      }
    }
    await db.submission.update({ where: { id: submissionId }, data: { completedAt: new Date() } });
    return { submissionId, assetId, repeated: false, review: !filesOnly };
  } catch (err) {
    // Nothing lasting was written: drop the claim so the entry can start again.
    if (!assetId) {
      await db.submission.delete({ where: { id: submissionId } }).catch(() => undefined);
    }
    if (isUniqueViolation(err, "code")) throw new InputError({ code: "duplicate" });
    throw err;
  }
}
