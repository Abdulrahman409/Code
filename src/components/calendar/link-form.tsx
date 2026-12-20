"use client";

import { useTranslations } from "next-intl";
import { useActionState } from "react";
import { addCalendarLinkAction } from "@/app/actions/calendar";
import {
  FormError,
  SelectField,
  TextField,
  useReplyKey,
  valueOf,
  type FormState,
} from "@/components/form";

/** Paste a booking app's calendar link against a short-term unit (item 14). */
export function CalendarLinkForm({ units }: { units: { value: string; label: string }[] }) {
  const t = useTranslations("shortTerm.calendar");
  const [state, action, pending] = useActionState(addCalendarLinkAction, null);
  const s = state as FormState;
  const key = useReplyKey(s);
  return (
    <form
      key={key}
      action={action}
      data-testid="calendar-link-form"
      className="flex flex-col gap-3"
    >
      <FormError state={s} />
      <div className="grid gap-3 md:grid-cols-[minmax(0,16rem)_minmax(0,1fr)]">
        <SelectField
          name="unitId"
          label={t("unit")}
          options={units}
          required
          placeholder={t("chooseUnit")}
          defaultValue={s?.ok ? "" : valueOf(s, {}, "unitId")}
          error={s?.fieldErrors?.unitId}
        />
        <TextField
          name="url"
          dir="ltr"
          required
          label={t("link")}
          hint={t("linkHint")}
          defaultValue={s?.ok ? "" : valueOf(s, {}, "url")}
          error={s?.fieldErrors?.url}
        />
      </div>
      <button
        type="submit"
        className="btn btn-primary self-start"
        disabled={pending}
        data-testid="calendar-link-save"
      >
        {pending ? t("reading") : t("add")}
      </button>
    </form>
  );
}
