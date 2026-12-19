import { describe, expect, it } from "vitest";
import { allAgents } from "@/lib/dashboard/scorecards";
import { cssString, footerCss, reportReference, riyadhStamp } from "@/lib/export/letterhead";

describe("printed report letterhead (design gap D20)", () => {
  const at = new Date("2026-12-19T11:05:00Z"); // 14:05 in Riyadh

  it("stamps Riyadh time and builds the reference from it", () => {
    expect(riyadhStamp(at)).toBe("2026-12-19 14:05");
    expect(reportReference("leases", at)).toBe("RPT-LEASES-20261219-1405");
    expect(reportReference("net-income", at)).toBe("RPT-NET-20261219-1405");
    // After 21:00 UTC it is already the next day in Riyadh.
    expect(reportReference("dashboard", new Date("2026-12-31T21:30:00Z"))).toBe(
      "RPT-DASH-20270101-0030",
    );
  });

  it("keeps a name inside its CSS string, whatever it holds", () => {
    expect(cssString("Sara")).toBe('"Sara"');
    expect(cssString('a"b\\c')).toBe('"a\\"b\\\\c"');
    expect(cssString("one\ntwo")).toBe('"one two"');
    expect(cssString("</style><script>")).not.toContain("<");
  });

  it("puts the issuer on the start side and numbers the pages", () => {
    const opts = { issued: "Issued by: X", pageWord: "Page", ofWord: "of", fontFamily: "serif" };
    const rtl = footerCss({ ...opts, rtl: true });
    expect(rtl).toContain('@bottom-right { content: "Issued by: X"');
    expect(rtl).toContain('"Page " counter(page) " of " counter(pages)');
    expect(rtl).toContain("@bottom-left { content: url(");
    expect(rtl).toContain("margin: 16mm");
    const ltr = footerCss({ ...opts, rtl: false });
    expect(ltr).toContain('@bottom-left { content: "Issued by: X"');
  });

  it("weights the agents' figures by portfolio size", () => {
    const card = (
      due: number,
      got: number,
      units: number,
      vacant: number,
      assets: number,
      complete: number,
    ) => ({
      collection: {
        dueHalalas: due,
        collectedHalalas: got,
        unpaidHalalas: due - got,
        ratePercent: null,
      },
      units,
      vacantUnits: vacant,
      assetCount: assets,
      completeAssets: complete,
    });
    const all = allAgents([card(9000, 9000, 9, 0, 3, 3), card(1000, 0, 1, 1, 1, 0)]);
    expect(all.collectionPercent).toBe(90);
    expect(all.vacancyPercent).toBe(10);
    expect(all.completenessPercent).toBe(75);
    expect(allAgents([])).toEqual({
      collectionPercent: null,
      vacancyPercent: null,
      completenessPercent: null,
    });
  });
});
