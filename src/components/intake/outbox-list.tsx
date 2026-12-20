"use client";

import { useLocale, useTranslations } from "next-intl";
import type { OutboxEntry } from "@/lib/intake/outbox";

/** The entries on this phone: waiting, sent, or needing a fix, with the reasons. */
export function OutboxList({
  entries,
  onFix,
  onDelete,
  fieldLabel,
}: {
  entries: OutboxEntry[];
  onFix: (entry: OutboxEntry) => void;
  onDelete: (entry: OutboxEntry) => void;
  fieldLabel: (field: string) => string;
}) {
  const t = useTranslations();
  const locale = useLocale();
  const error = (field: string, key: string) => {
    const message = t.has(`form.errors.${key}`)
      ? t(`form.errors.${key}`)
      : t.has(`intake.fileErrors.${key}`)
        ? t(`intake.fileErrors.${key}`)
        : t("common.invalid");
    return field === "_form" || field === "files" ? message : `${fieldLabel(field)}: ${message}`;
  };
  const time = (iso: string) =>
    new Intl.DateTimeFormat(locale === "ar" ? "ar-SA-u-ca-gregory-nu-latn" : "en-GB", {
      dateStyle: "short",
      timeStyle: "short",
      timeZone: "Asia/Riyadh",
    }).format(new Date(iso));

  return (
    <section className="flex flex-col gap-2" data-testid="outbox">
      <h2 className="font-semibold">{t("intake.outbox")}</h2>
      {entries.length === 0 ? (
        <p className="text-sm text-gray-600">{t("intake.outboxEmpty")}</p>
      ) : (
        <ul className="flex flex-col gap-2">
          {entries.map((e) => (
            <li
              key={e.id}
              data-testid="outbox-entry"
              data-status={e.status}
              data-label={e.label}
              className="rounded border border-gray-200 bg-white p-3"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-semibold" dir="ltr">
                  {e.label}
                </span>
                <span
                  data-testid="outbox-status"
                  className={
                    e.status === "sent"
                      ? "text-green-700"
                      : e.status === "needsFix" || e.status === "refused"
                        ? "text-red-700"
                        : "text-amber-700"
                  }
                >
                  {t(
                    `intake.status.${e.status === "sent" && e.attachedOnly ? "attached" : e.status}`,
                  )}
                </span>
              </div>
              <p className="text-xs text-gray-600">
                <bdi>{time(e.createdAt)}</bdi> · {t("intake.fileCount", { count: e.files.length })}
              </p>
              {e.status === "needsFix" && e.errors && (
                <ul className="mt-1 text-sm text-red-700" role="alert">
                  {Object.entries(e.errors).map(([field, key]) => (
                    <li key={field}>{error(field, key)}</li>
                  ))}
                </ul>
              )}
              {(e.status === "needsFix" || e.status === "refused" || e.status === "waiting") && (
                <div className="mt-2 flex gap-4 text-sm">
                  {e.status !== "refused" && (
                    <button
                      type="button"
                      className="link"
                      data-testid="outbox-fix"
                      onClick={() => onFix(e)}
                    >
                      {t("intake.fix")}
                    </button>
                  )}
                  <button
                    type="button"
                    className="text-red-700 underline"
                    data-testid="outbox-delete"
                    onClick={() => onDelete(e)}
                  >
                    {t("intake.delete")}
                  </button>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
