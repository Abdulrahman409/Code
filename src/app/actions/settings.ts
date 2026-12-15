"use server";

import { revalidatePath } from "next/cache";
import { protectedAction } from "@/lib/authz/guard";
import { setAiThreshold, thresholdSchema } from "@/lib/settings/service";

/** The administrator changes the AI reading threshold (a whole percentage). */
export const updateAiThresholdAction = protectedAction(
  "updateAiThreshold",
  "settings:manage",
  thresholdSchema,
  async ({ db, user, input }) => {
    await setAiThreshold(db, user.organizationId, input.percent);
    revalidatePath("/settings");
    return { percent: input.percent };
  },
);
