"use client";

import { useTranslations } from "next-intl";
import { useActionState } from "react";
import { maintenanceLinkAction } from "@/app/actions/maintenance";
import { FormError, type FormState } from "@/components/form";
import { Icon } from "@/components/icons";

/** The manager creates the unit's link, or replaces it after a confirm. */
export function ReplaceLinkForm({ unitId, hasLink }: { unitId: string; hasLink: boolean }) {
  const t = useTranslations("tenantLinkPanel");
  const [state, action, pending] = useActionState(maintenanceLinkAction, null);
  return (
    <form
      action={action}
      data-testid="link-form"
      className="flex flex-col gap-2 print:hidden"
      onSubmit={(e) => {
        if (hasLink && !window.confirm(t("replaceConfirm"))) e.preventDefault();
      }}
    >
      <input type="hidden" name="unitId" value={unitId} />
      <FormError state={state as FormState} />
      <button
        type="submit"
        className={`btn ${hasLink ? "btn-secondary" : "btn-primary"} self-start`}
        disabled={pending}
        data-testid="link-save"
      >
        {hasLink ? t("replace") : t("create")}
      </button>
    </form>
  );
}

/** Opens the browser's print dialog for the QR sheet. */
export function PrintButton() {
  const t = useTranslations("tenantLinkPanel");
  return (
    <button
      type="button"
      className="btn btn-primary print:hidden"
      data-testid="qr-print"
      onClick={() => window.print()}
    >
      <Icon name="printer" className="size-4" />
      {t("print")}
    </button>
  );
}
