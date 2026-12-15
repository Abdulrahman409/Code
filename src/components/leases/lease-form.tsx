"use client";

import Link from "next/link";
import { useTranslations } from "next-intl";
import { useActionState } from "react";
import { saveLeaseAction } from "@/app/actions/leases";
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

const FREQUENCIES = ["MONTHLY", "QUARTERLY", "SEMI_ANNUAL", "ANNUAL"] as const;

/**
 * Add or change a lease (FR-07). Once rent has been collected, the rent,
 * start date and frequency are shown but cannot be changed; the server
 * enforces the same rule.
 */
export function LeaseForm(props: {
  assetId: string;
  unitId: string;
  initial: Record<string, string>;
  locked: boolean;
  cancelHref: string;
}) {
  const t = useTranslations("leases");
  const tForm = useTranslations("assetForm");
  const [state, action, pending] = useActionState(saveLeaseAction, null);
  const s = state as FormState;
  const v = (name: string) => valueOf(s, props.initial, name);
  const e = (name: string) => s?.fieldErrors?.[name];
  const formKey = useReplyKey(s);

  const lockedField = (name: string, label: string, shown: string) => (
    <div className="flex flex-col gap-1" data-testid={`locked-${name}`}>
      <span>{label}</span>
      <span className="rounded border border-gray-200 bg-gray-50 px-3 py-2">{shown}</span>
      <input type="hidden" name={name} value={props.initial[name]} />
    </div>
  );

  return (
    <form key={formKey} action={action} data-testid="lease-form" className="flex flex-col gap-4">
      <FormError state={s} />
      <input type="hidden" name="assetId" value={props.assetId} />
      <input type="hidden" name="unitId" value={props.unitId} />
      {props.initial.id && <input type="hidden" name="leaseId" value={props.initial.id} />}
      {props.locked && (
        <p className="rounded bg-amber-50 p-3 text-sm" data-testid="lease-locked-note">
          {t("lockedNote")}
        </p>
      )}
      <Fieldset legend={t("tenantSection")}>
        <TextField
          name="tenantName"
          label={t("tenantName")}
          required
          defaultValue={v("tenantName")}
          error={e("tenantName")}
        />
        <TextField
          name="ejarContractNumber"
          label={t("ejarContractNumber")}
          dir="ltr"
          defaultValue={v("ejarContractNumber")}
          error={e("ejarContractNumber")}
        />
      </Fieldset>
      <Fieldset legend={t("termSection")}>
        {props.locked ? (
          lockedField("startDate", t("startDate"), props.initial.startDate)
        ) : (
          <TextField
            name="startDate"
            label={t("startDate")}
            type="date"
            dir="ltr"
            required
            defaultValue={v("startDate")}
            error={e("startDate")}
          />
        )}
        <TextField
          name="endDate"
          label={t("endDate")}
          type="date"
          dir="ltr"
          required
          hint={props.locked ? t("endEarlierHint") : t("endDateHint")}
          defaultValue={v("endDate")}
          error={e("endDate")}
        />
        {props.locked ? (
          lockedField("annualRent", t("annualRent"), props.initial.annualRent)
        ) : (
          <NumberField
            name="annualRent"
            label={t("annualRent")}
            decimal
            required
            defaultValue={v("annualRent")}
            error={e("annualRent")}
          />
        )}
        {props.locked ? (
          lockedField(
            "paymentFrequency",
            t("paymentFrequency"),
            t(`frequencies.${props.initial.paymentFrequency}`),
          )
        ) : (
          <SelectField
            name="paymentFrequency"
            label={t("paymentFrequency")}
            required
            defaultValue={v("paymentFrequency") || "QUARTERLY"}
            options={FREQUENCIES.map((k) => ({ value: k, label: t(`frequencies.${k}`) }))}
            error={e("paymentFrequency")}
          />
        )}
      </Fieldset>
      <div className="flex items-center gap-4">
        <button
          type="submit"
          data-testid="lease-save"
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
