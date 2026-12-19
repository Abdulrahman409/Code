import { getTranslations } from "next-intl/server";
import { AccessDenied } from "@/components/access-denied";
import { QrSheets, SheetControls } from "@/components/maintenance/qr-sheet";
import { logPageDenied, pageAccess } from "@/lib/authz/guard";
import { companyBrand } from "@/lib/branding";
import { qrSvg, sheetSize, tenantLinkUrl } from "@/lib/maintenance/qr";

/**
 * Every unit's sheet for one property in a single print job, one page each
 * (design gap D19). Units without a tenant link are counted, not printed.
 */
export default async function AssetQrPage({ params, searchParams }: PageProps<"/assets/[id]/qr">) {
  const { id } = await params;
  const { user, allowed, db } = await pageAccess("maintenance:work", "assetQr");
  if (!allowed) return <AccessDenied />;
  const asset = await db.asset.findFirst({
    where: { id },
    select: { id: true, type: true, name: true, district: true, city: true },
  });
  if (!asset) {
    await logPageDenied(user, "assetQr");
    return <AccessDenied />;
  }
  const t = await getTranslations("qrSheet");
  const size = sheetSize((await searchParams).size);
  const [units, brand] = await Promise.all([
    db.unit.findMany({
      where: { assetId: id },
      orderBy: { code: "asc" },
      select: { id: true, code: true, maintenanceToken: true },
    }),
    companyBrand(db),
  ]);
  const linked = units.filter((u) => u.maintenanceToken);
  const sheets = await Promise.all(
    linked.map(async (u) => {
      const url = await tenantLinkUrl(u.maintenanceToken!);
      return { id: u.id, code: u.code, url, svg: await qrSvg(url, 0) };
    }),
  );
  const skipped = units.length - linked.length;

  return (
    <section data-testid="page-asset-qr" className="flex flex-col items-center gap-6">
      <SheetControls
        backHref={`/assets/${id}`}
        backLabel={t("backToProperty")}
        size={size}
        path={`/assets/${id}/qr`}
      />
      {skipped > 0 && (
        <p
          className="w-full text-sm text-amber-800 print:hidden"
          data-testid="sheets-skipped"
          data-count={skipped}
        >
          {t("skipped", { count: skipped })}
        </p>
      )}
      {sheets.length === 0 ? (
        <p className="card panel w-full text-sm text-gray-600" data-testid="sheets-none">
          {t("none")}
        </p>
      ) : (
        <QrSheets brand={brand} asset={asset} units={sheets} size={size} />
      )}
    </section>
  );
}
