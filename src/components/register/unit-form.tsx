"use client";

import Link from "next/link";
import { useTranslations } from "next-intl";
import { useActionState, useState } from "react";
import { saveUnitAction } from "@/app/actions/register";
import {
  Fieldset,
  FormError,
  NumberField,
  SelectField,
  TextField,
  useReplyKey,
  valueOf,
  type FormState,
} from "@/components/form";

const UNIT_TYPES = ["APARTMENT", "SHOP", "OFFICE", "SUB_WAREHOUSE", "OTHER"] as const;

/** Add or edit a unit under a warehouse or building. */
export function UnitForm(props: {
  assetId: string;
  initial: Record<string, string>;
  cancelHref: string;
}) {
  const t = useTranslations("unitForm");
  const tForm = useTranslations("assetForm");
  const [state, action, pending] = useActionState(saveUnitAction, null);
  const s = state as FormState;
  const v = (name: string) => valueOf(s, props.initial, name);
  const e = (name: string) => s?.fieldErrors?.[name];
  const [occupancy, setOccupancy] = useState(v("occupancy") || "VACANT");
  const formKey = useReplyKey(state as FormState, (next) => {
    if (next?.values?.occupancy) setOccupancy(next.values.occupancy);
  });

  return (
    <form key={formKey} action={action} data-testid="unit-form" className="flex flex-col gap-4">
      <FormError state={s} />
      <input type="hidden" name="assetId" value={props.assetId} />
      {props.initial.id && <input type="hidden" name="unitId" value={props.initial.id} />}
      <Fieldset legend={t("code")}>
        <TextField
          name="code"
          label={t("code")}
          required
          dir="ltr"
          defaultValue={v("code")}
          error={e("code")}
        />
        <SelectField
          name="type"
          label={t("type")}
          required
          defaultValue={v("type") || "APARTMENT"}
          options={UNIT_TYPES.map((k) => ({ value: k, label: t(`types.${k}`) }))}
          error={e("type")}
        />
        <NumberField
          name="areaSqm"
          label={t("areaSqm")}
          decimal
          defaultValue={v("areaSqm")}
          error={e("areaSqm")}
        />
        <SelectField
          name="occupancy"
          label={t("occupancy")}
          required
          value={occupancy}
          onChange={setOccupancy}
          options={(["OCCUPIED", "VACANT"] as const).map((k) => ({
            value: k,
            label: t(`occupancyValues.${k}`),
          }))}
          error={e("occupancy")}
        />
        {occupancy === "VACANT" && (
          <TextField
            name="vacancyStartDate"
            label={t("vacancyStartDate")}
            type="date"
            dir="ltr"
            defaultValue={v("vacancyStartDate")}
            error={e("vacancyStartDate")}
          />
        )}
      </Fieldset>
      <div className="flex items-center gap-4">
        <button
          type="submit"
          data-testid="unit-save"
          disabled={pending}
          className="rounded bg-brand px-6 py-2 font-semibold text-white disabled:opacity-60"
        >
          {tForm("save")}
        </button>
        <Link href={props.cancelHref} className="text-brand underline">
          {tForm("cancel")}
        </Link>
      </div>
    </form>
  );
}
