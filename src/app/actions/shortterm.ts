"use server";

import { revalidatePath } from "next/cache";
import { protectedAction } from "@/lib/authz/guard";
import { changeShortTerm, shortTermSchema } from "@/lib/shortterm/service";

/** Mark a unit short-term from a date, or end it on a date (item 11). */
export const shortTermAction = protectedAction(
  "shortTerm",
  "shortterm:write",
  shortTermSchema,
  async ({ db, user, input }) => {
    const saved = await changeShortTerm(db, user, input);
    revalidatePath(`/assets/${saved.assetId}/units/${saved.unitId}`);
    return { change: input.change };
  },
);
