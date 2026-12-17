import { randomUUID } from "node:crypto";
import { z } from "zod";
import { deny } from "@/lib/authz/guard";
import { InputError, type UserContext } from "@/lib/authz/types";
import type { ScopedDb } from "@/lib/db/scoped";
import { todayInRiyadh, toDbDate } from "@/lib/leases/dates";
import { requiredDate } from "@/lib/leases/schemas";
import { optionalText, requiredText } from "@/lib/register/schemas";
import { getStorage, sha256 } from "@/lib/storage";
import { detectFileType, maxUploadBytes } from "@/lib/storage/file-type";
import { leaseCaseState, type LeaseCaseState } from "./queries";

/**
 * Working an arrears case (after-pilot item 3, decided 17 December 2026).
 *
 * - The portfolio manager and agents open a case by hand and record contacts,
 *   each within their scope. Only the portfolio manager closes a case.
 * - A contact is a phone call, visit, message or formal notice, with its date,
 *   a short note and the next step with its due date. A formal notice must
 *   carry its file. Recording a contact can move the case to another step.
 * - An automatic case that has not been saved yet is saved the first time
 *   someone records a contact on it or closes it.
 * - Cases and contacts are never deleted.
 */

export const CONTACT_TYPES = ["CALL", "VISIT", "MESSAGE", "NOTICE"] as const;
export const WORK_STAGES = ["OPEN", "CONTACTED", "PROMISE", "NOTICE"] as const;
export const CLOSE_REASONS = ["PAID", "INSTALMENTS", "TENANT_LEFT", "LEGAL"] as const;

const optionalDate = z.preprocess(
  (v) => (typeof v === "string" && v.trim() === "" ? null : v),
  requiredDate.nullable().default(null),
);

export const contactSchema = z.object({
  type: z.enum(CONTACT_TYPES, { message: "err.required" }),
  date: requiredDate,
  note: requiredText(1000),
  nextStep: optionalText(300),
  nextStepDue: optionalDate,
  stage: z.enum(WORK_STAGES, { message: "err.required" }),
});
export type ContactInput = z.infer<typeof contactSchema>;

export const closeSchema = z.object({
  reason: z.enum(CLOSE_REASONS, { message: "err.required" }),
  note: optionalText(500),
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

function read(form: FormData, keys: string[]) {
  return Object.fromEntries(keys.map((k) => [k, String(form.get(k) ?? "")]));
}

export function parseContact(form: FormData, today: string): ContactInput {
  const parsed = contactSchema.safeParse(
    read(form, ["type", "date", "note", "nextStep", "nextStepDue", "stage"]),
  );
  if (!parsed.success) throw new InputError(fieldErrors(parsed.error.issues));
  const input = parsed.data;
  if (input.date > today) throw new InputError({ date: "contactFuture" });
  if (input.nextStepDue && !input.nextStep) throw new InputError({ nextStep: "required" });
  if (input.nextStepDue && input.nextStepDue < input.date) {
    throw new InputError({ nextStepDue: "nextStepBeforeContact" });
  }
  return input;
}

async function stateOrDeny(db: ScopedDb, leaseId: string, today: string) {
  const state = await leaseCaseState(db, leaseId, today);
  if (!state) deny();
  return state;
}

/** The lease's open case, saving the automatic one first when it is not saved yet. */
async function openCaseId(db: ScopedDb, user: UserContext, state: LeaseCaseState) {
  const current = state.current;
  if (!current) throw new InputError({ _form: "noOpenCase" });
  if (current.saved) return current.id;
  try {
    const created = await db.arrearsCase.create({
      data: {
        organizationId: user.organizationId,
        assetId: state.asset.id,
        leaseId: state.lease.id,
        openedAutomatically: true,
        openedOn: toDbDate(current.openedOn),
      },
      select: { id: true },
    });
    return created.id;
  } catch (err) {
    // Someone saved it at the same moment: one open case per lease (database rule).
    const again = await db.arrearsCase.findFirst({
      where: { leaseId: state.lease.id, closedAt: null },
      select: { id: true },
    });
    if (again) return again.id;
    throw err;
  }
}

/** Opens a case by hand: an approved lease with rent overdue and no open case. */
export async function openCaseByHand(db: ScopedDb, user: UserContext, leaseId: string) {
  const today = todayInRiyadh();
  const state = await stateOrDeny(db, leaseId, today);
  if (state.current) throw new InputError({ _form: "caseAlreadyOpen" });
  if (!state.mayOpen) throw new InputError({ _form: "nothingOverdue" });
  return db.arrearsCase.create({
    data: {
      organizationId: user.organizationId,
      assetId: state.asset.id,
      leaseId: state.lease.id,
      openedAutomatically: false,
      openedOn: toDbDate(today),
      openedById: user.userId,
    },
    select: { id: true },
  });
}

async function checkNotice(file: FormDataEntryValue | null, required: boolean) {
  if (!(file instanceof File) || file.size === 0) {
    if (required) throw new InputError({ notice: "noticeRequired" });
    return;
  }
  if (file.size > maxUploadBytes()) throw new InputError({ notice: "noticeTooLarge" });
  const head = new Uint8Array(await file.slice(0, 16).arrayBuffer());
  if (!detectFileType(head)) throw new InputError({ notice: "noticeType" });
}

async function addNotice(
  db: ScopedDb,
  user: UserContext,
  contact: { id: string; assetId: string },
  file: FormDataEntryValue | null,
) {
  if (!(file instanceof File) || file.size === 0) return;
  const bytes = Buffer.from(await file.arrayBuffer());
  const type = detectFileType(bytes);
  if (!type) throw new InputError({ notice: "noticeType" });
  const key = `org/${user.organizationId}/assets/${contact.assetId}/${randomUUID()}.${type.ext}`;
  const storage = getStorage();
  await storage.put(key, bytes);
  try {
    await db.attachment.create({
      data: {
        assetId: contact.assetId,
        caseContactId: contact.id,
        kind: "NOTICE",
        storageKey: key,
        fileName: `notice.${type.ext}`,
        mimeType: type.mime,
        sizeBytes: bytes.length,
        checksumSha256: sha256(bytes),
        uploadedById: user.userId,
      } as never,
    });
  } catch (err) {
    await storage.remove(key);
    throw err;
  }
}

/** Records a contact on the lease's open case and moves the case to the chosen step. */
export async function recordContact(
  db: ScopedDb,
  user: UserContext,
  leaseId: string,
  form: FormData,
) {
  const today = todayInRiyadh();
  const state = await stateOrDeny(db, leaseId, today);
  if (!state.current) throw new InputError({ _form: "noOpenCase" });
  const input = parseContact(form, today);
  await checkNotice(form.get("notice"), input.type === "NOTICE");
  const caseId = await openCaseId(db, user, state);
  const contact = await db.caseContact.create({
    data: {
      organizationId: user.organizationId,
      caseId,
      assetId: state.asset.id,
      type: input.type,
      date: toDbDate(input.date),
      note: input.note,
      nextStep: input.nextStep,
      nextStepDue: input.nextStepDue ? toDbDate(input.nextStepDue) : null,
      createdById: user.userId,
    },
    select: { id: true, assetId: true },
  });
  // The latest contact sets the case's step and its next step.
  await db.arrearsCase.update({
    where: { id: caseId },
    data: {
      stage: input.stage,
      nextStep: input.nextStep,
      nextStepDue: input.nextStepDue ? toDbDate(input.nextStepDue) : null,
    },
  });
  await addNotice(db, user, contact, form.get("notice"));
  return { caseId, contactId: contact.id };
}

/** Closes the lease's open case with a reason. Portfolio manager only (route permission). */
export async function closeCase(db: ScopedDb, user: UserContext, leaseId: string, form: FormData) {
  const today = todayInRiyadh();
  const state = await stateOrDeny(db, leaseId, today);
  if (!state.current) throw new InputError({ _form: "noOpenCase" });
  const parsed = closeSchema.safeParse(read(form, ["reason", "note"]));
  if (!parsed.success) throw new InputError(fieldErrors(parsed.error.issues));
  const caseId = await openCaseId(db, user, state);
  await db.arrearsCase.update({
    where: { id: caseId },
    data: {
      stage: "CLOSED",
      closedAt: new Date(),
      closedById: user.userId,
      closeReason: parsed.data.reason,
      closeNote: parsed.data.note,
      nextStep: null,
      nextStepDue: null,
    },
  });
  return { caseId };
}
