"use client";

import { useTranslations } from "next-intl";
import { useActionState } from "react";
import { sendForReviewAction } from "@/app/actions/review";
import { FormError, type FormState } from "@/components/form";

/** "Send for review" on the asset page, for drafts and returned assets. */
export function SendForReview({ assetId }: { assetId: string }) {
  const t = useTranslations("review");
  const [state, send, sending] = useActionState(sendForReviewAction, null);
  return (
    <form action={send} data-testid="send-for-review-form" className="flex flex-col gap-2">
      <FormError state={state as FormState} />
      <input type="hidden" name="assetId" value={assetId} />
      <button
        type="submit"
        disabled={sending}
        data-testid="send-for-review"
        className="rounded bg-brand px-4 py-2 font-semibold text-white disabled:opacity-60"
      >
        {t("send")}
      </button>
    </form>
  );
}
