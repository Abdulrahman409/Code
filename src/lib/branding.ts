import { z } from "zod";
import type { ScopedDb } from "@/lib/db/scoped";
import { PHONE_PATTERN } from "@/lib/maintenance/tenant-rules";

/** Logo size limit in bytes, from LOGO_MAX_KB (default 200). */
export function maxLogoBytes() {
  const kb = Number(process.env.LOGO_MAX_KB || 200);
  return (Number.isFinite(kb) && kb > 0 ? kb : 200) * 1024;
}

export type Brand = { name: string; logoUrl: string | null; maintenancePhone: string | null };

/**
 * The company's name and, when it has one, the logo address. The version in
 * the address changes with each upload, so browsers fetch a new logo at once.
 */
export async function companyBrand(db: ScopedDb): Promise<Brand> {
  const org = await db.organization.findFirst({
    select: { name: true, logoUpdatedAt: true, maintenancePhone: true },
  });
  return {
    name: org?.name ?? "",
    logoUrl: org?.logoUpdatedAt ? `/api/branding/logo?v=${org.logoUpdatedAt.getTime()}` : null,
    maintenancePhone: org?.maintenancePhone ?? null,
  };
}

/** The maintenance phone form: empty clears it, otherwise a phone number. */
export const maintenancePhoneSchema = z.object({
  phone: z
    .string()
    .trim()
    .max(30, { message: "err.phone" })
    .transform((v) => v || null)
    .refine((v) => v === null || PHONE_PATTERN.test(v), { message: "err.phone" }),
});

/** Saves the phone printed on unit QR sheets for the user's own company. */
export async function setMaintenancePhone(db: ScopedDb, phone: string | null) {
  const org = await db.organization.findFirst({ select: { id: true } });
  await db.organization.update({ where: { id: org!.id }, data: { maintenancePhone: phone } });
}
