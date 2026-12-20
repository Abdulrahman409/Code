import Link from "next/link";
import { getLocale, getTranslations } from "next-intl/server";
import { cityName } from "@/lib/cities/list";
import type { ReactNode } from "react";
import { AccessDenied } from "@/components/access-denied";
import { Badge, ReviewBadge } from "@/components/ui";
import { logPageDenied, pageAccess } from "@/lib/authz/guard";
import { UploadForm } from "@/components/attachments/upload-form";
import { AssetMap } from "@/components/map/asset-map";
import { can } from "@/lib/authz/permissions";
import { vacantFeeReport, whiteLandReport } from "@/lib/fees/queries";
import { classificationReport } from "@/lib/classification/service";
import { StatusBadge } from "@/components/classification/status-badge";
import { VacantStatus } from "@/components/fees/vacant-status";
import { todayInRiyadh } from "@/lib/leases/dates";
import { formatSar } from "@/lib/leases/format";
import { occupancyByUnit } from "@/lib/leases/queries";
import { shortTermOn } from "@/lib/shortterm/occupancy";
import { mapSources } from "@/lib/map/files";
import { maxUploadBytes } from "@/lib/storage/file-type";
import { SendForReview } from "@/components/review/send-for-review";
import { mayEdit } from "@/lib/review/status";
import { AssignAgentForm } from "./assign-agent-form";
import { ExpenseForm } from "@/components/expenses/expense-form";
import { ComplianceSection } from "@/components/compliance/compliance-section";
import { PeekLink } from "@/components/peek/peek-link";
import { AssetActivity } from "@/components/review/activity-sections";
import { addMonths, fromDbDate } from "@/lib/leases/dates";
import { toHalalas } from "@/lib/leases/money";
import { Money } from "@/components/money";
import { holderNames } from "@/lib/db/scoped";
import { assetShares } from "@/lib/shares/service";
import { sharePercent } from "@/lib/shares/rules";

function Row({ label, value, testId }: { label: string; value: ReactNode; testId?: string }) {
  return (
    <div className="flex flex-col gap-0.5">
      <dt className="text-xs text-gray-500">{label}</dt>
      <dd data-testid={testId} className="text-sm text-gray-900">
        {value === null || value === undefined || value === "" ? "—" : value}
      </dd>
    </div>
  );
}

export default async function AssetPage({ params }: PageProps<"/assets/[id]">) {
  const { id } = await params;
  const { user, allowed, db } = await pageAccess("asset:read", "asset");
  if (!allowed) return <AccessDenied />;
  // The scoped client returns nothing for assets outside the user's scope.
  const asset = await db.asset.findFirst({ where: { id } });
  if (!asset) {
    await logPageDenied(user, "asset");
    return <AccessDenied />;
  }
  const mapFiles = await mapSources();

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
    v === null || v === undefined ? null : formatSar(toHalalas(String(v)), locale);
  const yesNo = (v: boolean | null) =>
    v === null ? null : t(v ? "assetForm.yes" : "assetForm.no");

  // Names through holderNames: a co-owner may not read the other owners' records.
  const [names, shares, land, warehouse, building, restHouse, units, agent, agents, attachments] =
    await Promise.all([
      holderNames(user, [asset.id]),
      assetShares(db, asset.id),
      asset.type === "LAND" ? db.landDetails.findFirst({ where: { assetId: id } }) : null,
      asset.type === "WAREHOUSE" ? db.warehouseDetails.findFirst({ where: { assetId: id } }) : null,
      asset.type === "BUILDING" ? db.buildingDetails.findFirst({ where: { assetId: id } }) : null,
      asset.type === "REST_HOUSE"
        ? db.restHouseDetails.findFirst({ where: { assetId: id } })
        : null,
      asset.type === "LAND"
        ? []
        : db.unit.findMany({ where: { assetId: id }, orderBy: { code: "asc" } }),
      asset.agentId
        ? db.agent.findFirst({ where: { id: asset.agentId }, select: { name: true } })
        : null,
      can(user.role, "asset:assign") ? db.agent.findMany({ orderBy: { name: "asc" } }) : [],
      db.attachment.findMany({
        // Receipts are listed with their expense, not here.
        where: {
          assetId: id,
          kind: { notIn: ["RECEIPT", "NOTICE", "MAINTENANCE_PHOTO", "INVOICE", "COMPLIANCE"] },
        },
        orderBy: { uploadedAt: "desc" },
        select: {
          id: true,
          kind: true,
          fileName: true,
          mimeType: true,
          sizeBytes: true,
          uploadedAt: true,
          uploadedById: true,
        },
      }),
    ]);
  // Occupancy comes from the unit's leases when it has any (decided 15 December 2026).
  const occupancy = await occupancyByUnit(db, units, todayInRiyadh());
  const nightlyUnits = await shortTermOn(
    db,
    units.map((u) => u.id),
    todayInRiyadh(),
  );
  const uploaders = new Map(
    (
      await db.user.findMany({
        where: {
          id: {
            in: [
              ...new Set(attachments.map((a) => a.uploadedById).filter((v): v is string => !!v)),
            ],
          },
        },
        select: { id: true, name: true },
      })
    ).map((u) => [u.id, u.name]),
  );
  const photos = attachments.filter(
    (a) => a.kind === "PHOTO" && /^image\/(jpeg|png|webp)$/.test(a.mimeType),
  );
  const date = (d: Date) =>
    new Intl.DateTimeFormat(locale === "ar" ? "ar-SA-u-ca-gregory-nu-latn" : "en-GB", {
      dateStyle: "medium",
      timeStyle: "short",
      timeZone: "Asia/Riyadh",
    }).format(d);
  const size = (bytes: number) =>
    bytes >= 1024 * 1024
      ? `${number(bytes / 1024 / 1024, 1)} MB`
      : `${number(Math.ceil(bytes / 1024))} KB`;
  // Reviewers correct an asset only while it waits for review.
  const canWrite = can(user.role, "asset:write") && mayEdit(user, asset.reviewStatus);
  const canSend =
    can(user.role, "review:send") &&
    (asset.reviewStatus === "DRAFT" || asset.reviewStatus === "RETURNED");
  const returnedBy =
    asset.reviewStatus === "RETURNED" && asset.returnedById
      ? await db.user.findFirst({ where: { id: asset.returnedById }, select: { name: true } })
      : null;
  // The plot's white land fee, only for roles that read fee reports: they see
  // all of the owner's land, so the owner total behind it is complete.
  // Classification, for the same roles as the fees (Phase 7 step 4).
  const canSeeRisk = can(user.role, "reports:read");
  const classified = canSeeRisk
    ? (await classificationReport(db, todayInRiyadh(), asset.id)).assets[0]
    : undefined;
  // The building's vacant fee estimate, for the same roles as the land fee.
  const vacantFee =
    asset.type === "BUILDING" && can(user.role, "reports:read")
      ? (await vacantFeeReport(db, todayInRiyadh(), asset.id)).buildings[0]
      : undefined;
  const landFee =
    asset.type === "LAND" && can(user.role, "reports:read")
      ? await whiteLandReport(db, todayInRiyadh(), asset.ownerId).then(
          (r) =>
            r.owners.flatMap((o) => o.plots).find((p) => p.assetId === asset.id) ??
            // A co-owner does not see the lead owner's group; the plot is listed here too.
            r.coOwnedPending.find((p) => p.assetId === asset.id),
        )
      : undefined;
  const feeText = (() => {
    if (!landFee) return null;
    switch (landFee.status) {
      case "due":
        return formatSar(landFee.feeHalalas, locale);
      case "notDue":
        return t("whiteLand.assetNotDue");
      case "awaitingApproval":
        return <Badge tone="info">{t("whiteLand.status.awaitingApproval")}</Badge>;
      case "noCityRates":
        return <Badge>{t("whiteLand.status.noCityRates")}</Badge>;
      case "coOwnedPending":
        return (
          <Badge testId="asset-co-owned-pending">{t("whiteLand.status.coOwnedPending")}</Badge>
        );
      case "noRate":
        return (
          <Badge tone="danger">
            {t("whiteLand.status.noRate", { zone: landFee.priorityCategory })}
          </Badge>
        );
      case "missingData":
        return (
          <Badge tone="danger">
            {t("whiteLand.status.missingData", {
              fields: landFee.missing
                .map((m) => t(`whiteLand.missing.${m}`))
                .join(locale === "ar" ? "، " : ", "),
            })}
          </Badge>
        );
    }
  })();
  // Expenses and receipts: owner, manager and finance only (decided 17 December 2026).
  const canSeeExpenses = can(user.role, "reports:read");
  const canWriteExpenses = can(user.role, "expense:write");
  const today = todayInRiyadh();
  const yearAgo = addMonths(today, -12);
  const [expenses, receipts, shortTermPeriods] = canSeeExpenses
    ? await Promise.all([
        db.expense.findMany({
          where: { assetId: id },
          orderBy: [{ date: "desc" }, { createdAt: "desc" }],
          select: { id: true, type: true, date: true, amount: true, note: true, unitId: true },
        }),
        db.attachment.findMany({
          // A finished maintenance order's invoice is its expense's receipt.
          where: { assetId: id, kind: { in: ["RECEIPT", "INVOICE"] } },
          orderBy: { uploadedAt: "asc" },
          select: { id: true, expenseId: true },
        }),
        db.shortTermPeriod.findMany({ where: { assetId: id }, select: { unitId: true } }),
      ])
    : [[], [], []];
  // Units ever let by the night can carry their own expenses (item 11).
  const shortTermIds = new Set(shortTermPeriods.map((p) => p.unitId));
  const expenseUnits = (units ?? [])
    .filter((u) => shortTermIds.has(u.id))
    .map((u) => ({ id: u.id, code: u.code }));
  const unitCode = (unitId: string | null) =>
    unitId ? ((units ?? []).find((u) => u.id === unitId)?.code ?? "—") : t("expenses.wholeAsset");
  const receiptsOf = (expenseId: string) => receipts.filter((r) => r.expenseId === expenseId);
  // Summed in halalas so no rounding creeps in.
  const total12Halalas = expenses
    .filter((e) => fromDbDate(e.date) > yearAgo)
    .reduce((sum, e) => sum + toHalalas(e.amount), 0);
  const card = "card panel";
  const grid = "grid gap-x-8 gap-y-4 sm:grid-cols-2 lg:grid-cols-3";

  return (
    <section data-testid="page-asset" data-asset-type={asset.type} className="flex flex-col gap-6">
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-line pb-4">
        <div className="flex flex-col gap-1">
          <Link href="/assets" className="text-xs text-gray-500 hover:text-brand">
            {t("register.title")}
          </Link>
          {asset.name ? (
            <>
              <h1 className="page-title" data-testid="asset-name">
                {asset.name}
              </h1>
              <bdi dir="ltr" className="code text-sm text-gray-600">
                {asset.code}
              </bdi>
            </>
          ) : (
            <h1 className="page-title" dir="ltr">
              {asset.code}
            </h1>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <Link
            href={`/assets/${id}/history`}
            data-testid="open-history"
            className="btn btn-secondary"
          >
            {t("history.open")}
          </Link>
          {can(user.role, "scenario:read") && (
            <Link
              href={`/assets/${id}/scenarios`}
              data-testid="open-scenarios"
              className="btn btn-secondary"
            >
              {t("scenarios.open")}
            </Link>
          )}
          {can(user.role, "review:read") && (
            <Link href={`/review/${id}`} data-testid="open-review" className="btn btn-secondary">
              {t("review.openReview")}
            </Link>
          )}
          {canWrite && (
            <Link
              href={`/assets/${id}/edit`}
              data-testid="edit-asset"
              className="btn btn-secondary"
            >
              {t("register.edit")}
            </Link>
          )}
          {canSend && <SendForReview assetId={asset.id} />}
        </div>
      </div>

      {asset.reviewStatus === "RETURNED" && (
        <div
          role="status"
          data-testid="returned-banner"
          className="rounded border border-amber-200 bg-amber-50 p-3 text-amber-900"
        >
          <p className="font-semibold">
            {t("review.returnedBanner", { name: returnedBy?.name ?? "—" })}
          </p>
          <p dir="auto" data-testid="returned-reason">
            {asset.returnReason}
          </p>
          <p className="text-sm">{t("review.returnedHint")}</p>
        </div>
      )}
      {asset.reviewStatus === "PENDING" && (
        <p
          data-testid="pending-banner"
          className="rounded border border-sky-200 bg-sky-50 p-3 text-sky-900"
        >
          {t("review.pendingBanner")}
        </p>
      )}

      <div className={card}>
        <h2 className="panel-title">{t("register.details")}</h2>
        <dl className={grid}>
          <Row
            label={t(shares ? "shares.leadOwner" : "assets.owner")}
            value={names.get(asset.ownerId)}
            testId="asset-owner"
          />
          <Row
            label={t("assets.type")}
            value={t(`assets.types.${asset.type}`)}
            testId="asset-type"
          />
          <Row
            label={t("assets.status")}
            value={
              <ReviewBadge
                status={asset.reviewStatus}
                label={t(`assets.reviewStatus.${asset.reviewStatus}`)}
              />
            }
            testId="review-status"
          />
          <Row label={t("assetForm.deedNumber")} value={asset.deedNumber} testId="deed-number" />
          <Row label={t("assets.city")} value={cityName(asset.city, locale)} testId="asset-city" />
          <Row label={t("assets.district")} value={asset.district} />
          <Row label={t("assetForm.areaSqm")} value={number(asset.areaSqm, 2)} />
          <Row
            label={t("assetForm.purchasePrice")}
            value={sar(asset.purchasePrice)}
            testId="purchase-price"
          />
          <Row
            label={t("assetForm.technicalCondition")}
            value={
              asset.technicalCondition &&
              t(`assetForm.technicalConditions.${asset.technicalCondition}`)
            }
            testId="technical-condition"
          />
          <Row
            label={t("assetForm.underDispute")}
            value={
              asset.underDispute ? (
                <span className="flex flex-wrap items-center gap-2">
                  <Badge tone="danger">{t("assetForm.yes")}</Badge>
                  {asset.disputeNote}
                </span>
              ) : (
                yesNo(asset.underDispute)
              )
            }
            testId="under-dispute"
          />
          {canSeeRisk && (
            <Row
              label={t("classification.assetLine")}
              testId="asset-classification"
              value={
                classified ? (
                  <span className="flex flex-col gap-1">
                    <span className="flex flex-wrap items-center gap-2">
                      <StatusBadge status={classified.status} />
                      <Link href="/classification" className="link text-xs">
                        {t("classification.seeAll")}
                      </Link>
                    </span>
                    {classified.proposedAction && (
                      <span className="text-gray-700">{classified.proposedAction}</span>
                    )}
                  </span>
                ) : (
                  t("classification.assetAwaiting")
                )
              }
            />
          )}
          <Row
            label={t("assets.agent")}
            value={agent?.name ?? t("assets.unassigned")}
            testId="assigned-agent"
          />
        </dl>
      </div>

      {(shares || can(user.role, "asset:shares")) && (
        <div className={card} data-testid="asset-shares">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="panel-title">{t("shares.panel")}</h2>
            {can(user.role, "asset:shares") && (
              <Link
                href={`/assets/${id}/shares`}
                data-testid="edit-shares"
                className="btn btn-secondary"
              >
                {t(shares ? "shares.edit" : "shares.addCoOwners")}
              </Link>
            )}
          </div>
          {shares ? (
            <table className="data-table mt-3">
              <thead>
                <tr>
                  <th scope="col">{t("shares.owner")}</th>
                  <th scope="col">{t("shares.parts")}</th>
                  <th scope="col">{t("shares.percent")}</th>
                </tr>
              </thead>
              <tbody>
                {shares.rows.map((r) => (
                  <tr key={r.ownerId} data-testid="asset-share-row">
                    <td>
                      {names.get(r.ownerId) ?? "—"}
                      {r.ownerId === asset.ownerId && (
                        <span className="ms-2 text-xs text-gray-600">{t("shares.lead")}</span>
                      )}
                    </td>
                    <td className="num">
                      {t("shares.partOf", { parts: r.parts, total: shares.total })}
                    </td>
                    <td className="num">
                      {new Intl.NumberFormat(locale === "ar" ? "ar-SA-u-nu-latn" : "en-SA", {
                        style: "percent",
                        maximumFractionDigits: 2,
                      }).format(sharePercent(r.parts, shares.total) / 100)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            <p className="mt-2 text-sm text-gray-600" data-testid="shares-whole">
              {t("shares.whole", { name: names.get(asset.ownerId) ?? "—" })}
            </p>
          )}
        </div>
      )}

      <div className={card} data-testid="type-details">
        <h2 className="panel-title">{t("register.typeDetails")}</h2>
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
              <Row label={t("assetForm.land.pricePerSqm")} value={sar(land.pricePerSqm)} />
              {landFee && (
                <Row
                  label={t("whiteLand.assetLine")}
                  testId="white-land-fee"
                  value={
                    <span className="flex flex-wrap items-center gap-2">
                      {feeText}
                      <Link href="/fees" className="link text-xs">
                        {t("whiteLand.seeAll")}
                      </Link>
                    </span>
                  }
                />
              )}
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
              <Row
                label={t("assetForm.warehouse.marketValue")}
                value={sar(warehouse.marketValue)}
              />
            </>
          )}
          {restHouse && (
            <Row label={t("assetForm.restHouse.marketValue")} value={sar(restHouse.marketValue)} />
          )}
          {building && (
            <>
              <Row label={t("assetForm.building.floors")} value={building.floors} />
              <Row label={t("assetForm.building.unitsCount")} value={building.unitsCount} />
              <Row label={t("assetForm.building.yearBuilt")} value={building.yearBuilt} />
              <Row label={t("assetForm.building.marketValue")} value={sar(building.marketValue)} />
              {vacantFee && (
                <Row
                  label={t("vacantFee.assetLine")}
                  testId="vacant-fee"
                  value={
                    <span className="flex flex-wrap items-center gap-2">
                      <VacantStatus fee={vacantFee} locale={locale} />
                      <Link href="/fees" className="link text-xs">
                        {t("whiteLand.seeAll")}
                      </Link>
                    </span>
                  }
                />
              )}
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
            <div className="flex items-center gap-4">
              {/* Every unit's QR sheet in one print job (design gap D19). */}
              {can(user.role, "maintenance:work") && units.some((u) => u.maintenanceToken) && (
                <Link href={`/assets/${id}/qr`} data-testid="print-all-qr" className="link">
                  {t("qrSheet.printAll")}
                </Link>
              )}
              {/* A rest house has only its built-in unit (decided 16 December 2026). */}
              {canWrite && asset.type !== "REST_HOUSE" && (
                <Link href={`/assets/${id}/units/new`} data-testid="add-unit" className="link">
                  {t("register.addUnit")}
                </Link>
              )}
            </div>
          </div>
          {units.length === 0 ? (
            <p className="text-sm text-gray-600">{t("register.noUnits")}</p>
          ) : (
            <table className="data-table">
              <thead>
                <tr>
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
                  <tr key={u.id} data-testid="unit-row" data-code={u.code}>
                    <td className="p-1" dir="ltr">
                      <Link
                        href={`/assets/${id}/units/${u.id}`}
                        data-testid="unit-link"
                        className="link"
                      >
                        <span className="code">{u.code}</span>
                      </Link>
                    </td>
                    <td className="p-1">{t(`unitForm.types.${u.type}`)}</td>
                    <td className="p-1">{number(u.areaSqm, 2) ?? "—"}</td>
                    <td
                      className="p-1"
                      data-testid="unit-occupancy"
                      data-short-term={nightlyUnits.has(u.id) ? "yes" : "no"}
                    >
                      {nightlyUnits.has(u.id)
                        ? t("shortTerm.title")
                        : t(`unitForm.occupancyValues.${occupancy.get(u.id)!.occupancy}`)}
                    </td>
                    <td className="p-1" dir="ltr">
                      {(!nightlyUnits.has(u.id) && occupancy.get(u.id)!.vacancyStartDate) || "—"}
                    </td>
                    {canWrite && (
                      <td className="p-1">
                        <Link href={`/assets/${id}/units/${u.id}/edit`} className="link">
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

      <div className={card} data-testid="attachments-section">
        <h2 className="panel-title">{t("attachments.title")}</h2>
        {photos.length > 0 && (
          <ul className="mb-4 flex flex-wrap gap-3" aria-label={t("attachments.photos")}>
            {photos.map((p) => (
              <li key={p.id}>
                <a href={`/api/attachments/${p.id}`} target="_blank" rel="noopener">
                  {/* eslint-disable-next-line @next/next/no-img-element -- served by our permission-checked route */}
                  <img
                    src={`/api/attachments/${p.id}`}
                    alt={p.fileName}
                    data-testid="photo-thumb"
                    className="h-28 w-40 rounded object-cover"
                    loading="lazy"
                  />
                </a>
              </li>
            ))}
          </ul>
        )}
        {attachments.length === 0 ? (
          <p className="text-sm text-gray-600">{t("attachments.empty")}</p>
        ) : (
          <table className="data-table">
            <thead>
              <tr>
                <th className="py-1 text-start">{t("attachments.kind")}</th>
                <th className="py-1 text-start">{t("attachments.file")}</th>
                <th className="py-1 text-start">{t("attachments.size")}</th>
                <th className="py-1 text-start">{t("attachments.uploadedAt")}</th>
                <th className="py-1 text-start">{t("attachments.uploadedBy")}</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {attachments.map((a) => (
                <tr key={a.id} data-testid="attachment-row" data-kind={a.kind}>
                  <td className="py-1">{t(`attachments.kinds.${a.kind}`)}</td>
                  <td className="py-1" dir="auto" data-testid="attachment-name">
                    {a.fileName}
                  </td>
                  <td className="py-1" dir="ltr">
                    {size(a.sizeBytes)}
                  </td>
                  <td className="py-1">{date(a.uploadedAt)}</td>
                  <td className="py-1">
                    {(a.uploadedById && uploaders.get(a.uploadedById)) ?? "—"}
                  </td>
                  <td className="py-1">
                    <a
                      href={`/api/attachments/${a.id}`}
                      target="_blank"
                      rel="noopener"
                      className="link"
                    >
                      {t("attachments.open")}
                    </a>
                    <span className="mx-2 text-gray-400">·</span>
                    <a href={`/api/attachments/${a.id}?download=1`} className="link">
                      {t("attachments.download")}
                    </a>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        {canWrite && (
          <UploadForm assetId={asset.id} maxMb={Math.round(maxUploadBytes() / 1024 / 1024)} />
        )}
      </div>

      {canSeeExpenses && (
        <div className={card} id="expenses" data-testid="expenses-section">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h2 className="panel-title">{t("expenses.title")}</h2>
            <p className="text-sm text-gray-600">
              {t("expenses.total12")}:{" "}
              <strong data-testid="expenses-total" data-halalas={total12Halalas}>
                {<Money halalas={total12Halalas} locale={locale} />}
              </strong>
            </p>
          </div>
          {expenses.length === 0 ? (
            <p className="text-sm text-gray-600" data-testid="expenses-empty">
              {t("expenses.empty")}
            </p>
          ) : (
            <table className="data-table">
              <thead>
                <tr>
                  <th className="py-1 text-start">{t("expenses.date")}</th>
                  <th className="py-1 text-start">{t("expenses.type")}</th>
                  <th className="py-1 text-start">{t("expenses.amount")}</th>
                  {expenseUnits.length > 0 && (
                    <th className="py-1 text-start">{t("expenses.unit")}</th>
                  )}
                  <th className="py-1 text-start">{t("expenses.note")}</th>
                  <th className="py-1 text-start">{t("expenses.receipts")}</th>
                  {canWriteExpenses && <th />}
                </tr>
              </thead>
              <tbody>
                {expenses.map((e) => (
                  <tr key={e.id} data-testid="expense-row" data-id={e.id} data-type={e.type}>
                    <td className="py-1" dir="ltr">
                      {fromDbDate(e.date)}
                    </td>
                    <td className="py-1">
                      <PeekLink
                        kind="expense"
                        id={e.id}
                        href={`/peek/expense/${e.id}`}
                        className="link"
                        data-testid="expense-open"
                      >
                        {t(`expenses.types.${e.type}`)}
                      </PeekLink>
                    </td>
                    <td className="py-1" data-testid="expense-amount">
                      {sar(e.amount)}
                    </td>
                    {expenseUnits.length > 0 && (
                      <td className="py-1" data-testid="expense-unit">
                        {unitCode(e.unitId)}
                      </td>
                    )}
                    <td className="py-1" dir="auto">
                      {e.note ?? "—"}
                    </td>
                    <td className="py-1">
                      {receiptsOf(e.id).length === 0
                        ? t("expenses.noReceipt")
                        : receiptsOf(e.id).map((r, i) => (
                            <a
                              key={r.id}
                              href={`/api/attachments/${r.id}`}
                              target="_blank"
                              rel="noopener"
                              className="link me-2"
                              data-testid="expense-receipt"
                            >
                              {t("expenses.receipt")} {i + 1}
                            </a>
                          ))}
                    </td>
                    {canWriteExpenses && (
                      <td className="py-1">
                        <ExpenseForm
                          assetId={asset.id}
                          today={today}
                          maxMb={Math.round(maxUploadBytes() / 1024 / 1024)}
                          expense={{
                            id: e.id,
                            type: e.type,
                            date: fromDbDate(e.date),
                            amount: e.amount.toString(),
                            note: e.note,
                            unitId: e.unitId,
                          }}
                          units={expenseUnits}
                        />
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          {canWriteExpenses && (
            <ExpenseForm
              assetId={asset.id}
              today={today}
              maxMb={Math.round(maxUploadBytes() / 1024 / 1024)}
              units={expenseUnits}
            />
          )}
        </div>
      )}

      <ComplianceSection db={db} user={user} assetId={asset.id} unitId={null} today={today} />

      <div className={card} data-testid="location-section">
        <h2 className="panel-title">{t("register.location")}</h2>
        {asset.latitude !== null && asset.longitude !== null ? (
          <>
            <p dir="ltr" data-testid="coordinates" className="mb-3 text-start">
              {asset.latitude.toString()}, {asset.longitude.toString()}
            </p>
            {mapFiles.length > 0 ? (
              <AssetMap
                files={mapFiles}
                latitude={Number(asset.latitude)}
                longitude={Number(asset.longitude)}
                locale={locale}
                label={t("register.map")}
                failedText={t("register.mapFailed")}
              />
            ) : (
              <p className="text-sm text-gray-600" data-testid="map-not-installed">
                {t("register.mapNotInstalled")}
              </p>
            )}
          </>
        ) : (
          <p className="text-sm text-gray-600" data-testid="no-location">
            {t("register.noLocation")}
          </p>
        )}
      </div>

      {can(user.role, "asset:assign") && (
        <AssignAgentForm
          assetId={asset.id}
          agents={agents.map((a) => ({ id: a.id, name: a.name }))}
        />
      )}

      <AssetActivity db={db} assetId={asset.id} holders={names} />
    </section>
  );
}
