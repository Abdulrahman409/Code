import { describe, expect, it } from "vitest";
import {
  citiesWithAllFees,
  readiness,
  readyForData,
  type ReadinessInput,
} from "@/lib/setup/readiness";

const empty: ReadinessInput = {
  activeUsersByRole: { ADMIN: 1 },
  demoAccounts: 0,
  citiesWithFees: [],
  activeRules: 0,
  hasLogo: false,
  caseDays: false,
  approvalLimit: false,
  activeJobTypes: 0,
  tilesMapped: 0,
  tilesTotal: 6,
  activeDocumentTypes: 0,
  declineThresholds: true,
  scenarioSettings: true,
  aiThreshold: false,
};

const fullCity = (city: string) => [
  ...[1, 2, 3, 4, 5].map((c) => ({ city, key: "WHITE_LAND_RATE", priorityCategory: c })),
  { city, key: "WHITE_LAND_THRESHOLD_SQM", priorityCategory: null },
  { city, key: "VACANT_FEE_RATE", priorityCategory: null },
  { city, key: "LEGAL_VACANCY_MONTHS", priorityCategory: null },
];

describe("setup readiness", () => {
  it("a new company from the clean start is not ready, and says what is missing", () => {
    const items = readiness(empty);
    expect(readyForData(items)).toBe(false);
    const missing = items.filter((i) => i.required && !i.done).map((i) => i.key);
    expect(missing).toEqual(["manager", "reviewer", "fees", "rules"]);
    // The starting decline thresholds and scenario settings come with the company.
    expect(items.find((i) => i.key === "declineThresholds")?.done).toBe(true);
  });

  it("is ready once the required items are set, whatever the recommended ones", () => {
    const items = readiness({
      ...empty,
      activeUsersByRole: { ADMIN: 1, PORTFOLIO_MANAGER: 1, REVIEWER: 2 },
      citiesWithFees: ["riyadh"],
      activeRules: 6,
    });
    expect(readyForData(items)).toBe(true);
    expect(items.find((i) => i.key === "reviewer")?.detail).toEqual({ count: 2 });
    expect(items.find((i) => i.key === "agent")?.done).toBe(false);
  });

  it("demo accounts in the company block real data", () => {
    const items = readiness({
      ...empty,
      activeUsersByRole: { PORTFOLIO_MANAGER: 1, REVIEWER: 1 },
      citiesWithFees: ["riyadh"],
      activeRules: 6,
      demoAccounts: 3,
    });
    expect(readyForData(items)).toBe(false);
    expect(items.find((i) => i.key === "demoAccounts")).toMatchObject({
      required: true,
      done: false,
      detail: { count: 3 },
    });
  });

  it("counts the tenant tiles as set only when every tile has a job type", () => {
    const tiles = (mapped: number) =>
      readiness({ ...empty, tilesMapped: mapped }).find((i) => i.key === "tenantTiles")?.done;
    expect(tiles(5)).toBe(false);
    expect(tiles(6)).toBe(true);
  });
});

describe("cities with every fee value", () => {
  it("needs all five categories, the threshold, the vacant rate and the months", () => {
    const jeddah = fullCity("jeddah").filter((r) => r.key !== "VACANT_FEE_RATE");
    const dammam = fullCity("dammam").filter((r) => r.priorityCategory !== 5);
    expect(citiesWithAllFees([...fullCity("riyadh"), ...jeddah, ...dammam])).toEqual(["riyadh"]);
  });
});
