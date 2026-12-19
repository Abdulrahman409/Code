import { getTranslations } from "next-intl/server";
import { AccessDenied } from "@/components/access-denied";
import { QrSheets, SheetControls } from "@/components/maintenance/qr-sheet";
import { logPageDenied, pageAccess } from "@/lib/authz/guard";
import { companyBrand } from "@/lib/branding";
import { qrSvg, sheetSize, tenantLinkUrl } from "@/lib/maintenance/qr";

/**
 * The unit's sheet to print and stick in the unit (design gap D19): A5, or A4
 * with ?size=a4. Nothing about the tenant.
 */
export default async function UnitQrPage({
  params,
  searchParams,
}: PageProps<"/assets/[id]/units/[unitId]/qr">) {
  const { id, unitId } = await params;
  const { user, allowed, db } = await pageAccess("maintenance:work", "unitQr");
  if (!allowed) return <AccessDenied />;
  const unit = await db.unit.findFirst({
    where: { id: unitId, assetId: id },
    select: { id: true, code: true, maintenanceToken: true },
  });
  if (!unit) {
    await logPageDenied(user, "unitQr");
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
  const size = sheetSize((await searchParams).size);
  const url = await tenantLinkUrl(unit.maintenanceToken);
  const [svg, brand, asset] = await Promise.all([
    qrSvg(url, 0),
    companyBrand(db),
    db.asset.findFirst({
      where: { id },
      select: { type: true, name: true, district: true, city: true },
    }),
  ]);

  return (
    <section data-testid="page-unit-qr" className="flex flex-col items-center gap-6">
      <SheetControls
        backHref={`/assets/${id}/units/${unit.id}`}
        backLabel={t("back")}
        size={size}
        path={`/assets/${id}/units/${unit.id}/qr`}
      />
      <QrSheets
        brand={brand}
        asset={asset!}
        units={[{ id: unit.id, code: unit.code, url, svg }]}
        size={size}
      />
    </section>
  );
}
