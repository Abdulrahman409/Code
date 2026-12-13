"use client";

import Link from "next/link";
import { useTranslations } from "next-intl";
import { useActionState } from "react";
import { createOwnerAction } from "@/app/actions/register";
import {
  Fieldset,
  FormError,
  TextField,
  useReplyKey,
  valueOf,
  type FormState,
} from "@/components/form";

export function OwnerForm() {
  const t = useTranslations("owner");
  const tForm = useTranslations("assetForm");
  const [state, action, pending] = useActionState(createOwnerAction, null);
  const s = state as FormState;
  const v = (name: string) => valueOf(s, {}, name);
  const e = (name: string) => s?.fieldErrors?.[name];
  const formKey = useReplyKey(s);
  return (
    <form key={formKey} action={action} data-testid="owner-form" className="flex flex-col gap-4">
      <FormError state={s} />
      <Fieldset legend={t("title")}>
        <TextField
          name="name"
          label={t("name")}
          required
          defaultValue={v("name")}
          error={e("name")}
        />
        <TextField
          name="type"
          label={t("type")}
          hint={t("typeHint")}
          defaultValue={v("type")}
          error={e("type")}
        />
        <TextField
          name="contactPhone"
          label={t("contactPhone")}
          type="tel"
          dir="ltr"
          defaultValue={v("contactPhone")}
          error={e("contactPhone")}
        />
        <TextField
          name="contactEmail"
          label={t("contactEmail")}
          type="email"
          dir="ltr"
          defaultValue={v("contactEmail")}
          error={e("contactEmail")}
        />
      </Fieldset>
      <div className="flex items-center gap-4">
        <button
          type="submit"
          data-testid="owner-save"
          disabled={pending}
          className="rounded bg-brand px-6 py-2 font-semibold text-white"
        >
          {tForm("save")}
        </button>
        <Link href="/assets" className="text-brand underline">
          {tForm("cancel")}
        </Link>
      </div>
    </form>
  );
}
