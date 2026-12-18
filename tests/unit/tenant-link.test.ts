import { describe, expect, it } from "vitest";
import {
  IP_LIMIT_PER_HOUR,
  newToken,
  overIpLimit,
  PHONE_PATTERN,
  TOKEN_PATTERN,
} from "@/lib/maintenance/tenant-rules";

describe("tenant link token", () => {
  it("is 32 URL-safe characters and differs each time", () => {
    const a = newToken();
    const b = newToken();
    expect(a).toMatch(TOKEN_PATTERN);
    expect(b).toMatch(TOKEN_PATTERN);
    expect(a).not.toBe(b);
  });

  it("refuses anything that is not a token's shape", () => {
    for (const bad of ["", "short", "a".repeat(31), "a".repeat(33), `${"a".repeat(31)}/`]) {
      expect(TOKEN_PATTERN.test(bad)).toBe(false);
    }
  });
});

describe("tenant phone", () => {
  it("accepts Saudi mobile and landline forms", () => {
    for (const ok of ["0551234567", "+966551234567", "055 123 4567", "011-123-4567"]) {
      expect(PHONE_PATTERN.test(ok)).toBe(true);
    }
  });

  it("refuses letters, too few digits and stray signs", () => {
    for (const bad of ["abc", "12345", "05512345a7", "+", "055 123 4567 -", "0".repeat(25)]) {
      expect(PHONE_PATTERN.test(bad)).toBe(false);
    }
  });
});

describe("reports from one address", () => {
  it("allows the hourly limit, refuses the next, and frees up after an hour", () => {
    const ip = `test-${Math.random()}`;
    const start = 1_000_000_000;
    for (let i = 0; i < IP_LIMIT_PER_HOUR; i += 1) {
      expect(overIpLimit(ip, start + i)).toBe(false);
    }
    expect(overIpLimit(ip, start + 10)).toBe(true);
    expect(overIpLimit(ip, start + 60 * 60 * 1000 + 100)).toBe(false);
  });
});
