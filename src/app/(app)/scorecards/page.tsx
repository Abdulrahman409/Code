import { getLocale, getTranslations } from "next-intl/server";
import { AccessDenied } from "@/components/access-denied";
import { ExportButtons } from "@/components/export/export-buttons";
import { ReportLetterhead } from "@/components/export/report-letterhead";
import { pageAccess } from "@/lib/authz/guard";
import { can } from "@/lib/authz/permissions";
import { agentScorecards, allAgents, shown, type Scorecard } from "@/lib/dashboard/scorecards";
import { todayInRiyadh } from "@/lib/leases/dates";
import { formatSar, isolateDate } from "@/lib/leases/format";
import { Money } from "@/components/money";

/**
 * Agent scorecards (Phase 8, FR-16): one card per agent for the portfolio
 * manager. Rules: src/lib/dashboard/scorecards.ts.
 *
 * No targets are set for these figures, so nothing is coloured good or bad:
 * every bar is the same grey and the reader compares agents by length.
 * Percentages round to the nearest whole number, but 0% and 100% only show
 * when they are exact (0.4% shows as 1%, 99.6% as 99%).
 */
export default async function ScorecardsPage() {
  const { allowed, db, user } = await pageAccess("scorecards:read", "scorecards");
  if (!allowed) return <AccessDenied />;
  const t = await getTranslations("scorecards");
  const tl = await getTranslations("letterhead");
  const locale = await getLocale();
  const today = todayInRiyadh();
  const { cards, withoutAgent } = await agentScorecards(db, today);
  const sar = (halalas: number) => <Money halalas={halalas} locale={locale} />;
  const list = new Intl.ListFormat(locale, { type: "unit" });
  const all = allAgents(cards);
  const percent = (v: number | null) => {
    const n = shown(v);
    return n === null ? "—" : <bdi dir="ltr">{n}%</bdi>;
  };

  return (
    <section data-testid="page-scorecards" className="flex flex-col gap-4">
      <ReportLetterhead
        db={db}
        userName={user.name}
        report="scorecards"
        title={t("title")}
        period={tl("asOf", { date: isolateDate(today) })}
        figures={[
          { label: tl("scorecards.agents"), value: cards.length },
          { label: tl("scorecards.collection"), value: percent(all.collectionPercent) },
          { label: tl("scorecards.vacancy"), value: percent(all.vacancyPercent) },
          { label: tl("scorecards.completeness"), value: percent(all.completenessPercent) },
        ]}
      />
      <div className="flex items-baseline justify-between gap-4">
        <h1 className="page-title">{t("title")}</h1>
        <div className="flex items-center gap-3">
          <p className="text-sm text-gray-500">{t("asOf", { date: isolateDate(today) })}</p>
          {can(user.role, "reports:export") && <ExportButtons excel="scorecards" />}
        </div>
      </div>

      {withoutAgent > 0 && (
        <p className="text-sm text-amber-800" data-testid="without-agent">
          {t("withoutAgent", { count: withoutAgent })}
        </p>
      )}

      {cards.length === 0 ? (
        <div className="card p-8 text-center text-sm text-gray-600">{t("empty")}</div>
      ) : (
        <div className="grid gap-4 lg:grid-cols-2">
          {cards.map((c) => (
            <Card
              key={c.agentId}
              card={c}
              t={t}
              sar={(h: number) => formatSar(h, locale)}
              list={list}
            />
          ))}
        </div>
      )}

      <p className="text-xs text-gray-500">{t("footnote")}</p>
    </section>
  );
}

type T = Awaited<ReturnType<typeof getTranslations<"scorecards">>>;

function Card({
  card,
  t,
  sar,
  list,
}: {
  card: Scorecard;
  t: T;
  sar: (h: number) => string;
  list: Intl.ListFormat;
}) {
  const c = card.collection;
  return (
    <article
      className="card flex flex-col gap-4 p-5"
      data-testid="scorecard"
      data-agent={card.name}
    >
      <header className="flex items-baseline justify-between gap-2">
        <h2 className="card-title">{card.name}</h2>
        <p className="text-xs text-gray-500">{t("assets", { count: card.assetCount })}</p>
      </header>

      {card.assetCount === 0 ? (
        <p className="text-sm text-gray-600">{t("noAssets")}</p>
      ) : (
        <>
          <Measure
            label={t("collection")}
            testId="collection"
            percent={shown(c.ratePercent)}
            detail={
              c.ratePercent === null
                ? t("noDue")
                : t("collectionDetail", {
                    collected: sar(c.collectedHalalas),
                    due: sar(c.dueHalalas),
                  })
            }
          />
          <Measure
            label={t("vacancy")}
            testId="vacancy"
            percent={shown(card.vacancyPercent)}
            detail={
              card.vacancyPercent === null
                ? t("noUnits")
                : t("vacancyDetail", { vacant: card.vacantUnits, units: card.units })
            }
          />
          <Measure
            label={t("completeness")}
            testId="completeness"
            percent={shown(card.completenessPercent)}
            detail={t("completenessDetail", {
              complete: card.completeAssets,
              total: card.assetCount,
            })}
          />
          {card.incomplete.length > 0 && (
            <details className="text-sm" data-testid="incomplete">
              <summary className="cursor-pointer text-gray-700">
                {t("missingTitle", { count: card.incomplete.length })}
              </summary>
              <ul className="mt-2 flex flex-col gap-1 text-gray-600">
                {card.incomplete.map((a) => (
                  <li key={a.code} data-testid="incomplete-asset" data-code={a.code}>
                    <span dir="ltr" className="font-medium text-gray-800">
                      <span className="code">{a.code}</span>
                    </span>
                    {": "}
                    {list.format(a.missing.map((m) => t(`missing.${m}`)))}
                  </li>
                ))}
              </ul>
            </details>
          )}
        </>
      )}
    </article>
  );
}

function Measure({
  label,
  percent,
  detail,
  testId,
}: {
  label: string;
  percent: number | null;
  detail: string;
  testId: string;
}) {
  return (
    <div data-testid={testId} data-percent={percent ?? "none"}>
      <div className="flex items-baseline justify-between gap-2">
        <p className="text-sm text-gray-600">{label}</p>
        <p className="text-lg font-semibold text-gray-900 tabular-nums">
          {percent !== null && <span dir="ltr">{percent}%</span>}
        </p>
      </div>
      <div className="mt-1.5 h-1.5 overflow-hidden rounded-sm bg-gray-200" aria-hidden>
        <div className="bar h-full bg-gray-500" style={{ width: `${percent ?? 0}%` }} />
      </div>
      <p className="mt-1 text-xs text-gray-500">{detail}</p>
    </div>
  );
}
