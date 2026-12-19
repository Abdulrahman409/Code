import { describe, expect, it } from "vitest";
import { assetScope, NOTHING, rowScope } from "@/lib/authz/scope";
import type { UserContext } from "@/lib/authz/types";

const base: UserContext = {
  userId: "u1",
  organizationId: "org1",
  role: "PORTFOLIO_MANAGER",
  ownerId: null,
  agentId: null,
};

describe("asset scope by role", () => {
  it("portfolio manager and finance see every asset in the organization", () => {
    expect(assetScope(base)).toEqual({});
    expect(assetScope({ ...base, role: "FINANCE" })).toEqual({});
  });
  it("owner sees only their owner's assets", () => {
    expect(assetScope({ ...base, role: "OWNER", ownerId: "o1" })).toEqual({
      OR: [{ ownerId: "o1" }, { shares: { some: { ownerId: "o1" } } }],
    });
  });
  it("agent sees only assets assigned to their agent record", () => {
    expect(assetScope({ ...base, role: "AGENT", agentId: "a1" })).toEqual({ agentId: "a1" });
  });
  it("reviewer sees only assets assigned to them", () => {
    expect(assetScope({ ...base, role: "REVIEWER" })).toEqual({ reviewerId: "u1" });
  });
  it("admin and misconfigured users see nothing", () => {
    expect(assetScope({ ...base, role: "ADMIN" })).toEqual(NOTHING);
    expect(assetScope({ ...base, role: "AGENT" })).toEqual(NOTHING);
    expect(assetScope({ ...base, role: "OWNER" })).toEqual(NOTHING);
  });
  it("payments are scoped through lease, unit and asset", () => {
    expect(rowScope("Payment", { ...base, role: "AGENT", agentId: "a1" })).toEqual({
      lease: { unit: { asset: { agentId: "a1" } } },
    });
  });
});
