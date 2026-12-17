"use client";

import Link from "next/link";
import { useTranslations } from "next-intl";
import { useActionState, useState } from "react";
import { loadStartingRulesAction, saveClassificationRuleAction } from "@/app/actions/settings";
import {
  FormError,
  NumberField,
  SelectField,
  TextField,
  useReplyKey,
  type FormState,
} from "@/components/form";
import { CHECKS, CLASSIFICATION_STATUSES } from "@/lib/classification/rules";
import { ASSET_TYPES, typeOptionKey } from "@/lib/register/constants";

export type RuleFormValues = {
  ruleId: string;
  priority: string;
  name: string;
  check: string;
  days: string;
  assetType: string;
  status: string;
  proposedAction: string;
  active: boolean;
  effectiveFrom: string;
};

/**
 * Adds a classification rule, or edits the one passed in. Only the number
 * the chosen check needs is shown: days for unpaid rent, a type for the
 * asset type check.
 */
export function RuleForm({ initial }: { initial: RuleFormValues }) {
  const t = useTranslations();
  const [state, action, pending] = useActionState(saveClassificationRuleAction, null);
  const s = state as FormState;
  const [check, setCheck] = useState(s?.values?.check ?? initial.check);
  const formKey = useReplyKey(s, (next) => {
    if (next?.ok && !initial.ruleId) setCheck(initial.check);
  });
  const v = (name: keyof RuleFormValues) =>
    s && !s.ok && s.values?.[name] !== undefined ? s.values[name] : String(initial[name]);
  const editing = initial.ruleId !== "";

  return (
    <form
      key={formKey}
      action={action}
      id="rule-form"
      data-testid="rule-form"
      className="flex flex-col gap-4"
    >
      <FormError state={s} />
      {editing && <input type="hidden" name="ruleId" value={initial.ruleId} />}
      <div className="grid gap-4 sm:grid-cols-2">
        <NumberField
          name="priority"
          label={t("rules.priority")}
          defaultValue={v("priority")}
          error={s?.fieldErrors?.priority}
          required
        />
        <TextField
          name="name"
          label={t("rules.name")}
          defaultValue={v("name")}
          error={s?.fieldErrors?.name}
          required
        />
        <SelectField
          name="check"
          label={t("rules.check")}
          value={check}
          onChange={setCheck}
          options={CHECKS.map((c) => ({ value: c, label: t(`rules.checks.${c}`) }))}
          error={s?.fieldErrors?.check}
          required
        />
        {check === "ARREARS_OLDER_THAN" && (
          <NumberField
            name="days"
            label={t("rules.days")}
            defaultValue={v("days")}
            error={s?.fieldErrors?.days}
            required
          />
        )}
        {check === "ASSET_TYPE" && (
          <SelectField
            name="assetType"
            label={t("rules.assetType")}
            defaultValue={v("assetType")}
            placeholder=""
            options={ASSET_TYPES.map((type) => ({
              value: type,
              label: t(typeOptionKey(type)),
            }))}
            error={s?.fieldErrors?.assetType}
            required
          />
        )}
        <SelectField
          name="status"
          label={t("rules.status")}
          defaultValue={v("status")}
          options={CLASSIFICATION_STATUSES.map((c) => ({
            value: c,
            label: t(`classification.statuses.${c}`),
          }))}
          error={s?.fieldErrors?.status}
          required
        />
        <TextField
          name="proposedAction"
          label={t("rules.action")}
          defaultValue={v("proposedAction")}
          error={s?.fieldErrors?.proposedAction}
          required
        />
        <TextField
          name="effectiveFrom"
          type="date"
          label={t("rules.effectiveFrom")}
          defaultValue={v("effectiveFrom")}
          error={s?.fieldErrors?.effectiveFrom}
          required
        />
        <label className="flex items-center gap-2 self-end pb-2 text-sm font-medium text-gray-700">
          <input
            type="checkbox"
            name="active"
            defaultChecked={s && !s.ok ? s.values?.active === "on" : initial.active}
            className="size-4"
          />
          {t("rules.active")}
        </label>
      </div>
      {s?.ok && (
        <p role="status" data-testid="rule-saved" className="text-sm text-green-800">
          {t("rules.saved")}
        </p>
      )}
      <div className="flex flex-wrap items-center gap-3">
        <button
          type="submit"
          disabled={pending}
          data-testid="rule-save"
          className="btn btn-primary"
        >
          {t("rules.save")}
        </button>
        {editing && (
          <Link href="/settings#rules" className="btn btn-secondary">
            {t("rules.cancel")}
          </Link>
        )}
      </div>
    </form>
  );
}

/** Shown only while the organization has no rules. */
export function LoadStartingRules() {
  const t = useTranslations("rules");
  const [state, action, pending] = useActionState(loadStartingRulesAction, null);
  const s = state as FormState;
  return (
    <form action={action} className="flex flex-col items-start gap-2">
      <FormError state={s} />
      <button
        type="submit"
        disabled={pending}
        data-testid="rules-load-starting"
        className="btn btn-secondary"
      >
        {t("loadStarting")}
      </button>
      {s?.ok && <p className="text-sm text-green-800">{t("loaded")}</p>}
    </form>
  );
}
