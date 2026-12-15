"use client";

import { useTranslations } from "next-intl";
import { useActionState } from "react";
import { applyDuplicateAction, dismissDuplicateAction } from "@/app/actions/import";
import { FormError, type FormState } from "@/components/form";

/** Apply the file values to the register, or dismiss them. */
export function DuplicateActions({ id, canApply }: { id: string; canApply: boolean }) {
  const t = useTranslations("import.duplicates");
  const [applyState, apply, applying] = useActionState(applyDuplicateAction, null);
  const [dismissState, dismiss, dismissing] = useActionState(dismissDuplicateAction, null);
  return (
    <div className="flex flex-col gap-2">
      <FormError state={applyState as FormState} />
      <FormError state={dismissState as FormState} />
      <div className="flex flex-wrap gap-3">
        {canApply && (
          <form action={apply}>
            <input type="hidden" name="duplicateId" value={id} />
            <button
              type="submit"
              disabled={applying}
              data-testid="duplicate-apply"
              className="rounded bg-brand px-4 py-2 font-semibold text-white disabled:opacity-60"
            >
              {t("apply")}
            </button>
          </form>
        )}
        <form action={dismiss}>
          <input type="hidden" name="duplicateId" value={id} />
          <button
            type="submit"
            disabled={dismissing}
            data-testid="duplicate-dismiss"
            className="rounded border border-gray-400 px-4 py-2"
          >
            {t("dismiss")}
          </button>
        </form>
      </div>
    </div>
  );
}
