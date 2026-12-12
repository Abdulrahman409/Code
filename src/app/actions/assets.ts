"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { protectedAction } from "@/lib/authz/guard";

/**
 * Assigns an asset to an agent (census flow step 1).
 * The scoped client refuses an asset or agent from another organization.
 */
export const assignAgentAction = protectedAction(
  "assignAgent",
  "asset:assign",
  z.object({ assetId: z.string().min(1), agentId: z.string().min(1) }),
  async ({ db, input }) => {
    await db.asset.update({ where: { id: input.assetId }, data: { agentId: input.agentId } });
    revalidatePath(`/assets/${input.assetId}`);
    return { assetId: input.assetId };
  },
);
