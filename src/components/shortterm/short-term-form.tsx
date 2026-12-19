"use client";

import { useTranslations } from "next-intl";
import { useActionState } from "react";
import { shortTermAction } from "@/app/actions/shortterm";
import { FormError, TextField, useReplyKey, valueOf, type FormState } from "@/components/form";

/** Marks the unit short-term from a date, or ends it on a date (item 11). */
export function ShortTermForm({ unitId, open }: { unitId: string; open: boolean }) {
  const t = useTranslations("shortTerm");
  const [state, action, pending] = useActionState(shortTermAction, null);
  const s = state as FormState;
  const key = useReplyKey(s);
  return (
    <form
      key={key}
      action={action}
      data-testid="short-term-form"
      className="flex flex-col gap-3 print:hidden"
    >
      <input type="hidden" name="unitId" value={unitId} />
      <input type="hidden" name="change" value={open ? "end" : "start"} />
      <FormError state={s} />
      <div className="max-w-xs">
        <TextField
          name="date"
          type="date"
          dir="ltr"
          required
          label={open ? t("endLabel") : t("startLabel")}
          hint={open ? t("endHint") : t("startHint")}
          defaultValue={s?.ok ? "" : valueOf(s, {}, "date")}
          error={s?.fieldErrors?.date}
        />
      </div>
      <button
        type="submit"
        className={`btn ${open ? "btn-secondary" : "btn-primary"} self-start`}
        disabled={pending}
        data-testid="short-term-save"
      >
        {open ? t("end") : t("start")}
      </button>
    </form>
  );
}
