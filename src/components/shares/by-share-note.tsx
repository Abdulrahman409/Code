import { getTranslations } from "next-intl/server";
import { WHOLE, type ShareLens } from "@/lib/shares/lens";

/**
 * Says that the amounts on co-owned properties are the viewer's share. Shown
 * only to an owner account that holds a share of a co-owned property.
 */
export async function ByShareNote({ lens }: { lens: ShareLens }) {
  if (lens === WHOLE) return null;
  const t = await getTranslations("shares");
  return (
    <p
      data-testid="by-share-note"
      className="rounded border border-sky-200 bg-sky-50 p-3 text-sm text-sky-900 print:border-0 print:p-0"
    >
      {t("byShareNote")}
    </p>
  );
}

/** The same note on past months, split by the shares frozen with each month. */
export async function MonthsByShareNote({ show }: { show: boolean }) {
  if (!show) return null;
  const t = await getTranslations("shares");
  return (
    <p
      data-testid="by-share-note"
      className="rounded border border-sky-200 bg-sky-50 p-3 text-sm text-sky-900 print:border-0 print:p-0"
    >
      {t("byShareNoteMonths")}
    </p>
  );
}

/** "Your share: 3 of 8", beside a co-owned property in a report table. */
export async function ShareTag({ share }: { share?: { parts: number; total: number } | null }) {
  if (!share) return null;
  const t = await getTranslations("shares");
  return (
    <span data-testid="share-tag" className="ms-2 whitespace-nowrap text-xs text-gray-600">
      {t("yourShare", { parts: share.parts, total: share.total })}
    </span>
  );
}
