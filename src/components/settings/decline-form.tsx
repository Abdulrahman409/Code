"use client";

import { useTranslations } from "next-intl";
import { useActionState, useState } from "react";
import { saveDeclineThresholdAction } from "@/app/actions/settings";
import {
  FormError,
  NumberField,
  SelectField,
  TextField,
  useReplyKey,
  type FormState,
} from "@/components/form";
import { DECLINE_KEYS } from "@/lib/compare/thresholds";

/**
 * Adds a decline alert threshold from a date (after-pilot item 6). An earlier
 * value stays on record; a value for the same date replaces the one saved before.
 */
export function DeclineForm({ today }: { today: string }) {
  const t = useTranslations("decline");
  const [state, action, pending] = useActionState(saveDeclineThresholdAction, null);
  const s = state as FormState;
  const [key, setKey] = useState(s?.values?.key ?? "COLLECTION_RATE_POINTS");
  const formKey = useReplyKey(s, (next) => setKey(next?.values?.key ?? key));
  const v = (name: string, fallback = "") => (s?.ok ? fallback : (s?.values?.[name] ?? fallback));
  const hint = key === "ARREARS_RISE_PERCENT" || key === "ARREARS_RISE_MIN_SAR";

  return (
    <form key={formKey} action={action} data-testid="decline-form" className="flex flex-col gap-4">
      <FormError state={s} />
      <div className="grid gap-4 sm:grid-cols-2">
        <SelectField
          name="key"
          label={t("threshold")}
          value={key}
          onChange={setKey}
          options={DECLINE_KEYS.map((k) => ({ value: k, label: t(`keys.${k}`) }))}
          error={s?.fieldErrors?.key}
          required
        />
        <NumberField
          name="value"
          label={`${t("value")} (${t(`units.${key}`)})`}
          hint={hint ? t(`hints.${key}`) : undefined}
          defaultValue={v("value")}
          error={s?.fieldErrors?.value}
          decimal
          required
        />
        <TextField
          name="effectiveFrom"
          type="date"
          label={t("effectiveFrom")}
          defaultValue={v("effectiveFrom", today)}
          error={s?.fieldErrors?.effectiveFrom}
          required
        />
        <TextField
          name="note"
          label={t("note")}
          defaultValue={v("note")}
          error={s?.fieldErrors?.note}
        />
      </div>
      {s?.ok && (
        <p role="status" data-testid="decline-saved" className="text-sm text-green-800">
          {t("saved")}
        </p>
      )}
      <button
        type="submit"
        disabled={pending}
        data-testid="decline-save"
        className="btn btn-primary self-start"
      >
        {t("save")}
      </button>
    </form>
  );
}
