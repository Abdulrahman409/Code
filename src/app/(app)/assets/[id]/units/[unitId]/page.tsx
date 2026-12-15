import Link from "next/link";
import { getLocale, getTranslations } from "next-intl/server";
import { AccessDenied } from "@/components/access-denied";
import { pageAccess } from "@/lib/authz/guard";
import { can } from "@/lib/authz/permissions";
import { todayInRiyadh } from "@/lib/leases/dates";
import { formatSar, isolateDate } from "@/lib/leases/format";
import { occupancyByUnit, unitLeases } from "@/lib/leases/queries";

/** A unit with its leases (FR-07), each with its arrears and expiry alert. */
export default async function UnitPage({ params }: PageProps<"/assets/[id]/units/[unitId]">) {
  const { id, unitId } = await params;
  const { user, allowed, db } = await pageAccess("asset:read", "unit");
  if (!allowed) return <AccessDenied />;
  const unit = await db.unit.findFirst({ where: { id: unitId, assetId: id } });
  if (!unit) return <AccessDenied />;
  const asset = await db.asset.findFirst({ where: { id }, select: { code: true } });

  const t = await getTranslations();
  const locale = await getLocale();
  const today = todayInRiyadh();
  const [leases, occupancy] = await Promise.all([
    unitLeases(db, unit.id, today),
    occupancyByUnit(db, [unit], today),
  ]);
  const occ = occupancy.get(unit.id)!;
  const canWrite = can(user.role, "lease:write");
  const sar = (h: number) => formatSar(h, locale);
  const card = "rounded border border-gray-200 bg-white p-4";

  return (
    <section data-testid="page-unit" className="flex flex-col gap-4">
      <div>
        <Link href={`/assets/${id}`} className="text-brand underline" dir="ltr">
          {asset?.code}
        </Link>
        <h1 className="text-2xl font-semibold">
          {t("leases.unitTitle")} <bdi dir="ltr">{unit.code}</bdi>
        </h1>
      </div>

      <dl className={`${card} grid grid-cols-[auto_1fr] gap-x-6 gap-y-2`}>
        <dt className="text-gray-600">{t("unitForm.type")}</dt>
        <dd>{t(`unitForm.types.${unit.type}`)}</dd>
        <dt className="text-gray-600">{t("unitForm.occupancy")}</dt>
        <dd data-testid="unit-occupancy">
          {t(`unitForm.occupancyValues.${occ.occupancy}`)}
          {occ.vacancyStartDate &&
            ` · ${t("leases.vacantSince", { date: isolateDate(occ.vacancyStartDate) })}`}
          <span className="ms-2 text-xs text-gray-600">
            {occ.fromLeases ? t("leases.fromLeases") : t("leases.enteredByHand")}
          </span>
        </dd>
      </dl>

      <div className={card} data-testid="leases-section">
        <div className="mb-2 flex items-center justify-between">
          <h2 className="font-semibold">{t("leases.title")}</h2>
          {canWrite && (
            <Link
              href={`/assets/${id}/units/${unit.id}/leases/new`}
              data-testid="add-lease"
              className="text-brand underline"
            >
              {t("leases.add")}
            </Link>
          )}
        </div>
        {leases.length === 0 ? (
          <p className="text-sm text-gray-600">{t("leases.none")}</p>
        ) : (
          <table className="w-full text-sm">
            <thead>
              <tr className="text-gray-600">
                <th className="p-1 text-start">{t("leases.tenantName")}</th>
                <th className="p-1 text-start">{t("leases.term")}</th>
                <th className="p-1 text-start">{t("leases.annualRent")}</th>
                <th className="p-1 text-start">{t("leases.paymentFrequency")}</th>
                <th className="p-1 text-start">{t("leases.arrears")}</th>
                <th className="p-1 text-start">{t("leases.alert")}</th>
              </tr>
            </thead>
            <tbody>
              {leases.map((l) => (
                <tr key={l.id} className="border-t" data-testid="lease-row">
                  <td className="p-1">
                    <Link
                      href={`/assets/${id}/units/${unit.id}/leases/${l.id}`}
                      className="text-brand underline"
                    >
                      {l.tenantName}
                    </Link>
                  </td>
                  <td className="p-1">
                    {isolateDate(l.startDate)} – {isolateDate(l.endDate)}
                  </td>
                  <td className="p-1">{sar(l.annualRent)}</td>
                  <td className="p-1">{t(`leases.frequencies.${l.paymentFrequency}`)}</td>
                  <td className="p-1" data-testid="lease-arrears">
                    {sar(l.ageing.total)}
                  </td>
                  <td className="p-1" data-testid="lease-alert">
                    {l.expiry ? t(`leases.expiry.${l.expiry}`) : "—"}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </section>
  );
}
