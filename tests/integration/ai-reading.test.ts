import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { markName, type MarkValue } from "@/lib/ai-reading/marks";
import { accuracyReport } from "@/lib/ai-reading/report";
import { readSubmission, suggestionsOf } from "@/lib/ai-reading/service";
import { approveAsset, changesSinceApproval, returnAsset } from "@/lib/review/service";
import { InputError } from "@/lib/authz/types";
import type { DocumentReader, FieldReadings, ReaderInput } from "@/lib/ai-reading/types";
import type { UserContext } from "@/lib/authz/types";
import { rootDb } from "@/lib/db/client";
import { getScopedDb } from "@/lib/db/scoped";
import { submitEntry } from "@/lib/intake/service";
import { HEIC_HEAD, PDF, PNG } from "../support/files";

/**
 * Phase 6, step 3: AI reading after intake, with a stand-in reader (no call
 * leaves the machine). Reading runs only with the owner's consent; deeds and
 * leases are read, photos are not; a low-confidence field is read again by
 * the fallback model; every call is logged; the tenant's name stays out of
 * the audit log. Uses its own owner and warehouse in organization A.
 */

const storageDir = mkdtempSync(path.join(tmpdir(), "ai-reading-test-"));
process.env.STORAGE_DIR = storageDir;
process.env.AI_READING_MODEL = "main-model";
process.env.AI_READING_FALLBACK_MODEL = "fallback-model";

const TENANT = "مستأجر تجريبي";

/** Answers from a script per model; records every call. */
class StandIn implements DocumentReader {
  calls: { kind: string; model: string; mediaType: string }[] = [];
  constructor(
    private answers: Record<string, (kind: string) => FieldReadings | Error | null> = {},
  ) {}
  async read({ kind, model, mediaType }: ReaderInput) {
    this.calls.push({ kind, model, mediaType });
    const answer = this.answers[model]?.(kind) ?? null;
    if (answer instanceof Error) throw answer;
    return { fields: answer, inputTokens: 1000, outputTokens: 50 };
  }
}

const high = (kind: string): FieldReadings =>
  kind === "DEED"
    ? {
        deedNumber: { value: "410112345678", confidence: 0.95 },
        district: { value: "السلي", confidence: 0.9 },
        areaSqm: { value: "2500.5", confidence: 0.92 },
      }
    : {
        tenantName: { value: TENANT, confidence: 0.9 },
        startDate: { value: "2026-01-01", confidence: 0.9 },
        endDate: { value: "2026-12-31", confidence: 0.9 },
        annualRent: { value: "60000", confidence: 0.9 },
        paymentFrequency: { value: "QUARTERLY", confidence: 0.85 },
        ejarContractNumber: { value: null, confidence: 0 },
      };

let agent: UserContext;
let ownerId: string;
let assetId: string;
let n = 0;

async function contextFor(prefix: string, org: "a" | "b" = "a"): Promise<UserContext> {
  const u = await rootDb.user.findUniqueOrThrow({
    where: { email: `${prefix}.${org}@example.test` },
  });
  return {
    userId: u.id,
    organizationId: u.organizationId,
    role: u.role,
    ownerId: u.ownerId,
    agentId: u.agentId,
  };
}

async function submit(files: { kind: string; name: string; bytes: Buffer }[]) {
  const result = await submitEntry(
    getScopedDb(agent),
    agent,
    { clientRequestId: `ai-test-${Date.now()}-${++n}`, assetId, newAsset: null, values: {} },
    files,
  );
  return result.submissionId;
}

async function setConsent(on: boolean) {
  await rootDb.owner.update({
    where: { id: ownerId },
    data: { aiReadingConsent: on, aiConsentDate: on ? new Date("2026-12-10") : null },
  });
}

const callsFor = (submissionId: string) =>
  rootDb.aiReadingCall.findMany({
    where: { attachment: { submissionId } },
    orderBy: { calledAt: "asc" },
  });

beforeAll(async () => {
  agent = await contextFor("agent");
  const owner = await rootDb.owner.create({
    data: { organizationId: agent.organizationId, name: "مالك اختبار القراءة الآلية" },
  });
  ownerId = owner.id;
  const asset = await rootDb.asset.create({
    data: {
      organizationId: agent.organizationId,
      ownerId,
      code: "AIR-WHS-1",
      type: "WAREHOUSE",
      agentId: agent.agentId,
    },
  });
  assetId = asset.id;
  await rootDb.warehouseDetails.create({
    data: { assetId, organizationId: agent.organizationId },
  });
});

beforeEach(() => setConsent(true));

afterAll(async () => {
  await rootDb.aiFieldMark.deleteMany({ where: { submission: { assetId } } });
  await rootDb.aiReadingCall.deleteMany({ where: { assetId } });
  await rootDb.attachment.deleteMany({ where: { assetId } });
  await rootDb.submission.deleteMany({ where: { assetId } });
  await rootDb.warehouseDetails.deleteMany({ where: { assetId } });
  await rootDb.asset.deleteMany({ where: { id: assetId } });
  await rootDb.owner.deleteMany({ where: { id: ownerId } });
  await rootDb.$disconnect();
  rmSync(storageDir, { recursive: true, force: true });
});

describe("AI reading after intake", () => {
  it("does nothing without the owner's consent", async () => {
    await setConsent(false);
    const id = await submit([{ kind: "DEED", name: "deed.pdf", bytes: PDF }]);
    const reader = new StandIn({ "main-model": high });
    expect(await readSubmission(getScopedDb(agent), id, reader)).toEqual({
      status: "skipped",
      reason: "noConsent",
    });
    expect(reader.calls).toHaveLength(0);
    expect(await callsFor(id)).toHaveLength(0);
  });

  it("does nothing without an API key", async () => {
    const id = await submit([{ kind: "DEED", name: "deed.pdf", bytes: PDF }]);
    expect(await readSubmission(getScopedDb(agent), id, null)).toEqual({
      status: "skipped",
      reason: "noReader",
    });
  });

  it("does nothing when the organization has not set its threshold", async () => {
    const id = await submit([{ kind: "DEED", name: "deed.pdf", bytes: PDF }]);
    const setting = await rootDb.setting.findFirstOrThrow({
      where: { organizationId: agent.organizationId, key: "AI_LOW_CONFIDENCE_THRESHOLD" },
    });
    await rootDb.setting.delete({ where: { id: setting.id } });
    try {
      const reader = new StandIn({ "main-model": high });
      expect(await readSubmission(getScopedDb(agent), id, reader)).toEqual({
        status: "skipped",
        reason: "noThreshold",
      });
      expect(reader.calls).toHaveLength(0);
    } finally {
      await rootDb.setting.create({ data: setting });
    }
  });

  it("reads deeds and leases, not photos or HEIC files, and logs each call", async () => {
    const id = await submit([
      { kind: "DEED", name: "deed.pdf", bytes: PDF },
      { kind: "PHOTO", name: "front.png", bytes: PNG },
      { kind: "LEASE", name: "lease.png", bytes: PNG },
      { kind: "DEED", name: "deed.heic", bytes: HEIC_HEAD },
    ]);
    const reader = new StandIn({ "main-model": high });
    expect(await readSubmission(getScopedDb(agent), id, reader)).toEqual({
      status: "read",
      files: 2,
    });
    expect(reader.calls).toEqual([
      { kind: "DEED", model: "main-model", mediaType: "application/pdf" },
      { kind: "LEASE", model: "main-model", mediaType: "image/png" },
    ]);

    const calls = await callsFor(id);
    expect(calls).toHaveLength(2);
    for (const c of calls) {
      expect(c).toMatchObject({
        assetId,
        model: "main-model",
        inputTokens: 1000,
        outputTokens: 50,
        succeeded: true,
      });
    }

    const stored = suggestionsOf(
      (await rootDb.submission.findUniqueOrThrow({ where: { id } })).suggestedValues,
    );
    expect(stored?.threshold).toBe(0.8);
    expect(stored?.readings.map((r) => r.kind)).toEqual(["DEED", "LEASE"]);
    expect(stored?.readings[0].fields.deedNumber).toEqual({
      value: "410112345678",
      confidence: 0.95,
    });
    expect(stored?.readings[1].lowConfidence).toEqual([]);
  });

  it("reads a low-confidence file again with the fallback model", async () => {
    const id = await submit([{ kind: "DEED", name: "deed.pdf", bytes: PDF }]);
    const reader = new StandIn({
      "main-model": () => ({
        deedNumber: { value: "41011234567", confidence: 0.4 },
        district: { value: "السلي", confidence: 0.6 },
        areaSqm: { value: "2500", confidence: 0.9 },
      }),
      "fallback-model": () => ({
        deedNumber: { value: "410112345678", confidence: 0.93 },
        district: { value: "السلى", confidence: 0.5 },
        areaSqm: { value: "9999", confidence: 0.99 },
      }),
    });
    await readSubmission(getScopedDb(agent), id, reader);
    expect(reader.calls.map((c) => c.model)).toEqual(["main-model", "fallback-model"]);

    const reading = suggestionsOf(
      (await rootDb.submission.findUniqueOrThrow({ where: { id } })).suggestedValues,
    )!.readings[0];
    expect(reading.models).toEqual(["main-model", "fallback-model"]);
    // Replaced: the fallback was more confident.
    expect(reading.fields.deedNumber).toEqual({ value: "410112345678", confidence: 0.93 });
    // Kept: the fallback was less confident.
    expect(reading.fields.district).toEqual({ value: "السلي", confidence: 0.6 });
    // Kept: it was not low, so the fallback's value is not used.
    expect(reading.fields.areaSqm.value).toBe("2500");
    expect(reading.lowConfidence).toEqual(["district"]);
  });

  it("logs a failed call and uses the fallback model", async () => {
    const id = await submit([{ kind: "DEED", name: "deed.pdf", bytes: PDF }]);
    const reader = new StandIn({
      "main-model": () => new Error("network down"),
      "fallback-model": high,
    });
    expect(await readSubmission(getScopedDb(agent), id, reader)).toEqual({
      status: "read",
      files: 1,
    });
    const calls = await callsFor(id);
    expect(calls.map((c) => [c.model, c.succeeded])).toEqual([
      ["main-model", false],
      ["fallback-model", true],
    ]);
  });

  it("keeps the tenant's name out of the audit log", async () => {
    const id = await submit([{ kind: "LEASE", name: "lease.pdf", bytes: PDF }]);
    await readSubmission(getScopedDb(agent), id, new StandIn({ "main-model": high }));
    const entries = await rootDb.auditLog.findMany({
      where: { entity: "Submission", entityId: id },
    });
    expect(entries.length).toBeGreaterThan(0);
    expect(JSON.stringify(entries)).not.toContain(TENANT);
  });

  it("cannot read another organization's submission", async () => {
    const id = await submit([{ kind: "DEED", name: "deed.pdf", bytes: PDF }]);
    const outsider = await contextFor("agent", "b");
    const reader = new StandIn({ "main-model": high });
    const outcome = await readSubmission(getScopedDb(outsider), id, reader);
    expect(outcome.status).toBe("skipped");
    expect(reader.calls).toHaveLength(0);
  });
});

describe("the reviewer's marks on AI-read values", () => {
  let reviewer: UserContext;
  let manager: UserContext;
  let deedFile: string;
  let leaseFile: string;

  beforeAll(async () => {
    reviewer = await contextFor("reviewer");
    manager = await contextFor("manager");
    await rootDb.asset.update({ where: { id: assetId }, data: { reviewerId: reviewer.userId } });
    // Earlier tests left entries waiting; close them so only this one is marked.
    await rootDb.submission.updateMany({
      where: { assetId, status: "PENDING" },
      data: { status: "RETURNED" },
    });
  });

  async function freshEntry() {
    const id = await submit([
      { kind: "DEED", name: "deed.pdf", bytes: PDF },
      { kind: "LEASE", name: "lease.pdf", bytes: PDF },
    ]);
    await readSubmission(getScopedDb(agent), id, new StandIn({ "main-model": high }));
    const files = await rootDb.attachment.findMany({
      where: { submissionId: id },
      orderBy: { uploadedAt: "asc" },
    });
    deedFile = files.find((f) => f.kind === "DEED")!.id;
    leaseFile = files.find((f) => f.kind === "LEASE")!.id;
    return id;
  }

  /** Marks every value read: deed fields correct except `wrong`, lease fields all correct. */
  function allMarks(wrong: string[] = []) {
    const marks = new Map<string, MarkValue>();
    for (const f of ["deedNumber", "district", "areaSqm"])
      marks.set(markName(deedFile, f), wrong.includes(f) ? "wrong" : "correct");
    // ejarContractNumber was not read, so it needs no mark.
    for (const f of ["tenantName", "startDate", "endDate", "annualRent", "paymentFrequency"])
      marks.set(markName(leaseFile, f), "correct");
    return marks;
  }

  async function seen() {
    const asset = await rootDb.asset.findUniqueOrThrow({ where: { id: assetId } });
    return (await changesSinceApproval(getScopedDb(reviewer), asset)).lastChangeId;
  }

  it("refuses approval until every value read is marked", async () => {
    await freshEntry();
    const db = getScopedDb(reviewer);
    const partial = allMarks();
    partial.delete(markName(leaseFile, "tenantName"));
    let error: unknown = null;
    try {
      await approveAsset(db, reviewer, assetId, await seen(), partial);
    } catch (err) {
      error = err;
    }
    expect(error).toBeInstanceOf(InputError);
    expect((error as InputError).fields).toMatchObject({
      _form: "aiMarksMissing",
      [markName(leaseFile, "tenantName")]: "err.markNeeded",
    });
    const asset = await rootDb.asset.findUniqueOrThrow({ where: { id: assetId } });
    expect(asset.reviewStatus).toBe("PENDING");
    expect(await rootDb.aiFieldMark.count({ where: { attachmentId: deedFile } })).toBe(0);
  });

  it("returning needs no marks", async () => {
    await returnAsset(getScopedDb(reviewer), reviewer, assetId, "صورة الصك غير واضحة");
    expect(await rootDb.aiFieldMark.count({ where: { attachmentId: deedFile } })).toBe(0);
  });

  it("saves the marks with the approval and counts them in the report", async () => {
    const id = await freshEntry();
    await approveAsset(
      getScopedDb(reviewer),
      reviewer,
      assetId,
      await seen(),
      allMarks(["areaSqm"]),
    );
    const marks = await rootDb.aiFieldMark.findMany({ where: { submissionId: id } });
    expect(marks).toHaveLength(8);
    const area = marks.find((m) => m.field === "areaSqm")!;
    expect(area).toMatchObject({
      kind: "DEED",
      correct: false,
      lowConfidence: false,
      markedById: reviewer.userId,
    });
    expect(Number(area.confidence)).toBe(0.92);
    expect(JSON.stringify(marks)).not.toContain(TENANT);

    const report = await accuracyReport(getScopedDb(manager));
    const entry = report.entries.find((e) => e.submissionId === id)!;
    expect(entry.tally).toEqual({ marked: 8, correct: 7 });
    expect(report.byKind.DEED.marked).toBeGreaterThanOrEqual(3);

    // Another organization's manager sees none of these marks.
    const outsider = await accuracyReport(getScopedDb(await contextFor("manager", "b")));
    expect(outsider.entries.find((e) => e.submissionId === id)).toBeUndefined();
  });
});
