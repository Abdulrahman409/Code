import { getLocale, getTranslations } from "next-intl/server";
import { AccessDenied } from "@/components/access-denied";
import { ScenarioForm } from "@/components/scenarios/scenario-form";
import { PageHeader, Panel } from "@/components/ui";
import { logPageDenied, pageAccess } from "@/lib/authz/guard";
import { todayInRiyadh } from "@/lib/leases/dates";
import { formatSar } from "@/lib/leases/format";
import { formDefaults, SCENARIO_KINDS, type ScenarioKind } from "@/lib/scenarios/plan";
import { scenarioBasis } from "@/lib/scenarios/queries";

/**
 * The page around the scenario form: a new option (by kind), an edit, or the
 * starting point. Only the portfolio manager reaches it; a property or
 * scenario outside the user's company is refused and logged.
 */
export async function ScenarioFormPage({
  assetId,
  scenarioId,
  kind: askedKind,
}: {
  assetId: string;
  scenarioId?: string;
  kind?: string;
}) {
  const { user, allowed, db } = await pageAccess("scenario:write", "scenarioForm");
  if (!allowed) return <AccessDenied />;
  const basis = await scenarioBasis(db, assetId, todayInRiyadh());
  const all = basis ? [...(basis.keep ? [basis.keep] : []), ...basis.options] : [];
  const existing = scenarioId
    ? all.find((s) => s.id === scenarioId)
    : askedKind === "KEEP"
      ? (basis?.keep ?? undefined)
      : undefined;
  const kind = (existing?.kind ?? askedKind) as ScenarioKind | undefined;
  if (!basis || (scenarioId && !existing) || !kind || !SCENARIO_KINDS.includes(kind)) {
    await logPageDenied(user, "scenarioForm");
    return <AccessDenied />;
  }
  const t = await getTranslations("scenarios");
  const locale = await getLocale();
  const { asset, baseline, keep } = basis;
  const title =
    kind === "KEEP"
      ? t("formStart")
      : existing
        ? t("formEdit", { name: existing.name })
        : t("formNew", { kind: t(`kind.${kind}`) });
  return (
    <section data-testid="page-scenario-form" className="flex flex-col gap-6">
      <PageHeader title={title} lead={asset.name ?? asset.code} />
      <Panel>
        <p className="mb-4 text-sm text-gray-600">{t("formLead")}</p>
        <ScenarioForm
          assetId={asset.id}
          scenarioId={existing?.id ?? null}
          kind={kind}
          units={baseline.units.map((u) => ({
            unitId: u.unitId,
            code: u.code,
            today: u.currentRent === null ? null : formatSar(u.currentRent, locale),
          }))}
          defaults={formDefaults(kind, baseline, keep, existing ?? null)}
          expensesHint={t("annualExpensesHint", {
            amount: formatSar(baseline.expenses12, locale),
          })}
          cancelHref={`/assets/${asset.id}/scenarios`}
        />
      </Panel>
    </section>
  );
}
