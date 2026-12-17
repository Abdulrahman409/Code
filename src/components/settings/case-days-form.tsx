"use client";

import { useTranslations } from "next-intl";
import { useActionState } from "react";
import { updateCaseDaysAction } from "@/app/actions/settings";
import { FormError, NumberField, type FormState } from "@/components/form";

/** Days late before an arrears case opens by itself (after-pilot item 3). */
export function CaseDaysForm({ days }: { days: number | null }) {
  const t = useTranslations("settings");
  const [state, action, pending] = useActionState(updateCaseDaysAction, null);
  const s = state as FormState;
  return (
    <form action={action} data-testid="case-days-form" className="flex flex-col gap-3 card p-5">
      <h2 className="font-semibold">{t("caseDaysTitle")}</h2>
      <p className="text-sm text-gray-600">{t("caseDaysHelp")}</p>
      {days === null && (
        <p data-testid="case-days-missing" className="text-sm text-amber-800">
          {t("caseDaysMissing")}
        </p>
      )}
      <FormError state={s} />
      <div className="max-w-xs">
        <NumberField
          name="days"
          label={t("caseDays")}
          defaultValue={s?.values?.days ?? (days === null ? "" : String(days))}
          error={s?.fieldErrors?.days}
          required
        />
      </div>
      {s?.ok && (
        <p role="status" data-testid="case-days-saved" className="text-sm text-green-800">
          {t("caseDaysSaved")}
        </p>
      )}
      <button
        type="submit"
        disabled={pending}
        data-testid="case-days-save"
        className="self-start btn btn-primary"
      >
        {t("save")}
      </button>
    </form>
  );
}
