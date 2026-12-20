import { getLocale, getTranslations } from "next-intl/server";
import { cityName } from "@/lib/cities/list";
import { AccessDenied } from "@/components/access-denied";
import Link from "next/link";
import { FeeForm } from "@/components/settings/fee-form";
import { DeclineForm } from "@/components/settings/decline-form";
import { ScenarioSettingForm } from "@/components/settings/scenario-setting-form";
import {
  scenarioSettingHistory,
  scenarioSettingStanding,
  scenarioSettingsInForce,
} from "@/lib/scenarios/settings";
import {
  declineThresholdHistory,
  thresholdStanding,
  thresholdsInForce,
} from "@/lib/compare/thresholds";
import { LogoForm } from "@/components/settings/logo-form";
import { MaintenancePhoneForm } from "@/components/settings/maintenance-phone-form";
import { companyBrand, maxLogoBytes } from "@/lib/branding";
import { LoadStartingRules, RuleForm } from "@/components/settings/rule-form";
import { CaseDaysForm } from "@/components/settings/case-days-form";
import {
  ApprovalLimitForm,
  JobTypesForm,
  TenantTilesForm,
} from "@/components/settings/maintenance-setup";
import { listJobTypes } from "@/lib/maintenance/job-types";
import { tileMapping } from "@/lib/maintenance/tile-settings";
import { DocumentTypesForm } from "@/components/compliance/document-types-form";
import { listDocumentTypes } from "@/lib/compliance/document-types";
import { ThresholdForm } from "@/components/settings/threshold-form";
import { Badge, PageHeader, Panel } from "@/components/ui";
import { pageAccess } from "@/lib/authz/guard";
import { can } from "@/lib/authz/permissions";
import {
  AiThresholdView,
  BrandView,
  CaseDaysView,
  DocumentTypesView,
  MaintenanceView,
} from "@/components/settings/settings-view";
import { feeParameterHistory, inForce, standing } from "@/lib/fees/parameters";
import { todayInRiyadh } from "@/lib/leases/dates";
import { isolateDate } from "@/lib/leases/format";
import { aiThreshold, approvalLimit, caseDays } from "@/lib/settings/service";
import { ruleList, type RuleRow } from "@/lib/classification/service";

const TONE = { inForce: "success", upcoming: "info", replaced: "neutral" } as const;

export default async function SettingsPage({ searchParams }: PageProps<"/settings">) {
  const { user, allowed, db } = await pageAccess("settings:read", "settings");
  if (!allowed) return <AccessDenied />;
  // Who may change what (decided 20 December 2026): the admin everything, the
  // manager the working rules, the owner nothing. The actions check again.
  const may = {
    admin: can(user.role, "settings:manage"),
    rules: can(user.role, "settings:rules"),
    caseDays: can(user.role, "case:threshold"),
    maintenance: can(user.role, "maintenance:setup"),
    documents: can(user.role, "compliance:setup"),
    seeAi: can(user.role, "settings:aiRead"),
  };
  const t = await getTranslations();
  const locale = await getLocale();
  const today = todayInRiyadh();
  const [
    threshold,
    history,
    allRules,
    brand,
    daysLate,
    limit,
    jobTypes,
    docTypes,
    tiles,
    declines,
    scenarioRows,
  ] = await Promise.all([
    may.seeAi ? aiThreshold(db) : null,
    feeParameterHistory(db),
    ruleList(db),
    companyBrand(db),
    caseDays(db),
    approvalLimit(db),
    listJobTypes(db),
    listDocumentTypes(db),
    tileMapping(db),
    declineThresholdHistory(db),
    scenarioSettingHistory(db),
  ]);
  // An owner sees the company-wide rules and their own, not another owner's.
  const rules =
    user.role === "OWNER"
      ? allRules.filter((r) => r.ownerId === null || r.ownerId === user.ownerId)
      : allRules;
  const ruleParam = (await searchParams).rule;
  const editing = may.rules ? rules.find((r) => r.id === ruleParam) : undefined;
  const conditionText = (r: RuleRow) => {
    if (!r.condition) return t("rules.unreadable");
    const c = r.condition;
    if (c.check === "ARREARS_OLDER_THAN")
      return t("rules.conditionText.ARREARS_OLDER_THAN", { days: c.days });
    if (c.check === "ASSET_TYPE")
      return t("rules.conditionText.ASSET_TYPE", { type: t(`assets.types.${c.type}`) });
    return t(`rules.conditionText.${c.check}`);
  };
  const nextPriority = (rules.at(-1)?.priority ?? 0) + 10;
  const current = inForce(history, today);
  const standingOf = standing(history, today);
  // Stored with four decimals; shown without trailing zeros (7.5000 reads 7.5).
  const shown = (key: string, value: string) => `${Number(value)} ${t(`fees.units.${key}`)}`;
  const scenarioNow = scenarioSettingsInForce(scenarioRows, today);
  const scenarioStanding = scenarioSettingStanding(scenarioRows, today);
  const scenarioShown = (key: string, value: string) =>
    `${Number(value)} ${t(`scenarioSettings.units.${key}`)}`;
  const declineNow = thresholdsInForce(declines, today);
  const declineStanding = thresholdStanding(declines, today);
  const declineShown = (key: string, value: string) =>
    `${Number(value).toLocaleString("en-US")} ${t(`decline.units.${key}`)}`;
  const label = (key: string, category: number | null) =>
    category === null
      ? t(`fees.keys.${key}`)
      : `${t(`fees.keys.${key}`)} · ${t("fees.categoryShort", { category })}`;

  return (
    <section data-testid="page-settings" className="flex flex-col gap-6">
      <PageHeader
        title={t("settings.title")}
        lead={
          may.admin ? undefined : (
            <span data-testid="settings-lead">
              {t(may.rules ? "settings.managerLead" : "settings.ownerLead")}
            </span>
          )
        }
        actions={
          may.admin ? (
            <Link href="/settings/setup" className="btn" data-testid="settings-setup-link">
              {t("nav.setup")}
            </Link>
          ) : undefined
        }
      />

      <div id="logo" />
      <Panel title={t("branding.title")} lead={t("branding.lead", { name: brand.name })}>
        {may.admin ? (
          <>
            <LogoForm logoUrl={brand.logoUrl} maxKb={maxLogoBytes() / 1024} />
            <MaintenancePhoneForm phone={brand.maintenancePhone} />
          </>
        ) : (
          <BrandView logoUrl={brand.logoUrl} phone={brand.maintenancePhone} />
        )}
      </Panel>

      <div id="fees" />
      <Panel title={t("fees.title")} lead={t("fees.lead", { date: isolateDate(today) })} flush>
        {current.length === 0 ? (
          <p data-testid="fees-missing" className="p-5 text-sm text-amber-800">
            {t("fees.missing")}
          </p>
        ) : (
          <table className="data-table" data-testid="fees-in-force">
            <thead>
              <tr>
                <th>{t("fees.city")}</th>
                <th>{t("fees.parameter")}</th>
                <th>{t("fees.value")}</th>
                <th>{t("fees.effectiveFrom")}</th>
              </tr>
            </thead>
            <tbody>
              {current.map((r) => (
                <tr
                  key={r.id}
                  data-testid="fee-current"
                  data-key={r.key}
                  data-category={r.priorityCategory ?? ""}
                  data-city={r.city}
                >
                  <td>{cityName(r.city, locale)}</td>
                  <td>{label(r.key, r.priorityCategory)}</td>
                  <td data-testid="fee-value">
                    {shown(r.key, r.value)}
                    {r.isEstimate && (
                      <span className="ms-2">
                        <Badge tone="warning">{t("fees.estimate")}</Badge>
                      </span>
                    )}
                  </td>
                  <td dir="ltr">{r.effectiveFrom}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Panel>

      {may.admin && (
        <Panel title={t("fees.addTitle")} lead={t("fees.addLead")}>
          <FeeForm today={today} />
        </Panel>
      )}

      {history.length > 0 && (
        <Panel title={t("fees.historyTitle")} flush>
          <table className="data-table" data-testid="fees-history">
            <thead>
              <tr>
                <th>{t("fees.city")}</th>
                <th>{t("fees.parameter")}</th>
                <th>{t("fees.value")}</th>
                <th>{t("fees.effectiveFrom")}</th>
                <th>{t("fees.standing")}</th>
                <th>{t("fees.note")}</th>
              </tr>
            </thead>
            <tbody>
              {history.map((r) => {
                const st = standingOf(r);
                return (
                  <tr key={r.id} data-testid="fee-history-row" data-standing={st}>
                    <td>{cityName(r.city, locale)}</td>
                    <td>{label(r.key, r.priorityCategory)}</td>
                    <td>{shown(r.key, r.value)}</td>
                    <td dir="ltr">{r.effectiveFrom}</td>
                    <td>
                      <Badge tone={TONE[st]}>{t(`fees.standings.${st}`)}</Badge>
                    </td>
                    <td dir="auto" className="text-gray-600">
                      {r.note ?? "—"}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </Panel>
      )}

      <div id="decline" />
      <Panel
        title={t("decline.title")}
        lead={t("decline.lead", { date: isolateDate(today) })}
        testId="decline-thresholds"
        flush
      >
        {declineNow.length === 0 ? (
          <p data-testid="decline-missing" className="p-5 text-sm text-amber-800">
            {t("decline.missing")}
          </p>
        ) : (
          <table className="data-table" data-testid="decline-in-force">
            <thead>
              <tr>
                <th>{t("decline.threshold")}</th>
                <th>{t("decline.value")}</th>
                <th>{t("decline.effectiveFrom")}</th>
              </tr>
            </thead>
            <tbody>
              {declineNow.map((r) => (
                <tr key={r.id} data-testid="decline-current" data-key={r.key}>
                  <td>{t(`decline.keys.${r.key}`)}</td>
                  <td data-testid="decline-value">{declineShown(r.key, r.value)}</td>
                  <td dir="ltr">{r.effectiveFrom}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Panel>

      {may.rules && (
        <Panel title={t("decline.addTitle")} lead={t("decline.addLead")}>
          <DeclineForm today={today} />
        </Panel>
      )}

      {declines.length > 0 && (
        <Panel title={t("decline.historyTitle")} flush>
          <table className="data-table" data-testid="decline-history">
            <thead>
              <tr>
                <th>{t("decline.threshold")}</th>
                <th>{t("decline.value")}</th>
                <th>{t("decline.effectiveFrom")}</th>
                <th>{t("decline.standing")}</th>
                <th>{t("decline.note")}</th>
              </tr>
            </thead>
            <tbody>
              {declines.map((r) => {
                const st = declineStanding(r);
                return (
                  <tr key={r.id} data-testid="decline-history-row" data-standing={st}>
                    <td>{t(`decline.keys.${r.key}`)}</td>
                    <td>{declineShown(r.key, r.value)}</td>
                    <td dir="ltr">{r.effectiveFrom}</td>
                    <td>
                      <Badge tone={TONE[st]}>{t(`fees.standings.${st}`)}</Badge>
                    </td>
                    <td dir="auto" className="text-gray-600">
                      {r.note ?? "—"}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </Panel>
      )}

      <div id="scenarios" />
      <Panel
        title={t("scenarioSettings.title")}
        lead={t("scenarioSettings.lead", { date: isolateDate(today) })}
        testId="scenario-settings"
        flush
      >
        {scenarioNow.length === 0 ? (
          <p data-testid="scenario-setting-missing" className="p-5 text-sm text-amber-800">
            {t("scenarioSettings.missing")}
          </p>
        ) : (
          <table className="data-table" data-testid="scenario-setting-in-force">
            <thead>
              <tr>
                <th>{t("scenarioSettings.setting")}</th>
                <th>{t("scenarioSettings.value")}</th>
                <th>{t("scenarioSettings.effectiveFrom")}</th>
              </tr>
            </thead>
            <tbody>
              {scenarioNow.map((r) => (
                <tr key={r.id} data-testid="scenario-setting-current" data-key={r.key}>
                  <td>{t(`scenarioSettings.keys.${r.key}`)}</td>
                  <td>{scenarioShown(r.key, r.value)}</td>
                  <td dir="ltr">{r.effectiveFrom}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Panel>

      {may.rules && (
        <Panel title={t("scenarioSettings.addTitle")} lead={t("scenarioSettings.addLead")}>
          <ScenarioSettingForm today={today} />
        </Panel>
      )}

      {scenarioRows.length > 0 && (
        <Panel title={t("scenarioSettings.historyTitle")} flush>
          <table className="data-table" data-testid="scenario-setting-history">
            <thead>
              <tr>
                <th>{t("scenarioSettings.setting")}</th>
                <th>{t("scenarioSettings.value")}</th>
                <th>{t("scenarioSettings.effectiveFrom")}</th>
                <th>{t("scenarioSettings.standing")}</th>
                <th>{t("scenarioSettings.note")}</th>
              </tr>
            </thead>
            <tbody>
              {scenarioRows.map((r) => {
                const st = scenarioStanding(r);
                return (
                  <tr key={r.id} data-testid="scenario-setting-history-row" data-standing={st}>
                    <td>{t(`scenarioSettings.keys.${r.key}`)}</td>
                    <td>{scenarioShown(r.key, r.value)}</td>
                    <td dir="ltr">{r.effectiveFrom}</td>
                    <td>
                      <Badge tone={TONE[st]}>{t(`fees.standings.${st}`)}</Badge>
                    </td>
                    <td dir="auto" className="text-gray-600">
                      {r.note ?? "—"}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </Panel>
      )}

      <Panel
        title={t("rules.title")}
        lead={t("rules.lead")}
        actions={rules.length === 0 && may.rules ? <LoadStartingRules /> : undefined}
        flush
      >
        <div id="rules" />
        {rules.length === 0 ? (
          <p className="p-5 text-sm text-amber-800" data-testid="rules-empty">
            {t("rules.empty")}
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="data-table" data-testid="rules-table">
              <thead>
                <tr>
                  <th>{t("rules.priority")}</th>
                  <th>{t("rules.name")}</th>
                  <th>{t("rules.check")}</th>
                  <th>{t("rules.status")}</th>
                  <th>{t("rules.action")}</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {rules.map((r) => (
                  <tr key={r.id} data-testid="rule-row" data-priority={r.priority}>
                    <td>{r.priority}</td>
                    <td>
                      {r.name}
                      {!r.active && (
                        <span className="ms-2">
                          <Badge>{t("rules.inactive")}</Badge>
                        </span>
                      )}
                      {r.active && r.effectiveFrom > today && (
                        <span className="ms-2">
                          <Badge tone="info">
                            {t("rules.upcoming", { date: isolateDate(r.effectiveFrom) })}
                          </Badge>
                        </span>
                      )}
                    </td>
                    <td>{conditionText(r)}</td>
                    <td>{t(`classification.statuses.${r.status}`)}</td>
                    <td className="min-w-48">{r.proposedAction}</td>
                    <td>
                      {may.rules && (
                        <Link
                          href={`/settings?rule=${r.id}#rule-form`}
                          className="link"
                          data-testid="rule-edit"
                        >
                          {t("rules.edit")}
                        </Link>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Panel>

      {may.rules && (
        <Panel title={editing ? t("rules.editing") : t("rules.new")}>
          <RuleForm
            key={editing?.id ?? "new"}
            initial={
              editing
                ? {
                    ruleId: editing.id,
                    priority: String(editing.priority),
                    name: editing.name,
                    check: editing.condition?.check ?? "ANY",
                    days:
                      editing.condition?.check === "ARREARS_OLDER_THAN"
                        ? String(editing.condition.days)
                        : "",
                    assetType:
                      editing.condition?.check === "ASSET_TYPE" ? editing.condition.type : "",
                    status: editing.status,
                    proposedAction: editing.proposedAction,
                    active: editing.active,
                    effectiveFrom: editing.effectiveFrom,
                  }
                : {
                    ruleId: "",
                    priority: String(nextPriority),
                    name: "",
                    check: "ARREARS_OLDER_THAN",
                    days: "",
                    assetType: "",
                    status: "COLLECTION_DISTRESSED",
                    proposedAction: "",
                    active: true,
                    effectiveFrom: today,
                  }
            }
          />
        </Panel>
      )}

      <div id="case-days" />
      {may.caseDays ? <CaseDaysForm days={daysLate} /> : <CaseDaysView days={daysLate} />}

      <div id="maintenance" />
      <Panel title={t("maintenanceSetup.title")} lead={t("maintenanceSetup.lead")}>
        {may.maintenance ? (
          <div className="flex flex-col gap-6" data-testid="maintenance-setup">
            <ApprovalLimitForm limit={limit} />
            <JobTypesForm rows={jobTypes} />
            <TenantTilesForm mapping={tiles} jobTypes={jobTypes} />
          </div>
        ) : (
          <MaintenanceView limit={limit} jobTypes={jobTypes} tiles={tiles} />
        )}
      </Panel>

      <div id="compliance" />
      <Panel title={t("complianceSetup.title")} testId="compliance-setup">
        {may.documents ? (
          <DocumentTypesForm rows={docTypes} />
        ) : (
          <DocumentTypesView rows={docTypes} />
        )}
      </Panel>

      {may.seeAi && <div id="ai" />}
      {may.seeAi &&
        (may.admin ? (
          <ThresholdForm percent={threshold === null ? null : Math.round(threshold * 100)} />
        ) : (
          <AiThresholdView percent={threshold === null ? null : Math.round(threshold * 100)} />
        ))}
    </section>
  );
}
