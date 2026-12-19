import Link from "next/link";
import { PeekLink } from "@/components/peek/peek-link";
import { getLocale, getTranslations } from "next-intl/server";
import { AccessDenied } from "@/components/access-denied";
import { PageHeader, Panel, ReviewBadge } from "@/components/ui";
import { pageAccess } from "@/lib/authz/guard";
import { can, ORG_WIDE_ROLES } from "@/lib/authz/permissions";
import { todayInRiyadh } from "@/lib/leases/dates";
import { occupancyByUnit } from "@/lib/leases/queries";
import { cityName } from "@/lib/cities/list";
import { CityFilter, cityParam } from "@/components/city-filter";
import { registerTree } from "@/lib/register/queries";

/** The register as one tree: owner, asset, unit (FR-01). */
export default async function AssetsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { user, allowed, db } = await pageAccess("asset:read", "assets");
  if (!allowed) return <AccessDenied />;
  const t = await getTranslations();
  const locale = await getLocale();
  // Roles limited to assigned assets see only owners that have such assets.
  const fullTree = await registerTree(db, ORG_WIDE_ROLES.includes(user.role));
  // City filter (item 13).
  const city = cityParam(await searchParams);
  const tree = city
    ? fullTree
        .map((o) => ({ ...o, assets: o.assets.filter((a) => a.city === city) }))
        .filter((o) => o.assets.length > 0)
    : fullTree;
  // Occupancy from leases where a unit has any (decided 15 December 2026).
  const occupancy = await occupancyByUnit(
    db,
    tree.flatMap((o) => o.assets.flatMap((a) => a.units)),
    todayInRiyadh(),
  );

  const canManageOwners = can(user.role, "owner:manage");
  const canCreate = can(user.role, "asset:create");

  return (
    <section data-testid="page-assets" className="flex flex-col gap-6">
      <PageHeader
        title={t("register.title")}
        lead={t("register.lead")}
        actions={
          <>
            {canManageOwners && (
              <Link href="/owners/new" data-testid="new-owner" className="btn btn-secondary">
                {t("register.newOwner")}
              </Link>
            )}
            {canCreate && (
              <Link href="/assets/new" data-testid="new-asset" className="btn btn-primary">
                {t("register.newAsset")}
              </Link>
            )}
          </>
        }
      />

      <CityFilter
        action="/assets"
        cities={fullTree.flatMap((o) => o.assets.map((a) => a.city))}
        city={city}
      />

      {tree.length === 0 ? (
        <div className="card p-8 text-center text-sm text-gray-600">{t("assets.empty")}</div>
      ) : (
        <ul data-testid="register-tree" className="flex flex-col gap-6">
          {tree.map((owner) => (
            <li key={owner.id} data-testid="tree-owner" data-name={owner.name}>
              <Panel
                flush
                title={owner.name}
                actions={
                  <span className="text-xs text-gray-600">
                    {t("register.assetCount", { count: owner.assets.length })}
                  </span>
                }
              >
                {owner.assets.length === 0 ? (
                  <p className="p-5 text-sm text-gray-600">{t("assets.empty")}</p>
                ) : (
                  <table className="data-table">
                    <thead>
                      <tr>
                        <th>{t("register.code")}</th>
                        <th>{t("register.type")}</th>
                        <th>{t("register.city")}</th>
                        <th>{t("register.district")}</th>
                        <th>{t("register.status")}</th>
                        <th>{t("register.units")}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {owner.assets.map((asset) => (
                        <tr key={asset.id} data-testid="tree-asset" data-code={asset.code}>
                          <td className="whitespace-nowrap">
                            <PeekLink
                              kind="asset"
                              id={asset.id}
                              href={`/assets/${asset.id}`}
                              className="link"
                              data-testid="asset-row"
                            >
                              <bdi dir="ltr" className="code">
                                {asset.code}
                              </bdi>
                            </PeekLink>
                            {asset.name && (
                              <span
                                className="block text-xs text-gray-600"
                                data-testid="tree-asset-name"
                              >
                                {asset.name}
                              </span>
                            )}
                          </td>
                          <td>{t(`assets.types.${asset.type}`)}</td>
                          <td className="text-gray-700" data-testid="tree-city">
                            {cityName(asset.city, locale)}
                          </td>
                          <td className="text-gray-700">{asset.district ?? "—"}</td>
                          <td>
                            <ReviewBadge
                              status={asset.reviewStatus}
                              label={t(`assets.reviewStatus.${asset.reviewStatus}`)}
                            />
                          </td>
                          <td>
                            {asset.units.length === 0 ? (
                              <span className="text-gray-400">—</span>
                            ) : (
                              <ul className="flex flex-wrap gap-1.5">
                                {asset.units.map((unit) => {
                                  const occ = occupancy.get(unit.id)?.occupancy ?? unit.occupancy;
                                  return (
                                    <li key={unit.id} data-testid="tree-unit" data-code={unit.code}>
                                      <Link
                                        href={`/assets/${asset.id}/units/${unit.id}`}
                                        title={`${t(`unitForm.types.${unit.type}`)} · ${t(`unitForm.occupancyValues.${occ}`)}`}
                                        className={`inline-flex items-center gap-1.5 rounded border px-2 py-0.5 text-xs hover:border-brand ${
                                          occ === "OCCUPIED"
                                            ? "border-gray-200 bg-white text-gray-800"
                                            : "border-amber-200 bg-amber-50 text-amber-900"
                                        }`}
                                      >
                                        <bdi dir="ltr" className="font-medium">
                                          <span className="code">{unit.code}</span>
                                        </bdi>
                                        <span className="text-gray-500">
                                          {t(`unitForm.types.${unit.type}`)} ·{" "}
                                          {t(`unitForm.occupancyValues.${occ}`)}
                                        </span>
                                      </Link>
                                    </li>
                                  );
                                })}
                              </ul>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </Panel>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
