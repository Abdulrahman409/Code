"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { marksFrom } from "@/lib/ai-reading/marks";
import { protectedAction } from "@/lib/authz/guard";
import { approveSchema, returnSchema, sendSchema } from "@/lib/review/schemas";
import { approveAsset, returnAsset, sendForReview } from "@/lib/review/service";

/** The agent or manager sends a draft or returned asset for review. */
export const sendForReviewAction = protectedAction(
  "sendForReview",
  "review:send",
  sendSchema,
  async ({ db, user, input }) => {
    const id = await sendForReview(db, user, input.assetId);
    revalidatePath(`/assets/${id}`);
    return { assetId: id };
  },
);

/** Approve an asset waiting for review. The rules are in src/lib/review/service.ts. */
export const approveAssetAction = protectedAction(
  "approveAsset",
  "review:act",
  approveSchema,
  async ({ db, user, input }) => {
    await approveAsset(db, user, input.assetId, input.seenChangeId, marksFrom(input));
    revalidatePath("/review");
    redirect("/review");
  },
);

/** Return an asset to its agent with a written reason. */
export const returnAssetAction = protectedAction(
  "returnAsset",
  "review:act",
  returnSchema,
  async ({ db, user, input }) => {
    await returnAsset(db, user, input.assetId, input.reason);
    revalidatePath("/review");
    redirect("/review");
  },
);
