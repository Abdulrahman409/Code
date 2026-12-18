import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { AccessDenied } from "@/components/access-denied";
import { PrintButton } from "@/components/maintenance/tenant-link-panel";
import { logPageDenied, pageAccess } from "@/lib/authz/guard";
import { companyBrand } from "@/lib/branding";
import { qrSvg, tenantLinkUrl } from "@/lib/maintenance/qr";

/**
 * A one-page sheet to print and stick in the unit: the company name, the unit
 * code, a short instruction and the QR code. Nothing about the tenant.
 */
export default async function UnitQrPage({ params }: PageProps<"/assets/[id]/units/[unitId]/qr">) {
  const { id, unitId } = await params;
  const { user, allowed, db } = await pageAccess("maintenance:work", "unitQr");
  if (!allowed) return <AccessDenied />;
  const unit = await db.unit.findFirst({
    where: { id: unitId, assetId: id },
    select: { id: true, code: true, maintenanceToken: true },
  });
  if (!unit) {
    await logPageDenied(user, "page:unitQr");
    return <AccessDenied />;
  }
  const t = await getTranslations("tenantLinkPanel");
  if (!unit.maintenanceToken) {
    return (
      <section data-testid="page-unit-qr" className="card panel">
        <p className="text-sm text-gray-600" data-testid="tenant-link-none">
          {t("none")}
        </p>
      </section>
    );
  }
  const url = await tenantLinkUrl(unit.maintenanceToken);
  const [svg, brand] = await Promise.all([qrSvg(url), companyBrand(db)]);

  return (
    <section data-testid="page-unit-qr" className="flex flex-col items-center gap-6">
      <div className="flex w-full max-w-md items-center justify-between print:hidden">
        <Link href={`/assets/${id}/units/${unit.id}`} className="link">
          {t("back")}
        </Link>
        <PrintButton />
      </div>
      <div className="card flex w-full max-w-md flex-col items-center gap-4 p-8 text-center">
        <p className="text-lg font-semibold text-gray-900">{brand.name}</p>
        <h1 className="text-2xl font-semibold text-gray-900">{t("sheetTitle")}</h1>
        <p className="text-gray-700">{t("sheetBody")}</p>
        <div
          className="size-64 bg-white"
          role="img"
          aria-label={t("qrLabel")}
          data-testid="sheet-qr"
          dangerouslySetInnerHTML={{ __html: svg }}
        />
        <p className="text-sm text-gray-600">
          {t("unit")} <bdi dir="ltr">{unit.code}</bdi>
        </p>
      </div>
    </section>
  );
}
