import type { Prisma } from "@/generated/prisma/client";
import { ORG_WIDE_ROLES } from "./permissions";
import type { UserContext } from "./types";

/**
 * Row-level scope: which assets (and everything under them) a user may see.
 *
 * These functions only build Prisma `where` filters. The scoped database
 * client (src/lib/db/scoped.ts) adds them to every query automatically.
 * An empty object means "no extra filter beyond the organization".
 */

/** Matches no row. Used for roles with no access to a table. */
export const NOTHING = { id: "__no_access__" } as const;

export function assetScope(user: UserContext): Prisma.AssetWhereInput {
  // A tenant's maintenance link sees its one property and nothing else.
  if (user.linkAssetId) return { id: user.linkAssetId };
  if (ORG_WIDE_ROLES.includes(user.role)) return {};
  switch (user.role) {
    case "OWNER":
      // Their own properties and those they hold a share of (decided 19 December 2026).
      return user.ownerId
        ? { OR: [{ ownerId: user.ownerId }, { shares: { some: { ownerId: user.ownerId } } }] }
        : NOTHING;
    case "AGENT":
      return user.agentId ? { agentId: user.agentId } : NOTHING;
    case "REVIEWER":
      return { reviewerId: user.userId };
    default:
      // ADMIN manages users and settings, not portfolio data.
      return NOTHING;
  }
}

function isEmpty(where: object): boolean {
  return Object.keys(where).length === 0;
}

/**
 * Filter for each tenant-scoped model, on top of the organization filter.
 * Returns null when the model only needs the organization filter.
 */
export function rowScope(model: string, user: UserContext): object | null {
  const asset = assetScope(user);
  const unrestricted = isEmpty(asset);
  const under = (path: (w: Prisma.AssetWhereInput) => object) =>
    unrestricted ? null : path(asset);

  switch (model) {
    case "Asset":
      return unrestricted ? null : asset;
    case "SnapshotMonth":
      // A month still being written is not there yet for anyone but the job writing it.
      return user.snapshotJob ? null : { ready: true };
    case "AssetMonth": {
      if (user.snapshotJob) return null;
      const ready = { snapshotMonth: { ready: true } };
      return unrestricted ? ready : { AND: [{ asset }, ready] };
    }
    case "LandDetails":
    case "WarehouseDetails":
    case "BuildingDetails":
    case "RestHouseDetails":
    case "Unit":
    case "AiReadingCall":
    case "Expense":
    case "ArrearsCase":
    case "CaseContact":
    case "MaintenanceRequest":
    case "ComplianceDocument":
    case "AssetShare":
    case "Scenario":
    case "ScenarioChoice":
    case "ShortTermPeriod":
    case "Booking":
    case "CalendarLink":
    case "CalendarBlock":
      return under((a) => ({ asset: a }));
    case "Lease":
      return under((a) => ({ unit: { asset: a } }));
    case "Payment":
      return under((a) => ({ lease: { unit: { asset: a } } }));
    case "Submission":
      return unrestricted ? null : submissionScope(user, asset);
    case "AiFieldMark":
      return unrestricted ? null : { submission: submissionScope(user, asset) };
    case "Attachment":
      return unrestricted
        ? null
        : {
            OR: [
              { asset },
              { lease: { unit: { asset } } },
              { submission: submissionScope(user, asset) },
              { maintenanceRequest: { asset } },
              { complianceDocument: { asset } },
            ],
          };
    case "Owner":
      if (user.role === "OWNER") return user.ownerId ? { id: user.ownerId } : NOTHING;
      return null;
    case "ImportBatch":
      // Agents see the imports they ran; the portfolio manager sees all.
      if (user.role === "PORTFOLIO_MANAGER") return null;
      return user.role === "AGENT" ? { createdById: user.userId } : NOTHING;
    case "StatementBatch":
    case "StatementMapping":
      // Booking statements are uploaded by the portfolio manager only (item 11).
      return user.role === "PORTFOLIO_MANAGER" ? null : NOTHING;
    case "ImportMapping":
      return user.role === "PORTFOLIO_MANAGER" || user.role === "AGENT" ? null : NOTHING;
    case "ImportDuplicate":
      // Only the portfolio manager reviews duplicates (decided 15 Dec 2026).
      return user.role === "PORTFOLIO_MANAGER" ? null : NOTHING;
    case "ClassificationRule":
      if (user.role === "OWNER")
        return { OR: [{ ownerId: null }, { ownerId: user.ownerId ?? NOTHING.id }] };
      return null;
    default:
      return null;
  }
}

function submissionScope(user: UserContext, asset: Prisma.AssetWhereInput): object {
  switch (user.role) {
    case "AGENT":
      return { OR: [{ asset }, { submittedById: user.userId }] };
    case "REVIEWER":
      return { OR: [{ asset }, { reviewerId: user.userId }] };
    default:
      return { asset };
  }
}
