"use client";

import { useTranslations } from "next-intl";
import type { SuggestionView } from "@/lib/ai-reading/queries";
import { FIELD_LABELS, shownValue } from "./labels";

/**
 * Correct-or-wrong choices for every AI-read value, inside the approve form
 * (decided 16 December 2026). `values` holds what was sent last time, so a
 * refused approval keeps the marks already given.
 */
export function MarkList({
  readings,
  current,
  values,
  errors,
}: {
  readings: SuggestionView[];
  current: Record<string, string>;
  values?: Record<string, string>;
  errors?: Record<string, string>;
}) {
  const t = useTranslations();
  if (readings.length === 0) return null;
  return (
    <div
      data-testid="ai-marks"
      className="flex flex-col gap-3 rounded border border-sky-200 bg-sky-50 p-3"
    >
      <h3 className="font-semibold">{t("aiReading.markTitle")}</h3>
      <p className="text-sm text-gray-700">{t("aiReading.markNote")}</p>
      {readings.map((r) => (
        <div key={r.attachmentId} data-testid="ai-mark-reading" className="flex flex-col gap-2">
          <a
            href={`/api/attachments/${r.attachmentId}`}
            target="_blank"
            rel="noreferrer"
            className="self-start text-sm text-brand underline"
          >
            {t(`aiReading.kinds.${r.kind}`)} · <bdi>{r.fileName}</bdi>
          </a>
          <table className="w-full text-sm">
            <thead>
              <tr className="text-gray-600">
                <th className="p-1 text-start">{t("aiReading.field")}</th>
                {r.kind === "DEED" && <th className="p-1 text-start">{t("aiReading.current")}</th>}
                <th className="p-1 text-start">{t("aiReading.read")}</th>
                <th className="p-1 text-start">{t("aiReading.confidence")}</th>
                <th className="p-1 text-start">{t("aiReading.mark")}</th>
              </tr>
            </thead>
            <tbody>
              {r.fields.map((f) => {
                const name = `mark:${r.attachmentId}:${f.name}`;
                const missing = errors?.[name] !== undefined;
                return (
                  <tr
                    key={f.name}
                    data-testid="ai-mark"
                    data-field={f.name}
                    data-kind={r.kind}
                    data-low={f.low ? "true" : "false"}
                    className={missing ? "bg-red-50" : f.low ? "bg-amber-100" : undefined}
                  >
                    <td className="p-1">{t(FIELD_LABELS[f.name])}</td>
                    {r.kind === "DEED" && (
                      <td className="p-1">
                        <bdi>{current[f.name] || "—"}</bdi>
                      </td>
                    )}
                    <td className="p-1" data-testid="ai-value">
                      <bdi>{shownValue(t, f.name, f.value)}</bdi>
                    </td>
                    <td className="p-1">
                      <bdi dir="ltr">{Math.round(f.confidence * 100)}%</bdi>
                      {f.low && (
                        <span className="ms-2 font-semibold text-amber-900">
                          {t("aiReading.low")}
                        </span>
                      )}
                    </td>
                    <td className="p-1">
                      <fieldset className="flex gap-3" aria-invalid={missing || undefined}>
                        <legend className="sr-only">{t(FIELD_LABELS[f.name])}</legend>
                        {(["correct", "wrong"] as const).map((v) => (
                          <label key={v} className="flex items-center gap-1">
                            <input
                              type="radio"
                              name={name}
                              value={v}
                              defaultChecked={values?.[name] === v}
                              data-testid={`mark-${v}`}
                            />
                            {t(`aiReading.${v}`)}
                          </label>
                        ))}
                      </fieldset>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      ))}
    </div>
  );
}
