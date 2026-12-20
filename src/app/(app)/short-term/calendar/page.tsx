import Link from "next/link";
import { getLocale, getTranslations } from "next-intl/server";
import { AccessDenied } from "@/components/access-denied";
import { CalendarLinkButtons } from "@/components/calendar/link-buttons";
import { CalendarLinkForm } from "@/components/calendar/link-form";
import { Badge, PageHeader, Panel, Stat } from "@/components/ui";
import { pageAccess } from "@/lib/authz/guard";
import { can } from "@/lib/authz/permissions";
import {
  comingNights,
  findClashes,
  maskedLink,
  refreshStaleLinks,
  takenNights,
} from "@/lib/calendar/service";
import { calendarFetcher } from "@/lib/calendar/source";
import { withoutValues } from "@/lib/db/errors";
import { getCalendarDb } from "@/lib/db/scoped";
import { addDays, daysBetween, todayInRiyadh } from "@/lib/leases/dates";
import { isolateDate } from "@/lib/leases/format";

/** The page waits this long for downloads; slower ones finish behind it. */
const WAIT_MS = 8_000;
const WINDOW_DAYS = 30;

async function refreshInTime(organizationId: string) {
  const work = refreshStaleLinks(getCalendarDb(organizationId), calendarFetcher()).catch((err) => {
    const safe = withoutValues(err);
    console.error("calendar refresh failed:", safe instanceof Error ? safe.message : "error");
  });
  await Promise.race([work, new Promise((done) => setTimeout(done, WAIT_MS))]);
}

/**
 * Booking apps' calendars for short-term units (after-pilot item 14): the
 * nights each app shows as taken, refreshed every few hours from the links
 * the manager pasted. Dates only; income and the official occupancy figure
 * stay with the statements on /short-term.
 */
export default async function CalendarPage() {
  const { allowed, db, user } = await pageAccess("shortterm:read", "calendar");
  if (!allowed) return <AccessDenied />;
  const t = await getTranslations("shortTerm.calendar");
  const locale = await getLocale();
  const manage = can(user.role, "shortterm:write");
  await refreshInTime(user.organizationId);

  const today = todayInRiyadh();
  const [links, nights, open] = await Promise.all([
    db.calendarLink.findMany({
      orderBy: [{ unitId: "asc" }, { createdAt: "asc" }],
      select: {
        id: true,
        unitId: true,
        host: true,
        url: true,
        lastFetchedAt: true,
        lastProblem: true,
      },
    }),
    comingNights(db, today),
    db.shortTermPeriod.findMany({ where: { endDate: null }, select: { unitId: true } }),
  ]);
  const unitIds = [...new Set([...links.map((l) => l.unitId), ...open.map((p) => p.unitId)])];
  const units = await db.unit.findMany({
    where: { id: { in: unitIds } },
    select: { id: true, code: true, assetId: true, asset: { select: { code: true, name: true } } },
  });
  const unitOf = new Map(units.map((u) => [u.id, u]));
  const label = (unitId: string) => {
    const u = unitOf.get(unitId);
    return u ? `${u.asset.code} / ${u.code}` : "";
  };
  const clashes = findClashes(nights);
  const taken = takenNights(nights, today, addDays(today, WINDOW_DAYS));
  const linkedUnits = [...new Set(links.map((l) => l.unitId))];
  const takenTotal = linkedUnits.reduce((sum, id) => sum + (taken.get(id) ?? 0), 0);
  const failing = links.filter((l) => l.lastProblem).length;
  const when = (d: Date) =>
    new Intl.DateTimeFormat(locale === "ar" ? "ar-SA-u-ca-gregory-nu-latn" : "en-GB", {
      dateStyle: "medium",
      timeStyle: "short",
      timeZone: "Asia/Riyadh",
    }).format(d);
  const unitCell = (unitId: string) => {
    const u = unitOf.get(unitId);
    if (!u) return null;
    return (
      <Link href={`/assets/${u.assetId}/units/${u.id}`} className="link font-mono">
        <bdi dir="ltr">{label(unitId)}</bdi>
      </Link>
    );
  };
  const options = open
    .filter((p) => unitOf.has(p.unitId))
    .map((p) => ({ value: p.unitId, label: label(p.unitId) }))
    .sort((a, b) => a.label.localeCompare(b.label));

  return (
    <section data-testid="page-calendar" className="flex flex-col gap-6">
      <PageHeader title={t("title")} lead={t("lead")} />
      <p className="text-sm text-gray-700" data-testid="calendar-note">
        {t("note")}
      </p>

      {links.length === 0 ? (
        <Panel>
          <p className="text-center text-sm text-gray-600" data-testid="calendar-none">
            {manage ? t("noneManager") : t("none")}
          </p>
        </Panel>
      ) : (
        <>
          <div className="grid gap-4 sm:grid-cols-3">
            <Stat
              label={t("linkedUnits")}
              value={linkedUnits.length}
              note={t("linksCount", { count: links.length })}
              testId="calendar-units"
            />
            <Stat
              label={t("takenNext", { days: WINDOW_DAYS })}
              value={takenTotal}
              note={t("takenOf", { nights: linkedUnits.length * WINDOW_DAYS })}
              testId="calendar-taken"
            />
            <Stat
              label={t("clashes")}
              value={clashes.length}
              note={failing > 0 ? t("failing", { count: failing }) : t("allRead")}
              testId="calendar-clashes"
            />
          </div>

          {clashes.length > 0 && (
            <Panel title={t("clashTitle")} lead={t("clashLead")} flush testId="calendar-clash-list">
              <table className="data-table">
                <thead>
                  <tr>
                    <th scope="col">{t("unit")}</th>
                    <th scope="col">{t("apps")}</th>
                    <th scope="col">{t("from")}</th>
                    <th scope="col">{t("to")}</th>
                    <th scope="col" className="num">
                      {t("nights")}
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {clashes.map((c, i) => (
                    <tr key={i} data-testid="calendar-clash-row" data-unit={label(c.unitId)}>
                      <td>{unitCell(c.unitId)}</td>
                      <td>
                        <bdi dir="ltr">{c.hosts.join(" + ")}</bdi>
                      </td>
                      <td>{isolateDate(c.start)}</td>
                      <td>{isolateDate(c.end)}</td>
                      <td className="num">{daysBetween(c.start, c.end)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </Panel>
          )}

          <Panel title={t("comingTitle")} lead={t("comingLead")} flush testId="calendar-nights">
            {nights.length === 0 ? (
              <p className="p-5 text-center text-sm text-gray-600" data-testid="calendar-empty">
                {t("noNights")}
              </p>
            ) : (
              <table className="data-table">
                <thead>
                  <tr>
                    <th scope="col">{t("unit")}</th>
                    <th scope="col">{t("app")}</th>
                    <th scope="col">{t("from")}</th>
                    <th scope="col">{t("to")}</th>
                    <th scope="col" className="num">
                      {t("nights")}
                    </th>
                    <th scope="col">{t("kind")}</th>
                  </tr>
                </thead>
                <tbody>
                  {nights.map((n, i) => (
                    <tr
                      key={i}
                      data-testid="calendar-night-row"
                      data-unit={label(n.unitId)}
                      data-kind={n.kind}
                      data-nights={daysBetween(n.start, n.end)}
                    >
                      <td>{unitCell(n.unitId)}</td>
                      <td>
                        <bdi dir="ltr">{n.host}</bdi>
                      </td>
                      <td>{isolateDate(n.start)}</td>
                      <td>{isolateDate(n.end)}</td>
                      <td className="num">{daysBetween(n.start, n.end)}</td>
                      <td>
                        <Badge
                          tone={
                            n.kind === "RESERVED"
                              ? "success"
                              : n.kind === "CLOSED"
                                ? "neutral"
                                : "info"
                          }
                        >
                          {t(`kinds.${n.kind}`)}
                        </Badge>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </Panel>

          <Panel title={t("linksTitle")} lead={t("linksLead")} flush testId="calendar-links">
            <table className="data-table">
              <thead>
                <tr>
                  <th scope="col">{t("unit")}</th>
                  <th scope="col">{t("app")}</th>
                  {manage && <th scope="col">{t("link")}</th>}
                  <th scope="col">{t("lastRead")}</th>
                  <th scope="col">{t("state")}</th>
                  {manage && <th scope="col" className="print:hidden" />}
                </tr>
              </thead>
              <tbody>
                {links.map((l) => (
                  <tr key={l.id} data-testid="calendar-link-row" data-unit={label(l.unitId)}>
                    <td>{unitCell(l.unitId)}</td>
                    <td>
                      <bdi dir="ltr">{l.host}</bdi>
                    </td>
                    {manage && (
                      <td className="font-mono text-xs" data-testid="calendar-link-masked">
                        <bdi dir="ltr">{maskedLink(l.url)}</bdi>
                      </td>
                    )}
                    <td>{l.lastFetchedAt ? when(l.lastFetchedAt) : "—"}</td>
                    <td data-testid="calendar-link-state" data-problem={l.lastProblem ?? ""}>
                      {l.lastProblem ? (
                        <Badge tone="danger">{t(`problems.${l.lastProblem}`)}</Badge>
                      ) : l.lastFetchedAt ? (
                        <Badge tone="success">{t("read")}</Badge>
                      ) : (
                        <Badge tone="neutral">{t("notYet")}</Badge>
                      )}
                    </td>
                    {manage && (
                      <td className="print:hidden">
                        <CalendarLinkButtons linkId={l.id} />
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </Panel>
        </>
      )}

      {manage && (
        <Panel title={t("addTitle")} lead={t("addLead")} testId="calendar-add">
          {options.length === 0 ? (
            <p className="text-sm text-gray-600" data-testid="calendar-no-units">
              {t("noUnits")}
            </p>
          ) : (
            <CalendarLinkForm units={options} />
          )}
        </Panel>
      )}
    </section>
  );
}
