"use client";

import { useTranslations } from "next-intl";
import { useActionState } from "react";
import {
  grantOwnerAccessAction,
  resetOwnerPasswordAction,
  setOwnerAccessAction,
} from "@/app/actions/owner-access";
import { FormError, TextField, useReplyKey, type FormState } from "@/components/form";

/** The one-time password, shown once after it is issued. */
function TempPassword({ password }: { password: string }) {
  const t = useTranslations("ownerAccess");
  return (
    <div role="status" className="rounded-md border border-emerald-200 bg-emerald-50 p-3 text-sm">
      <p>
        {t("tempPassword")}{" "}
        <bdi dir="ltr" data-testid="temp-password" className="font-mono font-semibold">
          {password}
        </bdi>
      </p>
      <p className="mt-1 text-xs text-gray-700">{t("tempPasswordNote")}</p>
    </div>
  );
}

export function GrantAccessForm({ ownerId }: { ownerId: string }) {
  const t = useTranslations("ownerAccess");
  const [state, action, pending] = useActionState(grantOwnerAccessAction, null);
  const s = state as FormState;
  const key = useReplyKey(s);
  const failed = state && !state.ok ? state : null;
  return (
    <div className="flex flex-col gap-4">
      {state?.ok && <TempPassword password={state.data.password} />}
      <form
        key={key}
        action={action}
        data-testid="grant-access-form"
        className="grid gap-4 sm:grid-cols-2"
      >
        <div className="sm:col-span-2">
          <FormError state={s} />
        </div>
        <input type="hidden" name="ownerId" value={ownerId} />
        <TextField
          name="name"
          label={t("name")}
          defaultValue={failed?.values?.name}
          error={failed?.fieldErrors?.name}
          required
        />
        <TextField
          name="email"
          type="email"
          dir="ltr"
          label={t("email")}
          defaultValue={failed?.values?.email}
          error={failed?.fieldErrors?.email}
          required
        />
        <button
          type="submit"
          disabled={pending}
          data-testid="grant-access"
          className="self-start btn btn-primary"
        >
          {t("grantButton")}
        </button>
      </form>
    </div>
  );
}

export function ResetOwnerPasswordForm({ userId }: { userId: string }) {
  const t = useTranslations();
  const [state, action, pending] = useActionState(resetOwnerPasswordAction, null);
  return (
    <form action={action} data-testid="reset-owner-password" className="flex flex-col gap-2">
      <input type="hidden" name="userId" value={userId} />
      <button type="submit" disabled={pending} className="self-start text-sm link">
        {t("ownerAccess.newPassword")}
      </button>
      {state?.ok && <TempPassword password={state.data.password} />}
      {state && !state.ok && (
        <p role="status" data-testid="action-result" className="text-sm text-red-700">
          {t("common.forbidden")}
        </p>
      )}
    </form>
  );
}

export function SetOwnerAccessForm({ userId, active }: { userId: string; active: boolean }) {
  const t = useTranslations();
  const [state, action, pending] = useActionState(setOwnerAccessAction, null);
  return (
    <form action={action} data-testid="set-owner-access">
      <input type="hidden" name="userId" value={userId} />
      <input type="hidden" name="active" value={active ? "false" : "true"} />
      <button
        type="submit"
        disabled={pending}
        data-testid={active ? "stop-access" : "restore-access"}
        className={`text-sm ${active ? "text-red-700 hover:underline" : "link"}`}
      >
        {active ? t("ownerAccess.stop") : t("ownerAccess.restore")}
      </button>
      {state && !state.ok && (
        <p role="status" data-testid="action-result" className="text-sm text-red-700">
          {t("common.forbidden")}
        </p>
      )}
    </form>
  );
}
