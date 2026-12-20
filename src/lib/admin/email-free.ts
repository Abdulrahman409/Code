import { InputError } from "@/lib/authz/types";
import { rootDb } from "@/lib/db/client";

/**
 * Email addresses are unique across the whole server, so a new user's
 * address must be free everywhere. An address used in this company is named
 * as taken. One used in another company gets a plain "cannot be used", so
 * the message does not confirm who is a customer of the platform.
 */
export async function assertEmailFree(email: string, organizationId: string) {
  const taken = await rootDb.user.findUnique({
    where: { email },
    select: { organizationId: true },
  });
  if (!taken) return;
  throw new InputError({
    email: taken.organizationId === organizationId ? "emailTaken" : "emailUnavailable",
  });
}
