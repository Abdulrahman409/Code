import { randomUUID } from "node:crypto";
import { z } from "zod";
import { deny } from "@/lib/authz/guard";
import { InputError, type UserContext } from "@/lib/authz/types";
import type { ScopedDb } from "@/lib/db/scoped";
import { todayInRiyadh, toDbDate } from "@/lib/leases/dates";
import { money, requiredText } from "@/lib/register/schemas";
import { approvalLimit } from "@/lib/settings/service";
import { getStorage, sha256 } from "@/lib/storage";
import { detectFileType, maxUploadBytes } from "@/lib/storage/file-type";
import { mayMove, needsApproval, type MaintenanceStatusName } from "./rules";

/**
 * Working a maintenance request (after-pilot item 1, decided 17 December 2026).
 *
 * - Agents and the portfolio manager raise requests on properties in their
 *   scope, send the work order to a contractor, record the visit and finish
 *   it. Only the portfolio manager approves an order above the cost limit.
 * - When sent, the contractor's agreed price and response time for the job
 *   type are copied onto the order, so later price changes do not rewrite it.
 * - Finishing needs the final cost and the invoice. It adds a maintenance
 *   expense with the invoice as its receipt, so it counts in net income.
 * - Requests are never deleted; they are cancelled with a reason.
 */

export const MAX_PHOTOS = 3;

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

function parse<S extends z.ZodType>(schema: S, form: FormData, keys: string[]): z.infer<S> {
  const raw = Object.fromEntries(keys.map((k) => [k, String(form.get(k) ?? "")]));
  const parsed = schema.safeParse(raw);
  if (!parsed.success) throw new InputError(fieldErrors(parsed.error.issues));
  return parsed.data;
}

const requiredMoney = money.refine((v) => v !== null, { message: "err.required" });

// ---------------------------------------------------------------------------
// Files
// ---------------------------------------------------------------------------

export const files = (form: FormData, name: string) =>
  form.getAll(name).filter((f): f is File => f instanceof File && f.size > 0);

/** Checks files before anything is saved, so a bad file saves nothing. */
export async function checkFiles(list: File[], field: string, imagesOnly: boolean) {
  for (const file of list) {
    if (file.size > maxUploadBytes()) throw new InputError({ [field]: "fileTooLarge" });
    const head = new Uint8Array(await file.slice(0, 16).arrayBuffer());
    const type = detectFileType(head);
    if (!type || (imagesOnly && !type.image)) {
      throw new InputError({ [field]: imagesOnly ? "photoType" : "fileType" });
    }
  }
}

export async function storeFile(
  db: ScopedDb,
  // userId is empty for a tenant's link: the photo then has no uploader.
  user: Pick<UserContext, "userId" | "organizationId">,
  link: { assetId: string; maintenanceRequestId: string; expenseId?: string },
  file: File,
  kind: "MAINTENANCE_PHOTO" | "INVOICE",
  baseName: string,
) {
  const bytes = Buffer.from(await file.arrayBuffer());
  const type = detectFileType(bytes);
  if (!type) throw new InputError({ _form: "fileType" });
  const key = `org/${user.organizationId}/assets/${link.assetId}/${randomUUID()}.${type.ext}`;
  const storage = getStorage();
  await storage.put(key, bytes);
  try {
    await db.attachment.create({
      data: {
        ...link,
        kind,
        storageKey: key,
        fileName: `${baseName}.${type.ext}`,
        mimeType: type.mime,
        sizeBytes: bytes.length,
        checksumSha256: sha256(bytes),
        uploadedById: user.userId || null,
      } as never,
    });
  } catch (err) {
    await storage.remove(key);
    throw err;
  }
}

// ---------------------------------------------------------------------------
// Raising a request
// ---------------------------------------------------------------------------

export const requestSchema = z.object({
  assetId: z.string().min(1, { message: "err.required" }),
  unitId: z.string().default(""),
  jobTypeId: z.string().min(1, { message: "err.required" }),
  description: requiredText(1000),
});

/** A staff member raises a request; it starts accepted. */
export async function createRequest(db: ScopedDb, user: UserContext, form: FormData) {
  const input = parse(requestSchema, form, ["assetId", "unitId", "jobTypeId", "description"]);
  const asset = await db.asset.findFirst({ where: { id: input.assetId }, select: { id: true } });
  // A property outside the caller's scope (or another company's) is refused and logged.
  if (!asset) deny();
  let unitId: string | null = null;
  if (input.unitId) {
    const unit = await db.unit.findFirst({
      where: { id: input.unitId, assetId: asset.id },
      select: { id: true },
    });
    if (!unit) throw new InputError({ unitId: "invalid" });
    unitId = unit.id;
  }
  const jobType = await db.jobType.findFirst({
    where: { id: input.jobTypeId, active: true },
    select: { id: true },
  });
  if (!jobType) throw new InputError({ jobTypeId: "required" });
  const photos = files(form, "photos");
  if (photos.length > MAX_PHOTOS) throw new InputError({ photos: "tooManyPhotos" });
  await checkFiles(photos, "photos", true);

  const now = new Date();
  const created = await db.maintenanceRequest.create({
    data: {
      organizationId: user.organizationId,
      assetId: asset.id,
      unitId,
      jobTypeId: jobType.id,
      source: "STAFF",
      status: "ACCEPTED",
      description: input.description,
      createdById: user.userId,
      acceptedAt: now,
      acceptedById: user.userId,
    },
    select: { id: true, assetId: true },
  });
  for (const [i, photo] of photos.entries()) {
    await storeFile(
      db,
      user,
      { assetId: created.assetId, maintenanceRequestId: created.id },
      photo,
      "MAINTENANCE_PHOTO",
      `photo-${i + 1}`,
    );
  }
  return { id: created.id };
}

// ---------------------------------------------------------------------------
// Moving a request through its steps
// ---------------------------------------------------------------------------

async function loadRequest(db: ScopedDb, id: string) {
  const row = await db.maintenanceRequest.findFirst({
    where: { id },
    select: {
      id: true,
      assetId: true,
      jobTypeId: true,
      status: true,
      sentAt: true,
      estimatedCost: true,
    },
  });
  if (!row) deny();
  return { ...row, status: row.status as MaintenanceStatusName };
}

function mustMove(from: MaintenanceStatusName, to: MaintenanceStatusName) {
  if (!mayMove(from, to)) throw new InputError({ _form: "wrongStep" });
}

/** A tenant's request becomes a request staff work on. */
export async function acceptRequest(db: ScopedDb, user: UserContext, id: string) {
  const row = await loadRequest(db, id);
  mustMove(row.status, "ACCEPTED");
  await db.maintenanceRequest.update({
    where: { id: row.id },
    data: { status: "ACCEPTED", acceptedAt: new Date(), acceptedById: user.userId },
  });
  return { id: row.id, status: "ACCEPTED" };
}

export const orderSchema = z.object({
  contractorId: z.string().min(1, { message: "err.required" }),
  estimatedCost: requiredMoney,
});

/**
 * Chooses the contractor and the estimated cost. At or below the limit the
 * order goes to the contractor now; above it, it waits for the manager.
 */
export async function placeOrder(db: ScopedDb, id: string, form: FormData) {
  const row = await loadRequest(db, id);
  // Only from "accepted": an order waiting for approval cannot be placed again
  // with a lower estimate to skip the approval.
  if (row.status !== "ACCEPTED") throw new InputError({ _form: "wrongStep" });
  const input = parse(orderSchema, form, ["contractorId", "estimatedCost"]);
  const contractor = await db.contractor.findFirst({
    where: { id: input.contractorId, active: true },
    select: { id: true },
  });
  if (!contractor) throw new InputError({ contractorId: "required" });
  const rate = await db.contractorRate.findFirst({
    where: { contractorId: contractor.id, jobTypeId: row.jobTypeId },
    select: { agreedPrice: true, responseHours: true },
  });
  const wait = needsApproval(input.estimatedCost!, await approvalLimit(db));
  const next: MaintenanceStatusName = wait ? "WAITING_APPROVAL" : "SENT";
  await db.maintenanceRequest.update({
    where: { id: row.id },
    data: {
      status: next,
      contractorId: contractor.id,
      estimatedCost: input.estimatedCost!,
      agreedPrice: rate?.agreedPrice ?? null,
      responseHours: rate?.responseHours ?? null,
      sentAt: wait ? null : new Date(),
    },
  });
  return { id: row.id, status: next };
}

/** The portfolio manager approves an order above the limit; it goes to the contractor. */
export async function approveOrder(db: ScopedDb, user: UserContext, id: string) {
  const row = await loadRequest(db, id);
  if (row.status !== "WAITING_APPROVAL") throw new InputError({ _form: "wrongStep" });
  const now = new Date();
  await db.maintenanceRequest.update({
    where: { id: row.id },
    data: { status: "SENT", approvedAt: now, approvedById: user.userId, sentAt: now },
  });
  return { id: row.id, status: "SENT" };
}

/**
 * A date and time typed in Riyadh ("2026-12-17T09:30"), to an instant.
 * Riyadh is UTC+3 all year.
 */
export function riyadhDateTime(text: string): Date | null {
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(text)) return null;
  const date = new Date(`${text}:00+03:00`);
  return Number.isNaN(date.getTime()) ? null : date;
}

/** Records when the contractor visited. Not in the future, not before the order was sent. */
export async function recordVisit(db: ScopedDb, id: string, form: FormData, now = new Date()) {
  const row = await loadRequest(db, id);
  mustMove(row.status, "VISITED");
  const visitedAt = riyadhDateTime(String(form.get("visitedAt") ?? ""));
  if (!visitedAt) throw new InputError({ visitedAt: "required" });
  if (visitedAt.getTime() > now.getTime()) throw new InputError({ visitedAt: "visitFuture" });
  if (row.sentAt && visitedAt.getTime() < row.sentAt.getTime() - 60_000) {
    throw new InputError({ visitedAt: "visitBeforeSent" });
  }
  await db.maintenanceRequest.update({
    where: { id: row.id },
    data: { status: "VISITED", visitedAt },
  });
  return { id: row.id, status: "VISITED" };
}

export const doneSchema = z.object({ finalCost: requiredMoney });

/** Finishes the order: final cost and invoice, and a maintenance expense for the property. */
export async function finishOrder(db: ScopedDb, user: UserContext, id: string, form: FormData) {
  const row = await loadRequest(db, id);
  mustMove(row.status, "DONE");
  const input = parse(doneSchema, form, ["finalCost"]);
  const invoice = files(form, "invoice");
  if (invoice.length === 0) throw new InputError({ invoice: "invoiceRequired" });
  if (invoice.length > 1) throw new InputError({ invoice: "invalid" });
  await checkFiles(invoice, "invoice", false);

  const expense = await db.expense.create({
    data: {
      organizationId: user.organizationId,
      assetId: row.assetId,
      type: "MAINTENANCE",
      date: toDbDate(todayInRiyadh()),
      amount: input.finalCost!,
      note: null,
      createdById: user.userId,
    },
    select: { id: true },
  });
  await db.maintenanceRequest.update({
    where: { id: row.id },
    data: {
      status: "DONE",
      finalCost: input.finalCost!,
      doneAt: new Date(),
      expenseId: expense.id,
    },
  });
  await storeFile(
    db,
    user,
    { assetId: row.assetId, maintenanceRequestId: row.id, expenseId: expense.id },
    invoice[0],
    "INVOICE",
    "invoice",
  );
  return { id: row.id, status: "DONE", expenseId: expense.id };
}

export const cancelSchema = z.object({ reason: requiredText(500) });

export async function cancelRequest(db: ScopedDb, user: UserContext, id: string, form: FormData) {
  const row = await loadRequest(db, id);
  mustMove(row.status, "CANCELLED");
  const input = parse(cancelSchema, form, ["reason"]);
  await db.maintenanceRequest.update({
    where: { id: row.id },
    data: {
      status: "CANCELLED",
      cancelledAt: new Date(),
      cancelledById: user.userId,
      cancelReason: input.reason,
    },
  });
  return { id: row.id, status: "CANCELLED" };
}
