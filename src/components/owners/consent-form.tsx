"use client";

import { useTranslations } from "next-intl";
import { useActionState, useState } from "react";
import { recordAiConsentAction } from "@/app/actions/ai-consent";
import { FormError, TextField, type FormState } from "@/components/form";

export function ConsentForm(props: { ownerId: string; consent: boolean; consentDate: string }) {
  const t = useTranslations("owners");
  const [state, action, pending] = useActionState(recordAiConsentAction, null);
  const s = state as FormState;
  const [on, setOn] = useState(props.consent);
  return (
    <form
      action={action}
      data-testid="consent-form"
      className="flex flex-col gap-3 rounded-lg bg-white p-4 shadow-sm"
    >
      <FormError state={s} />
      <input type="hidden" name="ownerId" value={props.ownerId} />
      <fieldset className="flex flex-col gap-2">
        <legend className="font-semibold">{t("consent")}</legend>
        <label className="flex items-center gap-2">
          <input
            type="radio"
            name="consent"
            value="on"
            checked={on}
            onChange={() => setOn(true)}
            data-testid="consent-on"
          />
          {t("given")}
        </label>
        <label className="flex items-center gap-2">
          <input
            type="radio"
            name="consent"
            value="off"
            checked={!on}
            onChange={() => setOn(false)}
            data-testid="consent-off"
          />
          {t("notGiven")}
        </label>
      </fieldset>
      {on && (
        <div className="max-w-xs">
          <TextField
            name="consentDate"
            type="date"
            label={t("consentDate")}
            defaultValue={s?.values?.consentDate ?? props.consentDate}
            error={s?.fieldErrors?.consentDate}
            required
          />
        </div>
      )}
      <button
        type="submit"
        disabled={pending}
        data-testid="consent-save"
        className="self-start rounded bg-brand px-4 py-2 font-semibold text-white disabled:opacity-60"
      >
        {t("save")}
      </button>
    </form>
  );
}
