import { z } from "zod";
import { InputError } from "@/lib/authz/types";
import { companyBrand } from "@/lib/branding";
import { findTenantLink, getTenantLinkDb, type ScopedDb } from "@/lib/db/scoped";
import { requiredText } from "@/lib/register/schemas";
import { listJobTypes } from "./job-types";
import { checkFiles, files, storeFile } from "@/lib/storage/attach";
import { MAX_PHOTOS } from "./service";
import { newToken, overIpLimit, PHONE_PATTERN, UNIT_LIMIT_PER_DAY } from "./tenant-rules";

/**
 * The tenant's link (after-pilot item 1, step 3).
 *
 * Each unit can have one secret link, printed as a QR code. A tenant opens
 * it without an account and reports a problem: type, description, phone and
 * up to three photos. The report waits as "received" until staff accept it.
 *
 * - The token is 24 random bytes (32 characters). Replacing it makes the old
 *   link and printed code stop working at once.
 * - A wrong or replaced link shows a generic message, never property data.
 * - Limits stop a flood: 5 reports an hour from one address, and 10 a day
 *   on one unit.
 */

/** Creates or replaces a unit's link. The caller's scope must reach the unit. */
export async function setUnitLink(db: ScopedDb, unitId: string) {
  const unit = await db.unit.findFirst({ where: { id: unitId }, select: { id: true } });
  if (!unit) return null;
  const token = newToken();
  await db.unit.update({ where: { id: unit.id }, data: { maintenanceToken: token } });
  return token;
}

/** What the public page shows for a working link, or null. */
export async function publicLinkInfo(token: string) {
  const link = await findTenantLink(token);
  if (!link) return null;
  const db = getTenantLinkDb(link);
  const [brand, jobTypes] = await Promise.all([companyBrand(db), listJobTypes(db, true)]);
  return {
    unitCode: link.code,
    companyName: brand.name,
    jobTypes: jobTypes.map((j) => ({ id: j.id, name: j.name })),
  };
}

// ---------------------------------------------------------------------------
// The tenant's report
// ---------------------------------------------------------------------------

const tenantSchema = z.object({
  jobTypeId: z.string().min(1, { message: "err.required" }),
  description: requiredText(1000),
  phone: z
    .string()
    .trim()
    .min(1, { message: "err.required" })
    .regex(PHONE_PATTERN, { message: "err.phone" }),
});

function fieldErrors(issues: z.ZodIssue[]) {
  const fields: Record<string, string> = {};
  for (const issue of issues) {
    const key = String(issue.path[0] ?? "_form");
    if (!fields[key]) {
      fields[key] = issue.message.startsWith("err.") ? issue.message.slice(4) : "invalid";
    }
  }
  return fields;
}

/**
 * Saves a tenant's report. Returns null for a wrong link (the caller answers
 * "not found" and shows nothing). Throws InputError for bad input or limits.
 */
export async function submitTenantRequest(token: string, form: FormData, ip: string) {
  const link = await findTenantLink(token);
  if (!link) return null;

  // A hidden field people do not see; scripts that fill every field do.
  if (String(form.get("website") ?? "").trim()) {
    return { ok: true as const };
  }

  const raw = {
    jobTypeId: String(form.get("jobTypeId") ?? ""),
    description: String(form.get("description") ?? ""),
    phone: String(form.get("phone") ?? ""),
  };
  const parsed = tenantSchema.safeParse(raw);
  if (!parsed.success) throw new InputError(fieldErrors(parsed.error.issues));
  const input = parsed.data;

  const db = getTenantLinkDb(link);
  const jobType = await db.jobType.findFirst({
    where: { id: input.jobTypeId, active: true },
    select: { id: true },
  });
  if (!jobType) throw new InputError({ jobTypeId: "required" });

  const photos = files(form, "photos");
  if (photos.length > MAX_PHOTOS) throw new InputError({ photos: "tooManyPhotos" });
  await checkFiles(photos, "photos", true);

  if (overIpLimit(ip)) throw new InputError({ _form: "tooManyRequests" });
  const dayAgo = new Date(Date.now() - 24 * 60 * 60 * 1000);
  const today = await db.maintenanceRequest.count({
    where: { unitId: link.id, source: "TENANT", createdAt: { gte: dayAgo } },
  });
  if (today >= UNIT_LIMIT_PER_DAY) throw new InputError({ _form: "tooManyRequests" });

  const created = await db.maintenanceRequest.create({
    data: {
      organizationId: link.organizationId,
      assetId: link.assetId,
      unitId: link.id,
      jobTypeId: jobType.id,
      source: "TENANT",
      status: "RECEIVED",
      description: input.description,
      tenantPhone: input.phone.replace(/[\s-]/g, ""),
    },
    select: { id: true },
  });
  const uploader = { userId: "", organizationId: link.organizationId };
  for (const [i, photo] of photos.entries()) {
    await storeFile(
      db,
      uploader,
      { assetId: link.assetId, maintenanceRequestId: created.id },
      photo,
      "MAINTENANCE_PHOTO",
      `photo-${i + 1}`,
    );
  }
  return { ok: true as const };
}
