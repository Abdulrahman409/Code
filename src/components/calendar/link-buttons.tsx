"use client";

import { useTranslations } from "next-intl";
import { useActionState } from "react";
import { refreshCalendarLinkAction, removeCalendarLinkAction } from "@/app/actions/calendar";

/** "Read now" and "Remove" for one calendar link. */
export function CalendarLinkButtons({ linkId }: { linkId: string }) {
  const t = useTranslations("shortTerm.calendar");
  const [, refresh, refreshing] = useActionState(refreshCalendarLinkAction, null);
  const [, remove, removing] = useActionState(removeCalendarLinkAction, null);
  return (
    <div className="flex flex-wrap justify-end gap-2">
      <form action={refresh} data-testid="calendar-refresh-form">
        <input type="hidden" name="linkId" value={linkId} />
        <button
          type="submit"
          className="btn btn-secondary"
          disabled={refreshing || removing}
          data-testid="calendar-link-refresh"
        >
          {refreshing ? t("reading") : t("readNow")}
        </button>
      </form>
      <form
        action={remove}
        data-testid="calendar-remove-form"
        onSubmit={(e) => {
          if (!window.confirm(t("removeConfirm"))) e.preventDefault();
        }}
      >
        <input type="hidden" name="linkId" value={linkId} />
        <button
          type="submit"
          className="btn btn-secondary text-red-700"
          disabled={refreshing || removing}
          data-testid="calendar-link-remove"
        >
          {t("remove")}
        </button>
      </form>
    </div>
  );
}
