import { describe, expect, it } from "vitest";
import { automaticCase, mayOpenByHand } from "@/lib/cases/rules";

/**
 * Hand-checked examples for automatic arrears cases (after-pilot item 3).
 * Today is 2026-12-17; the threshold is 30 days. Amounts in halalas.
 *
 *   due 2026-11-01, unpaid: 46 days late -> a case, opened on 2026-12-01
 *   due 2026-11-20, unpaid: 27 days late -> no case yet (opens 2026-12-20)
 *   due 2026-11-17, unpaid: exactly 30 days late -> a case, opened today
 */
const TODAY = "2026-12-17";
const line = (dueDate: string, amountDue: number, amountCollected = 0) => ({
  dueDate,
  amountDue,
  amountCollected,
});
const fresh = { hasOpenCase: false, lastClosedOn: null };

describe("automatic arrears cases", () => {
  it("opens once the oldest unpaid instalment passes the threshold", () => {
    expect(automaticCase([line("2026-11-01", 100_000)], fresh, 30, TODAY)).toEqual({
      openedOn: "2026-12-01",
      oldestDueDate: "2026-11-01",
      daysLate: 46,
    });
    expect(automaticCase([line("2026-11-20", 100_000)], fresh, 30, TODAY)).toBeNull();
    expect(automaticCase([line("2026-11-17", 100_000)], fresh, 30, TODAY)?.openedOn).toBe(TODAY);
  });

  it("ignores paid instalments and uses the oldest unpaid one", () => {
    const lines = [
      line("2026-09-01", 100_000, 100_000),
      line("2026-10-01", 100_000, 40_000),
      line("2026-11-01", 100_000),
    ];
    expect(automaticCase(lines, fresh, 30, TODAY)?.oldestDueDate).toBe("2026-10-01");
  });

  it("opens nothing while the threshold is not set, or when a case is open", () => {
    const lines = [line("2026-01-01", 100_000)];
    expect(automaticCase(lines, fresh, null, TODAY)).toBeNull();
    expect(automaticCase(lines, { hasOpenCase: true, lastClosedOn: null }, 30, TODAY)).toBeNull();
  });

  it("after a case closes, only instalments due after the closing day count", () => {
    const closed = { hasOpenCase: false, lastClosedOn: "2026-10-15" };
    // Still unpaid from before the case closed: no new case.
    expect(automaticCase([line("2026-10-01", 100_000)], closed, 30, TODAY)).toBeNull();
    // A later instalment, 46 days late: a new case from 2026-12-01.
    const later = [line("2026-10-01", 100_000), line("2026-11-01", 100_000)];
    expect(automaticCase(later, closed, 30, TODAY)?.openedOn).toBe("2026-12-01");
  });

  it("allows opening by hand on any overdue lease without an open case", () => {
    expect(mayOpenByHand([line("2026-12-16", 100_000)], fresh, TODAY)).toBe(true);
    expect(mayOpenByHand([line("2026-12-17", 100_000)], fresh, TODAY)).toBe(false);
    expect(mayOpenByHand([line("2026-12-01", 100_000, 100_000)], fresh, TODAY)).toBe(false);
    expect(
      mayOpenByHand(
        [line("2026-12-01", 100_000)],
        { hasOpenCase: true, lastClosedOn: null },
        TODAY,
      ),
    ).toBe(false);
  });
});
