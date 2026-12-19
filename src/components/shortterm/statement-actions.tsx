"use client";

import { useTranslations } from "next-intl";
import { useActionState } from "react";
import { cancelStatementAction, confirmStatementAction } from "@/app/actions/statements";
import { FormError, type FormState } from "@/components/form";

/** Confirm saves the accepted bookings; cancel drops the upload. */
export function StatementActions({
  batchId,
  canConfirm,
}: {
  batchId: string;
  canConfirm: boolean;
}) {
  const t = useTranslations("shortTerm.statement");
  const [confirmState, confirm, confirming] = useActionState(confirmStatementAction, null);
  const [cancelState, cancel, cancelling] = useActionState(cancelStatementAction, null);
  return (
    <div className="flex flex-col gap-3" data-testid="statement-actions">
      <FormError state={confirmState as FormState} />
      <FormError state={cancelState as FormState} />
      <div className="flex flex-wrap gap-4">
        <form action={confirm} data-testid="statement-confirm-form">
          <input type="hidden" name="batchId" value={batchId} />
          <button
            type="submit"
            disabled={!canConfirm || confirming}
            data-testid="statement-confirm"
            className="btn btn-primary"
          >
            {confirming ? t("saving") : t("confirm")}
          </button>
        </form>
        <form action={cancel} data-testid="statement-cancel-form">
          <input type="hidden" name="batchId" value={batchId} />
          <button
            type="submit"
            disabled={cancelling}
            data-testid="statement-cancel"
            className="btn btn-secondary"
          >
            {t("cancel")}
          </button>
        </form>
      </div>
    </div>
  );
}
