import Link from "next/link";
import { getLocale, getTranslations } from "next-intl/server";
import { AccessDenied } from "@/components/access-denied";
import { FIELD_LABELS } from "@/components/ai-reading/labels";
import { pageAccess } from "@/lib/authz/guard";
import { accuracyReport, share, type Tally } from "@/lib/ai-reading/report";

/**
 * AI reading accuracy (Phase 6 "done when"): the share of AI-read values the
 * reviewers marked correct, per entry and in total, and the call log totals.
 */
export default async function AiReadingPage() {
  const { allowed, db } = await pageAccess("ai:report", "ai-reading");
  if (!allowed) return <AccessDenied />;
  const t = await getTranslations();
  const locale = await getLocale();
  const report = await accuracyReport(db);
  const number = new Intl.NumberFormat(locale === "ar" ? "ar-SA-u-nu-latn" : "en-GB");
  const date = new Intl.DateTimeFormat(locale === "ar" ? "ar-SA-u-ca-gregory-nu-latn" : "en-GB", {
    dateStyle: "medium",
    timeZone: "Asia/Riyadh",
  });
  const pct = (tally: Tally) => {
    const s = share(tally);
    return s === null ? "—" : `${s}%`;
  };
  const card = "rounded-lg bg-white p-4 shadow-sm";
  const row = (label: string, tally: Tally, testId?: string) => (
    <tr key={label} className="border-b" data-testid={testId}>
      <td className="p-2">{label}</td>
      <td className="p-2" data-testid="marked">
        {number.format(tally.marked)}
      </td>
      <td className="p-2" data-testid="correct">
        {number.format(tally.correct)}
      </td>
      <td className="p-2 font-semibold" data-testid="share">
        <bdi dir="ltr">{pct(tally)}</bdi>
      </td>
    </tr>
  );
  const head = (
    <thead>
      <tr className="border-b text-gray-600">
        <th className="p-2 text-start" />
        <th className="p-2 text-start">{t("aiReport.marked")}</th>
        <th className="p-2 text-start">{t("aiReport.correct")}</th>
        <th className="p-2 text-start">{t("aiReport.share")}</th>
      </tr>
    </thead>
  );

  return (
    <section data-testid="page-ai-reading" className="flex flex-col gap-4">
      <h1 className="text-2xl font-semibold">{t("aiReport.title")}</h1>
      <p className="text-sm text-gray-600">{t("aiReport.note")}</p>

      <div className={card}>
        <h2 className="mb-2 font-semibold">{t("aiReport.summary")}</h2>
        <table className="w-full text-start">
          {head}
          <tbody>
            {row(t("aiReport.all"), report.total, "total")}
            {row(t("aiReading.kinds.DEED"), report.byKind.DEED, "deeds")}
            {row(t("aiReading.kinds.LEASE"), report.byKind.LEASE, "leases")}
            {row(t("aiReport.high"), report.byBand.high, "high")}
            {row(t("aiReport.low"), report.byBand.low, "low")}
          </tbody>
        </table>
      </div>

      <div className={card}>
        <h2 className="mb-2 font-semibold">{t("aiReport.byField")}</h2>
        <table className="w-full text-start">
          {head}
          <tbody>
            {report.byField.map(({ field, tally }) =>
              row(t(FIELD_LABELS[field] ?? "aiReport.otherField"), tally),
            )}
          </tbody>
        </table>
      </div>

      <div className={card}>
        <h2 className="mb-2 font-semibold">{t("aiReport.byEntry")}</h2>
        {report.entries.length === 0 ? (
          <p className="text-sm text-gray-600" data-testid="no-entries">
            {t("aiReport.none")}
          </p>
        ) : (
          <table className="w-full text-start">
            <thead>
              <tr className="border-b text-gray-600">
                <th className="p-2 text-start">{t("aiReport.asset")}</th>
                <th className="p-2 text-start">{t("aiReport.sent")}</th>
                <th className="p-2 text-start">{t("aiReport.marked")}</th>
                <th className="p-2 text-start">{t("aiReport.correct")}</th>
                <th className="p-2 text-start">{t("aiReport.share")}</th>
              </tr>
            </thead>
            <tbody>
              {report.entries.map((e) => (
                <tr key={e.submissionId} className="border-b" data-testid="entry-row">
                  <td className="p-2">
                    {e.assetId ? (
                      <Link href={`/assets/${e.assetId}`} className="text-brand underline">
                        <bdi dir="ltr">{e.assetCode}</bdi>
                      </Link>
                    ) : (
                      "—"
                    )}
                  </td>
                  <td className="p-2">{date.format(e.sentAt)}</td>
                  <td className="p-2">{number.format(e.tally.marked)}</td>
                  <td className="p-2">{number.format(e.tally.correct)}</td>
                  <td className="p-2 font-semibold">
                    <bdi dir="ltr">{pct(e.tally)}</bdi>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      <div className={card} data-testid="call-totals">
        <h2 className="mb-2 font-semibold">{t("aiReport.calls")}</h2>
        <dl className="grid grid-cols-[auto_1fr] gap-x-6 gap-y-1">
          <dt className="text-gray-600">{t("aiReport.filesRead")}</dt>
          <dd>{number.format(report.calls.files)}</dd>
          <dt className="text-gray-600">{t("aiReport.callCount")}</dt>
          <dd>{number.format(report.calls.calls)}</dd>
          <dt className="text-gray-600">{t("aiReport.failed")}</dt>
          <dd>{number.format(report.calls.failed)}</dd>
          <dt className="text-gray-600">{t("aiReport.tokens")}</dt>
          <dd>
            <bdi dir="ltr">
              {number.format(report.calls.inputTokens)} / {number.format(report.calls.outputTokens)}
            </bdi>
          </dd>
        </dl>
      </div>
    </section>
  );
}
