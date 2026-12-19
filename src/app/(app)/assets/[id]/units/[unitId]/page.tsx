import { PeekLink } from "@/components/peek/peek-link";
import Link from "next/link";
import { getLocale, getTranslations } from "next-intl/server";
import { AccessDenied } from "@/components/access-denied";
import { ComplianceSection } from "@/components/compliance/compliance-section";
import { ReplaceLinkForm } from "@/components/maintenance/tenant-link-panel";
import { pageAccess } from "@/lib/authz/guard";
import { can } from "@/lib/authz/permissions";
import { todayInRiyadh } from "@/lib/leases/dates";
import { formatSar, isolateDate } from "@/lib/leases/format";
import { occupancyByUnit, unitLeases } from "@/lib/leases/queries";
import { qrSvg, tenantLinkUrl } from "@/lib/maintenance/qr";
import { Money } from "@/components/money";
import { ShortTermForm } from "@/components/shortterm/short-term-form";
import { SHORT_TERM_TYPES, unitPeriods } from "@/lib/shortterm/service";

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
  // Short-term rental (item 11): apartment units and rest houses only.
  const showShortTerm =
    can(user.role, "shortterm:read") && (SHORT_TERM_TYPES as readonly string[]).includes(unit.type);
  const periods = showShortTerm ? await unitPeriods(db, unit.id) : [];
  const openPeriod = periods.find((p) => p.endDate === null) ?? null;
  const pastPeriods = periods.filter((p) => p.endDate !== null);
  const canWrite = can(user.role, "lease:write");
  const sar = (h: number) => <Money halalas={h} locale={locale} />;
  const card = "card panel";
  // The tenant's maintenance link: shown to those who work requests; only
  // the portfolio manager creates or replaces it.
  const showLink = can(user.role, "maintenance:work");
  const linkUrl =
    showLink && unit.maintenanceToken ? await tenantLinkUrl(unit.maintenanceToken) : null;
  const linkSvg = linkUrl ? await qrSvg(linkUrl) : null;

  return (
    <section data-testid="page-unit" className="flex flex-col gap-6">
      <div>
        <Link href={`/assets/${id}`} className="link" dir="ltr">
          {asset?.code}
        </Link>
        <h1 className="page-title">
          {t("leases.unitTitle")} <bdi dir="ltr">{unit.code}</bdi>
        </h1>
      </div>

      <dl className={`card p-5 grid grid-cols-[auto_1fr] gap-x-6 gap-y-2`}>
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

      {showShortTerm && (
        <div className={card} data-testid="short-term-section">
          <h2 className="font-semibold">{t("shortTerm.title")}</h2>
          <p
            className="mt-1 text-sm"
            data-testid="short-term-status"
            data-open={openPeriod ? "yes" : "no"}
          >
            {openPeriod
              ? t("shortTerm.since", { date: isolateDate(openPeriod.startDate) })
              : t("shortTerm.not")}
          </p>
          {pastPeriods.length > 0 && (
            <div className="mt-3">
              <h3 className="text-sm font-medium text-gray-700">{t("shortTerm.earlier")}</h3>
              <ul className="mt-1 text-sm text-gray-700">
                {pastPeriods.map((p) => (
                  <li key={p.startDate} data-testid="short-term-period">
                    {t("shortTerm.range", {
                      from: isolateDate(p.startDate),
                      to: isolateDate(p.endDate!),
                    })}
                  </li>
                ))}
              </ul>
            </div>
          )}
          {can(user.role, "shortterm:write") && (
            <div className="mt-4">
              <ShortTermForm unitId={unit.id} open={Boolean(openPeriod)} />
            </div>
          )}
        </div>
      )}

      <div className={card} data-testid="leases-section">
        <div className="mb-2 flex items-center justify-between">
          <h2 className="font-semibold">{t("leases.title")}</h2>
          {canWrite && !openPeriod && (
            <Link
              href={`/assets/${id}/units/${unit.id}/leases/new`}
              data-testid="add-lease"
              className="link"
            >
              {t("leases.add")}
            </Link>
          )}
        </div>
        {leases.length === 0 ? (
          <p className="text-sm text-gray-600">{t("leases.none")}</p>
        ) : (
          <table className="data-table">
            <thead>
              <tr>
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
                <tr key={l.id} data-testid="lease-row">
                  <td className="p-1">
                    <PeekLink
                      kind="lease"
                      id={l.id}
                      href={`/assets/${id}/units/${unit.id}/leases/${l.id}`}
                      className="link"
                    >
                      {l.tenantName}
                    </PeekLink>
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

      <ComplianceSection db={db} user={user} assetId={id} unitId={unit.id} today={today} />

      {showLink && (
        <div className={card} data-testid="tenant-link-panel">
          <h2 className="font-semibold">{t("tenantLinkPanel.title")}</h2>
          <p className="mt-1 text-sm text-gray-600">{t("tenantLinkPanel.intro")}</p>
          {linkUrl && linkSvg ? (
            <div className="mt-4 flex flex-wrap items-start gap-5">
              <div
                className="size-36 shrink-0 rounded-md border border-gray-200 bg-white p-1"
                data-testid="tenant-qr"
                role="img"
                aria-label={t("tenantLinkPanel.qrLabel")}
                dangerouslySetInnerHTML={{ __html: linkSvg }}
              />
              <div className="flex min-w-0 flex-col gap-3">
                <a
                  href={linkUrl}
                  target="_blank"
                  rel="noreferrer"
                  dir="ltr"
                  className="link break-all text-sm"
                  data-testid="tenant-link-url"
                >
                  {linkUrl}
                </a>
                <Link
                  href={`/assets/${id}/units/${unit.id}/qr`}
                  className="btn btn-secondary self-start"
                  data-testid="tenant-qr-sheet"
                >
                  {t("tenantLinkPanel.sheet")}
                </Link>
              </div>
            </div>
          ) : (
            <p className="mt-3 text-sm text-gray-600" data-testid="tenant-link-none">
              {t("tenantLinkPanel.none")}
            </p>
          )}
          {can(user.role, "maintenance:link") && (
            <div className="mt-4">
              <ReplaceLinkForm unitId={unit.id} hasLink={Boolean(linkUrl)} />
            </div>
          )}
        </div>
      )}
    </section>
  );
}
