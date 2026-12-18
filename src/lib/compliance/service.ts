import { z } from "zod";
import { deny } from "@/lib/authz/guard";
import { InputError, type UserContext } from "@/lib/authz/types";
import type { ScopedDb } from "@/lib/db/scoped";
import { todayInRiyadh, toDbDate, type DateText } from "@/lib/leases/dates";
import { requiredDate } from "@/lib/leases/schemas";
import { optionalText } from "@/lib/register/schemas";
import { checkFiles, files, storeFile } from "@/lib/storage/attach";

/**
 * Recording compliance documents (after-pilot item 5, decided 18 December 2026).
 *
 * - Agents (on their assigned properties) and the portfolio manager record a
 *   document with its file. A unit-level type needs one of the property's units.
 * - One current record per type and property or unit: a second one is a
 *   renewal. Renewing adds a new record and marks the old one replaced.
 * - "Renewal applied for" adds a date and note to the current record; it
 *   stays due or expired until the new record arrives.
 * - The expiry date is required when the type expires; document number and
 *   issue date are optional. The file (PDF or photo) is required.
 */

const optionalDate = z.preprocess(
  (v) => (typeof v === "string" && v.trim() === "" ? null : v),
  requiredDate.nullable().default(null),
);

const fieldsSchema = z.object({
  number: optionalText(60),
  authority: optionalText(120),
  issueDate: optionalDate,
  expiryDate: optionalDate,
  note: optionalText(500),
});

function fieldErrors(issues: z.ZodIssue[]) {
  const out: Record<string, string> = {};
  for (const issue of issues) {
    const key = String(issue.path[0] ?? "_form");
    if (!out[key]) out[key] = issue.message.startsWith("err.") ? issue.message.slice(4) : "invalid";
  }
  return out;
}

function parseFields(form: FormData) {
  const keys = ["number", "authority", "issueDate", "expiryDate", "note"];
  const raw = Object.fromEntries(keys.map((k) => [k, String(form.get(k) ?? "")]));
  const parsed = fieldsSchema.safeParse(raw);
  if (!parsed.success) throw new InputError(fieldErrors(parsed.error.issues));
  return parsed.data;
}

/** Checks the dates against the type, and the file, before anything is saved. */
async function checkDocument(
  type: { expires: boolean },
  input: { issueDate: DateText | null; expiryDate: DateText | null },
  form: FormData,
) {
  // Report the date and the file problems together, so one try fixes both.
  const errors: Record<string, string> = {};
  if (type.expires && !input.expiryDate) errors.expiryDate = "required";
  else if (input.issueDate && input.expiryDate && input.expiryDate < input.issueDate) {
    errors.expiryDate = "expiryBeforeIssue";
  }
  const list = files(form, "file");
  if (list.length === 0) errors.file = "fileRequired";
  else if (list.length > 1) errors.file = "oneFile";
  if (Object.keys(errors).length) throw new InputError(errors);
  await checkFiles(list, "file", false);
  return list[0];
}

async function saveRecord(
  db: ScopedDb,
  user: UserContext,
  target: { assetId: string; unitId: string | null; documentTypeId: string; expires: boolean },
  input: ReturnType<typeof parseFields>,
  file: File,
) {
  const created = await db.complianceDocument.create({
    data: {
      organizationId: user.organizationId,
      assetId: target.assetId,
      unitId: target.unitId,
      documentTypeId: target.documentTypeId,
      number: input.number,
      authority: input.authority,
      issueDate: input.issueDate ? toDbDate(input.issueDate) : null,
      expiryDate: target.expires && input.expiryDate ? toDbDate(input.expiryDate) : null,
      note: input.note,
      createdById: user.userId,
    },
    select: { id: true },
  });
  await storeFile(
    db,
    user,
    { assetId: target.assetId, complianceDocumentId: created.id },
    file,
    "COMPLIANCE",
    "document",
  );
  return created;
}

/** Records a document on a property (or one of its units). */
export async function addDocument(
  db: ScopedDb,
  user: UserContext,
  assetId: string,
  form: FormData,
) {
  const asset = await db.asset.findFirst({ where: { id: assetId }, select: { id: true } });
  // A property outside the caller's scope (or another company's) is refused and logged.
  if (!asset) deny();
  const typeId = String(form.get("documentTypeId") ?? "");
  const type = typeId
    ? await db.documentType.findFirst({
        where: { id: typeId, active: true },
        select: { id: true, level: true, expires: true },
      })
    : null;
  if (!type) throw new InputError({ documentTypeId: "required" });

  let unitId: string | null = null;
  if (type.level === "UNIT") {
    const wanted = String(form.get("unitId") ?? "");
    const unit = wanted
      ? await db.unit.findFirst({ where: { id: wanted, assetId: asset.id }, select: { id: true } })
      : null;
    if (!unit) throw new InputError({ unitId: "required" });
    unitId = unit.id;
  }
  const input = parseFields(form);
  const file = await checkDocument(type, input, form);

  const current = await db.complianceDocument.findFirst({
    where: { assetId: asset.id, unitId, documentTypeId: type.id, replacedById: null },
    select: { id: true },
  });
  if (current) throw new InputError({ documentTypeId: "alreadyHeld" });

  return saveRecord(
    db,
    user,
    { assetId: asset.id, unitId, documentTypeId: type.id, expires: type.expires },
    input,
    file,
  );
}

async function loadCurrent(db: ScopedDb, id: string) {
  const doc = await db.complianceDocument.findFirst({
    where: { id },
    select: {
      id: true,
      assetId: true,
      unitId: true,
      documentTypeId: true,
      replacedById: true,
      documentType: { select: { expires: true } },
    },
  });
  if (!doc) deny();
  if (doc.replacedById) throw new InputError({ _form: "alreadyRenewed" });
  return doc;
}

/** Renews a current document: a new record with its file; the old one is kept as history. */
export async function renewDocument(db: ScopedDb, user: UserContext, id: string, form: FormData) {
  const old = await loadCurrent(db, id);
  const input = parseFields(form);
  const file = await checkDocument(old.documentType, input, form);
  const created = await saveRecord(
    db,
    user,
    {
      assetId: old.assetId,
      unitId: old.unitId,
      documentTypeId: old.documentTypeId,
      expires: old.documentType.expires,
    },
    input,
    file,
  );
  await db.complianceDocument.update({
    where: { id: old.id },
    data: { replacedById: created.id, replacedAt: new Date() },
  });
  return created;
}

const appliedSchema = z.object({
  appliedAt: requiredDate,
  renewalNote: optionalText(500),
});

/** Marks "renewal applied for" on a current document, with the date and a note. */
export async function markRenewalApplied(
  db: ScopedDb,
  _user: UserContext,
  id: string,
  form: FormData,
) {
  const doc = await loadCurrent(db, id);
  const parsed = appliedSchema.safeParse({
    appliedAt: String(form.get("appliedAt") ?? ""),
    renewalNote: String(form.get("renewalNote") ?? ""),
  });
  if (!parsed.success) throw new InputError(fieldErrors(parsed.error.issues));
  if (parsed.data.appliedAt > todayInRiyadh()) throw new InputError({ appliedAt: "dateFuture" });
  await db.complianceDocument.update({
    where: { id: doc.id },
    data: {
      renewalAppliedAt: toDbDate(parsed.data.appliedAt),
      renewalNote: parsed.data.renewalNote,
    },
  });
  return { id: doc.id };
}
