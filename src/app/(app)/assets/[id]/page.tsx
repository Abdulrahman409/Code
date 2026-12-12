import { getTranslations } from "next-intl/server";
import { AccessDenied } from "@/components/access-denied";
import { pageAccess } from "@/lib/authz/guard";
import { can } from "@/lib/authz/permissions";
import { AssignAgentForm } from "./assign-agent-form";

export default async function AssetPage({ params }: PageProps<"/assets/[id]">) {
  const { id } = await params;
  const { user, allowed, db } = await pageAccess("asset:read", "asset");
  if (!allowed) return <AccessDenied />;
  // The scoped client returns nothing for assets outside the user's scope.
  const asset = await db.asset.findFirst({ where: { id } });
  if (!asset) return <AccessDenied />;
  const t = await getTranslations("assets");
  const [units, agent, agents] = await Promise.all([
    db.unit.findMany({ where: { assetId: asset.id }, orderBy: { code: "asc" } }),
    asset.agentId ? db.agent.findFirst({ where: { id: asset.agentId } }) : null,
    can(user.role, "asset:assign") ? db.agent.findMany({ orderBy: { name: "asc" } }) : [],
  ]);

  return (
    <section data-testid="page-asset" className="flex flex-col gap-4">
      <h1 className="text-2xl font-semibold">{asset.code}</h1>
      <dl className="grid grid-cols-2 gap-2 rounded-lg bg-white p-4 shadow-sm">
        <dt>{t("type")}</dt>
        <dd>{t(`types.${asset.type}`)}</dd>
        <dt>{t("district")}</dt>
        <dd>{asset.district}</dd>
        <dt>{t("status")}</dt>
        <dd>{t(`reviewStatus.${asset.reviewStatus}`)}</dd>
        <dt>{t("agent")}</dt>
        <dd data-testid="assigned-agent">{agent?.name ?? t("unassigned")}</dd>
      </dl>
      {units.length > 0 && (
        <div className="rounded-lg bg-white p-4 shadow-sm">
          <h2 className="font-semibold">{t("units")}</h2>
          <ul className="list-inside list-disc">
            {units.map((u) => (
              <li key={u.id}>{u.code}</li>
            ))}
          </ul>
        </div>
      )}
      {can(user.role, "asset:assign") && (
        <AssignAgentForm
          assetId={asset.id}
          agents={agents.map((a) => ({ id: a.id, name: a.name }))}
        />
      )}
    </section>
  );
}
