import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { AccessDenied } from "@/components/access-denied";
import { pageAccess } from "@/lib/authz/guard";
import { can, ORG_WIDE_ROLES } from "@/lib/authz/permissions";
import { todayInRiyadh } from "@/lib/leases/dates";
import { occupancyByUnit } from "@/lib/leases/queries";
import { registerTree } from "@/lib/register/queries";

/** The register as one tree: owner, asset, unit (FR-01). */
export default async function AssetsPage() {
  const { user, allowed, db } = await pageAccess("asset:read", "assets");
  if (!allowed) return <AccessDenied />;
  const t = await getTranslations();
  // Roles limited to assigned assets see only owners that have such assets.
  const tree = await registerTree(db, ORG_WIDE_ROLES.includes(user.role));
  // Occupancy from leases where a unit has any (decided 15 December 2026).
  const occupancy = await occupancyByUnit(
    db,
    tree.flatMap((o) => o.assets.flatMap((a) => a.units)),
    todayInRiyadh(),
  );

  return (
    <section data-testid="page-assets" className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <h1 className="text-2xl font-semibold">{t("register.title")}</h1>
        <div className="flex gap-4">
          {can(user.role, "owner:manage") && (
            <Link
              href="/owners"
              data-testid="owners-link"
              className="rounded border border-brand px-4 py-2 text-brand"
            >
              {t("register.owners")}
            </Link>
          )}
          {can(user.role, "owner:manage") && (
            <Link
              href="/owners/new"
              data-testid="new-owner"
              className="rounded border border-brand px-4 py-2 text-brand"
            >
              {t("register.newOwner")}
            </Link>
          )}
          {can(user.role, "asset:create") && (
            <Link
              href="/assets/new"
              data-testid="new-asset"
              className="rounded bg-brand px-4 py-2 text-white"
            >
              {t("register.newAsset")}
            </Link>
          )}
        </div>
      </div>

      {tree.length === 0 ? (
        <p>{t("assets.empty")}</p>
      ) : (
        <ul data-testid="register-tree" className="flex flex-col gap-4">
          {tree.map((owner) => (
            <li
              key={owner.id}
              data-testid="tree-owner"
              data-name={owner.name}
              className="rounded-lg bg-white p-4 shadow-sm"
            >
              <h2 className="text-lg font-semibold">{owner.name}</h2>
              {owner.assets.length === 0 ? (
                <p className="text-sm text-gray-600">{t("assets.empty")}</p>
              ) : (
                <ul className="mt-2 flex flex-col gap-2 border-s-2 border-brand-light ps-4">
                  {owner.assets.map((asset) => (
                    <li key={asset.id} data-testid="tree-asset" data-code={asset.code}>
                      <div className="flex flex-wrap items-baseline gap-x-3">
                        <Link
                          href={`/assets/${asset.id}`}
                          className="font-semibold text-brand underline"
                          data-testid="asset-row"
                        >
                          {asset.code}
                        </Link>
                        <span>{t(`assets.types.${asset.type}`)}</span>
                        {asset.district && <span className="text-gray-600">{asset.district}</span>}
                        <span className="text-xs text-gray-600">
                          {t(`assets.reviewStatus.${asset.reviewStatus}`)}
                        </span>
                      </div>
                      {asset.units.length > 0 && (
                        <ul className="mt-1 flex flex-wrap gap-2 ps-4">
                          {asset.units.map((unit) => (
                            <li key={unit.id} data-testid="tree-unit" data-code={unit.code}>
                              <Link
                                href={`/assets/${asset.id}/units/${unit.id}`}
                                className="block rounded bg-brand-light px-2 py-0.5 text-sm hover:underline"
                              >
                                <bdi dir="ltr">{unit.code}</bdi> ·{" "}
                                {t(`unitForm.types.${unit.type}`)} ·{" "}
                                {t(
                                  `unitForm.occupancyValues.${occupancy.get(unit.id)?.occupancy ?? unit.occupancy}`,
                                )}
                              </Link>
                            </li>
                          ))}
                        </ul>
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
