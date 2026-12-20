"use client";

import { useTranslations } from "next-intl";
import { useActionState } from "react";
import { resetPasswordAction } from "@/app/actions/users";

export function ResetPasswordForm({ userId }: { userId: string }) {
  const t = useTranslations();
  const [state, action, pending] = useActionState(resetPasswordAction, null);
  return (
    <form action={action} data-testid="reset-password" className="flex flex-col gap-1">
      <input type="hidden" name="userId" value={userId} />
      <button
        type="submit"
        disabled={pending}
        data-testid="reset-password-button"
        className="text-sm link"
      >
        {t("users.reset")}
      </button>
      {state?.ok && (
        <div role="status" className="text-sm">
          <p data-testid="temp-password" data-password={state.data.password}>
            {t("users.tempPassword", { password: state.data.password })}
          </p>
          <p className="text-xs text-gray-600">{t("users.tempPasswordNote")}</p>
        </div>
      )}
      {state && !state.ok && (
        <p role="status" className="text-sm text-red-700">
          {t("common.forbidden")}
        </p>
      )}
    </form>
  );
}
