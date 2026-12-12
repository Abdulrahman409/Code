import { describe, expect, it } from "vitest";
import { generateTempPassword } from "@/lib/temp-password";

describe("temporary password", () => {
  it("is 14 characters, without look-alike characters, and different each time", () => {
    const a = generateTempPassword();
    const b = generateTempPassword();
    expect(a).toHaveLength(14);
    expect(a).not.toMatch(/[0O1lI]/);
    expect(a).not.toEqual(b);
  });
});
