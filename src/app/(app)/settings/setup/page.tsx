import Link from "next/link";
import { getLocale, getTranslations } from "next-intl/server";
import { AccessDenied } from "@/components/access-denied";
import { Badge, PageHeader, Panel } from "@/components/ui";
import { pageAccess } from "@/lib/authz/guard";
import { cityName } from "@/lib/cities/list";
import { todayInRiyadh } from "@/lib/leases/dates";
import { setupStatus } from "@/lib/setup/status";
import type { ReadinessItem } from "@/lib/setup/readiness";

/**
 * Setup readiness (pilot preparation): what the company still has to set
 * before real data goes in. Admin only, like the settings it points to.
 */
export default async function SetupPage() {
  const { allowed, db } = await pageAccess("settings:manage", "setup");
  if (!allowed) return <AccessDenied />;
  const t = await getTranslations("setup");
  const locale = await getLocale();
  const { items, ready, citiesWithFees } = await setupStatus(db, todayInRiyadh());

  const row = (i: ReadinessItem) => {
    const detail = {
      count: 0,
      total: 0,
      ...i.detail,
      cities: citiesWithFees.map((c) => cityName(c, locale)).join("، "),
    };
    return (
      <tr key={i.key} data-testid="setup-item" data-key={i.key} data-done={i.done ? "yes" : "no"}>
        <td>
          <div className="font-medium">{t(`items.${i.key}.title`)}</div>
          <div className="text-xs text-gray-600">
            {t(i.done ? `items.${i.key}.done` : `items.${i.key}.todo`, detail)}
          </div>
        </td>
        <td className="w-28">
          {i.done ? (
            <Badge tone="success">{t("state.done")}</Badge>
          ) : i.required ? (
            <Badge tone="danger">{t("state.missing")}</Badge>
          ) : (
            <Badge tone="neutral">{t("state.notSet")}</Badge>
          )}
        </td>
        <td className="w-20 text-end">
          <Link href={i.href} className="btn" data-testid="setup-go">
            {t("go")}
          </Link>
        </td>
      </tr>
    );
  };

  const table = (list: ReadinessItem[], testId: string) => (
    <table className="data-table" data-testid={testId}>
      <tbody>{list.map(row)}</tbody>
    </table>
  );

  return (
    <section data-testid="page-setup" className="flex flex-col gap-6">
      <PageHeader title={t("title")} lead={t("lead")} />
      <p
        data-testid="setup-verdict"
        data-ready={ready ? "yes" : "no"}
        className={`card p-4 text-sm ${ready ? "text-emerald-800" : "text-amber-800"}`}
      >
        {ready ? t("ready") : t("notReady")}
      </p>
      <Panel title={t("requiredTitle")} lead={t("requiredLead")} flush>
        {table(
          items.filter((i) => i.required),
          "setup-required",
        )}
      </Panel>
      <Panel title={t("recommendedTitle")} lead={t("recommendedLead")} flush>
        {table(
          items.filter((i) => !i.required),
          "setup-recommended",
        )}
      </Panel>
    </section>
  );
}
