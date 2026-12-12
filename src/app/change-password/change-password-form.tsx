"use client";

import { useTranslations } from "next-intl";
import { useActionState } from "react";
import { changePasswordAction } from "@/app/actions/password";

export function ChangePasswordForm() {
  const t = useTranslations("changePassword");
  const [state, action, pending] = useActionState(changePasswordAction, null);
  const field = "rounded border px-3 py-2";
  return (
    <form action={action} className="flex flex-col gap-4 rounded-lg bg-white p-6 shadow-sm">
      <label className="flex flex-col gap-1">
        <span>{t("current")}</span>
        <input name="currentPassword" type="password" required dir="ltr" className={field} />
      </label>
      <label className="flex flex-col gap-1">
        <span>{t("new")}</span>
        <input
          name="newPassword"
          type="password"
          required
          minLength={10}
          dir="ltr"
          className={field}
        />
      </label>
      <label className="flex flex-col gap-1">
        <span>{t("confirm")}</span>
        <input
          name="confirmPassword"
          type="password"
          required
          minLength={10}
          dir="ltr"
          className={field}
        />
      </label>
      {state?.error && (
        <p role="alert" className="text-sm text-red-700">
          {t(state.error)}
        </p>
      )}
      <button
        type="submit"
        disabled={pending}
        className="rounded bg-brand px-4 py-2 font-semibold text-white"
      >
        {t("submit")}
      </button>
    </form>
  );
}
