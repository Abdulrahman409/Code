"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { deny, protectedAction } from "@/lib/authz/guard";
import {
  contractorSchema,
  rateSchema,
  saveContractor,
  saveRate,
} from "@/lib/maintenance/contractors";
import { setUnitLink } from "@/lib/maintenance/tenant-link";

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

/**
 * The portfolio manager creates a unit's tenant link, or replaces it. The old
 * link and its printed QR code stop working at once.
 */
export const maintenanceLinkAction = protectedAction(
  "maintenanceLink",
  "maintenance:link",
  z.object({ unitId: z.string().min(1) }),
  async ({ db, input }) => {
    const token = await setUnitLink(db, input.unitId);
    if (!token) deny();
    revalidatePath("/assets", "layout");
    return { replaced: true };
  },
);
