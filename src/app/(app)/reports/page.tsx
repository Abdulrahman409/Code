import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { AccessDenied } from "@/components/access-denied";
import { Icon } from "@/components/icons";
import { PageHeader, Panel } from "@/components/ui";
import { pageAccess } from "@/lib/authz/guard";
import { can } from "@/lib/authz/permissions";
import type { ReportKey } from "@/lib/export/keys";
import { REPORTS } from "@/lib/export/reports";

/** Each report's page and its name in the side menu. */
const PAGES: Record<ReportKey, { href: string; nav: string }> = {
  dashboard: { href: "/dashboard", nav: "dashboard" },
  "net-income": { href: "/net-income", nav: "netIncome" },
  leases: { href: "/leases", nav: "leases" },
  fees: { href: "/fees", nav: "fees" },
  classification: { href: "/classification", nav: "classification" },
  compare: { href: "/compare", nav: "compare" },
  scenarios: { href: "/scenarios", nav: "scenarios" },
  "short-term": { href: "/short-term", nav: "shortTerm" },
  scorecards: { href: "/scorecards", nav: "scorecards" },
  census: { href: "/census", nav: "census" },
};
const ORDER = Object.keys(PAGES) as ReportKey[];

/**
 * The reports in one place: what each answers, its page, and its Excel file.
 * A role sees only the reports whose own page it may open; the download goes
 * through /api/export/[report], which checks the same permissions again.
 */
export default async function ReportsPage() {
  const { allowed, user } = await pageAccess("reports:read", "reports");
  if (!allowed) return <AccessDenied />;
  const t = await getTranslations("reports");
  const tn = await getTranslations("nav");
  const te = await getTranslations("export");
  const canExport = can(user.role, "reports:export");
  const rows = ORDER.filter((key) => can(user.role, REPORTS[key].permission));
  return (
    <section data-testid="page-reports" className="flex flex-col gap-6">
      <PageHeader title={t("title")} lead={canExport ? t("lead") : t("leadNoExport")} />
      <Panel flush testId="report-list">
        <div className="overflow-x-auto">
          <table className="data-table">
            <thead>
              <tr>
                <th scope="col">{t("report")}</th>
                <th scope="col">{t("answers")}</th>
                {canExport && (
                  <th scope="col">
                    <span className="sr-only">{te("excel")}</span>
                  </th>
                )}
              </tr>
            </thead>
            <tbody>
              {rows.map((key) => (
                <tr key={key} data-testid="report-row" data-report={key}>
                  <th scope="row" className="font-medium whitespace-nowrap">
                    <Link href={PAGES[key].href} className="link" data-testid="report-open">
                      {tn(PAGES[key].nav)}
                    </Link>
                  </th>
                  <td className="text-gray-700">{t(`about.${key}`)}</td>
                  {canExport && (
                    <td className="text-end">
                      <a
                        href={`/api/export/${key}`}
                        download
                        className="btn btn-secondary py-1 whitespace-nowrap"
                        data-testid="report-excel"
                        aria-label={`${te("excel")}: ${tn(PAGES[key].nav)}`}
                      >
                        <Icon name="download" className="size-4 text-gray-500" />
                        {te("excel")}
                      </a>
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Panel>
    </section>
  );
}
