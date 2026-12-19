import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { AccessDenied } from "@/components/access-denied";
import { ImportUploadForm } from "@/components/import/upload-form";
import { PageHeader } from "@/components/ui";
import { pageAccess } from "@/lib/authz/guard";
import { IMPORT_MAX_MB } from "@/lib/import/limits";
import type { StatementResult } from "@/lib/shortterm/statement-service";

/** Upload a booking statement, download the template, and see earlier uploads (item 11). */
export default async function StatementsPage() {
  const { allowed, db } = await pageAccess("shortterm:write", "statements");
  if (!allowed) return <AccessDenied />;
  const t = await getTranslations("shortTerm.statement");
  const ti = await getTranslations("import");
  const batches = await db.statementBatch.findMany({
    orderBy: { createdAt: "desc" },
    take: 50,
    select: {
      id: true,
      fileName: true,
      status: true,
      createdAt: true,
      result: true,
      createdBy: { select: { name: true } },
    },
  });

  return (
    <section data-testid="page-statements" className="flex flex-col gap-6">
      <PageHeader
        title={t("title")}
        lead={t("lead")}
        actions={
          // eslint-disable-next-line @next/next/no-html-link-for-pages -- a file download from a route handler
          <a
            href="/api/short-term/template"
            data-testid="statement-template"
            className="btn btn-secondary"
          >
            {t("template")}
          </a>
        }
      />
      <p className="text-sm text-gray-700">{t("privacyNote")}</p>
      <ImportUploadForm
        maxMb={IMPORT_MAX_MB}
        endpoint="/api/short-term/statements"
        basePath="/short-term/statements"
      />

      <div className="card panel">
        <h2 className="panel-title">{ti("history")}</h2>
        {batches.length === 0 ? (
          <p className="text-sm text-gray-600" data-testid="statement-none">
            {t("none")}
          </p>
        ) : (
          <table data-testid="statement-list" className="data-table">
            <thead>
              <tr>
                <th className="p-2 text-start">{ti("fileName")}</th>
                <th className="p-2 text-start">{ti("by")}</th>
                <th className="p-2 text-start">{ti("date")}</th>
                <th className="p-2 text-start">{ti("statusLabel")}</th>
                <th className="p-2 text-start">{t("savedBookings")}</th>
              </tr>
            </thead>
            <tbody>
              {batches.map((b) => {
                const counts = (b.result as StatementResult | null)?.counts;
                return (
                  <tr key={b.id} data-testid="statement-item" data-status={b.status}>
                    <td className="p-2">
                      <Link href={`/short-term/statements/${b.id}`} className="link">
                        {b.fileName}
                      </Link>
                    </td>
                    <td className="p-2">{b.createdBy.name}</td>
                    <td className="p-2" dir="ltr">
                      {b.createdAt.toISOString().slice(0, 10)}
                    </td>
                    <td className="p-2">{ti(`status.${b.status}`)}</td>
                    <td className="p-2">{counts ? counts.new + counts.replace : "-"}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </div>
    </section>
  );
}
