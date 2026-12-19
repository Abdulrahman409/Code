"use client";

import { useTranslations } from "next-intl";
import { useActionState } from "react";
import { deleteScenarioAction, preferScenarioAction } from "@/app/actions/scenarios";
import { FormError, type FormState } from "@/components/form";

/** The manager deletes an option, or returns the starting point to the records. */
export function DeleteScenarioButton({
  scenarioId,
  label,
  testId,
}: {
  scenarioId: string;
  label: string;
  testId: string;
}) {
  const t = useTranslations("scenarios");
  const [state, action, pending] = useActionState(deleteScenarioAction, null);
  return (
    <form
      action={action}
      onSubmit={(ev) => {
        if (!window.confirm(t("deleteConfirm"))) ev.preventDefault();
      }}
      data-testid={`${testId}-form`}
    >
      <FormError state={state as FormState} />
      <input type="hidden" name="scenarioId" value={scenarioId} />
      <button
        type="submit"
        disabled={pending}
        data-testid={testId}
        className="link text-sm text-red-700"
      >
        {label}
      </button>
    </form>
  );
}

/** An owner marks the option they prefer ("keep" for keeping the property as it is). */
export function PreferButton({ assetId, choice }: { assetId: string; choice: string }) {
  const t = useTranslations("scenarios");
  const [state, action, pending] = useActionState(preferScenarioAction, null);
  return (
    <form action={action} data-testid="scenario-prefer-form">
      <FormError state={state as FormState} />
      <input type="hidden" name="assetId" value={assetId} />
      <input type="hidden" name="choice" value={choice} />
      <button
        type="submit"
        disabled={pending}
        data-testid="scenario-prefer"
        data-choice={choice}
        className="btn btn-secondary"
      >
        {t("prefer")}
      </button>
    </form>
  );
}
