import { PeekLink } from "@/components/peek/peek-link";
import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { AccessDenied } from "@/components/access-denied";
import { PageHeader } from "@/components/ui";
import { DuplicateActions } from "@/components/import/duplicate-actions";
import { pageAccess } from "@/lib/authz/guard";
import { pendingDuplicates, type CompareRow } from "@/lib/import/duplicates";

/** Imported rows whose asset code already exists: apply or dismiss each one. */
export default async function DuplicatesPage() {
  const { allowed, db } = await pageAccess("import:duplicates", "import-duplicates");
  if (!allowed) return <AccessDenied />;
  const t = await getTranslations();
  const items = await pendingDuplicates(db);

  /** Field name for a comparison row; unit rows read "Unit W1: Occupancy". */
  const label = (field: string) => {
    const unit = /^unit:(.+):(\w+)$/.exec(field);
    if (!unit) return t(`import.duplicates.fields.${field}` as never);
    return t("import.duplicates.unitField", {
      code: unit[1],
      field: t(`import.duplicates.fields.unit_${unit[2]}` as never),
    });
  };
  /** Choice values shown in words, as on the register screens. */
  const value = (row: CompareRow, v: string) => {
    if (v === "") return "—";
    const key = row.field.replace(/^unit:.+:/, "unit_");
    const words: Record<string, string> = {
      type: `assets.types.${v}`,
      technicalCondition: `assetForm.technicalConditions.${v}`,
      insideUrbanBoundary: `assetForm.${v}`,
      unit_type: `unitForm.types.${v}`,
      unit_occupancy: `unitForm.occupancyValues.${v}`,
    };
    return words[key] ? t(words[key] as never) : v;
  };

  return (
    <section data-testid="page-duplicates" className="flex flex-col gap-6">
      <div className="flex flex-wrap items-baseline justify-between gap-4">
        <PageHeader title={t("import.duplicates.title")} />
        <Link href="/import" className="link">
          {t("import.backToList")}
        </Link>
      </div>
      <p className="text-gray-700">{t("import.duplicates.intro")}</p>
      {items.length === 0 ? (
        <p data-testid="duplicates-empty">{t("import.duplicates.empty")}</p>
      ) : (
        items.map((d) => (
          <article
            key={d.id}
            data-testid="duplicate-item"
            data-code={d.code}
            className="flex flex-col gap-3 card p-5"
          >
            <h2 className="text-lg font-semibold">
              {d.code}{" "}
              <span className="text-sm font-normal text-gray-600">
                {t(`import.duplicates.reasons.${d.reason}` as never)} ·{" "}
                {t("import.duplicates.source", { file: d.fileName, rows: d.rows.join("، ") })}
              </span>
            </h2>
            {d.existing && (
              <PeekLink
                kind="asset"
                id={d.existing.id}
                href={`/assets/${d.existing.id}`}
                className="link"
              >
                {t("import.duplicates.openAsset")}
              </PeekLink>
            )}
            <table className="data-table">
              <thead>
                <tr>
                  <th className="p-2 text-start">{t("import.duplicates.field")}</th>
                  <th className="p-2 text-start">{t("import.duplicates.inRegister")}</th>
                  <th className="p-2 text-start">{t("import.duplicates.inFile")}</th>
                </tr>
              </thead>
              <tbody>
                {d.compare.map((row) => (
                  <tr
                    key={row.field}
                    data-testid="compare-row"
                    data-field={row.field}
                    data-differs={row.differs ? "yes" : "no"}
                    className={row.differs ? "border-b bg-amber-50 font-semibold" : "border-b"}
                  >
                    <td className="p-2">{label(row.field)}</td>
                    <td className="p-2">{value(row, row.register)}</td>
                    <td className="p-2">{value(row, row.file)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <p className="text-sm text-gray-700">{t("import.duplicates.applyNote")}</p>
            {d.blocked && (
              <p role="alert" data-testid="duplicate-blocked" className="text-sm text-red-700">
                {t(`form.errors.${d.blocked}` as never)}
              </p>
            )}
            <DuplicateActions id={d.id} canApply={d.blocked === null} />
          </article>
        ))
      )}
    </section>
  );
}
