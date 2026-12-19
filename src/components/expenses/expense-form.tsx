"use client";

import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useRef, useState } from "react";

const TYPES = ["MAINTENANCE", "UTILITIES", "MANAGEMENT", "INSURANCE_GOVERNMENT"] as const;

export type ExpenseValues = {
  id: string;
  type: (typeof TYPES)[number];
  date: string;
  amount: string;
  note: string | null;
  unitId: string | null;
};

/**
 * Adds an expense to an asset, or corrects one when `expense` is given.
 * Sends the form to the expense routes and reloads the page data.
 */
export function ExpenseForm({
  assetId,
  expense,
  today,
  maxMb,
  units = [],
}: {
  assetId: string;
  expense?: ExpenseValues;
  today: string;
  maxMb: number;
  /** Short-term units an expense can name (item 11); no choice is shown when empty. */
  units?: { id: string; code: string }[];
}) {
  const t = useTranslations("expenses");
  const te = useTranslations("form.errors");
  const router = useRouter();
  const form = useRef<HTMLFormElement>(null);
  const [busy, setBusy] = useState(false);
  const [open, setOpen] = useState(!expense);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [failed, setFailed] = useState(false);
  const prefix = expense ? `expense-${expense.id}` : "expense-new";

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const file = data.get("receipt");
    if (file instanceof File && file.size > maxMb * 1024 * 1024) {
      return setErrors({ receipt: "receiptTooLarge" });
    }
    setBusy(true);
    setErrors({});
    setFailed(false);
    try {
      const res = await fetch(
        expense ? `/api/expenses/${expense.id}` : `/api/assets/${assetId}/expenses`,
        {
          method: expense ? "PUT" : "POST",
          body: data,
        },
      );
      if (res.ok) {
        if (expense) setOpen(false);
        else form.current?.reset();
        router.refresh();
        return;
      }
      const body = (await res.json().catch(() => ({}))) as { fieldErrors?: Record<string, string> };
      if (body.fieldErrors) setErrors(body.fieldErrors);
      else setFailed(true);
    } catch {
      setFailed(true);
    } finally {
      setBusy(false);
    }
  }

  if (!open) {
    return (
      <button
        type="button"
        className="link"
        data-testid="expense-edit"
        onClick={() => setOpen(true)}
      >
        {t("edit")}
      </button>
    );
  }

  const fieldError = (name: string) =>
    errors[name] ? (
      <span role="alert" data-testid={`${prefix}-error-${name}`} className="text-xs text-red-700">
        {te(errors[name])}
      </span>
    ) : null;
  const input = "rounded border border-gray-300 bg-white px-3 py-2";

  return (
    <form
      ref={form}
      onSubmit={submit}
      data-testid={expense ? "expense-edit-form" : "expense-form"}
      className={
        expense
          ? "mt-2 flex flex-wrap items-end gap-3"
          : "mt-4 flex flex-wrap items-end gap-3 border-t pt-4"
      }
    >
      <label className="flex flex-col gap-1">
        <span>{t("type")}</span>
        <select name="type" defaultValue={expense?.type ?? "MAINTENANCE"} className={input}>
          {TYPES.map((k) => (
            <option key={k} value={k}>
              {t(`types.${k}`)}
            </option>
          ))}
        </select>
        {fieldError("type")}
      </label>
      <label className="flex flex-col gap-1">
        <span>{t("date")}</span>
        <input
          type="date"
          name="date"
          max={today}
          defaultValue={expense?.date ?? today}
          className={input}
        />
        {fieldError("date")}
      </label>
      <label className="flex flex-col gap-1">
        <span>{t("amount")}</span>
        <input
          type="text"
          inputMode="decimal"
          name="amount"
          dir="ltr"
          defaultValue={expense?.amount ?? ""}
          className={`${input} w-36`}
        />
        {fieldError("amount")}
      </label>
      {units.length > 0 && (
        <label className="flex flex-col gap-1">
          <span>{t("unit")}</span>
          <select
            name="unitId"
            defaultValue={expense?.unitId ?? ""}
            data-testid={`${prefix}-unit`}
            className={input}
          >
            <option value="">{t("wholeAsset")}</option>
            {units.map((u) => (
              <option key={u.id} value={u.id}>
                {u.code}
              </option>
            ))}
          </select>
          {fieldError("unitId")}
        </label>
      )}
      <label className="flex flex-col gap-1">
        <span>{t("note")}</span>
        <input
          type="text"
          name="note"
          defaultValue={expense?.note ?? ""}
          className={`${input} w-56`}
        />
        {fieldError("note")}
      </label>
      <label className="flex flex-col gap-1">
        <span>{t("receipt")}</span>
        <input
          type="file"
          name="receipt"
          accept="application/pdf,image/jpeg,image/png,image/webp,image/heic,.heic"
          className="max-w-full"
        />
        <span className="text-xs text-gray-600">
          {expense ? t("receiptAddHint") : t("receiptHint", { maxMb })}
        </span>
        {fieldError("receipt")}
      </label>
      <button
        type="submit"
        disabled={busy}
        data-testid="expense-submit"
        className="btn btn-primary"
      >
        {busy ? t("saving") : expense ? t("saveChanges") : t("add")}
      </button>
      {expense && (
        <button type="button" className="btn" onClick={() => setOpen(false)}>
          {t("cancel")}
        </button>
      )}
      {failed && (
        <p role="alert" data-testid="expense-failed" className="w-full text-sm text-red-700">
          {t("failed")}
        </p>
      )}
    </form>
  );
}
