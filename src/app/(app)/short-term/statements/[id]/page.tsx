import Link from "next/link";
import { getLocale, getTranslations } from "next-intl/server";
import { AccessDenied } from "@/components/access-denied";
import { Money } from "@/components/money";
import { StatementActions } from "@/components/shortterm/statement-actions";
import { StatementMappingForm } from "@/components/shortterm/statement-mapping-form";
import { PageHeader } from "@/components/ui";
import { pageAccess } from "@/lib/authz/guard";
import { cellText } from "@/lib/import/normalize";
import { daysBetween } from "@/lib/leases/dates";
import { isolateDate } from "@/lib/leases/format";
import {
  STATEMENT_FIELD_KEYS,
  missingStatementFields,
  type StatementIssue,
  type StatementRow,
} from "@/lib/shortterm/statement";
import {
  columnsOfBatch,
  planStatement,
  type StatementResult,
} from "@/lib/shortterm/statement-service";

type T = (key: string, values?: Record<string, string>) => string;

/** Mapping and preview before confirming; the report afterwards (item 11, step 2). */
export default async function StatementPage({ params }: PageProps<"/short-term/statements/[id]">) {
  const { allowed, db } = await pageAccess("shortterm:write", "statements");
  if (!allowed) return <AccessDenied />;
  const { id } = await params;
  const t = await getTranslations();
  const tr = t as unknown as T;
  const locale = await getLocale();

  const batch = await db.statementBatch.findFirst({ where: { id } });
  if (!batch || batch.status === "CANCELLED") {
    return (
      <p role="alert" data-testid="statement-not-found">
        {t("form.errors.notFound")}
      </p>
    );
  }

  const header = (
    <div className="flex flex-wrap items-baseline justify-between gap-4">
      <PageHeader title={t("import.batchTitle", { file: batch.fileName })} />
      <Link href="/short-term/statements" className="link">
        {t("shortTerm.statement.back")}
      </Link>
    </div>
  );

  if (batch.status === "CONFIRMED") {
    const result = batch.result as unknown as StatementResult;
    return (
      <section data-testid="statement-report" className="flex flex-col gap-6">
        {header}
        <p data-testid="statement-done" className="rounded bg-green-50 p-3 text-green-900">
          {t("shortTerm.statement.done", {
            new: String(result.counts.new),
            replace: String(result.counts.replace),
          })}
        </p>
        <Counts counts={result.counts} t={tr} />
        <Rows rows={result.rows} t={tr} locale={locale} />
      </section>
    );
  }

  const { sheet, headers, plan } = await planStatement(db, batch);
  const columns = columnsOfBatch(batch);
  const missing = missingStatementFields(columns, batch.defaultPlatform);
  const label = (f: string) => t(`shortTerm.statement.fields.${f}` as never);

  return (
    <section data-testid="statement-preview" className="flex flex-col gap-6">
      {header}
      <StatementMappingForm
        batchId={batch.id}
        sheet={sheet.sheetName}
        sheets={sheet.sheetNames}
        headerRow={batch.headerRow}
        // Rows after the header are bookings and may name guests: they show as numbers only.
        headerRows={sheet.rows.slice(0, 20).map((row, i) => ({
          value: String(i),
          label:
            i <= batch.headerRow
              ? `${i + 1}: ${row
                  .map((c) => cellText(c))
                  .filter(Boolean)
                  .slice(0, 4)
                  .join("، ")
                  .slice(0, 80)}`
              : String(i + 1),
        }))}
        columns={headers.map((h, index) => ({ index, header: h, field: columns[index] ?? "" }))}
        fields={STATEMENT_FIELD_KEYS.map((f) => ({ value: f, label: label(f) }))}
        defaultPlatform={batch.defaultPlatform ?? ""}
        unknownStatuses={plan.unknownStatuses}
      />

      {missing.length > 0 && (
        <p role="alert" data-testid="statement-missing" className="rounded bg-amber-50 p-3">
          {t("import.missingFields", { fields: missing.map(label).join("، ") })}
        </p>
      )}

      <h2 className="text-lg font-semibold">{t("import.previewTitle")}</h2>
      <Counts counts={plan.counts} t={tr} />
      <Rows rows={plan.rows} t={tr} locale={locale} />
      <StatementActions batchId={batch.id} canConfirm={missing.length === 0} />
    </section>
  );
}

function Counts({ counts, t }: { counts: StatementResult["counts"]; t: T }) {
  const keys = ["rows", "new", "replace", "unchanged", "rejected"] as const;
  return (
    <dl data-testid="statement-counts" className="grid grid-cols-2 gap-3 sm:grid-cols-5">
      {keys.map((k) => (
        <div key={k} className="card p-4" data-testid={`statement-count-${k}`}>
          <dt className="text-sm text-gray-600">{t(`shortTerm.statement.counts.${k}`)}</dt>
          <dd className="text-xl font-semibold">{counts[k]}</dd>
        </div>
      ))}
    </dl>
  );
}

function issueText(t: T, issue: StatementIssue) {
  const message = issue.message.startsWith("err.")
    ? t(`form.errors.${issue.message.slice(4)}`)
    : t(`shortTerm.statement.errors.${issue.message}`, { value: issue.value ?? "" });
  return issue.field ? `${t(`shortTerm.statement.fields.${issue.field}`)}: ${message}` : message;
}

function Rows({ rows, t, locale }: { rows: StatementRow[]; t: T; locale: string }) {
  const rejected = rows.filter((r) => r.status === "rejected");
  const accepted = rows.filter((r) => r.status !== "rejected");
  const converted = rows.filter((r) => r.converted.length > 0);
  return (
    <>
      {rejected.length > 0 && (
        <div className="flex flex-col gap-2">
          <h3 className="font-semibold">{t("import.rejectedTitle")}</h3>
          <table data-testid="statement-rejected" className="data-table card overflow-hidden">
            <thead>
              <tr>
                <th className="p-2 text-start">{t("import.row")}</th>
                <th className="p-2 text-start">{t("import.reasonColumn")}</th>
              </tr>
            </thead>
            <tbody>
              {rejected.map((r) => (
                <tr key={r.row} data-testid="statement-rejected-row" data-row={r.row}>
                  <td className="p-2">{r.row}</td>
                  <td className="p-2">{r.issues.map((i) => issueText(t, i)).join(" / ")}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {accepted.length > 0 && (
        <div className="flex flex-col gap-2">
          <h3 className="font-semibold">{t("shortTerm.statement.acceptedTitle")}</h3>
          <div className="overflow-x-auto">
            <table data-testid="statement-accepted" className="data-table card overflow-hidden">
              <thead>
                <tr>
                  <th className="p-2 text-start">{t("import.row")}</th>
                  <th className="p-2 text-start">{t("shortTerm.statement.fields.platform")}</th>
                  <th className="p-2 text-start">{t("shortTerm.statement.fields.reference")}</th>
                  <th className="p-2 text-start">{t("shortTerm.statement.fields.checkIn")}</th>
                  <th className="p-2 text-start">{t("shortTerm.statement.fields.nights")}</th>
                  <th className="p-2 text-start">{t("shortTerm.statement.fields.gross")}</th>
                  <th className="p-2 text-start">{t("shortTerm.statement.fields.commission")}</th>
                  <th className="p-2 text-start">{t("shortTerm.statement.outcome")}</th>
                </tr>
              </thead>
              <tbody>
                {accepted.map((r) => {
                  const b = r.booking!;
                  return (
                    <tr
                      key={r.row}
                      data-testid="statement-accepted-row"
                      data-row={r.row}
                      data-status={r.status}
                      data-reference={b.reference}
                    >
                      <td className="p-2">{r.row}</td>
                      <td className="p-2">{b.platform}</td>
                      <td className="p-2" dir="ltr">
                        {b.reference}
                      </td>
                      <td className="p-2">{isolateDate(b.checkIn)}</td>
                      <td className="p-2">
                        {b.cancelled
                          ? t("shortTerm.statement.statuses.CANCELLED")
                          : daysBetween(b.checkIn, b.checkOut)}
                      </td>
                      <td className="p-2">
                        <Money halalas={b.gross} locale={locale} />
                      </td>
                      <td className="p-2">
                        <Money halalas={b.commission} locale={locale} />
                      </td>
                      <td className="p-2">{t(`shortTerm.statement.outcomes.${r.status}`)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}
      {converted.length > 0 && (
        <div data-testid="statement-converted">
          <h3 className="font-semibold">{t("import.convertedTitle")}</h3>
          <ul className="list-disc ps-6">
            {converted.flatMap((r) =>
              r.converted.map((c) => (
                <li key={`${r.row}-${c.field}`}>
                  {t("import.convertedItem", {
                    row: String(r.row),
                    field: t(`shortTerm.statement.fields.${c.field}`),
                    hijri: `\u2066${c.hijri}\u2069`,
                    gregorian: `\u2066${c.gregorian}\u2069`,
                  })}
                </li>
              )),
            )}
          </ul>
        </div>
      )}
    </>
  );
}
