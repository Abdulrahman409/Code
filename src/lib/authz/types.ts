import type { Role } from "@/generated/prisma/enums";

/** The signed-in user, as every permission and scope check sees them. */
export type UserContext = {
  userId: string;
  organizationId: string;
  role: Role;
  /** Set for OWNER users: the owner whose portfolio they see. */
  ownerId: string | null;
  /** Set for AGENT users: the agent record they act as. */
  agentId: string | null;
  /**
   * Set only for a tenant's maintenance link (no signed-in user): the one
   * property the link belongs to. See getTenantLinkDb in src/lib/db/scoped.ts.
   */
  linkAssetId?: string;
  /**
   * Set only for the monthly snapshot job: reads the whole company and may
   * only add frozen months. See getSnapshotDb in src/lib/db/scoped.ts.
   */
  snapshotJob?: boolean;
  /**
   * Set only for the calendar refresh: reads the whole company and may only
   * record a download on a calendar link and replace its nights. See
   * getCalendarDb in src/lib/db/scoped.ts.
   */
  calendarJob?: boolean;
};

/** Thrown when a user tries to read or change something outside their scope. */
export class AccessDeniedError extends Error {
  constructor(message = "Access denied") {
    super(message);
    this.name = "AccessDeniedError";
  }
}

/**
 * Thrown by an action handler when input is valid in shape but not acceptable
 * (for example a duplicate code). `fields` maps a field name to a message key.
 */
export class InputError extends Error {
  constructor(public fields: Record<string, string>) {
    super("Invalid input");
    this.name = "InputError";
  }
}
