"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { protectedAction } from "@/lib/authz/guard";
import { InputError } from "@/lib/authz/types";
import { todayInRiyadh } from "@/lib/leases/dates";
import { ScheduleError } from "@/lib/leases/schedule";
import { collectionSchema, leaseSchema } from "@/lib/leases/schemas";
import { recordCollection, saveLease } from "@/lib/leases/service";

/** Create or change a lease (FR-07). The rules are in src/lib/leases/service.ts. */
export const saveLeaseAction = protectedAction(
  "saveLease",
  "lease:write",
  leaseSchema,
  async ({ db, user, input }) => {
    let saved;
    try {
      saved = await saveLease(db, user, input);
    } catch (err) {
      if (err instanceof ScheduleError) throw new InputError({ endDate: "endBeforeStart" });
      throw err;
    }
    const base = `/assets/${saved.assetId}/units/${saved.unitId}`;
    revalidatePath(base);
    redirect(`${base}/leases/${saved.leaseId}`);
  },
);

/** Record rent collected on one payment. The asset keeps its review status. */
export const recordCollectionAction = protectedAction(
  "recordCollection",
  "lease:write",
  collectionSchema,
  async ({ db, input }) => {
    const saved = await recordCollection(db, input, todayInRiyadh());
    if (saved.assetId && saved.unitId) {
      revalidatePath(`/assets/${saved.assetId}/units/${saved.unitId}/leases/${saved.leaseId}`);
    }
    return { paymentId: input.paymentId };
  },
);
