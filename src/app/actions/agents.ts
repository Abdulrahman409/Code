"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { protectedAction } from "@/lib/authz/guard";
import { InputError } from "@/lib/authz/types";

/**
 * Sets the reviewer who receives the new assets an agent sends from the phone
 * (decided 17 Dec 2026). An empty reviewer leaves them with the portfolio
 * manager. The scoped client refuses an agent or user from another
 * organization; the role is checked here.
 *
 * The agent's assets that wait for review with no reviewer take the new
 * reviewer too (decided 20 December 2026), so the order in which the manager
 * assigns agents and sets reviewers does not matter.
 */
export const setAgentReviewerAction = protectedAction(
  "setAgentReviewer",
  "asset:assign",
  z.object({
    agentId: z.string().min(1),
    reviewerId: z.preprocess((v) => (v === "" ? null : v), z.string().min(1).nullable()),
  }),
  async ({ db, input }) => {
    if (input.reviewerId) {
      const reviewer = await db.user.findFirst({
        where: { id: input.reviewerId, role: "REVIEWER", active: true },
        select: { id: true },
      });
      if (!reviewer) throw new InputError({ reviewerId: "invalid" });
    }
    await db.agent.update({
      where: { id: input.agentId },
      data: { defaultReviewerId: input.reviewerId },
    });
    if (input.reviewerId) {
      const waiting = await db.asset.findMany({
        where: { agentId: input.agentId, reviewerId: null, reviewStatus: "PENDING" },
        select: { id: true },
      });
      for (const asset of waiting) {
        await db.asset.update({ where: { id: asset.id }, data: { reviewerId: input.reviewerId } });
      }
    }
    revalidatePath("/agents");
    return { agentId: input.agentId };
  },
);
