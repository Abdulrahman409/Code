"use client";

import { useTranslations } from "next-intl";
import { useActionState } from "react";
import { cancelImportAction, confirmImportAction } from "@/app/actions/import";
import { FormError, type FormState } from "@/components/form";

/** Confirm saves the accepted rows; cancel drops the import. */
export function ImportActions({ batchId, canConfirm }: { batchId: string; canConfirm: boolean }) {
  const t = useTranslations("import");
  const [confirmState, confirm, confirming] = useActionState(confirmImportAction, null);
  const [cancelState, cancel, cancelling] = useActionState(cancelImportAction, null);
  return (
    <div className="flex flex-col gap-3">
      <FormError state={confirmState as FormState} />
      <FormError state={cancelState as FormState} />
      <div className="flex flex-wrap gap-4">
        <form action={confirm}>
          <input type="hidden" name="batchId" value={batchId} />
          <button
            type="submit"
            disabled={!canConfirm || confirming}
            data-testid="import-confirm"
            className="rounded bg-brand px-6 py-2 font-semibold text-white disabled:opacity-60"
          >
            {confirming ? t("saving") : t("confirm")}
          </button>
        </form>
        <form action={cancel}>
          <input type="hidden" name="batchId" value={batchId} />
          <button
            type="submit"
            disabled={cancelling}
            data-testid="import-cancel"
            className="rounded border border-gray-400 px-4 py-2"
          >
            {t("cancel")}
          </button>
        </form>
      </div>
    </div>
  );
}
