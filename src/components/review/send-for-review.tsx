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
        className="btn btn-primary"
      >
        {t("send")}
      </button>
    </form>
  );
}
