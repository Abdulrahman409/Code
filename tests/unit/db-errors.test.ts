import { describe, expect, it } from "vitest";
import { withoutValues } from "@/lib/db/errors";

/** A database error must not carry the values of the form into the server log. */
describe("database errors as logged", () => {
  it("keeps the kind, code and table, and drops the message with the values", () => {
    const err = Object.assign(new Error('Invalid `create()`: tenantName: "اسم المستأجر"'), {
      name: "PrismaClientKnownRequestError",
      code: "P2002",
      meta: { modelName: "Lease", target: ["اسم المستأجر"] },
    });
    const safe = withoutValues(err) as Error;
    expect(safe.name).toBe("DatabaseError");
    expect(safe.message).toBe("PrismaClientKnownRequestError P2002 on Lease");
    expect(`${safe.message}\n${safe.stack}\n${JSON.stringify(safe)}`).not.toContain("المستأجر");
    expect(safe.stack).toContain("    at ");
  });

  it("passes every other error unchanged", () => {
    const redirect = Object.assign(new Error("NEXT_REDIRECT"), { digest: "NEXT_REDIRECT;/x" });
    expect(withoutValues(redirect)).toBe(redirect);
    expect(withoutValues("text")).toBe("text");
  });
});
