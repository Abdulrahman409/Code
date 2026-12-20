"use client";

import { useTranslations } from "next-intl";
import { useActionState } from "react";
import { addUserAction, setUserActiveAction } from "@/app/actions/users";
import { FormError, SelectField, TextField, useReplyKey, type FormState } from "@/components/form";
import { STAFF_ROLES } from "@/lib/users/roles";

export function AddUserForm() {
  const t = useTranslations();
  const [state, action, pending] = useActionState(addUserAction, null);
  const s = state as FormState;
  const key = useReplyKey(s);
  const failed = state && !state.ok ? state : null;
  return (
    <div className="flex flex-col gap-4">
      {state?.ok && (
        <div
          role="status"
          className="rounded-md border border-emerald-200 bg-emerald-50 p-3 text-sm"
        >
          <p>
            {t("users.addedFor", { email: state.data.email })}{" "}
            <bdi dir="ltr" data-testid="new-user-password" className="font-mono font-semibold">
              {state.data.password}
            </bdi>
          </p>
          <p className="mt-1 text-xs text-gray-700">{t("users.tempPasswordNote")}</p>
        </div>
      )}
      <form
        key={key}
        action={action}
        data-testid="add-user-form"
        className="grid gap-4 sm:grid-cols-3"
      >
        <div className="sm:col-span-3">
          <FormError state={s} />
        </div>
        <TextField
          name="name"
          label={t("users.name")}
          defaultValue={failed?.values?.name}
          error={failed?.fieldErrors?.name}
          required
        />
        <TextField
          name="email"
          type="email"
          dir="ltr"
          label={t("users.email")}
          defaultValue={failed?.values?.email}
          error={failed?.fieldErrors?.email}
          required
        />
        <SelectField
          name="role"
          label={t("users.role")}
          placeholder=""
          options={STAFF_ROLES.map((r) => ({ value: r, label: t(`roles.${r}`) }))}
          defaultValue={failed?.values?.role}
          error={failed?.fieldErrors?.role}
          required
        />
        <p className="text-xs text-gray-600 sm:col-span-3">{t("users.ownerNote")}</p>
        <button
          type="submit"
          disabled={pending}
          data-testid="add-user"
          className="self-start btn btn-primary"
        >
          {t("users.add")}
        </button>
      </form>
    </div>
  );
}

export function SetUserActiveForm({ userId, active }: { userId: string; active: boolean }) {
  const t = useTranslations();
  const [state, action, pending] = useActionState(setUserActiveAction, null);
  return (
    <form action={action} data-testid="set-user-active">
      <input type="hidden" name="userId" value={userId} />
      <input type="hidden" name="active" value={active ? "false" : "true"} />
      <button
        type="submit"
        disabled={pending}
        data-testid={active ? "stop-user" : "restore-user"}
        className={`text-sm ${active ? "text-red-700 hover:underline" : "link"}`}
      >
        {active ? t("users.stop") : t("users.restore")}
      </button>
      {state && !state.ok && (
        <p role="status" className="text-sm text-red-700">
          {t("common.forbidden")}
        </p>
      )}
    </form>
  );
}
