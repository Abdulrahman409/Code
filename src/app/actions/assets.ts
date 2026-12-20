"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { protectedAction } from "@/lib/authz/guard";

/**
 * Assigns an asset to an agent (census flow step 1).
 * The scoped client refuses an asset or agent from another organization.
 *
 * An asset with no reviewer takes the agent's reviewer, if the manager set
 * one (decided 20 December 2026). Otherwise imported assets, which arrive
 * with no reviewer, would wait in a queue no reviewer can see. A reviewer
 * already on the asset is kept.
 */
export const assignAgentAction = protectedAction(
  "assignAgent",
  "asset:assign",
  z.object({ assetId: z.string().min(1), agentId: z.string().min(1) }),
  async ({ db, input }) => {
    const [asset, agent] = await Promise.all([
      db.asset.findFirst({ where: { id: input.assetId }, select: { reviewerId: true } }),
      db.agent.findFirst({ where: { id: input.agentId }, select: { defaultReviewerId: true } }),
    ]);
    let reviewerId: string | null = null;
    if (asset && !asset.reviewerId && agent?.defaultReviewerId) {
      const reviewer = await db.user.findFirst({
        where: { id: agent.defaultReviewerId, role: "REVIEWER", active: true },
        select: { id: true },
      });
      reviewerId = reviewer?.id ?? null;
    }
    await db.asset.update({
      where: { id: input.assetId },
      data: reviewerId ? { agentId: input.agentId, reviewerId } : { agentId: input.agentId },
    });
    revalidatePath(`/assets/${input.assetId}`);
    return { assetId: input.assetId };
  },
);
