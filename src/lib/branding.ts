import type { ScopedDb } from "@/lib/db/scoped";

/** Logo size limit in bytes, from LOGO_MAX_KB (default 200). */
export function maxLogoBytes() {
  const kb = Number(process.env.LOGO_MAX_KB || 200);
  return (Number.isFinite(kb) && kb > 0 ? kb : 200) * 1024;
}

export type Brand = { name: string; logoUrl: string | null };

/**
 * The company's name and, when it has one, the logo address. The version in
 * the address changes with each upload, so browsers fetch a new logo at once.
 */
export async function companyBrand(db: ScopedDb): Promise<Brand> {
  const org = await db.organization.findFirst({ select: { name: true, logoUpdatedAt: true } });
  return {
    name: org?.name ?? "",
    logoUrl: org?.logoUpdatedAt ? `/api/branding/logo?v=${org.logoUpdatedAt.getTime()}` : null,
  };
}
