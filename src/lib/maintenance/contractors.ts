import { z } from "zod";
import { Prisma } from "@/generated/prisma/client";
import { deny } from "@/lib/authz/guard";
import { InputError } from "@/lib/authz/types";
import type { ScopedDb } from "@/lib/db/scoped";
import { money, optionalText, requiredText } from "@/lib/register/schemas";

/**
 * The company's contractors (after-pilot item 1), kept by the portfolio
 * manager: name, phone, a note, and per job type an agreed price and a
 * promised response time in hours. Never deleted; switched off instead.
 */

const isUniqueError = (err: unknown) =>
  err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002";

const checkbox = z.preprocess((v) => v === "on" || v === "true" || v === true, z.boolean());

export const contractorSchema = z.object({
  id: z.string().optional(),
  name: requiredText(120),
  phone: optionalText(30).refine((v) => v === null || /^[+\d\s-]{5,30}$/.test(v), {
    message: "err.phone",
  }),
  note: optionalText(300),
  active: checkbox,
});
export type ContractorInput = z.infer<typeof contractorSchema>;

export async function saveContractor(db: ScopedDb, organizationId: string, input: ContractorInput) {
  const data = { name: input.name, phone: input.phone, note: input.note, active: input.active };
  try {
    if (input.id) {
      const existing = await db.contractor.findFirst({
        where: { id: input.id },
        select: { id: true },
      });
      if (!existing) deny();
      await db.contractor.update({ where: { id: existing.id }, data });
      return existing.id;
    }
    const created = await db.contractor.create({
      data: { organizationId, ...data, active: true },
      select: { id: true },
    });
    return created.id;
  } catch (err) {
    if (isUniqueError(err)) throw new InputError({ name: "contractorTaken" });
    throw err;
  }
}

export const rateSchema = z.object({
  contractorId: z.string().min(1),
  jobTypeId: z.string().min(1, { message: "err.required" }),
  agreedPrice: money.refine((v) => v !== null, { message: "err.required" }),
  responseHours: z.coerce
    .number({ message: "err.number" })
    .int({ message: "err.number" })
    .min(1, { message: "err.number" })
    .max(720, { message: "err.number" }),
});
export type RateInput = z.infer<typeof rateSchema>;

/** Sets the agreed price and response time for one job type (adds or replaces it). */
export async function saveRate(db: ScopedDb, organizationId: string, input: RateInput) {
  const contractor = await db.contractor.findFirst({
    where: { id: input.contractorId },
    select: { id: true },
  });
  if (!contractor) deny();
  const jobType = await db.jobType.findFirst({
    where: { id: input.jobTypeId },
    select: { id: true },
  });
  if (!jobType) deny();
  const existing = await db.contractorRate.findFirst({
    where: { contractorId: contractor.id, jobTypeId: jobType.id },
    select: { id: true },
  });
  const data = { agreedPrice: input.agreedPrice!, responseHours: input.responseHours };
  if (existing) {
    await db.contractorRate.update({ where: { id: existing.id }, data });
    return existing.id;
  }
  const created = await db.contractorRate.create({
    data: { organizationId, contractorId: contractor.id, jobTypeId: jobType.id, ...data },
    select: { id: true },
  });
  return created.id;
}
