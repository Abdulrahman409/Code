"use client";

import { useTranslations } from "next-intl";
import { useActionState } from "react";
import { updateMaintenancePhoneAction } from "@/app/actions/settings";
import { FormError, TextField, type FormState } from "@/components/form";

/** The phone printed at the foot of every unit QR sheet; empty leaves it off. */
export function MaintenancePhoneForm({ phone }: { phone: string | null }) {
  const t = useTranslations("branding");
  const [state, action, pending] = useActionState(updateMaintenancePhoneAction, null);
  const s = state as FormState;
  return (
    <form
      action={action}
      data-testid="maintenance-phone-form"
      className="mt-4 flex flex-col gap-3 border-t border-gray-200 pt-4"
    >
      <FormError state={s} />
      <div className="max-w-xs">
        <TextField
          name="phone"
          type="tel"
          dir="ltr"
          label={t("phone")}
          hint={t("phoneHint")}
          defaultValue={s?.values?.phone ?? phone ?? ""}
          error={s?.fieldErrors?.phone}
        />
      </div>
      {s?.ok && (
        <p role="status" data-testid="maintenance-phone-saved" className="text-sm text-green-800">
          {t("phoneSaved")}
        </p>
      )}
      <button
        type="submit"
        disabled={pending}
        data-testid="maintenance-phone-save"
        className="self-start btn btn-primary"
      >
        {t("phoneSave")}
      </button>
    </form>
  );
}
