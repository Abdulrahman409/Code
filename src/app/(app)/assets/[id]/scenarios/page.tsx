import Link from "next/link";
import { getLocale, getTranslations } from "next-intl/server";
import type { ReactNode } from "react";
import { AccessDenied } from "@/components/access-denied";
import { Money } from "@/components/money";
import { DeleteScenarioButton, PreferButton } from "@/components/scenarios/scenario-buttons";
import { Badge, PageHeader, Panel } from "@/components/ui";
import { logPageDenied, pageAccess } from "@/lib/authz/guard";
import { can } from "@/lib/authz/permissions";
import { todayInRiyadh } from "@/lib/leases/dates";
import { formatSar } from "@/lib/leases/format";
import { holderNames } from "@/lib/db/scoped";
import type { ComparedOption, OptionResult } from "@/lib/scenarios/calc";
import { OPTION_KINDS } from "@/lib/scenarios/plan";
import { scenarioBasis, scenarioChoices, scenarioComparison } from "@/lib/scenarios/queries";
import { shareLens } from "@/lib/shares/lens";

/**
 * Improvement scenarios for one property (after-pilot item 7 step 2, decided
 * 19 December 2026): every option side by side against keeping the property
 * as it is. The manager adds and edits; an owner sees their share and marks
 * the option they prefer; finance reads.
 */

const MEASURES = [
  "netCash",
  "netCashChange",
  "npv",
  "npvChange",
  "yield",
  "settledNet",
  "payback",
] as const;
type Measure = (typeof MEASURES)[number];

export default async function AssetScenariosPage({ params }: PageProps<"/assets/[id]/scenarios">) {
  const { id } = await params;
  const { user, allowed, db } = await pageAccess("scenario:read", "scenarios");
  if (!allowed) return <AccessDenied />;
  const today = todayInRiyadh();
  const basis = await scenarioBasis(db, id, today);
  if (!basis) {
    await logPageDenied(user, "scenarios");
    return <AccessDenied />;
  }
  const t = await getTranslations("scenarios");
  const locale = await getLocale();
  const lens = await shareLens(user);
  const comparison = scenarioComparison(basis, lens);
  const choices = await scenarioChoices(db, id);
  const ownerIds = [...new Set(choices.map((c) => c.ownerId))];
  const [owners, holders] = await Promise.all([
    db.owner.findMany({ where: { id: { in: ownerIds } }, select: { id: true, name: true } }),
    holderNames(user, [id]),
  ]);
  const ownerName = (oid: string) =>
    owners.find((o) => o.id === oid)?.name ?? holders.get(oid) ?? "";

  const canWrite = can(user.role, "scenario:write");
  const canPrefer = can(user.role, "scenario:prefer") && user.ownerId !== null;
  const mine = canPrefer ? choices.find((c) => c.ownerId === user.ownerId) : undefined;
  const { asset, baseline, terms, keep } = basis;
  const money = (h: number) => <Money halalas={h} locale={locale} />;
  const signed = (h: number) => (
    <span dir="ltr">
      {h > 0 ? "+" : h < 0 ? "-" : ""}
      <Money halalas={Math.abs(h)} locale={locale} />
    </span>
  );
  const pct = (v: number) =>
    new Intl.NumberFormat(locale === "ar" ? "ar-SA-u-nu-latn" : "en-US", {
      style: "percent",
      minimumFractionDigits: 1,
      maximumFractionDigits: 1,
    }).format(v / 100);
  const part = (h: number) => lens.part(asset.id, h);
  const letUnits = baseline.units.filter((u) => u.currentRent !== null);
  const currentRent = letUnits.reduce((a, u) => a + (u.currentRent ?? 0), 0);

  type Column = {
    key: string;
    kind: string;
    title: string;
    r: OptionResult | ComparedOption;
    scenarioId: string | null;
  };
  const columns: Column[] = comparison
    ? [
        { key: "keep", kind: "KEEP", title: t("kind.KEEP"), r: comparison.keep, scenarioId: null },
        ...comparison.options.map((o) => ({
          key: o.scenario.id,
          kind: o.scenario.kind,
          title: o.scenario.name,
          r: o,
          scenarioId: o.scenario.id,
        })),
      ]
    : [];

  const cell = (c: Column, m: Measure): { value: number | null; node: ReactNode } => {
    const r = c.r;
    const compared = "netCashChange" in r ? r : null;
    switch (m) {
      case "netCash":
        return { value: r.netCash, node: money(r.netCash) };
      case "netCashChange":
        return compared
          ? { value: compared.netCashChange, node: signed(compared.netCashChange) }
          : { value: null, node: t("na") };
      case "npv":
        return r.npv === null
          ? { value: null, node: t("na") }
          : { value: r.npv, node: money(r.npv) };
      case "npvChange":
        return compared?.npvChange == null
          ? { value: null, node: t("na") }
          : { value: compared.npvChange, node: signed(compared.npvChange) };
      case "yield":
        return r.yieldOnValue === null
          ? { value: null, node: t("na") }
          : { value: r.yieldOnValue, node: pct(r.yieldOnValue) };
      case "settledNet":
        return r.settledNet === null
          ? { value: null, node: t("na") }
          : { value: r.settledNet, node: money(r.settledNet) };
      case "payback":
        if (!compared || c.kind !== "RENOVATE") return { value: null, node: t("na") };
        return compared.paybackMonths === null
          ? { value: null, node: t("noPayback") }
          : {
              value: compared.paybackMonths,
              node: t("paybackMonths", { months: compared.paybackMonths }),
            };
    }
  };

  return (
    <section data-testid="page-scenarios" className="flex flex-col gap-6">
      <div>
        <Link href={`/assets/${asset.id}`} className="text-xs text-gray-500 hover:text-brand">
          {t("back")}
        </Link>
      </div>
      <PageHeader
        title={t("title", { property: asset.name ?? asset.code })}
        lead={
          terms.horizonYears === null
            ? undefined
            : terms.discountRatePercent === null
              ? t("leadNoRate", { years: terms.horizonYears })
              : t("lead", { years: terms.horizonYears, rate: terms.discountRatePercent })
        }
      />
      {comparison?.share && (
        <p className="text-sm text-gray-600" data-testid="scenarios-by-share">
          {t("byShare", { parts: comparison.share.parts, total: comparison.share.total })}
        </p>
      )}

      <Panel
        title={t("startTitle")}
        lead={t("startLead")}
        testId="scenario-start"
        actions={
          <>
            {keep && (
              <Badge tone="info" testId="scenario-start-changed">
                {t("startChanged")}
              </Badge>
            )}
            {canWrite && (
              <Link
                href={`/assets/${asset.id}/scenarios/new?kind=KEEP`}
                data-testid="scenario-change-start"
                className="link text-sm"
              >
                {t("changeStart")}
              </Link>
            )}
            {canWrite && keep && (
              <DeleteScenarioButton
                scenarioId={keep.id}
                label={t("resetStart")}
                testId="scenario-reset-start"
              />
            )}
          </>
        }
      >
        <dl className="grid gap-4 sm:grid-cols-4">
          <div>
            <dt className="stat-label">{t("currentRent")}</dt>
            <dd
              className="font-medium"
              data-testid="scenario-current-rent"
              data-value={part(currentRent)}
            >
              {money(part(currentRent))}
            </dd>
            <dd className="text-xs text-gray-600">
              {t("unitsLet", { let: letUnits.length, total: baseline.units.length })}
            </dd>
          </div>
          <div>
            <dt className="stat-label">{t("expenses12")}</dt>
            <dd
              className="font-medium"
              data-testid="scenario-expenses12"
              data-value={part(baseline.expenses12)}
            >
              {money(part(baseline.expenses12))}
            </dd>
          </div>
          <div>
            <dt className="stat-label">{t("feeToday")}</dt>
            <dd className="font-medium" data-testid="scenario-fee" data-fee={baseline.fee.kind}>
              {t(`fee.${baseline.fee.kind}`, {
                amount: formatSar(part(baseline.fee.annual), locale),
              })}
            </dd>
          </div>
          <div>
            <dt className="stat-label">{t("marketValue")}</dt>
            <dd className="font-medium" data-testid="scenario-market-value">
              {baseline.marketValue === null ? t("notRecorded") : money(part(baseline.marketValue))}
            </dd>
          </div>
        </dl>
      </Panel>

      {canWrite && (
        <div className="flex flex-wrap items-center gap-2" data-testid="scenario-add">
          <span className="text-sm font-medium text-gray-700">{t("addTitle")}</span>
          {OPTION_KINDS.map((k) => (
            <Link
              key={k}
              href={`/assets/${asset.id}/scenarios/new?kind=${k}`}
              data-testid={`scenario-add-${k}`}
              className="btn btn-secondary"
            >
              {t(`add.${k}`)}
            </Link>
          ))}
        </div>
      )}

      {!comparison ? (
        <Panel>
          <p className="text-sm text-amber-800" data-testid="scenarios-no-terms">
            {t("noTerms")}
          </p>
        </Panel>
      ) : (
        <Panel title={t("tableTitle")} testId="scenario-table" flush>
          {comparison.options.length === 0 && (
            <p className="px-5 pt-4 text-sm text-gray-600" data-testid="scenarios-none">
              {t("noOptions")}
            </p>
          )}
          <table className="data-table">
            <thead>
              <tr>
                <th scope="col">{t("measure")}</th>
                {columns.map((c) => (
                  <th
                    key={c.key}
                    scope="col"
                    data-testid="scenario-col"
                    data-col={c.key}
                    data-kind={c.kind}
                  >
                    <span className="block">{c.title}</span>
                    {c.kind !== "KEEP" && (
                      <span className="block text-xs font-normal text-gray-600">
                        {t(`kind.${c.kind}`)}
                      </span>
                    )}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {MEASURES.map((m) => (
                <tr key={m}>
                  <th scope="row">{t(`measures.${m}`, { years: terms.horizonYears ?? 0 })}</th>
                  {columns.map((c) => {
                    const { value, node } = cell(c, m);
                    return (
                      <td
                        key={c.key}
                        className="num"
                        data-testid="scenario-cell"
                        data-col={c.key}
                        data-measure={m}
                        data-value={value === null ? "" : String(value)}
                      >
                        {node}
                      </td>
                    );
                  })}
                </tr>
              ))}
              <tr>
                <th scope="row">{t("yearsTitle")}</th>
                {columns.map((c) => (
                  <td key={c.key} className="align-top">
                    <details data-testid="scenario-years" data-col={c.key}>
                      <summary className="link text-sm">{t("yearsTitle")}</summary>
                      <table className="mt-2 text-xs">
                        <thead>
                          <tr>
                            <th scope="col" className="pe-2 text-start">
                              {t("year")}
                            </th>
                            <th scope="col" className="pe-2 text-end">
                              {t("cash")}
                            </th>
                          </tr>
                        </thead>
                        <tbody>
                          {c.r.years.map((y, i) => (
                            <tr
                              key={i}
                              data-testid="scenario-year"
                              data-year={i}
                              data-cash={y.cash}
                            >
                              <td className="pe-2">{i === 0 ? t("yearNow") : i}</td>
                              <td className="num pe-2">{signed(y.cash)}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </details>
                  </td>
                ))}
              </tr>
              <tr>
                <th scope="row" />
                {columns.map((c) => {
                  const choiceKey = c.scenarioId ?? "keep";
                  const isMine = mine !== undefined && (mine.scenarioId ?? "keep") === choiceKey;
                  const by = choices
                    .filter((x) => (x.scenarioId ?? "keep") === choiceKey)
                    .map((x) => ownerName(x.ownerId))
                    .filter(Boolean);
                  return (
                    <td
                      key={c.key}
                      className="align-top"
                      data-testid="scenario-col-actions"
                      data-col={c.key}
                    >
                      <div className="flex flex-col items-start gap-2">
                        {isMine && (
                          <Badge tone="success" testId="scenario-my-choice">
                            {t("yourChoice")}
                          </Badge>
                        )}
                        {canPrefer && !isMine && (
                          <PreferButton assetId={asset.id} choice={choiceKey} />
                        )}
                        {!canPrefer && by.length > 0 && (
                          <span
                            className="text-xs text-gray-700"
                            data-testid="scenario-preferred-by"
                          >
                            {t("preferredBy", { names: by.join(locale === "ar" ? "، " : ", ") })}
                          </span>
                        )}
                        {canWrite && c.scenarioId && (
                          <div className="flex items-center gap-3">
                            <Link
                              href={`/assets/${asset.id}/scenarios/${c.scenarioId}/edit`}
                              data-testid="scenario-edit"
                              className="link text-sm"
                            >
                              {t("edit")}
                            </Link>
                            <DeleteScenarioButton
                              scenarioId={c.scenarioId}
                              label={t("delete")}
                              testId="scenario-delete"
                            />
                          </div>
                        )}
                      </div>
                    </td>
                  );
                })}
              </tr>
            </tbody>
          </table>
        </Panel>
      )}
    </section>
  );
}
