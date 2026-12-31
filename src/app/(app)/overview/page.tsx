import { PeekLink } from "@/components/peek/peek-link";
import Link from "next/link";
import { getLocale, getTranslations } from "next-intl/server";
import { AccessDenied } from "@/components/access-denied";
import { TYPE_LOOK, TypeIcon, type AssetType } from "@/components/asset-type";
import { StatusBadge } from "@/components/classification/status-badge";
import { FlowFigure } from "@/components/flow-figure";
import { Icon } from "@/components/icons";
import { PortfolioMap, type MapPin } from "@/components/map/portfolio-map";
import { ByShareNote } from "@/components/shares/by-share-note";
import { shareLens, trendViewer } from "@/lib/shares/lens";
import { pageAccess } from "@/lib/authz/guard";
import { can } from "@/lib/authz/permissions";
import { portfolioOverview, type MonthCollection } from "@/lib/dashboard/overview";
import { todayInRiyadh } from "@/lib/leases/dates";
import { formatSar, longDates } from "@/lib/leases/format";
import { mapSources } from "@/lib/map/files";
import { frozenCollection } from "@/lib/snapshots/queries";
import { groupCounts, TYPE_GROUPS } from "@/lib/register/constants";
import { Money } from "@/components/money";

/**
 * The portfolio overview (showpiece, 16 December 2026): the owner page's
 * approved assets as a map of Riyadh, a twelve-month collection chart and one
 * card per asset. Same figures and same access as the owner page; it adds
 * where each asset is and its latest photo. Rules: src/lib/dashboard/overview.ts.
 */
export default async function OverviewPage() {
  const { allowed, db, user } = await pageAccess("dashboard:read", "overview");
  if (!allowed) return <AccessDenied />;
  const t = await getTranslations("overview");
  const tt = await getTranslations("dashboard.types");
  const td = await getTranslations("dashboard");
  const locale = await getLocale();
  const today = todayInRiyadh();
  const lens = await shareLens(user);
  const o = await portfolioOverview(db, today, lens);
  // Past months as frozen at their end (after-pilot item 10); this month to date.
  const frozen = await frozenCollection(
    db,
    o.months.slice(0, -1).map((m) => `${m.month}-01`),
    trendViewer(user, lens),
  );
  const months: MonthCollection[] = o.months.map((m) => {
    const f = frozen.get(`${m.month}-01`);
    return f ? { month: m.month, dueHalalas: f.due, collectedHalalas: f.collected } : m;
  });
  const groups = groupCounts(o.byType);
  const sar = (halalas: number) => <Money halalas={halalas} locale={locale} />;
  const dates = longDates(today, locale);
  const canEdit = can(user.role, "asset:write");
  const mapFiles = await mapSources();

  const located = o.assets.filter((a) => a.latitude !== null && a.longitude !== null);
  const unlocated = o.assets.filter((a) => a.latitude === null || a.longitude === null);
  const pins: MapPin[] = located.map((a) => ({
    assetId: a.assetId,
    code: a.code,
    href: `/assets/${a.assetId}`,
    color: TYPE_LOOK[a.type].hex,
    latitude: a.latitude!,
    longitude: a.longitude!,
    lines: [
      [tt(a.type), a.district].filter(Boolean).join(" · "),
      a.valueHalalas === null
        ? `${t("value")}: ${t("noValue")}`
        : `${t("value")}: ${formatSar(a.valueHalalas, locale)}`,
    ],
  }));
  const letShare = o.units === 0 ? null : Math.round((o.letUnits / o.units) * 100);
  const rate = o.year.ratePercent === null ? null : Math.round(o.year.ratePercent);

  return (
    <section data-testid="page-overview" className="flex flex-col gap-4">
      <ByShareNote lens={lens} />
      <div>
        <h1 className="page-title">{t("title")}</h1>
        <p className="text-sm text-gray-600">
          {t("subtitle")} · {dates.gregorian}
        </p>
      </div>

      <ul className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Kpi icon="building" label={t("properties")}>
          <FlowFigure value={o.assetCount} kind="int" locale={locale} testId="property-count" />
          <span className="mt-1 flex flex-wrap gap-x-3 text-xs font-normal text-gray-600">
            {TYPE_GROUPS.map((type) => (
              <span key={type} className="inline-flex items-center gap-1">
                <span className={`size-2 rounded-full ${TYPE_LOOK[type].solid}`} />
                {tt(type)} {groups[type]}
                {type === "BUILDING" && groups.restHouses > 0 && (
                  <span>({td("restHousesOf", { count: groups.restHouses })})</span>
                )}
              </span>
            ))}
          </span>
        </Kpi>
        <Kpi icon="tag" label={t("marketValue")}>
          <FlowFigure value={o.valueHalalas} kind="sar" locale={locale} testId="market-value" />
        </Kpi>
        <li className="card flex items-center gap-4 p-4">
          <Ring percent={letShare ?? 0} />
          <div>
            <p className="text-sm text-gray-600">{t("occupancy")}</p>
            <p className="text-2xl font-semibold tabular-nums" data-testid="occupancy">
              {letShare === null ? "—" : `${letShare}%`}
            </p>
            <p className="text-xs text-gray-600">
              {o.units === 0 ? t("noUnits") : t("letOf", { let: o.letUnits, total: o.units })}
            </p>
          </div>
        </li>
        <Kpi icon="receipt" label={t("collectedYear")}>
          <FlowFigure
            value={o.year.collectedHalalas}
            kind="sar"
            locale={locale}
            testId="collected-year"
          />
          <span className="mt-1 block text-xs font-normal text-gray-600">
            {rate === null ? t("nothingDue") : t("collectedRate", { rate })}
          </span>
        </Kpi>
      </ul>

      <div className="grid gap-4 lg:grid-cols-5">
        <div className="card flex flex-col p-4 lg:col-span-3">
          <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
            <h2 className="card-title">{t("map")}</h2>
            <TypeLegend label={t("legend")} name={(type) => tt(type)} />
          </div>
          <div className="h-80 lg:h-96">
            {mapFiles.length > 0 ? (
              <PortfolioMap
                files={mapFiles}
                pins={pins}
                locale={locale}
                label={t("mapLabel")}
                failedText={t("mapFailed")}
                openText={t("open")}
              />
            ) : (
              <p
                className="grid h-full place-items-center rounded-md bg-gray-50 p-6 text-center text-sm text-gray-600"
                data-testid="map-missing"
              >
                {t("mapMissing")}
              </p>
            )}
          </div>
          {unlocated.length > 0 && (
            <div className="mt-3 text-sm" data-testid="no-location">
              <p className="text-gray-600">{t("noLocation", { count: unlocated.length })}</p>
              <ul className="mt-1 flex flex-wrap gap-2">
                {unlocated.map((a) => (
                  <li key={a.assetId}>
                    <Link
                      href={canEdit ? `/assets/${a.assetId}/edit` : `/assets/${a.assetId}`}
                      className="badge"
                      title={canEdit ? t("addLocation") : undefined}
                    >
                      <span className="code">{a.code}</span>
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>

        <div className="card flex flex-col p-4 lg:col-span-2">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h2 className="card-title">{t("trend")}</h2>
              <p className="text-xs text-gray-600">{t("trendNote")}</p>
            </div>
            {can(user.role, "trends:read") && (
              <Link
                href="/trends"
                className="link text-xs whitespace-nowrap"
                data-testid="trend-link"
              >
                {t("trendLink")}
              </Link>
            )}
          </div>
          <CollectionChart
            months={months}
            locale={locale}
            labels={{ due: t("due"), collected: t("collected"), axis: t("axis") }}
            describe={(month, due, collected) =>
              t("monthLabel", {
                month,
                due: formatSar(due, locale),
                collected: formatSar(collected, locale),
              })
            }
          />
        </div>
      </div>

      <div>
        <h2 className="card-title mb-3">{t("cards")}</h2>
        {o.assets.length === 0 ? (
          <p className="card p-6 text-gray-600">{t("empty")}</p>
        ) : (
          <ul className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4" data-testid="property-cards">
            {o.assets.map((a) => (
              <li key={a.assetId} data-testid="property-card" data-code={a.code}>
                <PeekLink
                  kind="asset"
                  id={a.assetId}
                  href={`/assets/${a.assetId}`}
                  className="card group flex h-full flex-col overflow-hidden transition hover:-translate-y-0.5 hover:shadow-raised"
                >
                  <div className={`relative h-36 overflow-hidden ${TYPE_LOOK[a.type].soft}`}>
                    {a.photoId ? (
                      // Served by our own route with its access checks; next/image would cache it outside them.
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={`/api/attachments/${a.photoId}`}
                        alt=""
                        loading="lazy"
                        className="size-full object-cover transition duration-500 group-hover:scale-105"
                      />
                    ) : (
                      <div
                        className={`grid size-full place-items-center ${TYPE_LOOK[a.type].text}`}
                      >
                        <Icon name={TYPE_LOOK[a.type].icon} className="size-14 opacity-70" />
                      </div>
                    )}
                    <span className="absolute start-2 top-2">
                      <StatusBadge status={a.status} />
                    </span>
                  </div>
                  <div className="flex flex-1 flex-col gap-2 p-3">
                    <div className="flex items-center gap-2">
                      <TypeIcon type={a.type} size="sm" />
                      <div className="min-w-0">
                        <p className="truncate font-semibold" dir="ltr">
                          <span className="code">{a.code}</span>
                        </p>
                        <p className="truncate text-xs text-gray-600">
                          {[tt(a.type), a.district].filter(Boolean).join(" · ")}
                        </p>
                      </div>
                    </div>
                    <p className="text-lg font-semibold whitespace-nowrap tabular-nums">
                      {a.valueHalalas === null ? (
                        <span className="text-sm font-normal text-gray-500">
                          {t("value")}: {t("noValue")}
                        </span>
                      ) : (
                        sar(a.valueHalalas)
                      )}
                    </p>
                    <dl className="mt-auto grid grid-cols-2 gap-2 border-t border-gray-100 pt-2 text-xs">
                      <Fact label={t("atRisk")} alert={a.valueAtRiskHalalas > 0}>
                        {a.valueAtRiskHalalas > 0 ? sar(a.valueAtRiskHalalas) : t("none")}
                      </Fact>
                      <Fact label={t("units")}>
                        {a.unitCount === 0
                          ? "—"
                          : `${a.unitCount - a.vacantUnitCount}/${a.unitCount}`}
                      </Fact>
                    </dl>
                  </div>
                </PeekLink>
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}

function Kpi(props: {
  icon: "building" | "tag" | "receipt";
  label: string;
  children: React.ReactNode;
}) {
  return (
    <li className="card flex items-start gap-3 p-4">
      <span className="grid size-10 shrink-0 place-items-center rounded-full bg-brand-50 text-brand-700">
        <Icon name={props.icon} className="size-5" />
      </span>
      <div className="min-w-0">
        <p className="text-sm text-gray-600">{props.label}</p>
        <p className="text-xl font-semibold text-gray-900 tabular-nums xl:text-lg 2xl:text-xl">
          {props.children}
        </p>
      </div>
    </li>
  );
}

/** The share of units let, as a ring that fills on arrival. */
function Ring({ percent }: { percent: number }) {
  return (
    <svg viewBox="0 0 36 36" className="size-16 shrink-0 -rotate-90" aria-hidden>
      <circle cx="18" cy="18" r="15.9" fill="none" className="stroke-gray-100" strokeWidth="4" />
      <circle
        cx="18"
        cy="18"
        r="15.9"
        fill="none"
        className="ring stroke-brand-600"
        strokeWidth="4"
        strokeLinecap="round"
        pathLength={100}
        strokeDasharray="100"
        strokeDashoffset={100 - percent}
      />
    </svg>
  );
}

function TypeLegend(props: { label: string; name: (type: AssetType) => string }) {
  return (
    <ul aria-label={props.label} className="flex gap-3 text-xs text-gray-600">
      {TYPE_GROUPS.map((type) => (
        <li key={type} className="inline-flex items-center gap-1">
          <span className={`size-2.5 rounded-full ${TYPE_LOOK[type].solid}`} />
          {props.name(type)}
        </li>
      ))}
    </ul>
  );
}

function Fact(props: { label: string; alert?: boolean; children: React.ReactNode }) {
  return (
    <div className="min-w-0">
      <dt className="text-gray-500">{props.label}</dt>
      <dd
        className={`truncate font-medium tabular-nums ${props.alert ? "text-red-700" : "text-gray-900"}`}
      >
        {props.children}
      </dd>
    </div>
  );
}

/**
 * Due (grey) and collected (brand) per month, bars from zero. The months run
 * with the reading direction, so the latest month sits at the end of the line.
 */
function CollectionChart(props: {
  months: MonthCollection[];
  locale: string;
  labels: { due: string; collected: string; axis: string };
  describe: (month: string, due: number, collected: number) => string;
}) {
  const max = Math.max(...props.months.map((m) => m.dueHalalas), 0);
  const name = new Intl.DateTimeFormat(
    `${props.locale === "ar" ? "ar-SA" : "en-GB"}-u-ca-gregory-nu-latn`,
    { month: "short", timeZone: "UTC" },
  );
  const longName = new Intl.DateTimeFormat(
    `${props.locale === "ar" ? "ar-SA" : "en-GB"}-u-ca-gregory-nu-latn`,
    { month: "long", year: "numeric", timeZone: "UTC" },
  );
  const compact = new Intl.NumberFormat("en-US", { notation: "compact", maximumFractionDigits: 1 });
  const day = (month: string) => new Date(`${month}-15T12:00:00Z`);
  const height = (h: number) => (max === 0 ? 0 : (h / max) * 100);

  return (
    <div className="mt-3 flex flex-1 flex-col">
      <div className="flex items-center justify-between text-xs text-gray-600">
        <span>
          {props.labels.axis}
          {max > 0 && <> · {compact.format(max / 100)}</>}
        </span>
        <span className="flex gap-3">
          <span className="inline-flex items-center gap-1">
            <span className="size-2.5 rounded-sm bg-gray-300" />
            {props.labels.due}
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="size-2.5 rounded-sm bg-brand-600" />
            {props.labels.collected}
          </span>
        </span>
      </div>
      <ol
        className="mt-2 flex min-h-52 flex-1 items-end gap-1 border-b border-gray-300"
        data-testid="collection-chart"
      >
        {props.months.map((m, i) => (
          <li
            key={m.month}
            className="flex h-full flex-1 items-end justify-center gap-px"
            title={props.describe(longName.format(day(m.month)), m.dueHalalas, m.collectedHalalas)}
            data-month={m.month}
            data-due={m.dueHalalas}
            data-collected={m.collectedHalalas}
          >
            <span className="sr-only">
              {props.describe(longName.format(day(m.month)), m.dueHalalas, m.collectedHalalas)}
            </span>
            <span
              aria-hidden
              className="column w-1/2 max-w-3 rounded-t-sm bg-gray-300"
              style={{ height: `${height(m.dueHalalas)}%`, animationDelay: `${i * 30}ms` }}
            />
            <span
              aria-hidden
              className="column w-1/2 max-w-3 rounded-t-sm bg-brand-600"
              style={{
                height: `${height(m.collectedHalalas)}%`,
                animationDelay: `${i * 30 + 60}ms`,
              }}
            />
          </li>
        ))}
      </ol>
      <ol className="mt-1 flex gap-1 text-center text-[0.6rem] text-gray-500" aria-hidden>
        {props.months.map((m) => (
          <li key={m.month} className="flex-1 whitespace-nowrap">
            {name.format(day(m.month))}
          </li>
        ))}
      </ol>
    </div>
  );
}
