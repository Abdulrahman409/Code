import { describe, expect, it } from "vitest";
import { InputError } from "@/lib/authz/types";
import { checkShares, parseShares, sharePercent } from "@/lib/shares/rules";

/** The InputError fields a call throws, or null when it does not throw. */
function fieldsOf(work: () => unknown): Record<string, string> | null {
  try {
    work();
    return null;
  } catch (err) {
    if (err instanceof InputError) return err.fields;
    throw err;
  }
}

describe("co-owner shares (decided 19 December 2026)", () => {
  it("an empty total means the lead owner holds the whole property", () => {
    expect(parseShares({ total: "", owner_0: "lead", parts_0: "5" }, "lead")).toBeNull();
    expect(parseShares({ total: "  " }, "lead")).toBeNull();
  });

  it("reads parts of a total, as on the deed, skipping empty rows", () => {
    expect(
      parseShares(
        {
          total: "8",
          owner_0: "lead",
          parts_0: "5",
          owner_1: "other",
          parts_1: " 3 ",
          owner_2: "",
          parts_2: "",
        },
        "lead",
      ),
    ).toEqual({
      total: 8,
      rows: [
        { ownerId: "lead", parts: 5 },
        { ownerId: "other", parts: 3 },
      ],
    });
  });

  it("refuses a total that is not a whole number of 2 or more", () => {
    for (const total of ["1", "0", "2.5", "-4", "abc", "99999999"]) {
      expect(
        fieldsOf(() => parseShares({ total, owner_0: "lead", parts_0: "1" }, "lead")),
        total,
      ).toMatchObject({ total: "shareTotal" });
    }
  });

  it("refuses parts below 1, a row with no owner and the same owner twice", () => {
    expect(
      fieldsOf(() =>
        parseShares(
          {
            total: "4",
            owner_0: "lead",
            parts_0: "0",
            owner_1: "",
            parts_1: "2",
            owner_2: "lead",
            parts_2: "2",
          },
          "lead",
        ),
      ),
    ).toEqual({ parts_0: "shareParts", owner_1: "required", owner_2: "duplicate" });
  });

  it("parts must add up exactly to the total", () => {
    const sum = (parts: string) =>
      fieldsOf(() =>
        parseShares(
          { total: "8", owner_0: "lead", parts_0: "5", owner_1: "b", parts_1: parts },
          "lead",
        ),
      );
    expect(sum("2")).toEqual({ _form: "sharesSumMismatch" });
    expect(sum("4")).toEqual({ _form: "sharesSumMismatch" });
    expect(sum("3")).toBeNull();
  });

  it("the lead owner must hold a share, and there must be two holders", () => {
    expect(
      fieldsOf(() =>
        checkShares(
          {
            total: 2,
            rows: [
              { ownerId: "a", parts: 1 },
              { ownerId: "b", parts: 1 },
            ],
          },
          "lead",
        ),
      ),
    ).toEqual({ _form: "sharesLeadMissing" });
    expect(
      fieldsOf(() => checkShares({ total: 2, rows: [{ ownerId: "lead", parts: 2 }] }, "lead")),
    ).toEqual({ _form: "sharesNeedTwo" });
  });

  it("shows the share as a percentage", () => {
    expect(sharePercent(3, 8)).toBe(37.5);
    expect(sharePercent(1, 3)).toBeCloseTo(33.333, 3);
  });
});
