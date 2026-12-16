"use client";

import { useTranslations } from "next-intl";
import { useActionState } from "react";
import { approveAssetAction, returnAssetAction } from "@/app/actions/review";
import { MarkList } from "@/components/ai-reading/mark-list";
import { FormError, useReplyKey, type FormState } from "@/components/form";
import type { SuggestionView } from "@/lib/ai-reading/queries";

/**
 * Approve, or return with a reason. `seenChangeId` is the last change shown
 * on the screen; approval is refused if the asset changed after that.
 */
export function ReviewActions({
  assetId,
  seenChangeId,
  canApprove,
  markReadings = [],
  current = {},
}: {
  assetId: string;
  seenChangeId: string;
  canApprove: boolean;
  /** AI-read values to mark before approving (decided 16 December 2026). */
  markReadings?: SuggestionView[];
  current?: Record<string, string>;
}) {
  const t = useTranslations();
  const [approveState, approve, approving] = useActionState(approveAssetAction, null);
  const [returnState, sendBack, returning] = useActionState(returnAssetAction, null);
  const reasonError = (returnState as FormState)?.fieldErrors?.reason;
  const approved = approveState as FormState;
  const marksKey = useReplyKey(approved);
  return (
    <div className="flex flex-col gap-4 rounded-lg bg-white p-4 shadow-sm">
      <h2 className="font-semibold">{t("review.decision")}</h2>
      {canApprove && (
        <form action={approve} data-testid="approve-form" className="flex flex-col gap-2">
          <FormError state={approveState as FormState} />
          <input type="hidden" name="assetId" value={assetId} />
          <input type="hidden" name="seenChangeId" value={seenChangeId} />
          <MarkList
            key={marksKey}
            readings={markReadings}
            current={current}
            values={approved?.values}
            errors={approved?.fieldErrors}
          />
          <button
            type="submit"
            disabled={approving}
            data-testid="approve"
            className="self-start rounded bg-brand px-4 py-2 font-semibold text-white disabled:opacity-60"
          >
            {t("review.approve")}
          </button>
        </form>
      )}
      <form action={sendBack} data-testid="return-form" className="flex flex-col gap-2">
        {!reasonError && <FormError state={returnState as FormState} />}
        <input type="hidden" name="assetId" value={assetId} />
        <label className="flex flex-col gap-1">
          <span>
            {t("review.returnReason")}
            <span className="ms-1 text-red-700">*</span>
          </span>
          <textarea
            name="reason"
            rows={3}
            maxLength={1000}
            dir="auto"
            data-testid="return-reason"
            defaultValue={(returnState as FormState)?.values?.reason ?? ""}
            aria-invalid={reasonError ? true : undefined}
            className="w-full rounded border border-gray-300 bg-white px-3 py-2"
          />
          {reasonError && (
            <span role="alert" className="text-sm text-red-700">
              {t(`form.errors.${reasonError}`)}
            </span>
          )}
        </label>
        <button
          type="submit"
          disabled={returning}
          data-testid="return"
          className="self-start rounded border border-gray-400 px-4 py-2"
        >
          {t("review.return")}
        </button>
      </form>
    </div>
  );
}
