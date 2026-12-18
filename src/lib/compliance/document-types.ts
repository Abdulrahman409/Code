import { z } from "zod";
import { Prisma } from "@/generated/prisma/client";
import { deny } from "@/lib/authz/guard";
import { InputError } from "@/lib/authz/types";
import type { ScopedDb } from "@/lib/db/scoped";
import { optionalText, requiredText } from "@/lib/register/schemas";
import { MAX_LEAD_DAYS } from "./rules";

/**
 * Document types (Balady licence, Civil Defense certificate...): a company
 * list kept by the portfolio manager and the admin. Never deleted; a type no
 * longer used is switched off. Its level (property or unit) is fixed once
 * created, so existing documents always match it.
 */

import { ASSET_TYPES, UNIT_TYPES, type DocumentTypeRow } from "./type-lists";

export { ASSET_TYPES, UNIT_TYPES, type DocumentTypeRow };

const SELECT = {
  id: true,
  name: true,
  level: true,
  expires: true,
  leadDays: true,
  defaultAuthority: true,
  requiredAssetTypes: true,
  requiredUnitTypes: true,
  active: true,
  sortOrder: true,
} as const;

export async function listDocumentTypes(
  db: ScopedDb,
  activeOnly = false,
): Promise<DocumentTypeRow[]> {
  return db.documentType.findMany({
    where: activeOnly ? { active: true } : {},
    select: SELECT,
    orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
  }) as Promise<DocumentTypeRow[]>;
}

const checked = (v: unknown) => v === "on" || v === "true" || v === true;

/**
 * Form fields: id?, name, level (new types only), expires, leadDays,
 * defaultAuthority, active, and one checkbox per required type named
 * `asset_<TYPE>` or `unit_<TYPE>`.
 */
export const documentTypeSchema = z.preprocess(
  (raw) => {
    const r = (raw ?? {}) as Record<string, unknown>;
    return {
      ...r,
      requiredAssetTypes: ASSET_TYPES.filter((t) => checked(r[`asset_${t}`])),
      requiredUnitTypes: UNIT_TYPES.filter((t) => checked(r[`unit_${t}`])),
    };
  },
  z.object({
    id: z.string().optional(),
    name: requiredText(80),
    level: z.enum(["PROPERTY", "UNIT"], { message: "err.required" }).optional(),
    expires: z.preprocess(checked, z.boolean()),
    leadDays: z.preprocess(
      (v) => (typeof v === "string" && v.trim() !== "" ? Number(v) : v),
      z
        .number({ message: "err.required" })
        .int({ message: "err.number" })
        .min(0, { message: "err.leadDays" })
        .max(MAX_LEAD_DAYS, { message: "err.leadDays" }),
    ),
    defaultAuthority: optionalText(120),
    active: z.preprocess(checked, z.boolean()),
    requiredAssetTypes: z.array(z.enum(ASSET_TYPES)),
    requiredUnitTypes: z.array(z.enum(UNIT_TYPES)),
  }),
);
export type DocumentTypeInput = z.infer<typeof documentTypeSchema>;

const isUniqueError = (err: unknown) =>
  err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002";

/** Adds a document type, or edits one (its level stays as created). */
export async function saveDocumentType(
  db: ScopedDb,
  organizationId: string,
  input: DocumentTypeInput,
) {
  const common = {
    name: input.name,
    expires: input.expires,
    leadDays: input.leadDays,
    defaultAuthority: input.defaultAuthority,
    active: input.active,
  };
  try {
    if (input.id) {
      const existing = await db.documentType.findFirst({
        where: { id: input.id },
        select: { id: true, level: true },
      });
      if (!existing) deny();
      await db.documentType.update({
        where: { id: existing.id },
        data: {
          ...common,
          requiredAssetTypes: existing.level === "PROPERTY" ? input.requiredAssetTypes : [],
          requiredUnitTypes: existing.level === "UNIT" ? input.requiredUnitTypes : [],
        },
      });
      return existing.id;
    }
    if (!input.level) throw new InputError({ level: "required" });
    const last = await db.documentType.findFirst({
      orderBy: { sortOrder: "desc" },
      select: { sortOrder: true },
    });
    const created = await db.documentType.create({
      data: {
        organizationId,
        ...common,
        active: true,
        level: input.level,
        requiredAssetTypes: input.level === "PROPERTY" ? input.requiredAssetTypes : [],
        requiredUnitTypes: input.level === "UNIT" ? input.requiredUnitTypes : [],
        sortOrder: (last?.sortOrder ?? 0) + 1,
      },
      select: { id: true },
    });
    return created.id;
  } catch (err) {
    if (isUniqueError(err)) throw new InputError({ name: "documentTypeTaken" });
    throw err;
  }
}
