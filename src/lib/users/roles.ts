/**
 * Roles the admin gives on the users page. Owners get their sign-in from the
 * owners page (owner:manage), linked to their owner record.
 */
export const STAFF_ROLES = ["PORTFOLIO_MANAGER", "AGENT", "REVIEWER", "FINANCE", "ADMIN"] as const;
export type StaffRole = (typeof STAFF_ROLES)[number];
