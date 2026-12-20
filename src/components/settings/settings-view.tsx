import { getLocale, getTranslations } from "next-intl/server";
import { Money } from "@/components/money";
import { toHalalas } from "@/lib/leases/money";
import { Panel } from "@/components/ui";
import type { DocumentTypeRow } from "@/lib/compliance/type-lists";
import type { JobTypeRow } from "@/lib/maintenance/job-types";
import type { TileMapping } from "@/lib/maintenance/tile-settings";
import { TENANT_CATEGORIES } from "@/lib/maintenance/tiles";

/**
 * Read-only views of the settings, for users who may see a setting but not
 * change it (the owner, and the manager for the admin's settings).
 */

function Value({ testId, children }: { testId: string; children: React.ReactNode }) {
  return (
    <p className="text-lg font-semibold" data-testid={testId}>
      {children}
    </p>
  );
}

export async function BrandView({
  logoUrl,
  phone,
}: {
  logoUrl: string | null;
  phone: string | null;
}) {
  const t = await getTranslations();
  return (
    <div className="flex flex-col gap-4" data-testid="brand-view">
      {logoUrl ? (
        // eslint-disable-next-line @next/next/no-img-element -- served by our own protected route
        <img src={logoUrl} alt={t("branding.current")} className="h-16 w-auto self-start" />
      ) : (
        <p className="text-sm text-gray-600">{t("branding.none")}</p>
      )}
      <div>
        <p className="text-sm text-gray-600">{t("branding.phone")}</p>
        <p className="font-medium" data-testid="phone-view">
          {phone ? <bdi dir="ltr">{phone}</bdi> : t("settings.notSet")}
        </p>
      </div>
    </div>
  );
}

export async function CaseDaysView({ days }: { days: number | null }) {
  const t = await getTranslations("settings");
  return (
    <Panel title={t("caseDaysTitle")} lead={t("caseDaysHelp")} testId="case-days-view">
      {days === null ? (
        <p className="text-sm text-amber-800">{t("caseDaysMissing")}</p>
      ) : (
        <Value testId="case-days-value">{t("caseDaysValue", { days })}</Value>
      )}
    </Panel>
  );
}

export async function MaintenanceView({
  limit,
  jobTypes,
  tiles,
}: {
  limit: string | null;
  jobTypes: JobTypeRow[];
  tiles: TileMapping;
}) {
  const t = await getTranslations("maintenanceSetup");
  const locale = await getLocale();
  const tc = await getTranslations("tenantLink.categories");
  const nameOf = new Map(jobTypes.map((j) => [j.id, j.name]));
  return (
    <div className="flex flex-col gap-6" data-testid="maintenance-view">
      <div className="flex flex-col gap-1">
        <h3 className="font-semibold">{t("limitTitle")}</h3>
        <p className="text-sm text-gray-600">{t("limitHelp")}</p>
        {limit === null ? (
          <p className="text-sm text-amber-800">{t("limitMissing")}</p>
        ) : (
          <Value testId="approval-limit-value">
            <Money halalas={toHalalas(limit)} locale={locale} />
          </Value>
        )}
      </div>
      <div className="flex flex-col gap-1">
        <h3 className="font-semibold">{t("jobTypesTitle")}</h3>
        {jobTypes.length === 0 ? (
          <p className="text-sm text-amber-800">{t("jobTypesEmpty")}</p>
        ) : (
          <ul className="flex flex-wrap gap-2" data-testid="job-types-view">
            {jobTypes.map((j) => (
              <li key={j.id} className={`badge ${j.active ? "" : "opacity-60"}`}>
                {j.name}
                {!j.active && ` · ${t("notInUse")}`}
              </li>
            ))}
          </ul>
        )}
      </div>
      <div className="flex flex-col gap-1">
        <h3 className="font-semibold">{t("tilesTitle")}</h3>
        <dl className="grid gap-x-6 gap-y-1 text-sm sm:grid-cols-2">
          {TENANT_CATEGORIES.map((c) => (
            <div key={c} className="flex gap-2">
              <dt className="w-40 shrink-0 text-gray-700">{tc(c)}</dt>
              <dd className="font-medium">
                {(tiles[c] && nameOf.get(tiles[c])) || t("tileHidden")}
              </dd>
            </div>
          ))}
        </dl>
      </div>
    </div>
  );
}

export async function DocumentTypesView({ rows }: { rows: DocumentTypeRow[] }) {
  const t = await getTranslations("complianceSetup");
  const ta = await getTranslations("assets.types");
  const tu = await getTranslations("unitForm.types");
  if (rows.length === 0) return <p className="text-sm text-amber-800">{t("empty")}</p>;
  return (
    <ul className="flex flex-col" data-testid="doc-types-view">
      {rows.map((row) => {
        const required =
          row.level === "PROPERTY"
            ? row.requiredAssetTypes.map((v) => ta(v))
            : row.requiredUnitTypes.map((v) => tu(v));
        return (
          <li
            key={row.id}
            className="flex flex-wrap items-baseline justify-between gap-2 border-b border-line py-3 last:border-b-0"
          >
            <p className="font-medium">
              {row.name}
              {!row.active && <span className="ms-2 text-xs text-gray-600">{t("inactive")}</span>}
            </p>
            <p className="text-sm text-gray-600">
              {t(`levels.${row.level}`)} ·{" "}
              {row.expires ? t("alertDays", { days: row.leadDays }) : t("noExpiry")} ·{" "}
              {required.length ? t("requiredFor", { list: required.join("، ") }) : t("notRequired")}
            </p>
          </li>
        );
      })}
    </ul>
  );
}

export async function AiThresholdView({ percent }: { percent: number | null }) {
  const t = await getTranslations("settings");
  return (
    <Panel title={t("aiReading")} lead={t("thresholdHelp")} testId="threshold-view">
      {percent === null ? (
        <p className="text-sm text-amber-800">{t("thresholdMissing")}</p>
      ) : (
        <Value testId="threshold-value">{percent}%</Value>
      )}
    </Panel>
  );
}
