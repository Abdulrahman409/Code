import { getTranslations } from "next-intl/server";

export type EntryDocument = { id: string; kind: string; fileName: string; mimeType: string };

const IMAGE_TYPES = ["image/jpeg", "image/png", "image/webp", "image/gif"];

/**
 * The files sent with the entries waiting for review, so the reviewer can
 * compare the deed and lease with the values without leaving the page.
 * Files are served only by the permission-checked attachment route.
 */
export async function EntryDocuments({ documents }: { documents: EntryDocument[] }) {
  if (documents.length === 0) return null;
  const t = await getTranslations();
  return (
    <div className="card panel" data-testid="entry-documents">
      <h2 className="panel-title">{t("review.documents")}</h2>
      <p className="mb-4 text-sm text-gray-600">{t("review.documentsHint")}</p>
      <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {documents.map((d) => (
          <li
            key={d.id}
            data-testid="entry-document"
            data-kind={d.kind}
            className="flex flex-col gap-2"
          >
            <a href={`/api/attachments/${d.id}`} target="_blank" rel="noopener" className="link">
              {IMAGE_TYPES.includes(d.mimeType) ? (
                // eslint-disable-next-line @next/next/no-img-element -- served by our permission-checked route
                <img
                  src={`/api/attachments/${d.id}`}
                  alt={d.fileName}
                  className="max-h-96 w-full rounded border border-gray-200 object-contain"
                  loading="lazy"
                />
              ) : (
                t("attachments.open")
              )}
            </a>
            <span className="text-sm">
              {t(`attachments.kinds.${d.kind}`)} ·{" "}
              <span dir="auto" data-testid="entry-document-name">
                {d.fileName}
              </span>
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}
