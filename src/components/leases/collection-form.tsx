"use client";

import { useTranslations } from "next-intl";
import { useActionState } from "react";
import { recordCollectionAction } from "@/app/actions/leases";
import { useReplyKey, type FormState } from "@/components/form";

/** Record rent collected on one payment, in full or in part. */
export function CollectionForm(props: { paymentId: string; owed: string; today: string }) {
  const t = useTranslations("leases");
  const tErr = useTranslations("form.errors");
  const [state, action, pending] = useActionState(recordCollectionAction, null);
  const s = state as FormState;
  const formKey = useReplyKey(s);
  const errors = s?.ok === false ? Object.values(s.fieldErrors ?? {}) : [];
  const failed = s?.ok === false && errors.length === 0;

  return (
    <form
      key={formKey}
      action={action}
      data-testid="collection-form"
      className="flex flex-wrap items-end gap-2"
    >
      <input type="hidden" name="paymentId" value={props.paymentId} />
      <label className="flex flex-col text-xs">
        {t("collectAmount")}
        <input
          name="amount"
          inputMode="decimal"
          dir="ltr"
          defaultValue={s?.values?.amount ?? props.owed}
          className="w-28 rounded border border-gray-300 px-2 py-1 text-sm"
        />
      </label>
      <label className="flex flex-col text-xs">
        {t("collectionDate")}
        <input
          name="collectionDate"
          type="date"
          dir="ltr"
          defaultValue={s?.values?.collectionDate ?? props.today}
          className="rounded border border-gray-300 px-2 py-1 text-sm"
        />
      </label>
      <button
        type="submit"
        data-testid="collection-save"
        disabled={pending}
        className="rounded bg-brand px-3 py-1 text-sm font-semibold text-white disabled:opacity-60"
      >
        {t("collect")}
      </button>
      {errors.map((key) => (
        <span key={key} role="alert" className="w-full text-sm text-red-700">
          {tErr(key)}
        </span>
      ))}
      {failed && (
        <span role="alert" className="w-full text-sm text-red-700">
          {tErr("notFound")}
        </span>
      )}
    </form>
  );
}
