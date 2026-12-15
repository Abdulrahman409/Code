import { z } from "zod";
import type { ScopedDb } from "@/lib/db/scoped";
import { AccessDeniedError, type UserContext } from "@/lib/authz/types";
import { requiredDate } from "@/lib/leases/schemas";
import { toDbDate } from "@/lib/leases/dates";

/**
 * The owner's consent to AI document reading (fixed decision 2). Off by
 * default. The portfolio manager records it with the date the owner gave it;
 * who recorded it is taken from the signed-in user. Turning it off clears the
 * date. Every change is in the audit log.
 */
export const consentSchema = z.discriminatedUnion("consent", [
  z.object({ ownerId: z.string().min(1), consent: z.literal("on"), consentDate: requiredDate }),
  z.object({ ownerId: z.string().min(1), consent: z.literal("off") }),
]);

export async function recordConsent(
  db: ScopedDb,
  user: UserContext,
  input: z.infer<typeof consentSchema>,
) {
  const owner = await db.owner.findFirst({ where: { id: input.ownerId }, select: { id: true } });
  if (!owner) throw new AccessDeniedError();
  await db.owner.update({
    where: { id: owner.id },
    data:
      input.consent === "on"
        ? {
            aiReadingConsent: true,
            aiConsentDate: toDbDate(input.consentDate),
            aiConsentRecordedById: user.userId,
          }
        : { aiReadingConsent: false, aiConsentDate: null, aiConsentRecordedById: user.userId },
  });
}
