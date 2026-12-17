"use server";

import { revalidatePath } from "next/cache";
import { protectedAction } from "@/lib/authz/guard";
import {
  contractorSchema,
  rateSchema,
  saveContractor,
  saveRate,
} from "@/lib/maintenance/contractors";

/** The portfolio manager adds or edits a contractor. */
export const saveContractorAction = protectedAction(
  "saveContractor",
  "contractor:manage",
  contractorSchema,
  async ({ db, user, input }) => {
    const id = await saveContractor(db, user.organizationId, input);
    revalidatePath("/maintenance/contractors");
    return { id };
  },
);

/** The portfolio manager sets a contractor's agreed price and response time for a job type. */
export const saveRateAction = protectedAction(
  "saveContractorRate",
  "contractor:manage",
  rateSchema,
  async ({ db, user, input }) => {
    const id = await saveRate(db, user.organizationId, input);
    revalidatePath("/maintenance/contractors");
    return { id };
  },
);
