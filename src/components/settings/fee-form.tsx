"use client";

import { useTranslations } from "next-intl";
import { useActionState, useState } from "react";
import { saveFeeParameterAction } from "@/app/actions/settings";
import {
  CityField,
  FormError,
  NumberField,
  SelectField,
  TextField,
  useReplyKey,
  type FormState,
} from "@/components/form";
import { FEE_KEYS } from "@/lib/fees/parameters";

/**
 * Adds a fee value from a date. An earlier value stays on record and applies
 * until this date; a value for the same date replaces the one saved before.
 */
export function FeeForm({ today }: { today: string }) {
  const t = useTranslations("fees");
  const [state, action, pending] = useActionState(saveFeeParameterAction, null);
  const s = state as FormState;
  const [key, setKey] = useState(s?.values?.key ?? "WHITE_LAND_RATE");
  const formKey = useReplyKey(s, (next) => setKey(next?.values?.key ?? key));
  const v = (name: string, fallback = "") => (s?.ok ? fallback : (s?.values?.[name] ?? fallback));

  return (
    <form key={formKey} action={action} data-testid="fee-form" className="flex flex-col gap-4">
      <FormError state={s} />
      <div className="grid gap-4 sm:grid-cols-2">
        <SelectField
          name="key"
          label={t("key")}
          value={key}
          onChange={setKey}
          options={FEE_KEYS.map((k) => ({ value: k, label: t(`keys.${k}`) }))}
          error={s?.fieldErrors?.key}
          required
        />
        <CityField
          label={t("city")}
          placeholder={t("chooseCity")}
          defaultValue={v("city", "riyadh")}
          error={s?.fieldErrors?.city}
          required
        />
        {key === "WHITE_LAND_RATE" && (
          <NumberField
            name="priorityCategory"
            label={t("category")}
            hint={t("categoryHint")}
            defaultValue={v("priorityCategory")}
            error={s?.fieldErrors?.priorityCategory}
            required
          />
        )}
        <NumberField
          name="value"
          label={`${t("value")} (${t(`units.${key}`)})`}
          hint={key === "VACANT_FEE_RATE" ? t("estimateHint") : undefined}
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
        <p role="status" data-testid="fee-saved" className="text-sm text-green-800">
          {t("saved")}
        </p>
      )}
      <button
        type="submit"
        disabled={pending}
        data-testid="fee-save"
        className="btn btn-primary self-start"
      >
        {t("save")}
      </button>
    </form>
  );
}
