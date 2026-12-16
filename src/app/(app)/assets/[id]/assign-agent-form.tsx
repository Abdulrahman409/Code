"use client";

import { useTranslations } from "next-intl";
import { useActionState } from "react";
import { assignAgentAction } from "@/app/actions/assets";

export function AssignAgentForm({
  assetId,
  agents,
}: {
  assetId: string;
  agents: { id: string; name: string }[];
}) {
  const t = useTranslations();
  const [state, action, pending] = useActionState(assignAgentAction, null);
  return (
    <form
      action={action}
      data-testid="assign-agent-form"
      className="card flex flex-wrap items-end gap-3 p-5"
    >
      <input type="hidden" name="assetId" value={assetId} />
      <label className="flex flex-col gap-1.5">
        <span className="text-sm font-medium text-gray-700">{t("assets.assign")}</span>
        <select
          name="agentId"
          className="min-w-56 rounded-md border border-gray-300 bg-white px-3 py-2 text-sm"
        >
          {agents.map((a) => (
            <option key={a.id} value={a.id}>
              {a.name}
            </option>
          ))}
        </select>
      </label>
      <button type="submit" disabled={pending} className="btn btn-primary">
        {t("assets.assignSubmit")}
      </button>
      {state && (
        <p role="status" data-testid="action-result" className="w-full text-sm">
          {state.ok
            ? t("common.saved")
            : state.error === "invalid"
              ? t("common.invalid")
              : t("common.forbidden")}
        </p>
      )}
    </form>
  );
}
