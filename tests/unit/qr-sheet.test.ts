import QRCode from "qrcode";
import { describe, expect, it } from "vitest";
import { maintenancePhoneSchema } from "@/lib/branding";
import { qrSvg, sheetSize } from "@/lib/maintenance/qr";

const URL_ = "https://example.test/m/abcdefghijklmnopqrstuvwxyz012345";

describe("unit QR sheet (design gap D19)", () => {
  it("prints on A5 unless the address asks for A4", () => {
    expect(sheetSize(undefined)).toBe("a5");
    expect(sheetSize("a4")).toBe("a4");
    expect(sheetSize("letter")).toBe("a5");
    expect(sheetSize(["a4", "a5"])).toBe("a5");
  });

  it("draws the code at error correction H, with no margin on the sheet", async () => {
    const expected = await QRCode.toString(URL_, {
      type: "svg",
      margin: 0,
      errorCorrectionLevel: "H",
    });
    expect(await qrSvg(URL_, 0)).toBe(expected);
  });

  it("takes a phone number, or nothing to leave the line off", () => {
    expect(maintenancePhoneSchema.parse({ phone: " 920000000 " }).phone).toBe("920000000");
    expect(maintenancePhoneSchema.parse({ phone: "+966 50 000 0000" }).phone).toBe(
      "+966 50 000 0000",
    );
    expect(maintenancePhoneSchema.parse({ phone: "" }).phone).toBeNull();
    expect(maintenancePhoneSchema.safeParse({ phone: "call us" }).success).toBe(false);
  });
});
