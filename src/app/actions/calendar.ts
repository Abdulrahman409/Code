"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { protectedAction } from "@/lib/authz/guard";
import { AccessDeniedError } from "@/lib/authz/types";
import {
  addCalendarLink,
  calendarLinkSchema,
  refreshCalendarLink,
  removeCalendarLink,
  type RefreshOutcome,
} from "@/lib/calendar/service";
import { calendarFetcher } from "@/lib/calendar/source";
import { getCalendarDb } from "@/lib/db/scoped";

const PAGE = "/short-term/calendar";
const linkSchema = z.object({ linkId: z.string().min(1) });
/** A link is not downloaded again by hand within this time. */
const MANUAL_GAP_MS = 60_000;

/** Add a booking app's calendar link to a short-term unit, and read it once. */
export const addCalendarLinkAction = protectedAction(
  "calendarLinkAdd",
  "shortterm:write",
  calendarLinkSchema,
  async ({ db, user, input }) => {
    const link = await addCalendarLink(db, user, input);
    const outcome = await refreshCalendarLink(
      getCalendarDb(user.organizationId),
      link.id,
      calendarFetcher(),
    );
    revalidatePath(PAGE);
    return { outcome };
  },
);

export const removeCalendarLinkAction = protectedAction(
  "calendarLinkRemove",
  "shortterm:write",
  linkSchema,
  async ({ db, input }) => {
    await removeCalendarLink(db, input.linkId);
    revalidatePath(PAGE);
    return {};
  },
);

/** Download a link now instead of waiting for the next round. */
export const refreshCalendarLinkAction = protectedAction(
  "calendarLinkRefresh",
  "shortterm:write",
  linkSchema,
  async ({ db, user, input }) => {
    // The user's own client decides whether the link is theirs to refresh.
    const link = await db.calendarLink.findFirst({
      where: { id: input.linkId },
      select: { id: true, lastTriedAt: true },
    });
    if (!link) throw new AccessDeniedError("Calendar link not found or not permitted");
    let outcome: RefreshOutcome = "busy";
    if (!link.lastTriedAt || Date.now() - link.lastTriedAt.getTime() > MANUAL_GAP_MS) {
      outcome = await refreshCalendarLink(
        getCalendarDb(user.organizationId),
        link.id,
        calendarFetcher(),
      );
    }
    revalidatePath(PAGE);
    return { outcome };
  },
);
