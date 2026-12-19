import "server-only";
import { getTranslations } from "next-intl/server";
import type { Permission } from "@/lib/authz/permissions";
import { classificationReport } from "@/lib/classification/service";
import { ownerDashboard } from "@/lib/dashboard/owner";
import { agentScorecards, shown } from "@/lib/dashboard/scorecards";
import type { ScopedDb } from "@/lib/db/scoped";
import { vacantFeeReport, whiteLandReport } from "@/lib/fees/queries";
import type { BuildingFee } from "@/lib/fees/vacant";
import type { DateText } from "@/lib/leases/dates";
import { leaseLists } from "@/lib/leases/lists";
import { netIncomeReport } from "@/lib/net-income/queries";
import { WHOLE, type ShareLens } from "@/lib/shares/lens";
import { compareReport } from "@/lib/compare/queries";
import { FIGURES, type FigureKey } from "@/lib/compare/report";
import { scenarioList } from "@/lib/scenarios/list";
import { monthOf, type MonthFigures } from "@/lib/shortterm/calc";
import { monthParam, shortTermReport } from "@/lib/shortterm/report";
import { monthEnd } from "@/lib/snapshots/months";
import type { TrendViewer } from "@/lib/snapshots/queries";
import type { ReportKey } from "./keys";
import type { CellInput, SheetSpec } from "./workbook";

/**
 * The Excel version of each report page (Phase 9, FR-18). Every report reads
 * the same functions as its page, through the user's scoped database, so the
 * file shows what the screen shows. Tenant names are never exported.
 */

type T = Awaited<ReturnType<typeof getTranslations>>;
/**
 * `lens`: an owner account's amounts on co-owned properties are its share.
 * `viewer`: the same for frozen months, by the shares frozen with each month.
 */
type Ctx = {
  db: ScopedDb;
  today: DateText;
  locale: string;
  t: T;
  lens: ShareLens;
  viewer: TrendViewer;
  /** The address's query, for reports with a choice such as a month. */
  query: URLSearchParams;
};
type Report = { permission: Permission; build: (ctx: Ctx) => Promise<SheetSpec[]> };

const sarHeader = (t: T, label: string) => t("export.inSar", { label });
const listOf = (locale: string, items: string[]) =>
  new Intl.ListFormat(locale, { type: "unit" }).format(items);

const dashboard: Report = {
  permission: "dashboard:read",
  async build({ db, today, t, lens }) {
    const d = await ownerDashboard(db, today, lens);
    const title = t("dashboard.title");
    const asOf = t("dashboard.asOf", { date: today });
    return [
      {
        name: t("dashboard.byCause"),
        title,
        notes: [asOf, t("dashboard.footnote")],
        columns: [
          { header: t("export.item"), kind: "text" },
          { header: sarHeader(t, t("export.amount")), kind: "money" },
          { header: t("export.share"), kind: "percent" },
        ],
        rows: d.causes.map((c) => [
          t(`dashboard.causes.${c.cause}`),
          c.halalas,
          d.atRiskHalalas === 0 ? null : Math.round((c.halalas / d.atRiskHalalas) * 100),
        ]),
        total: [t("dashboard.atRisk"), d.atRiskHalalas, null],
      },
      {
        name: t("dashboard.totalAssets"),
        title,
        notes: [asOf],
        columns: [
          { header: t("export.item"), kind: "text" },
          { header: t("export.value"), kind: "int" },
        ],
        rows: [
          [t("dashboard.totalAssets"), d.assetCount],
          // Rest houses are counted under buildings (decided 17 December 2026).
          [t("dashboard.types.LAND"), d.byType.LAND],
          [t("dashboard.types.WAREHOUSE"), d.byType.WAREHOUSE],
          [t("dashboard.types.BUILDING"), d.byType.BUILDING + d.byType.REST_HOUSE],
          [t("export.ofWhichRestHouses"), d.byType.REST_HOUSE],
          [sarHeader(t, t("dashboard.marketValue")), { kind: "money", value: d.valueHalalas }],
          [t("export.missingValue"), d.missingValue],
          [t("export.unitsTotal"), d.units],
          [t("dashboard.occupancy"), d.letUnits],
          [t("export.awaiting"), d.awaitingApproval],
        ],
      },
      {
        name: t("dashboard.topActions"),
        title,
        notes: [asOf],
        columns: [
          { header: t("classification.rank"), kind: "int" },
          { header: t("classification.asset"), kind: "code" },
          { header: t("classification.owner"), kind: "text" },
          { header: t("classification.status"), kind: "text" },
          { header: t("classification.action"), kind: "text" },
          { header: sarHeader(t, t("classification.valueAtRisk")), kind: "money" },
        ],
        rows: d.topActions.map((a, i) => [
          i + 1,
          a.code,
          a.ownerName,
          a.status === null
            ? t("classification.unclassified")
            : t(`classification.statuses.${a.status}`),
          a.proposedAction ?? t("classification.unclassified"),
          a.valueAtRiskHalalas,
        ]),
      },
    ];
  },
};

const scorecards: Report = {
  permission: "scorecards:read",
  async build({ db, today, locale, t }) {
    const { cards, withoutAgent } = await agentScorecards(db, today);
    const title = t("scorecards.title");
    const notes = [t("scorecards.asOf", { date: today }), t("scorecards.footnote")];
    if (withoutAgent > 0) notes.push(t("scorecards.withoutAgent", { count: withoutAgent }));
    return [
      {
        name: title,
        title,
        notes,
        columns: [
          { header: t("export.agent"), kind: "text" },
          { header: t("export.assetCount"), kind: "int" },
          { header: t("scorecards.collection"), kind: "percent" },
          { header: sarHeader(t, t("export.collected")), kind: "money" },
          { header: sarHeader(t, t("export.due")), kind: "money" },
          { header: t("scorecards.vacancy"), kind: "percent" },
          { header: t("export.vacantUnits"), kind: "int" },
          { header: t("export.units"), kind: "int" },
          { header: t("scorecards.completeness"), kind: "percent" },
          { header: t("export.completeAssets"), kind: "int" },
        ],
        rows: cards.map((c) => [
          c.name,
          c.assetCount,
          shown(c.collection.ratePercent),
          c.collection.collectedHalalas,
          c.collection.dueHalalas,
          shown(c.vacancyPercent),
          c.vacantUnits,
          c.units,
          shown(c.completenessPercent),
          c.completeAssets,
        ]),
      },
      {
        name: t("export.incomplete"),
        title,
        notes: [t("scorecards.asOf", { date: today })],
        columns: [
          { header: t("export.agent"), kind: "text" },
          { header: t("classification.asset"), kind: "code" },
          { header: t("export.missingFields"), kind: "text" },
        ],
        rows: cards.flatMap((c) =>
          c.incomplete.map((a) => [
            c.name,
            a.code,
            listOf(
              locale,
              a.missing.map((m) => t(`scorecards.missing.${m}`)),
            ),
          ]),
        ),
      },
    ];
  },
};

function vacantStatus(fee: BuildingFee, t: T, locale: string): string {
  switch (fee.status) {
    case "due":
      return t("vacantFee.status.legallyVacant");
    case "awaitingApproval":
      return t("vacantFee.status.awaitingApproval");
    case "partlyLet":
      return t("vacantFee.status.partlyLet", { let: fee.letUnits, units: fee.units });
    case "notYet":
      return t("vacantFee.status.notYet", { date: fee.dueFrom });
    case "noSettings":
      return t("vacantFee.status.noSettings");
    case "noCityRates":
      return t("vacantFee.status.noCityRates");
    case "missingData":
      return t("vacantFee.status.missingData", {
        fields: listOf(
          locale,
          fee.missing.map((m) =>
            m.field === "vacancyStartDate"
              ? t("vacantFee.missing.vacancyStartDate", { codes: listOf(locale, m.unitCodes) })
              : t(`vacantFee.missing.${m.field}`),
          ),
        ),
      });
  }
}

const fees: Report = {
  permission: "reports:read",
  async build({ db, today, locale, t, lens }) {
    const [land, vacant] = await Promise.all([
      whiteLandReport(db, today, undefined, lens),
      vacantFeeReport(db, today, undefined, lens),
    ]);
    const lead = t("whiteLand.pageLead", { date: today });
    const vacantNotes = [lead];
    const { settings } = vacant;
    vacantNotes.push(
      settings.ratePercent !== null && settings.legalMonths !== null
        ? t("vacantFee.lead", { months: settings.legalMonths })
        : t("vacantFee.noSettings"),
    );
    if (settings.ratePercent !== null) {
      const rate = t("vacantFee.rate", { rate: `${Number(settings.ratePercent)}%` });
      vacantNotes.push(settings.rateIsEstimate ? `${rate} (${t("vacantFee.estimate")})` : rate);
    }
    return [
      {
        name: t("whiteLand.title"),
        title: t("whiteLand.title"),
        notes: [
          lead,
          land.thresholdSqm === null
            ? t("whiteLand.noThreshold")
            : t("whiteLand.threshold", { area: Number(land.thresholdSqm).toLocaleString("en") }),
        ],
        columns: [
          { header: t("vacantFee.owner"), kind: "text" },
          { header: t("export.threshold"), kind: "text" },
          { header: t("whiteLand.code"), kind: "code" },
          { header: t("whiteLand.zone"), kind: "int" },
          { header: t("whiteLand.area"), kind: "decimal" },
          { header: sarHeader(t, t("whiteLand.price")), kind: "decimal" },
          { header: sarHeader(t, t("whiteLand.value")), kind: "money" },
          { header: t("whiteLand.rate"), kind: "percent" },
          { header: sarHeader(t, t("whiteLand.fee")), kind: "money" },
          { header: t("export.status"), kind: "text" },
        ],
        rows: land.owners
          .flatMap((owner) =>
            owner.plots.map((plot): CellInput[] => {
              const valued = plot.status === "due" || plot.status === "notDue";
              return [
                owner.ownerName,
                owner.meetsThreshold ? t("whiteLand.over") : t("whiteLand.notOver"),
                plot.code,
                plot.input.priorityCategory,
                plot.input.areaSqm,
                plot.input.pricePerSqm,
                valued ? plot.valueHalalas : null,
                valued ? plot.ratePercent : null,
                plot.status === "due" ? plot.feeHalalas : null,
                plot.status === "due"
                  ? null
                  : plot.status === "missingData"
                    ? t("whiteLand.status.missingData", {
                        fields: listOf(
                          locale,
                          plot.missing.map((m) => t(`whiteLand.missing.${m}`)),
                        ),
                      })
                    : plot.status === "noRate"
                      ? t("whiteLand.status.noRate", { zone: plot.priorityCategory })
                      : t(`whiteLand.status.${plot.status}`),
              ];
            }),
          )
          .concat(
            // Co-owned plots whose lead owner's group the viewer cannot read.
            land.coOwnedPending
              .filter((p) => !land.owners.some((o) => o.plots.some((q) => q.assetId === p.assetId)))
              .map((p): CellInput[] => [
                p.ownerName,
                null,
                p.code,
                null,
                null,
                null,
                null,
                null,
                null,
                t("whiteLand.status.coOwnedPending"),
              ]),
          ),
        total: [
          t("whiteLand.totalDue"),
          null,
          null,
          null,
          null,
          null,
          null,
          null,
          land.totalFeeHalalas,
        ],
      },
      {
        name: t("vacantFee.title"),
        title: t("vacantFee.title"),
        notes: vacantNotes,
        columns: [
          { header: t("vacantFee.building"), kind: "code" },
          { header: t("vacantFee.owner"), kind: "text" },
          { header: t("vacantFee.units"), kind: "int" },
          { header: sarHeader(t, t("vacantFee.value")), kind: "decimal" },
          { header: sarHeader(t, t("vacantFee.fee")), kind: "money" },
          { header: t("export.status"), kind: "text" },
        ],
        rows: vacant.buildings.map((b) => [
          b.code,
          b.ownerName,
          b.unitCount,
          b.marketValue,
          b.status === "due" ? b.feeHalalas : null,
          vacantStatus(b, t, locale),
        ]),
        total: [t("vacantFee.total"), null, null, null, vacant.totalFeeHalalas, null],
      },
    ];
  },
};

const classification: Report = {
  permission: "reports:read",
  async build({ db, today, t, lens }) {
    const report = await classificationReport(db, today, undefined, lens);
    const notes = [t("classification.lead", { date: today })];
    if (report.awaitingApproval > 0) {
      notes.push(t("classification.awaitingNote", { count: report.awaitingApproval }));
    }
    if (report.unclassified > 0) {
      notes.push(t("classification.unclassifiedNote", { count: report.unclassified }));
    }
    const sum = (pick: (a: (typeof report.assets)[number]) => number) =>
      report.assets.reduce((s, a) => s + pick(a), 0);
    return [
      {
        name: t("classification.title"),
        title: t("classification.title"),
        notes,
        columns: [
          { header: t("classification.rank"), kind: "int" },
          { header: t("classification.asset"), kind: "code" },
          { header: t("classification.owner"), kind: "text" },
          { header: t("classification.status"), kind: "text" },
          { header: t("classification.action"), kind: "text" },
          { header: sarHeader(t, t("classification.arrears")), kind: "money" },
          { header: sarHeader(t, t("classification.fees")), kind: "money" },
          { header: sarHeader(t, t("classification.valueAtRisk")), kind: "money" },
        ],
        rows: report.assets.map((a, i) => [
          i + 1,
          a.code,
          a.ownerName,
          a.status === null
            ? t("classification.unclassified")
            : t(`classification.statuses.${a.status}`),
          a.proposedAction,
          a.arrearsHalalas,
          a.feesHalalas,
          a.valueAtRiskHalalas,
        ]),
        total: [
          t("classification.totalAtRisk"),
          null,
          null,
          null,
          null,
          sum((a) => a.arrearsHalalas),
          sum((a) => a.feesHalalas),
          sum((a) => a.valueAtRiskHalalas),
        ],
      },
    ];
  },
};

const leases: Report = {
  permission: "leases:lists",
  async build({ db, today, t }) {
    // Rows carry the tenant's name for the screen; it is never written here.
    const { alerts, arrears, arrearsTotal, uncollected } = await leaseLists(db, today);
    const title = t("leaseLists.title");
    const asOf = t("leaseLists.asOf", { date: today });
    const where = [
      { header: t("leaseLists.asset"), kind: "code" as const },
      { header: t("leaseLists.unit"), kind: "code" as const },
    ];
    return [
      {
        name: t("leaseLists.alertsTitle"),
        title,
        notes: [asOf, t("leaseLists.alertsNote")],
        columns: [
          ...where,
          { header: t("leases.endDate"), kind: "date" },
          { header: t("leases.alert"), kind: "text" },
          { header: t("assets.status"), kind: "text" },
        ],
        rows: alerts.map((r) => [
          r.assetCode,
          r.unitCode,
          r.endDate,
          r.state === "ended"
            ? t("leaseLists.endedAgo", { days: -r.daysLeft })
            : t("leaseLists.endsIn", { days: r.daysLeft }),
          t(`assets.reviewStatus.${r.reviewStatus as "APPROVED"}`),
        ]),
      },
      {
        name: t("leaseLists.arrearsTitle"),
        title,
        notes: [asOf, t("leaseLists.approvedOnly")],
        columns: [
          ...where,
          { header: sarHeader(t, t("leases.ageing.upTo90")), kind: "money" },
          { header: sarHeader(t, t("leases.ageing.upTo365")), kind: "money" },
          { header: sarHeader(t, t("leases.ageing.over365")), kind: "money" },
          { header: sarHeader(t, t("leases.ageing.total")), kind: "money" },
        ],
        rows: arrears.map((r) => [
          r.assetCode,
          r.unitCode,
          r.ageing.upTo90,
          r.ageing.upTo365,
          r.ageing.over365,
          r.ageing.total,
        ]),
        total: [
          t("leaseLists.total"),
          null,
          arrearsTotal.upTo90,
          arrearsTotal.upTo365,
          arrearsTotal.over365,
          arrearsTotal.total,
        ],
      },
      {
        name: t("leaseLists.uncollectedTitle"),
        title,
        notes: [asOf, t("leaseLists.uncollectedNote")],
        columns: [
          ...where,
          { header: t("leases.startDate"), kind: "date" },
          { header: sarHeader(t, t("leaseLists.overdueSoFar")), kind: "money" },
          { header: sarHeader(t, t("leases.annualRent")), kind: "money" },
        ],
        rows: uncollected.map((r) => [
          r.assetCode,
          r.unitCode,
          r.startDate,
          r.ageing.total,
          r.annualRent,
        ]),
      },
    ];
  },
};

const ORDER = ["DRAFT", "PENDING", "RETURNED", "APPROVED"] as const;

const census: Report = {
  permission: "census:read",
  async build({ db, today, t }) {
    const groups = await db.asset.groupBy({ by: ["reviewStatus"], _count: { _all: true } });
    const total = groups.reduce((sum, g) => sum + g._count._all, 0);
    const sorted = [...groups].sort(
      (a, b) => ORDER.indexOf(a.reviewStatus) - ORDER.indexOf(b.reviewStatus),
    );
    return [
      {
        name: t("census.title"),
        title: t("census.title"),
        notes: [t("dashboard.asOf", { date: today }), t("census.byStatus")],
        columns: [
          { header: t("register.status"), kind: "text" },
          { header: t("census.count"), kind: "int" },
          { header: t("census.share"), kind: "percent" },
        ],
        rows: sorted.map((g) => [
          t(`assets.reviewStatus.${g.reviewStatus}`),
          g._count._all,
          total === 0 ? 0 : Math.round((g._count._all / total) * 100),
        ]),
        total: [t("census.total"), total, null],
      },
    ];
  },
};

const netIncome: Report = {
  permission: "reports:read",
  async build({ db, today, t, lens }) {
    const r = await netIncomeReport(db, today, null, lens);
    // The short-term column only when some property had short-term revenue.
    const st = r.hasShortTerm;
    const opt = <X>(on: boolean, x: X): X[] => (on ? [x] : []);
    return [
      {
        name: t("netIncome.title"),
        title: t("netIncome.title"),
        notes: [t("netIncome.period", { from: r.from, to: r.today }), t("netIncome.rule")],
        columns: [
          { header: t("netIncome.code"), kind: "code" },
          { header: t("netIncome.type"), kind: "text" },
          { header: t("netIncome.owner"), kind: "text" },
          { header: sarHeader(t, t("netIncome.collected")), kind: "money" as const },
          ...opt(st, { header: sarHeader(t, t("netIncome.shortTerm")), kind: "money" as const }),
          { header: sarHeader(t, t("netIncome.expenses")), kind: "money" as const },
          { header: sarHeader(t, t("netIncome.net")), kind: "money" },
          { header: sarHeader(t, t("netIncome.value")), kind: "money" },
          { header: t("netIncome.yieldOnValue"), kind: "percent" },
          { header: sarHeader(t, t("netIncome.purchasePrice")), kind: "money" },
          { header: t("netIncome.yieldOnCost"), kind: "percent" },
        ],
        rows: r.rows.map((a) => [
          a.code,
          t(`assets.types.${a.type}`),
          a.ownerName,
          a.collectedHalalas,
          ...opt(st, a.shortTermHalalas),
          a.expensesHalalas,
          a.netHalalas,
          a.valueHalalas,
          a.yieldOnValue,
          a.purchaseHalalas,
          a.yieldOnCost,
        ]),
        total: [
          t("netIncome.total"),
          null,
          null,
          r.totals.collectedHalalas,
          ...opt(st, r.totals.shortTermHalalas),
          r.totals.expensesHalalas,
          r.totals.netHalalas,
          r.totals.valueHalalas,
          r.totals.yieldOnValue,
          r.totals.purchaseHalalas,
          r.totals.yieldOnCost,
        ],
      },
    ];
  },
};

const compare: Report = {
  permission: "trends:read",
  async build({ db, t, viewer }) {
    const r = await compareReport(db, viewer);
    if (!r) return [];
    const money = (k: FigureKey) => k === "arrears" || k === "netIncome12";
    const kindOf = (k: FigureKey) => (money(k) ? "money" : "percent") as "money" | "percent";
    const cell = (k: FigureKey, v: number | null) =>
      v === null ? null : money(k) ? Math.round(v) : Math.round(v * 100) / 100;
    const header = (k: FigureKey) =>
      money(k) ? sarHeader(t, t(`compare.figures.${k}`)) : t(`compare.figures.${k}`);
    const month = t("compare.month", { month: r.month.slice(0, 7) });
    const alerts = {
      name: t("compare.sheetAlerts"),
      title: t("compare.alertsTitle"),
      notes: [month, t("compare.alertsLead", { date: monthEnd(r.month) })],
      columns: [
        { header: t("compare.property"), kind: "code" as const },
        { header: t("compare.type"), kind: "text" as const },
        { header: t("compare.figure"), kind: "text" as const },
        { header: t("compare.latest"), kind: "text" as const },
        { header: t("compare.average"), kind: "text" as const },
      ],
      rows: r.alerts.map((a) => [
        a.code,
        t(`assets.types.${a.assetType}`),
        t(`compare.figures.${a.figure}`),
        { kind: kindOf(a.figure), value: cell(a.figure, a.latest) },
        { kind: kindOf(a.figure), value: cell(a.figure, a.average) },
      ]),
    };
    const groups = r.groups.map((g) => ({
      name: t(`assets.types.${g.type}`),
      title: t("compare.title"),
      notes: [month, t("compare.rule")],
      columns: [
        { header: t("compare.property"), kind: "code" as const },
        { header: t("compare.owner"), kind: "text" as const },
        ...FIGURES.map((k) => ({ header: header(k), kind: kindOf(k) })),
      ],
      rows: g.properties.map((p) => [
        p.code,
        p.ownerName,
        ...FIGURES.map((k) => cell(k, p.figures[k])),
      ]),
      total: [t("compare.median"), null, ...FIGURES.map((k) => cell(k, g.median[k]))],
    }));
    const sheets = [alerts, ...groups];
    // Frozen months follow the shares frozen with the month, not today's lens.
    return r.byShare
      ? sheets.map((s) => ({ ...s, notes: [...s.notes, t("shares.byShareNoteMonths")] }))
      : sheets;
  },
};

const scenarios: Report = {
  permission: "scenario:read",
  async build({ db, today, t, lens }) {
    const { terms, properties } = await scenarioList(db, today, lens);
    if (properties.length === 0) return [];
    const ownerIds = [...new Set(properties.map((p) => p.ownerId))];
    const owners = await db.owner.findMany({
      where: { id: { in: ownerIds } },
      select: { id: true, name: true },
    });
    const ownerName = (id: string) => owners.find((o) => o.id === id)?.name ?? lens.name(id) ?? "";
    const notes = [
      terms.discountRatePercent === null
        ? t("scenarios.termsNoteNoRate", { years: terms.horizonYears ?? 0 })
        : t("scenarios.termsNote", {
            years: terms.horizonYears ?? 0,
            rate: terms.discountRatePercent,
          }),
      t("scenarios.startLead"),
    ];
    const pct = (v: number | null) => (v === null ? null : Math.round(v * 100) / 100);
    return [
      {
        name: t("scenarios.sheet"),
        title: t("scenarios.listTitle"),
        notes,
        columns: [
          { header: t("scenarios.property"), kind: "code" as const },
          { header: t("scenarios.owner"), kind: "text" as const },
          { header: t("scenarios.option"), kind: "text" as const },
          { header: t("scenarios.type"), kind: "text" as const },
          { header: sarHeader(t, t("scenarios.netCashCol")), kind: "money" as const },
          { header: sarHeader(t, t("scenarios.netCashChangeCol")), kind: "money" as const },
          { header: sarHeader(t, t("scenarios.npvCol")), kind: "money" as const },
          { header: sarHeader(t, t("scenarios.npvChangeCol")), kind: "money" as const },
          { header: t("scenarios.yieldCol"), kind: "percent" as const },
          { header: sarHeader(t, t("scenarios.settledNetCol")), kind: "money" as const },
          { header: t("scenarios.paybackCol"), kind: "int" as const },
        ],
        rows: properties.flatMap((p) =>
          p.options.map((o) => [
            p.code,
            ownerName(p.ownerId),
            o.kind === "KEEP" ? t("scenarios.kind.KEEP") : o.name,
            t(`scenarios.kind.${o.kind}`),
            o.netCash,
            o.netCashChange,
            o.npv,
            o.npvChange,
            pct(o.yieldOnValue),
            o.settledNet,
            o.paybackMonths,
          ]),
        ),
      },
    ];
  },
};

const shortTerm: Report = {
  permission: "shortterm:read",
  async build({ db, today, t, lens, query }) {
    const month = monthParam(query.get("month"), today) ?? monthOf(today);
    const r = await shortTermReport(db, month, today, lens);
    if (!r.hasUnits) return [];
    const title = t("shortTerm.report.title");
    const notes = [t("shortTerm.report.monthNote", { month }), t("shortTerm.report.rulesNote")];
    const pct = (v: number | null) => (v === null ? null : Math.round(v * 1000) / 10);
    const figureColumns = [
      { header: t("shortTerm.report.available"), kind: "int" as const },
      { header: t("shortTerm.report.booked"), kind: "int" as const },
      { header: t("shortTerm.report.occupancy"), kind: "percent" as const },
      { header: sarHeader(t, t("shortTerm.report.averageRate")), kind: "money" as const },
      { header: sarHeader(t, t("shortTerm.report.revenuePerNight")), kind: "money" as const },
      { header: sarHeader(t, t("shortTerm.report.gross")), kind: "money" as const },
      { header: sarHeader(t, t("shortTerm.report.commission")), kind: "money" as const },
      { header: sarHeader(t, t("shortTerm.report.netAfterCommission")), kind: "money" as const },
      { header: sarHeader(t, t("shortTerm.report.expenses")), kind: "money" as const },
      { header: sarHeader(t, t("shortTerm.report.netIncome")), kind: "money" as const },
    ];
    const figureCells = (f: MonthFigures): CellInput[] => [
      f.availableNights,
      f.bookedNights,
      pct(f.occupancy),
      f.averageRate,
      f.revenuePerNight,
      f.gross,
      f.commission,
      f.netAfterCommission,
      f.expenses,
      f.netIncome,
    ];
    return [
      {
        name: t("shortTerm.report.unitsSheet"),
        title,
        notes,
        columns: [
          { header: t("shortTerm.report.property"), kind: "code" as const },
          { header: t("shortTerm.report.unit"), kind: "code" as const },
          ...figureColumns,
        ],
        rows: r.units.map((u) => [u.assetCode, u.unitCode, ...figureCells(u.figures)]),
        total: [t("shortTerm.report.total"), null, ...figureCells(r.total)],
      },
      {
        name: t("shortTerm.report.platformsSheet"),
        title,
        notes,
        columns: [
          { header: t("shortTerm.report.platform"), kind: "text" as const },
          { header: t("shortTerm.report.booked"), kind: "int" as const },
          { header: sarHeader(t, t("shortTerm.report.gross")), kind: "money" as const },
          { header: t("shortTerm.report.shareOfRevenue"), kind: "percent" as const },
        ],
        rows: r.platforms.map((p) => [p.platform, p.nights, p.gross, pct(p.share)]),
      },
      {
        name: t("shortTerm.report.monthsSheet"),
        title,
        notes: [t("shortTerm.report.rulesNote")],
        columns: [{ header: t("shortTerm.report.month"), kind: "text" as const }, ...figureColumns],
        rows: r.trend.map((m) => [m.month, ...figureCells(m.figures)]),
      },
    ];
  },
};

export const REPORTS: Record<ReportKey, Report> = {
  dashboard,
  scorecards,
  fees,
  classification,
  leases,
  census,
  "net-income": netIncome,
  compare,
  scenarios,
  "short-term": shortTerm,
};

/** Reports whose amounts follow the viewer's share of co-owned properties. */
const BY_SHARE = new Set<ReportKey>([
  "dashboard",
  "fees",
  "classification",
  "net-income",
  "scenarios",
  "short-term",
]);

/** The report's sheets, in the user's language. */
export async function reportSheets(
  key: ReportKey,
  db: ScopedDb,
  today: DateText,
  locale: string,
  lens: ShareLens = WHOLE,
  viewer: TrendViewer = null,
  query: URLSearchParams = new URLSearchParams(),
) {
  const t = await getTranslations();
  const sheets = await REPORTS[key].build({ db, today, locale, t, lens, viewer, query });
  if (lens === WHOLE || !BY_SHARE.has(key)) return sheets;
  return sheets.map((s) => ({ ...s, notes: [...(s.notes ?? []), t("shares.byShareNote")] }));
}
