"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { protectedAction } from "@/lib/authz/guard";
import { deleteScenario, preferScenario, saveScenario } from "@/lib/scenarios/queries";

/**
 * Improvement scenarios on the property page (after-pilot item 7 step 2).
 * The manager saves and deletes; an owner marks the option they prefer.
 * Every read and write goes through the scoped client, so a property or
 * scenario of another company, or outside an owner's own, is not found.
 */

const ID = z.string().min(1).max(64);

/** The unit rows are numbered fields (unit_0, rent_0, from_0, ...), read by parseScenarioForm. */
const saveSchema = z.object({ assetId: ID }).catchall(z.string());

export const saveScenarioAction = protectedAction(
  "saveScenario",
  "scenario:write",
  saveSchema,
  async ({ db, user, input }) => {
    const assetId = await saveScenario(db, user, input);
    revalidatePath(`/assets/${assetId}/scenarios`);
    redirect(`/assets/${assetId}/scenarios`);
  },
);

export const deleteScenarioAction = protectedAction(
  "deleteScenario",
  "scenario:write",
  z.object({ scenarioId: ID }),
  async ({ db, input }) => {
    const assetId = await deleteScenario(db, input.scenarioId);
    revalidatePath(`/assets/${assetId}/scenarios`);
    return { assetId };
  },
);

export const preferScenarioAction = protectedAction(
  "preferScenario",
  "scenario:prefer",
  z.object({ assetId: ID, choice: ID }),
  async ({ db, user, input }) => {
    await preferScenario(db, user, input.assetId, input.choice);
    revalidatePath(`/assets/${input.assetId}/scenarios`);
    return { choice: input.choice };
  },
);
