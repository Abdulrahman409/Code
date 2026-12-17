"use client";

import { useTranslations } from "next-intl";
import { useActionState, useState } from "react";
import { saveContractorAction, saveRateAction } from "@/app/actions/maintenance";
import {
  FormError,
  NumberField,
  SelectField,
  TextField,
  useReplyKey,
  type FormState,
} from "@/components/form";

type ContractorValues = {
  id?: string;
  name: string;
  phone: string | null;
  note: string | null;
  active: boolean;
};

/** Adds a contractor, or edits one (name, phone, note, in use). */
export function ContractorForm({ initial }: { initial?: ContractorValues }) {
  const t = useTranslations("contractors");
  const [state, action, pending] = useActionState(saveContractorAction, null);
  const s = state as FormState;
  const key = useReplyKey(s);
  const [open, setOpen] = useState(false);
  const editing = Boolean(initial?.id);
  if (!open) {
    return (
      <button
        type="button"
        className={`btn ${editing ? "btn-secondary" : "btn-primary"} self-start`}
        data-testid={editing ? "contractor-edit" : "contractor-new"}
        onClick={() => setOpen(true)}
      >
        {editing ? t("edit") : t("add")}
      </button>
    );
  }
  const v = (name: keyof ContractorValues) =>
    s && !s.ok ? (s.values?.[name] ?? "") : String(initial?.[name] ?? "");
  return (
    <form key={key} action={action} data-testid="contractor-form" className="flex flex-col gap-3">
      {initial?.id && <input type="hidden" name="id" value={initial.id} />}
      <FormError state={s} />
      <div className="grid gap-4 sm:grid-cols-3">
        <TextField
          name="name"
          label={t("name")}
          defaultValue={v("name")}
          error={s?.fieldErrors?.name}
          required
        />
        <TextField
          name="phone"
          type="tel"
          dir="ltr"
          label={t("phone")}
          defaultValue={v("phone")}
          error={s?.fieldErrors?.phone}
        />
        <TextField
          name="note"
          label={t("note")}
          defaultValue={v("note")}
          error={s?.fieldErrors?.note}
        />
      </div>
      {editing ? (
        <label className="flex items-center gap-2 text-sm font-medium text-gray-700">
          <input
            type="checkbox"
            name="active"
            defaultChecked={s && !s.ok ? s.values?.active === "on" : initial?.active}
            className="size-4"
          />
          {t("active")}
        </label>
      ) : (
        <input type="hidden" name="active" value="true" />
      )}
      {s?.ok && (
        <p role="status" data-testid="contractor-saved" className="text-sm text-green-800">
          {t("saved")}
        </p>
      )}
      <div className="flex gap-2">
        <button
          type="submit"
          className="btn btn-primary"
          disabled={pending}
          data-testid="contractor-save"
        >
          {t("save")}
        </button>
        <button type="button" className="btn btn-secondary" onClick={() => setOpen(false)}>
          {t("close")}
        </button>
      </div>
    </form>
  );
}

/** Sets the agreed price and response time for one job type. */
export function RateForm({
  contractorId,
  jobTypes,
}: {
  contractorId: string;
  jobTypes: { id: string; name: string }[];
}) {
  const t = useTranslations("contractors");
  const [state, action, pending] = useActionState(saveRateAction, null);
  const s = state as FormState;
  const key = useReplyKey(s);
  return (
    <form
      key={key}
      action={action}
      data-testid="rate-form"
      className="flex flex-wrap items-end gap-3"
    >
      <input type="hidden" name="contractorId" value={contractorId} />
      <div className="min-w-40">
        <SelectField
          name="jobTypeId"
          label={t("jobType")}
          placeholder={t("choose")}
          options={jobTypes.map((j) => ({ value: j.id, label: j.name }))}
          defaultValue={s && !s.ok ? s.values?.jobTypeId : ""}
          error={s?.fieldErrors?.jobTypeId}
          required
        />
      </div>
      <div className="w-36">
        <NumberField
          name="agreedPrice"
          decimal
          label={t("agreedPrice")}
          defaultValue={s && !s.ok ? s.values?.agreedPrice : ""}
          error={s?.fieldErrors?.agreedPrice}
          required
        />
      </div>
      <div className="w-36">
        <NumberField
          name="responseHours"
          label={t("responseHours")}
          defaultValue={s && !s.ok ? s.values?.responseHours : ""}
          error={s?.fieldErrors?.responseHours}
          required
        />
      </div>
      <button
        type="submit"
        className="btn btn-secondary"
        disabled={pending}
        data-testid="rate-save"
      >
        {t("saveRate")}
      </button>
      <div className="w-full">
        <FormError state={s} />
        {s?.ok && (
          <p role="status" data-testid="rate-saved" className="text-sm text-green-800">
            {t("rateSaved")}
          </p>
        )}
      </div>
    </form>
  );
}
