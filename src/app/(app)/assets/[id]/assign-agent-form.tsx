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
      className="flex flex-wrap items-end gap-2 rounded-lg bg-white p-4 shadow-sm"
    >
      <input type="hidden" name="assetId" value={assetId} />
      <label className="flex flex-col gap-1">
        <span>{t("assets.assign")}</span>
        <select name="agentId" className="rounded border px-3 py-2">
          {agents.map((a) => (
            <option key={a.id} value={a.id}>
              {a.name}
            </option>
          ))}
        </select>
      </label>
      <button type="submit" disabled={pending} className="rounded bg-brand px-4 py-2 text-white">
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
