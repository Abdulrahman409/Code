"use client";

import { useTranslations } from "next-intl";
import { useActionState } from "react";
import { setAgentReviewerAction } from "@/app/actions/agents";

export function AgentReviewerForm({
  agentId,
  reviewerId,
  reviewers,
}: {
  agentId: string;
  reviewerId: string | null;
  reviewers: { id: string; name: string }[];
}) {
  const t = useTranslations();
  const [state, action, pending] = useActionState(setAgentReviewerAction, null);
  return (
    <form
      action={action}
      data-testid="agent-reviewer-form"
      className="flex flex-wrap items-center gap-2"
    >
      <input type="hidden" name="agentId" value={agentId} />
      <select
        name="reviewerId"
        defaultValue={reviewerId ?? ""}
        aria-label={t("agents.reviewer")}
        className="min-w-56 rounded-md border border-gray-300 bg-white px-3 py-2 text-sm"
      >
        <option value="">{t("agents.manager")}</option>
        {reviewers.map((r) => (
          <option key={r.id} value={r.id}>
            {r.name}
          </option>
        ))}
      </select>
      <button type="submit" disabled={pending} className="btn btn-primary">
        {t("common.save")}
      </button>
      {state && (
        <span role="status" data-testid="action-result" className="text-sm">
          {state.ok
            ? t("common.saved")
            : state.error === "invalid"
              ? t("common.invalid")
              : t("common.forbidden")}
        </span>
      )}
    </form>
  );
}
