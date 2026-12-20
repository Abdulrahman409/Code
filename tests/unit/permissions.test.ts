import { describe, expect, it } from "vitest";
import { can, PERMISSIONS, type Permission } from "@/lib/authz/permissions";
import type { Role } from "@/generated/prisma/enums";

// Expected access from the "Users and roles" table in docs/BRIEF.md.
const EXPECTED: Record<Role, Permission[]> = {
  OWNER: [
    "branding:read",
    "case:read",
    "maintenance:read",
    "compliance:read",
    "trends:read",
    "scenario:read",
    "scenario:prefer",
    "shortterm:read",
    "asset:read",
    "review:read",
    "census:read",
    "dashboard:read",
    "reports:read",
    "reports:export",
    "leases:lists",
    "settings:read",
  ],
  PORTFOLIO_MANAGER: [
    "branding:read",
    "case:read",
    "case:work",
    "case:close",
    "case:threshold",
    "maintenance:read",
    "maintenance:work",
    "maintenance:approve",
    "maintenance:link",
    "maintenance:setup",
    "compliance:read",
    "compliance:work",
    "compliance:setup",
    "trends:read",
    "scenario:read",
    "scenario:write",
    "shortterm:read",
    "shortterm:write",
    "contractor:manage",
    "expense:write",
    "asset:read",
    "asset:write",
    "asset:create",
    "owner:manage",
    "asset:assign",
    "asset:shares",
    "review:act",
    "review:read",
    "census:read",
    "dashboard:read",
    "reports:read",
    "reports:export",
    "import:run",
    "lease:write",
    "leases:lists",
    "import:duplicates",
    "review:send",
    "intake:submit",
    "ai:report",
    "scorecards:read",
    "settings:read",
    "settings:rules",
    "settings:aiRead",
  ],
  AGENT: [
    "branding:read",
    "case:read",
    "case:work",
    "maintenance:read",
    "maintenance:work",
    "compliance:read",
    "compliance:work",
    "asset:read",
    "asset:write",
    "asset:create",
    "import:run",
    "lease:write",
    "leases:lists",
    "review:send",
    "intake:submit",
  ],
  // Reviewers correct an asset only while it waits for review (src/lib/review/status.ts).
  REVIEWER: ["branding:read", "asset:read", "asset:write", "review:act", "review:read"],
  FINANCE: [
    "branding:read",
    "case:read",
    "maintenance:read",
    "compliance:read",
    "trends:read",
    "scenario:read",
    "shortterm:read",
    "expense:write",
    "asset:read",
    "reports:read",
    "reports:export",
    "leases:lists",
  ],
  ADMIN: [
    "branding:read",
    "users:manage",
    "settings:manage",
    "case:threshold",
    "maintenance:setup",
    "compliance:setup",
    "settings:read",
    "settings:rules",
    "settings:aiRead",
  ],
};

describe("role permissions", () => {
  for (const [role, allowed] of Object.entries(EXPECTED) as [Role, Permission[]][]) {
    it(`${role} has exactly its permissions`, () => {
      const actual = (Object.keys(PERMISSIONS) as Permission[]).filter((p) => can(role, p));
      expect(actual.sort()).toEqual([...allowed].sort());
    });
  }

  it("finance is read only: no write, assign or review action", () => {
    expect(can("FINANCE", "asset:write")).toBe(false);
    expect(can("FINANCE", "asset:assign")).toBe(false);
    expect(can("FINANCE", "review:act")).toBe(false);
  });
});
