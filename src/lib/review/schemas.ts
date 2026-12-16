import { z } from "zod";
import { requiredText } from "@/lib/register/schemas";

/** Input rules for the review actions. Messages are keys under "form.errors". */

const assetId = z.string().min(1);

export const sendSchema = z.object({ assetId });

/** `seenChangeId` names the last change the reviewer saw on the review screen. */
/** Marks on AI-read values (`mark:<attachmentId>:<field>`) pass through; see src/lib/ai-reading/marks.ts. */
export const approveSchema = z
  .object({ assetId, seenChangeId: z.string().min(1) })
  .catchall(z.string());

export const returnSchema = z.object({ assetId, reason: requiredText(1000) });
