import Link from "next/link";
import { getLocale, getTranslations } from "next-intl/server";
import { AccessDenied } from "@/components/access-denied";
import { ExportButtons } from "@/components/export/export-buttons";
import { Money } from "@/components/money";
import { PageHeader, Panel } from "@/components/ui";
import { pageAccess } from "@/lib/authz/guard";
import { can } from "@/lib/authz/permissions";
import { holderNames } from "@/lib/db/scoped";
import { todayInRiyadh } from "@/lib/leases/dates";
import { scenarioList, type ListedOption } from "@/lib/scenarios/list";
import { shareLens } from "@/lib/shares/lens";

/**
 * Properties with improvement scenarios (after-pilot item 7 step 3): each
 * with its best option against keeping it as it is and the owners' choices.
 * The manager and finance see the company; an owner sees their own, by share.
 */
export default async function ScenariosPage() {
  const { allowed, db, user } = await pageAccess("scenario:read", "scenarioList");
  if (!allowed) return <AccessDenied />;
  const t = await getTranslations("scenarios");
  const ta = await getTranslations("assets");
  const locale = await getLocale();
  const lens = await shareLens(user);
  const { terms, properties } = await scenarioList(db, todayInRiyadh(), lens);
  const ids = properties.map((p) => p.assetId);
  const ownerIds = [
    ...new Set(properties.flatMap((p) => [p.ownerId, ...p.choices.map((c) => c.ownerId)])),
  ];
  const [owners, holders] = await Promise.all([
    db.owner.findMany({ where: { id: { in: ownerIds } }, select: { id: true, name: true } }),
    holderNames(user, ids),
  ]);
  const ownerName = (id: string) => owners.find((o) => o.id === id)?.name ?? holders.get(id) ?? "";
  const optionName = (o: ListedOption | undefined) =>
    !o ? "" : o.kind === "KEEP" ? t("kind.KEEP") : o.name;
  const gain = (o: ListedOption) => o.npvChange ?? o.netCashChange ?? 0;
  const list = (items: string[]) => items.join(locale === "ar" ? "، " : ", ");

  return (
    <section data-testid="page-scenario-list" className="flex flex-col gap-6">
      <PageHeader
        title={t("listTitle")}
        lead={
          terms.horizonYears === null
            ? t("listLeadNoTerms")
            : t("listLead", { years: terms.horizonYears })
        }
        actions={
          properties.length > 0 &&
          can(user.role, "reports:export") && <ExportButtons excel="scenarios" />
        }
      />
      {properties.length === 0 ? (
        <Panel>
          <p className="text-center text-sm text-gray-600" data-testid="scenario-list-empty">
            {t("listEmpty")}
          </p>
        </Panel>
      ) : (
        <Panel flush testId="scenario-list">
          <table className="data-table">
            <thead>
              <tr>
                <th scope="col">{t("property")}</th>
                <th scope="col">{t("type")}</th>
                <th scope="col">{t("owner")}</th>
                <th scope="col" className="num">
                  {t("options")}
                </th>
                <th scope="col" className="num">
                  {t("keepNet")}
                </th>
                <th scope="col">{t("leading")}</th>
                <th scope="col" className="num">
                  {t("leadingGain")}
                </th>
                <th scope="col">{t("preferences")}</th>
              </tr>
            </thead>
            <tbody>
              {properties.map((p) => {
                const keep = p.options[0];
                const prefs = p.choices.map(
                  (c) =>
                    `${ownerName(c.ownerId)}: ${optionName(
                      p.options.find((o) => o.scenarioId === c.scenarioId),
                    )}`,
                );
                return (
                  <tr key={p.assetId} data-testid="scenario-list-row" data-code={p.code}>
                    <td>
                      <Link href={`/assets/${p.assetId}/scenarios`} className="link font-mono">
                        {p.code}
                      </Link>
                      {p.name && <span className="block text-xs text-gray-600">{p.name}</span>}
                    </td>
                    <td>{ta(`types.${p.type}`)}</td>
                    <td>{ownerName(p.ownerId)}</td>
                    <td className="num" data-testid="scenario-list-count">
                      {p.options.length - 1}
                    </td>
                    <td className="num" data-testid="scenario-list-keep" data-value={keep.netCash}>
                      <Money halalas={keep.netCash} locale={locale} />
                    </td>
                    <td data-testid="scenario-list-leading" data-kind={p.leading?.kind ?? ""}>
                      {p.leading ? (
                        <>
                          {p.leading.name}
                          <span className="block text-xs text-gray-600">
                            {t(`kind.${p.leading.kind}`)}
                          </span>
                        </>
                      ) : (
                        <span className="text-gray-600">{t("noLeading")}</span>
                      )}
                    </td>
                    <td
                      className="num"
                      data-testid="scenario-list-gain"
                      data-value={p.leading ? gain(p.leading) : ""}
                    >
                      {p.leading && (
                        <span dir="ltr">
                          +<Money halalas={gain(p.leading)} locale={locale} />
                        </span>
                      )}
                    </td>
                    <td className="text-sm" data-testid="scenario-list-prefs">
                      {prefs.length ? (
                        list(prefs)
                      ) : (
                        <span className="text-gray-600">{t("noPreferences")}</span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </Panel>
      )}
    </section>
  );
}
