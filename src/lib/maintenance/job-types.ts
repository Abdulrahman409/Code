import { z } from "zod";
import { Prisma } from "@/generated/prisma/client";
import { deny } from "@/lib/authz/guard";
import { InputError } from "@/lib/authz/types";
import type { ScopedDb } from "@/lib/db/scoped";
import { requiredText } from "@/lib/register/schemas";

/**
 * Job types (plumbing, electrical...): a company list in settings, kept by
 * the portfolio manager and the admin. Never deleted; a type no longer used
 * is switched off, so old requests keep their type.
 */

export type JobTypeRow = { id: string; name: string; active: boolean; sortOrder: number };

export async function listJobTypes(db: ScopedDb, activeOnly = false): Promise<JobTypeRow[]> {
  return db.jobType.findMany({
    where: activeOnly ? { active: true } : {},
    select: { id: true, name: true, active: true, sortOrder: true },
    orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
  });
}

export const jobTypeSchema = z.object({
  id: z.string().optional(),
  name: requiredText(80),
  active: z.preprocess((v) => v === "on" || v === "true" || v === true, z.boolean()),
});
export type JobTypeInput = z.infer<typeof jobTypeSchema>;

const isUniqueError = (err: unknown) =>
  err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002";

/** Adds a job type, or renames and switches one on or off. */
export async function saveJobType(db: ScopedDb, organizationId: string, input: JobTypeInput) {
  try {
    if (input.id) {
      const existing = await db.jobType.findFirst({
        where: { id: input.id },
        select: { id: true },
      });
      if (!existing) deny();
      await db.jobType.update({
        where: { id: existing.id },
        data: { name: input.name, active: input.active },
      });
      return existing.id;
    }
    const last = await db.jobType.findFirst({
      orderBy: { sortOrder: "desc" },
      select: { sortOrder: true },
    });
    const created = await db.jobType.create({
      data: {
        organizationId,
        name: input.name,
        active: true,
        sortOrder: (last?.sortOrder ?? 0) + 1,
      },
      select: { id: true },
    });
    return created.id;
  } catch (err) {
    if (isUniqueError(err)) throw new InputError({ name: "jobTypeTaken" });
    throw err;
  }
}
