import { describe, expect, it } from "vitest";
import {
  isLate,
  isOpen,
  isOverPrice,
  mayMove,
  needsApproval,
  visitDue,
} from "@/lib/maintenance/rules";

describe("maintenance steps", () => {
  it("follows the short list in order", () => {
    expect(mayMove("RECEIVED", "ACCEPTED")).toBe(true);
    expect(mayMove("ACCEPTED", "SENT")).toBe(true);
    expect(mayMove("ACCEPTED", "WAITING_APPROVAL")).toBe(true);
    expect(mayMove("WAITING_APPROVAL", "SENT")).toBe(true);
    expect(mayMove("SENT", "VISITED")).toBe(true);
    expect(mayMove("VISITED", "DONE")).toBe(true);
  });

  it("does not skip steps", () => {
    expect(mayMove("RECEIVED", "SENT")).toBe(false);
    expect(mayMove("ACCEPTED", "VISITED")).toBe(false);
    expect(mayMove("SENT", "DONE")).toBe(false);
    expect(mayMove("WAITING_APPROVAL", "VISITED")).toBe(false);
  });

  it("cancels from any open step, never after done", () => {
    for (const s of ["RECEIVED", "ACCEPTED", "WAITING_APPROVAL", "SENT", "VISITED"] as const) {
      expect(mayMove(s, "CANCELLED")).toBe(true);
      expect(isOpen(s)).toBe(true);
    }
    expect(mayMove("DONE", "CANCELLED")).toBe(false);
    expect(mayMove("CANCELLED", "ACCEPTED")).toBe(false);
    expect(isOpen("DONE")).toBe(false);
    expect(isOpen("CANCELLED")).toBe(false);
  });
});

describe("approval above the limit", () => {
  it("waits only when the estimate is above the limit", () => {
    expect(needsApproval("5000.01", "5000.00")).toBe(true);
    expect(needsApproval("5000", "5000.00")).toBe(false);
    expect(needsApproval("1200.50", "5000.00")).toBe(false);
  });

  it("waits for every order while no limit is set", () => {
    expect(needsApproval("1", null)).toBe(true);
  });

  it("a limit of zero sends every order with a cost for approval", () => {
    expect(needsApproval("0.01", "0.00")).toBe(true);
  });
});

describe("late visits", () => {
  const sentAt = new Date("2026-12-01T08:00:00Z");

  it("is on time at exactly the promised hours", () => {
    const visitedAt = new Date("2026-12-02T08:00:00Z");
    expect(isLate({ sentAt, visitedAt, responseHours: 24 }, new Date())).toBe(false);
  });

  it("is late one minute after", () => {
    const visitedAt = new Date("2026-12-02T08:01:00Z");
    expect(isLate({ sentAt, visitedAt, responseHours: 24 }, new Date())).toBe(true);
  });

  it("counts an unvisited order as late once the time has passed", () => {
    const before = new Date("2026-12-01T20:00:00Z");
    const after = new Date("2026-12-03T00:00:00Z");
    expect(isLate({ sentAt, visitedAt: null, responseHours: 24 }, before)).toBe(false);
    expect(isLate({ sentAt, visitedAt: null, responseHours: 24 }, after)).toBe(true);
  });

  it("has no answer without a send time or agreed hours", () => {
    expect(isLate({ sentAt: null, visitedAt: null, responseHours: 24 }, new Date())).toBeNull();
    expect(isLate({ sentAt, visitedAt: null, responseHours: null }, new Date())).toBeNull();
  });

  it("gives the due time", () => {
    expect(visitDue(sentAt, 48).toISOString()).toBe("2026-12-03T08:00:00.000Z");
  });
});

describe("over the agreed price", () => {
  it("compares the final cost with the agreed price", () => {
    expect(isOverPrice("350.00", "300.00")).toBe(true);
    expect(isOverPrice("300", "300.00")).toBe(false);
    expect(isOverPrice("299.99", "300.00")).toBe(false);
  });

  it("has no answer without both amounts", () => {
    expect(isOverPrice(null, "300.00")).toBeNull();
    expect(isOverPrice("350.00", null)).toBeNull();
  });
});
