import Link from "next/link";
import { getLocale, getTranslations } from "next-intl/server";
import type { ReactNode } from "react";
import { AccessDenied } from "@/components/access-denied";
import { pageAccess } from "@/lib/authz/guard";
import { can } from "@/lib/authz/permissions";
import { AssignAgentForm } from "./assign-agent-form";

function Row({ label, value, testId }: { label: string; value: ReactNode; testId?: string }) {
  return (
    <>
      <dt className="text-gray-600">{label}</dt>
      <dd data-testid={testId}>
        {value === null || value === undefined || value === "" ? "—" : value}
      </dd>
    </>
  );
}

export default async function AssetPage({ params }: PageProps<"/assets/[id]">) {
  const { id } = await params;
  const { user, allowed, db } = await pageAccess("asset:read", "asset");
  if (!allowed) return <AccessDenied />;
  // The scoped client returns nothing for assets outside the user's scope.
  const asset = await db.asset.findFirst({ where: { id } });
  if (!asset) return <AccessDenied />;

  const t = await getTranslations();
  const locale = await getLocale();
  const number = (v: unknown, digits = 0) =>
    v === null || v === undefined
      ? null
      : new Intl.NumberFormat(locale === "ar" ? "ar-SA-u-nu-latn" : "en-SA", {
          minimumFractionDigits: digits,
          maximumFractionDigits: 2,
        }).format(Number(v));
  const sar = (v: unknown) =>
    v === null || v === undefined ? null : `${number(v, 2)} ${locale === "ar" ? "ريال" : "SAR"}`;
  const yesNo = (v: boolean | null) =>
    v === null ? null : t(v ? "assetForm.yes" : "assetForm.no");

  const [owner, land, warehouse, building, units, agent, agents] = await Promise.all([
    db.owner.findFirst({ where: { id: asset.ownerId }, select: { name: true } }),
    asset.type === "LAND" ? db.landDetails.findFirst({ where: { assetId: id } }) : null,
    asset.type === "WAREHOUSE" ? db.warehouseDetails.findFirst({ where: { assetId: id } }) : null,
    asset.type === "BUILDING" ? db.buildingDetails.findFirst({ where: { assetId: id } }) : null,
    asset.type === "LAND"
      ? []
      : db.unit.findMany({ where: { assetId: id }, orderBy: { code: "asc" } }),
    asset.agentId
      ? db.agent.findFirst({ where: { id: asset.agentId }, select: { name: true } })
      : null,
    can(user.role, "asset:assign") ? db.agent.findMany({ orderBy: { name: "asc" } }) : [],
  ]);
  const canWrite = can(user.role, "asset:write");
  const card = "rounded-lg bg-white p-4 shadow-sm";
  const grid = "grid grid-cols-[auto_1fr] gap-x-6 gap-y-2";

  return (
    <section data-testid="page-asset" data-asset-type={asset.type} className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <h1 className="text-2xl font-semibold" dir="ltr">
          {asset.code}
        </h1>
        {canWrite && (
          <Link
            href={`/assets/${id}/edit`}
            data-testid="edit-asset"
            className="rounded border border-brand px-4 py-2 text-brand"
          >
            {t("register.edit")}
          </Link>
        )}
      </div>

      <div className={card}>
        <h2 className="mb-2 font-semibold">{t("register.details")}</h2>
        <dl className={grid}>
          <Row label={t("assets.owner")} value={owner?.name} />
          <Row
            label={t("assets.type")}
            value={t(`assets.types.${asset.type}`)}
            testId="asset-type"
          />
          <Row
            label={t("assets.status")}
            value={t(`assets.reviewStatus.${asset.reviewStatus}`)}
            testId="review-status"
          />
          <Row label={t("assetForm.deedNumber")} value={asset.deedNumber} testId="deed-number" />
          <Row label={t("assets.district")} value={asset.district} />
          <Row label={t("assetForm.areaSqm")} value={number(asset.areaSqm, 2)} />
          <Row label={t("assetForm.technicalCondition")} value={asset.technicalCondition} />
          <Row
            label={t("assets.agent")}
            value={agent?.name ?? t("assets.unassigned")}
            testId="assigned-agent"
          />
        </dl>
      </div>

      <div className={card} data-testid="type-details">
        <h2 className="mb-2 font-semibold">{t("register.typeDetails")}</h2>
        <dl className={grid}>
          {land && (
            <>
              <Row label={t("assetForm.land.use")} value={land.use} />
              <Row
                label={t("assetForm.land.insideUrbanBoundary")}
                value={yesNo(land.insideUrbanBoundary)}
                testId="urban-boundary"
              />
              <Row label={t("assetForm.land.priorityCategory")} value={land.priorityCategory} />
              <Row label={t("assetForm.land.estimatedValue")} value={sar(land.estimatedValue)} />
              <Row label={t("assetForm.land.fencing")} value={land.fencing} />
              <Row label={t("assetForm.land.encroachments")} value={land.encroachments} />
            </>
          )}
          {warehouse && (
            <>
              <Row label={t("assetForm.warehouse.numberOfUnits")} value={warehouse.numberOfUnits} />
              <Row
                label={t("assetForm.warehouse.leasableAreaSqm")}
                value={number(warehouse.leasableAreaSqm, 2)}
              />
              <Row label={t("assetForm.warehouse.services")} value={warehouse.services} />
            </>
          )}
          {building && (
            <>
              <Row label={t("assetForm.building.floors")} value={building.floors} />
              <Row label={t("assetForm.building.unitsCount")} value={building.unitsCount} />
              <Row label={t("assetForm.building.yearBuilt")} value={building.yearBuilt} />
              <Row label={t("assetForm.building.marketValue")} value={sar(building.marketValue)} />
              <Row
                label={t("assetForm.building.hvacSystem")}
                value={building.hvacSystem}
                testId="hvac"
              />
              <Row label={t("assetForm.building.lifts")} value={building.lifts} />
              <Row label={t("assetForm.building.fireSystems")} value={building.fireSystems} />
            </>
          )}
        </dl>
      </div>

      {asset.type !== "LAND" && (
        <div className={card} data-testid="units-section">
          <div className="mb-2 flex items-center justify-between">
            <h2 className="font-semibold">{t("assets.units")}</h2>
            {canWrite && (
              <Link
                href={`/assets/${id}/units/new`}
                data-testid="add-unit"
                className="text-brand underline"
              >
                {t("register.addUnit")}
              </Link>
            )}
          </div>
          {units.length === 0 ? (
            <p className="text-sm text-gray-600">{t("register.noUnits")}</p>
          ) : (
            <table className="w-full">
              <thead>
                <tr className="text-start text-gray-600">
                  <th className="p-1 text-start">{t("unitForm.code")}</th>
                  <th className="p-1 text-start">{t("unitForm.type")}</th>
                  <th className="p-1 text-start">{t("unitForm.areaSqm")}</th>
                  <th className="p-1 text-start">{t("unitForm.occupancy")}</th>
                  <th className="p-1 text-start">{t("unitForm.vacancyStartDate")}</th>
                  {canWrite && <th />}
                </tr>
              </thead>
              <tbody>
                {units.map((u) => (
                  <tr key={u.id} className="border-t" data-testid="unit-row" data-code={u.code}>
                    <td className="p-1" dir="ltr">
                      {u.code}
                    </td>
                    <td className="p-1">{t(`unitForm.types.${u.type}`)}</td>
                    <td className="p-1">{number(u.areaSqm, 2) ?? "—"}</td>
                    <td className="p-1">{t(`unitForm.occupancyValues.${u.occupancy}`)}</td>
                    <td className="p-1" dir="ltr">
                      {u.vacancyStartDate?.toISOString().slice(0, 10) ?? "—"}
                    </td>
                    {canWrite && (
                      <td className="p-1">
                        <Link
                          href={`/assets/${id}/units/${u.id}/edit`}
                          className="text-brand underline"
                        >
                          {t("register.edit")}
                        </Link>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      )}

      <div className={card} data-testid="location-section">
        <h2 className="mb-2 font-semibold">{t("register.location")}</h2>
        {asset.latitude !== null && asset.longitude !== null ? (
          <p dir="ltr" data-testid="coordinates" className="text-start">
            {asset.latitude.toString()}, {asset.longitude.toString()}
          </p>
        ) : (
          <p className="text-sm text-gray-600">—</p>
        )}
      </div>

      {can(user.role, "asset:assign") && (
        <AssignAgentForm
          assetId={asset.id}
          agents={agents.map((a) => ({ id: a.id, name: a.name }))}
        />
      )}
    </section>
  );
}
