import { randomUUID } from "node:crypto";
import { z } from "zod";
import { deny } from "@/lib/authz/guard";
import { InputError, type UserContext } from "@/lib/authz/types";
import type { ScopedDb } from "@/lib/db/scoped";
import { todayInRiyadh, toDbDate } from "@/lib/leases/dates";
import { positiveMoney, requiredDate } from "@/lib/leases/schemas";
import { optionalText } from "@/lib/register/schemas";
import { getStorage, sha256 } from "@/lib/storage";
import { detectFileType, maxUploadBytes } from "@/lib/storage/file-type";

/**
 * Expenses per asset (after-pilot item 2, decided 17 December 2026): one
 * record per expense, recorded and corrected by the portfolio manager or
 * finance, never deleted. A receipt file is optional; a new receipt on a
 * correction is added beside the earlier one, which is kept.
 */

export const EXPENSE_TYPES = [
  "MAINTENANCE",
  "UTILITIES",
  "MANAGEMENT",
  "INSURANCE_GOVERNMENT",
] as const;
export type ExpenseTypeName = (typeof EXPENSE_TYPES)[number];

export const expenseSchema = z.object({
  type: z.enum(EXPENSE_TYPES, { message: "err.required" }),
  date: requiredDate,
  amount: positiveMoney,
  note: optionalText(500),
  /** A unit of the same asset, for a short-term unit's own costs (item 11); empty for the asset. */
  unitId: z.string().max(100).optional(),
});
export type ExpenseInput = z.infer<typeof expenseSchema>;

/** Reads the form's text fields; field errors use the "form.errors" keys. */
export function parseExpense(form: FormData): ExpenseInput {
  const raw = Object.fromEntries(
    ["type", "date", "amount", "note", "unitId"].map((k) => [k, String(form.get(k) ?? "")]),
  );
  const parsed = expenseSchema.safeParse(raw);
  if (!parsed.success) {
    const fields: Record<string, string> = {};
    for (const issue of parsed.error.issues) {
      const key = String(issue.path[0] ?? "_form");
      if (!fields[key]) {
        fields[key] = issue.message.startsWith("err.") ? issue.message.slice(4) : "invalid";
      }
    }
    throw new InputError(fields);
  }
  if (parsed.data.date > todayInRiyadh()) throw new InputError({ date: "expenseFuture" });
  return parsed.data;
}

/** The chosen unit, which must belong to the expense's asset; null for the asset as a whole. */
async function unitFor(db: ScopedDb, assetId: string, unitId: string | undefined) {
  if (!unitId) return null;
  const unit = await db.unit.findFirst({ where: { id: unitId, assetId }, select: { id: true } });
  if (!unit) throw new InputError({ unitId: "invalid" });
  return unit.id;
}

/** The optional receipt: checked from its content, stored, and linked to the expense. */
async function addReceipt(
  db: ScopedDb,
  user: UserContext,
  expense: { id: string; assetId: string },
  file: FormDataEntryValue | null,
) {
  if (!(file instanceof File) || file.size === 0) return;
  if (file.size > maxUploadBytes()) throw new InputError({ receipt: "receiptTooLarge" });
  const bytes = Buffer.from(await file.arrayBuffer());
  const type = detectFileType(bytes);
  if (!type) throw new InputError({ receipt: "receiptType" });
  const key = `org/${user.organizationId}/assets/${expense.assetId}/${randomUUID()}.${type.ext}`;
  const storage = getStorage();
  await storage.put(key, bytes);
  try {
    await db.attachment.create({
      data: {
        assetId: expense.assetId,
        expenseId: expense.id,
        kind: "RECEIPT",
        storageKey: key,
        fileName: `receipt.${type.ext}`,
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

/** Checks the receipt before anything is saved, so a bad file saves nothing. */
async function checkReceipt(file: FormDataEntryValue | null) {
  if (!(file instanceof File) || file.size === 0) return;
  if (file.size > maxUploadBytes()) throw new InputError({ receipt: "receiptTooLarge" });
  const head = new Uint8Array(await file.slice(0, 16).arrayBuffer());
  if (!detectFileType(head)) throw new InputError({ receipt: "receiptType" });
}

export async function createExpense(
  db: ScopedDb,
  user: UserContext,
  assetId: string,
  form: FormData,
) {
  const asset = await db.asset.findFirst({ where: { id: assetId }, select: { id: true } });
  if (!asset) deny();
  const input = parseExpense(form);
  const unitId = await unitFor(db, asset.id, input.unitId);
  await checkReceipt(form.get("receipt"));
  const expense = await db.expense.create({
    data: {
      organizationId: user.organizationId,
      assetId: asset.id,
      unitId,
      type: input.type,
      date: toDbDate(input.date),
      amount: input.amount!,
      note: input.note,
      createdById: user.userId,
    },
    select: { id: true, assetId: true },
  });
  await addReceipt(db, user, expense, form.get("receipt"));
  return expense;
}

export async function updateExpense(
  db: ScopedDb,
  user: UserContext,
  expenseId: string,
  form: FormData,
) {
  const existing = await db.expense.findFirst({
    where: { id: expenseId },
    select: { id: true, assetId: true },
  });
  if (!existing) deny();
  const input = parseExpense(form);
  const unitId = await unitFor(db, existing.assetId, input.unitId);
  await checkReceipt(form.get("receipt"));
  await db.expense.update({
    where: { id: existing.id },
    data: {
      unitId,
      type: input.type,
      date: toDbDate(input.date),
      amount: input.amount!,
      note: input.note,
    },
  });
  await addReceipt(db, user, existing, form.get("receipt"));
  return existing;
}
