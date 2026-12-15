"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { protectedAction } from "@/lib/authz/guard";
import { consentSchema, recordConsent } from "@/lib/ai-reading/consent";

/** The portfolio manager records or withdraws an owner's AI reading consent. */
export const recordAiConsentAction = protectedAction(
  "recordAiConsent",
  "owner:manage",
  consentSchema,
  async ({ db, user, input }) => {
    await recordConsent(db, user, input);
    revalidatePath("/owners");
    redirect("/owners");
  },
);
