"use client";

import { useTranslations } from "next-intl";
import { useActionState, useState } from "react";
import { saveScenarioSettingAction } from "@/app/actions/settings";
import {
  FormError,
  NumberField,
  SelectField,
  TextField,
  useReplyKey,
  type FormState,
} from "@/components/form";
import { SCENARIO_KEYS } from "@/lib/scenarios/settings";

/**
 * Adds a scenario setting from a date (after-pilot item 7). An earlier value
 * stays on record; a value for the same date replaces the one saved before.
 */
export function ScenarioSettingForm({ today }: { today: string }) {
  const t = useTranslations("scenarioSettings");
  const [state, action, pending] = useActionState(saveScenarioSettingAction, null);
  const s = state as FormState;
  const [key, setKey] = useState(s?.values?.key ?? "DISCOUNT_RATE_PERCENT");
  const formKey = useReplyKey(s, (next) => setKey(next?.values?.key ?? key));
  const v = (name: string, fallback = "") => (s?.ok ? fallback : (s?.values?.[name] ?? fallback));

  return (
    <form
      key={formKey}
      action={action}
      data-testid="scenario-setting-form"
      className="flex flex-col gap-4"
    >
      <FormError state={s} />
      <div className="grid gap-4 sm:grid-cols-2">
        <SelectField
          name="key"
          label={t("setting")}
          value={key}
          onChange={setKey}
          options={SCENARIO_KEYS.map((k) => ({ value: k, label: t(`keys.${k}`) }))}
          error={s?.fieldErrors?.key}
          required
        />
        <NumberField
          name="value"
          label={`${t("value")} (${t(`units.${key}`)})`}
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
        <p role="status" data-testid="scenario-setting-saved" className="text-sm text-green-800">
          {t("saved")}
        </p>
      )}
      <button
        type="submit"
        disabled={pending}
        data-testid="scenario-setting-save"
        className="btn btn-primary self-start"
      >
        {t("save")}
      </button>
    </form>
  );
}
