import Link from "next/link";
import { getLocale, getTranslations } from "next-intl/server";
import { AccessDenied } from "@/components/access-denied";
import { PageHeader } from "@/components/ui";
import { ImportActions } from "@/components/import/import-actions";
import { MappingForm } from "@/components/import/mapping-form";
import { pageAccess } from "@/lib/authz/guard";
import { cityName } from "@/lib/cities/list";
import { describeIssue, describeRow } from "@/lib/import/describe";
import { FIELDS_BY_KEY, IMPORT_FIELDS, type FieldKey } from "@/lib/import/fields";
import { cellText } from "@/lib/import/normalize";
import type { PlannedAsset, RowResult } from "@/lib/import/plan";
import { columnsOf, missingFields, planBatch, type ImportResult } from "@/lib/import/service";

/** Mapping and preview before confirming; the report afterwards. */
export default async function ImportBatchPage({ params }: PageProps<"/import/[id]">) {
  const { user, allowed, db } = await pageAccess("import:run", "import");
  if (!allowed) return <AccessDenied />;
  const { id } = await params;
  const t = await getTranslations();
  const locale = await getLocale();
  const translate = (key: string, values?: Record<string, string>) =>
    (t as unknown as T)(key, values);

  const batch = await db.importBatch.findFirst({ where: { id } });
  if (!batch || batch.status === "CANCELLED") {
    return (
      <p role="alert" data-testid="import-not-found">
        {t("form.errors.notFound")}
      </p>
    );
  }

  const header = (
    <div className="flex flex-wrap items-baseline justify-between gap-4">
      <PageHeader title={t("import.batchTitle", { file: batch.fileName })} />
      <Link href="/import" className="link">
        {t("import.backToList")}
      </Link>
    </div>
  );

  if (batch.status === "CONFIRMED") {
    const result = batch.result as unknown as ImportResult;
    return (
      <section data-testid="import-report" className="flex flex-col gap-6">
        {header}
        <p data-testid="import-done" className="rounded bg-green-50 p-3 text-green-900">
          {t("import.done", {
            assets: String(result.counts.assets),
            owners: String(result.counts.owners),
            duplicates: String(result.counts.duplicatesListed),
          })}
        </p>
        <Counts counts={result.counts} t={translate} />
        <RowTables rows={result.rows} t={translate} batchId={batch.id} />
      </section>
    );
  }

  const { grid, sheetName, sheetNames, headers, plan, unknownWords } = await planBatch(
    db,
    user,
    batch,
  );
  const columns = columnsOf(batch);
  const missing = missingFields(columns);
  const firstData = grid[batch.headerRow + 1] ?? [];
  const label = (f: FieldKey) => t(`import.fields.${f}` as never);

  return (
    <section data-testid="import-preview" className="flex flex-col gap-6">
      {header}
      <MappingForm
        batchId={batch.id}
        sheet={sheetName}
        sheets={sheetNames}
        headerRow={batch.headerRow}
        headerRows={grid.slice(0, 20).map((row, i) => ({
          value: String(i),
          label: `${i + 1}: ${row
            .map((c) => cellText(c))
            .filter(Boolean)
            .slice(0, 4)
            .join("، ")
            .slice(0, 80)}`,
        }))}
        columns={headers.map((h, index) => ({
          index,
          header: h,
          sample: cellText(firstData[index] ?? null).slice(0, 40),
          field: columns[index] ?? "",
        }))}
        fields={IMPORT_FIELDS.map((f) => ({ value: f.key, label: label(f.key) }))}
        defaultCity={batch.defaultCity ?? ""}
        unknownWords={Object.entries(unknownWords).map(([field, words]) => ({
          field,
          label: label(field as FieldKey),
          words: words ?? [],
          options: Object.keys(FIELDS_BY_KEY[field as FieldKey].values ?? {}).map((v) => ({
            value: v,
            label:
              field === "city" ? cityName(v, locale) : t(`import.values.${field}.${v}` as never),
          })),
        }))}
      />

      {missing.length > 0 && (
        <p role="alert" data-testid="import-missing" className="rounded bg-amber-50 p-3">
          {t("import.missingFields", { fields: missing.map(label).join("، ") })}
        </p>
      )}

      <h2 className="text-lg font-semibold">{t("import.previewTitle")}</h2>
      <Counts counts={{ ...plan.counts, owners: plan.newOwners.length }} t={translate} />
      {plan.newOwners.length > 0 && (
        <div data-testid="new-owners">
          <h3 className="font-semibold">{t("import.newOwners")}</h3>
          <ul className="list-disc ps-6">
            {plan.newOwners.map((o) => (
              <li key={o}>{o}</li>
            ))}
          </ul>
        </div>
      )}
      <AssetList assets={plan.assets} t={translate} />
      <RowTables rows={plan.rows} t={translate} batchId={batch.id} />
      <ImportActions batchId={batch.id} canConfirm={missing.length === 0} />
    </section>
  );
}

type T = (key: string, values?: Record<string, string>) => string;

function Counts({ counts, t }: { counts: Record<string, number>; t: T }) {
  const keys = ["rows", "accepted", "rejected", "duplicate", "assets", "units", "owners"];
  return (
    <dl data-testid="import-counts" className="grid grid-cols-2 gap-3 sm:grid-cols-4">
      {keys.map((k) => (
        <div key={k} className="card p-4" data-testid={`count-${k}`}>
          <dt className="text-sm text-gray-600">{t(`import.counts.${k}`)}</dt>
          <dd className="text-xl font-semibold">{counts[k] ?? 0}</dd>
        </div>
      ))}
    </dl>
  );
}

function AssetList({ assets, t }: { assets: PlannedAsset[]; t: T }) {
  if (assets.length === 0) return null;
  return (
    <details data-testid="accepted-assets" className="card p-4">
      <summary className="cursor-pointer font-semibold">{t("import.acceptedAssets")}</summary>
      <ul className="mt-2 flex flex-col gap-1">
        {assets.map((a) => (
          <li key={a.asset.code} data-testid="accepted-asset" data-code={a.asset.code}>
            {a.asset.code} · {t(`assets.types.${a.asset.type}`)} · {a.ownerName}
            {a.units.length > 0 && ` · ${t("import.unitCount", { count: String(a.units.length) })}`}
          </li>
        ))}
      </ul>
    </details>
  );
}

function RowTables({ rows, t, batchId }: { rows: RowResult[]; t: T; batchId: string }) {
  const rejected = rows.filter((r) => r.status === "rejected");
  const duplicates = rows.filter((r) => r.status === "duplicate");
  const converted = rows.filter((r) => r.converted.length > 0);
  // Results saved before notes existed have none.
  const noted = rows.filter((r) => r.status !== "rejected" && (r.notes ?? []).length > 0);
  return (
    <>
      {rejected.length > 0 && (
        <div className="flex flex-col gap-2">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <h3 className="font-semibold">{t("import.rejectedTitle")}</h3>
            <a
              href={`/api/imports/${batchId}/rejected`}
              data-testid="download-rejected"
              className="link"
            >
              {t("import.downloadRejected")}
            </a>
          </div>
          <table data-testid="rejected-rows" className="data-table card overflow-hidden">
            <thead>
              <tr>
                <th className="p-2 text-start">{t("import.row")}</th>
                <th className="p-2 text-start">{t("import.reasonColumn")}</th>
              </tr>
            </thead>
            <tbody>
              {rejected.map((r) => (
                <tr key={r.row} data-testid="rejected-row" data-row={r.row}>
                  <td className="p-2">{r.row}</td>
                  <td className="p-2">{describeRow(t, r)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {duplicates.length > 0 && (
        <p data-testid="duplicate-rows" className="rounded bg-amber-50 p-3">
          {t("import.duplicateRows", { rows: duplicates.map((r) => r.row).join("، ") })}
        </p>
      )}
      {noted.length > 0 && (
        <div data-testid="row-notes">
          <h3 className="font-semibold">{t("import.notesTitle")}</h3>
          <ul className="list-disc ps-6">
            {noted.map((r) => (
              <li key={r.row} data-testid="row-note" data-row={r.row}>
                {t("import.noteItem", {
                  row: String(r.row),
                  text: r.notes.map((n) => describeIssue(t, n)).join(" / "),
                })}
              </li>
            ))}
          </ul>
        </div>
      )}
      {converted.length > 0 && (
        <div data-testid="converted-dates">
          <h3 className="font-semibold">{t("import.convertedTitle")}</h3>
          <ul className="list-disc ps-6">
            {converted.flatMap((r) =>
              r.converted.map((c) => (
                <li key={`${r.row}-${c.field}`} data-testid="converted-date">
                  {t("import.convertedItem", {
                    row: String(r.row),
                    field: t(`import.fields.${c.field}`),
                    // Isolated left to right, so right-to-left text does not reorder the digits.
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
