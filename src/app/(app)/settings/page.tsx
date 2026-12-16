import { getTranslations } from "next-intl/server";
import { AccessDenied } from "@/components/access-denied";
import { FeeForm } from "@/components/settings/fee-form";
import { ThresholdForm } from "@/components/settings/threshold-form";
import { Badge, PageHeader, Panel } from "@/components/ui";
import { pageAccess } from "@/lib/authz/guard";
import { feeParameterHistory, inForce, standing } from "@/lib/fees/parameters";
import { todayInRiyadh } from "@/lib/leases/dates";
import { isolateDate } from "@/lib/leases/format";
import { aiThreshold } from "@/lib/settings/service";

const TONE = { inForce: "success", upcoming: "info", replaced: "neutral" } as const;

export default async function SettingsPage() {
  const { allowed, db } = await pageAccess("settings:manage", "settings");
  if (!allowed) return <AccessDenied />;
  const t = await getTranslations();
  const today = todayInRiyadh();
  const [threshold, history] = await Promise.all([aiThreshold(db), feeParameterHistory(db)]);
  const current = inForce(history, today);
  const standingOf = standing(history, today);
  // Stored with four decimals; shown without trailing zeros (7.5000 reads 7.5).
  const shown = (key: string, value: string) => `${Number(value)} ${t(`fees.units.${key}`)}`;
  const label = (key: string, category: number | null) =>
    category === null
      ? t(`fees.keys.${key}`)
      : `${t(`fees.keys.${key}`)} · ${t("fees.categoryShort", { category })}`;

  return (
    <section data-testid="page-settings" className="flex flex-col gap-6">
      <PageHeader title={t("settings.title")} />

      <Panel title={t("fees.title")} lead={t("fees.lead", { date: isolateDate(today) })} flush>
        {current.length === 0 ? (
          <p data-testid="fees-missing" className="p-5 text-sm text-amber-800">
            {t("fees.missing")}
          </p>
        ) : (
          <table className="data-table" data-testid="fees-in-force">
            <thead>
              <tr>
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
                >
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

      <Panel title={t("fees.addTitle")} lead={t("fees.addLead")}>
        <FeeForm today={today} />
      </Panel>

      {history.length > 0 && (
        <Panel title={t("fees.historyTitle")} flush>
          <table className="data-table" data-testid="fees-history">
            <thead>
              <tr>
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

      <ThresholdForm percent={threshold === null ? null : Math.round(threshold * 100)} />
    </section>
  );
}
