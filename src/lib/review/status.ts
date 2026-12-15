import type { ReviewStatus, Role } from "@/generated/prisma/enums";
import { can } from "@/lib/authz/permissions";
import { AccessDeniedError } from "@/lib/authz/types";

/**
 * Review status rules (Phase 5, decided 15 December 2026; docs/PROGRESS.md).
 *
 *   DRAFT --send for review--> PENDING --approve--> APPROVED
 *                                 |
 *                                 +--return with reason--> RETURNED
 *
 * - Any change to an asset (its fields, type details, units or leases) puts it
 *   back to DRAFT, except a correction made during review by someone who
 *   reviews (a reviewer or a portfolio manager): the asset then stays PENDING.
 * - Recording a collection or uploading a file changes nothing here.
 * - Only APPROVED assets count in figures.
 *
 * The last approval date and approver are kept when the asset changes, so the
 * review screen can show what changed since then.
 */

type Who = { role: Role };

/** The status fields to write after a change to an asset that is in `current`. */
export function statusAfterChange(user: Who, current: ReviewStatus) {
  if (current === "PENDING" && can(user.role, "review:act")) return {};
  return { reviewStatus: "DRAFT" as const, submittedAt: null, submittedById: null };
}

/**
 * Reviewers may correct an asset only while it waits for review. Everyone
 * else with asset:write is limited by their scope alone.
 */
export function mayEdit(user: Who, current: ReviewStatus): boolean {
  if (user.role !== "REVIEWER") return true;
  return current === "PENDING";
}

export function assertMayEdit(user: Who, current: ReviewStatus) {
  if (!mayEdit(user, current)) {
    throw new AccessDeniedError("Reviewers correct assets only while they wait for review");
  }
}

/** Asset columns that record the review itself, not the asset's data. */
export const REVIEW_FIELDS = new Set([
  "reviewStatus",
  "approvedAt",
  "approvedById",
  "submittedAt",
  "submittedById",
  "returnedAt",
  "returnedById",
  "returnReason",
  "updatedAt",
]);
