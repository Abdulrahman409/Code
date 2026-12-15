"use client";

import { useTranslations } from "next-intl";
import type { SuggestionView } from "@/lib/ai-reading/queries";

/** Message key for each field's label. */
const LABELS: Record<string, string> = {
  deedNumber: "assetForm.deedNumber",
  district: "assetForm.district",
  areaSqm: "assetForm.areaSqm",
  tenantName: "leases.tenantName",
  startDate: "leases.startDate",
  endDate: "leases.endDate",
  annualRent: "leases.annualRent",
  paymentFrequency: "leases.paymentFrequency",
  ejarContractNumber: "leases.ejarContractNumber",
};

const FREQUENCIES = ["MONTHLY", "QUARTERLY", "SEMI_ANNUAL", "ANNUAL"];

/**
 * Values suggested by AI reading, for a person to check (fixed decision 2).
 * Fields below the organization's threshold are highlighted. With `formTestId`,
 * each value has a button that copies it into that form's field; nothing is
 * saved until the person saves the form. With `current`, the value now on
 * record is shown beside it.
 */
export function SuggestionPanel({
  readings,
  formTestId,
  current,
}: {
  readings: SuggestionView[];
  formTestId?: string;
  current?: Record<string, string>;
}) {
  const t = useTranslations();
  if (readings.length === 0) return null;

  const shown = (name: string, value: string) =>
    name === "paymentFrequency" && FREQUENCIES.includes(value)
      ? t(`leases.frequencies.${value}`)
      : value;

  const use = (name: string, value: string) => {
    const el = document.querySelector<HTMLInputElement | HTMLSelectElement>(
      `[data-testid="${formTestId}"] [name="${name}"]`,
    );
    if (!el) return;
    el.value = value;
    el.dispatchEvent(new Event("input", { bubbles: true }));
    el.dispatchEvent(new Event("change", { bubbles: true }));
    el.focus();
  };

  return (
    <div
      data-testid="ai-suggestions"
      className="flex flex-col gap-3 rounded-lg border border-sky-200 bg-sky-50 p-4"
    >
      <h2 className="font-semibold">{t("aiReading.title")}</h2>
      <p className="text-sm text-gray-700">{t("aiReading.note")}</p>
      {readings.map((r) => (
        <div key={r.attachmentId} data-testid="ai-reading" className="flex flex-col gap-2">
          <a
            href={`/api/attachments/${r.attachmentId}`}
            target="_blank"
            rel="noreferrer"
            className="self-start text-sm text-brand underline"
          >
            <bdi>{r.fileName}</bdi>
          </a>
          {r.fields.length === 0 ? (
            <p className="text-sm">{t("aiReading.nothingRead")}</p>
          ) : (
            <table className="w-full text-sm">
              <thead>
                <tr className="text-gray-600">
                  <th className="p-1 text-start">{t("aiReading.field")}</th>
                  {current && <th className="p-1 text-start">{t("aiReading.current")}</th>}
                  <th className="p-1 text-start">{t("aiReading.read")}</th>
                  <th className="p-1 text-start">{t("aiReading.confidence")}</th>
                  {formTestId && <th className="p-1" />}
                </tr>
              </thead>
              <tbody>
                {r.fields.map((f) => (
                  <tr
                    key={f.name}
                    data-testid="ai-field"
                    data-field={f.name}
                    data-low={f.low ? "true" : "false"}
                    className={f.low ? "bg-amber-100" : undefined}
                  >
                    <td className="p-1">{t(LABELS[f.name])}</td>
                    {current && (
                      <td className="p-1">
                        <bdi>{current[f.name] || "—"}</bdi>
                      </td>
                    )}
                    <td className="p-1" data-testid="ai-value">
                      <bdi>{shown(f.name, f.value)}</bdi>
                    </td>
                    <td className="p-1">
                      <bdi dir="ltr">{Math.round(f.confidence * 100)}%</bdi>
                      {f.low && (
                        <span className="ms-2 font-semibold text-amber-900">
                          {t("aiReading.low")}
                        </span>
                      )}
                    </td>
                    {formTestId && (
                      <td className="p-1 text-end">
                        <button
                          type="button"
                          data-testid="ai-use"
                          onClick={() => use(f.name, f.value)}
                          className="rounded border border-brand px-2 py-1 text-brand"
                        >
                          {t("aiReading.use")}
                        </button>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      ))}
    </div>
  );
}
