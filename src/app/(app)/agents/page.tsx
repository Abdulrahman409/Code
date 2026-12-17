import { getTranslations } from "next-intl/server";
import { AccessDenied } from "@/components/access-denied";
import { PageHeader, Panel } from "@/components/ui";
import { pageAccess } from "@/lib/authz/guard";
import { AgentReviewerForm } from "./agent-reviewer-form";

/** Each agent and the reviewer who receives their phone entries (decided 17 Dec 2026). */
export default async function AgentsPage() {
  const { allowed, db } = await pageAccess("asset:assign", "agents");
  if (!allowed) return <AccessDenied />;
  const t = await getTranslations();
  const [agents, reviewers] = await Promise.all([
    db.agent.findMany({
      orderBy: { name: "asc" },
      select: { id: true, name: true, defaultReviewerId: true },
    }),
    db.user.findMany({
      where: { role: "REVIEWER", active: true },
      orderBy: { name: "asc" },
      select: { id: true, name: true },
    }),
  ]);
  return (
    <section data-testid="page-agents" className="flex flex-col gap-6">
      <PageHeader title={t("agents.title")} lead={t("agents.lead")} />
      <Panel flush>
        {agents.length === 0 ? (
          <p className="p-5 text-sm text-gray-600">{t("agents.empty")}</p>
        ) : (
          <table className="data-table">
            <thead>
              <tr>
                <th>{t("agents.agent")}</th>
                <th>{t("agents.reviewer")}</th>
              </tr>
            </thead>
            <tbody>
              {agents.map((a) => (
                <tr key={a.id} data-testid="agent-row" data-agent-id={a.id}>
                  <td className="font-medium text-gray-900">{a.name}</td>
                  <td>
                    <AgentReviewerForm
                      agentId={a.id}
                      reviewerId={a.defaultReviewerId}
                      reviewers={reviewers}
                    />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Panel>
    </section>
  );
}
