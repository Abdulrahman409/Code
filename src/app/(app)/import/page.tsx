import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { AccessDenied } from "@/components/access-denied";
import { ImportUploadForm } from "@/components/import/upload-form";
import { pageAccess } from "@/lib/authz/guard";
import { can } from "@/lib/authz/permissions";
import { IMPORT_MAX_MB } from "@/lib/import/limits";
import type { ImportResult } from "@/lib/import/service";

/** Upload a spreadsheet and see earlier imports (agents see only their own). */
export default async function ImportPage() {
  const { user, allowed, db } = await pageAccess("import:run", "import");
  if (!allowed) return <AccessDenied />;
  const t = await getTranslations("import");
  const batches = await db.importBatch.findMany({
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
  const pendingDuplicates = can(user.role, "import:duplicates")
    ? await db.importDuplicate.count({ where: { status: "PENDING" } })
    : 0;

  return (
    <section data-testid="page-import" className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <h1 className="text-2xl font-semibold">{t("title")}</h1>
        {can(user.role, "import:duplicates") && (
          <Link
            href="/import/duplicates"
            data-testid="duplicates-link"
            className="rounded border border-brand px-4 py-2 text-brand"
          >
            {t("duplicatesLink", { count: pendingDuplicates })}
          </Link>
        )}
      </div>
      <p className="text-gray-700">{t("intro")}</p>
      <ImportUploadForm maxMb={IMPORT_MAX_MB} />

      <h2 className="text-lg font-semibold">{t("history")}</h2>
      {batches.length === 0 ? (
        <p>{t("noImports")}</p>
      ) : (
        <table data-testid="import-list" className="w-full rounded-lg bg-white text-sm shadow-sm">
          <thead>
            <tr className="border-b">
              <th className="p-2 text-start">{t("fileName")}</th>
              <th className="p-2 text-start">{t("by")}</th>
              <th className="p-2 text-start">{t("date")}</th>
              <th className="p-2 text-start">{t("statusLabel")}</th>
              <th className="p-2 text-start">{t("savedAssets")}</th>
            </tr>
          </thead>
          <tbody>
            {batches.map((b) => (
              <tr key={b.id} className="border-b" data-testid="import-item">
                <td className="p-2">
                  <Link href={`/import/${b.id}`} className="text-brand underline">
                    {b.fileName}
                  </Link>
                </td>
                <td className="p-2">{b.createdBy.name}</td>
                <td className="p-2" dir="ltr">
                  {b.createdAt.toISOString().slice(0, 10)}
                </td>
                <td className="p-2">{t(`status.${b.status}`)}</td>
                <td className="p-2">{(b.result as ImportResult | null)?.counts.assets ?? "-"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </section>
  );
}
