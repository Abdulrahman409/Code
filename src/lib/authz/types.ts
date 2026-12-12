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
};

/** Thrown when a user tries to read or change something outside their scope. */
export class AccessDeniedError extends Error {
  constructor(message = "Access denied") {
    super(message);
    this.name = "AccessDeniedError";
  }
}
