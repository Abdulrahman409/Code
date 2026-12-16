"use server";

import { revalidatePath } from "next/cache";
import { protectedAction } from "@/lib/authz/guard";
import { feeParameterSchema, saveFeeParameter } from "@/lib/fees/parameters";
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

/** The administrator adds or corrects a fee parameter with its effective date. */
export const saveFeeParameterAction = protectedAction(
  "saveFeeParameter",
  "settings:manage",
  feeParameterSchema,
  async ({ db, user, input }) => {
    await saveFeeParameter(db, user.organizationId, input);
    revalidatePath("/settings");
    return { key: input.key };
  },
);
