"use client";

import { useTranslations } from "next-intl";
import { useActionState } from "react";
import { updateAiThresholdAction } from "@/app/actions/settings";
import { FormError, NumberField, type FormState } from "@/components/form";

/** The AI reading threshold, entered as a whole percentage. */
export function ThresholdForm({ percent }: { percent: number | null }) {
  const t = useTranslations("settings");
  const [state, action, pending] = useActionState(updateAiThresholdAction, null);
  const s = state as FormState;
  return (
    <form
      action={action}
      data-testid="threshold-form"
      className="flex flex-col gap-3 rounded-lg bg-white p-4 shadow-sm"
    >
      <h2 className="font-semibold">{t("aiReading")}</h2>
      <p className="text-sm text-gray-600">{t("thresholdHelp")}</p>
      {percent === null && (
        <p data-testid="threshold-missing" className="text-sm text-amber-800">
          {t("thresholdMissing")}
        </p>
      )}
      <FormError state={s} />
      <div className="max-w-xs">
        <NumberField
          name="percent"
          label={t("threshold")}
          defaultValue={s?.values?.percent ?? (percent === null ? "" : String(percent))}
          error={s?.fieldErrors?.percent}
          required
        />
      </div>
      {s?.ok && (
        <p role="status" data-testid="threshold-saved" className="text-sm text-green-800">
          {t("saved")}
        </p>
      )}
      <button
        type="submit"
        disabled={pending}
        data-testid="threshold-save"
        className="self-start rounded bg-brand px-4 py-2 font-semibold text-white disabled:opacity-60"
      >
        {t("save")}
      </button>
    </form>
  );
}
