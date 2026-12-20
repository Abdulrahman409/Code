import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { AccessDeniedError, InputError, type UserContext } from "@/lib/authz/types";
import { rootDb } from "@/lib/db/client";
import { getScopedDb } from "@/lib/db/scoped";
import { submitEntry, type IntakeEntry } from "@/lib/intake/service";
import { approveAsset, changesSinceApproval, returnAsset } from "@/lib/review/service";
import { FAKE_IMAGE, PDF, PNG } from "../support/files";

/**
 * Phase 6, step 1: entries from the field. Each entry writes into the asset,
 * attaches its files and sends the asset to the review queue; a retry of the
 * same entry changes nothing. Uses its own warehouse in organization A.
 */

const storageDir = mkdtempSync(path.join(tmpdir(), "intake-test-"));
process.env.STORAGE_DIR = storageDir;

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

let agent: UserContext;
let reviewer: UserContext;
let ownerId: string;
let assetId: string;
const created: string[] = [];
let n = 0;
const requestId = () => `test-request-${Date.now()}-${++n}`;

function entry(over: Partial<IntakeEntry>): IntakeEntry {
  return { clientRequestId: requestId(), assetId, newAsset: null, values: {}, ...over };
}

async function fields(work: Promise<unknown>) {
  try {
    await work;
  } catch (err) {
    if (err instanceof InputError) return err.fields;
    throw err;
  }
  throw new Error("expected an InputError");
}

beforeAll(async () => {
  agent = await contextFor("agent");
  reviewer = await contextFor("reviewer");
  const owner = await rootDb.owner.findFirstOrThrow({
    where: { organizationId: agent.organizationId },
  });
  ownerId = owner.id;
  const asset = await rootDb.asset.create({
    data: {
      organizationId: agent.organizationId,
      ownerId,
      code: "INT-WHS-1",
      type: "WAREHOUSE",
      district: "السلي",
      agentId: agent.agentId,
      reviewerId: reviewer.userId,
      reviewStatus: "APPROVED",
      approvedAt: new Date(),
    },
  });
  assetId = asset.id;
  created.push(assetId);
  await rootDb.warehouseDetails.create({
    data: { assetId, organizationId: agent.organizationId, services: "كهرباء" },
  });
});

afterAll(async () => {
  const ids = (
    await rootDb.asset.findMany({
      where: { OR: [{ id: { in: created } }, { code: { startsWith: "INT-" } }] },
      select: { id: true },
    })
  ).map((a) => a.id);
  await rootDb.attachment.deleteMany({ where: { assetId: { in: ids } } });
  await rootDb.submission.deleteMany({ where: { assetId: { in: ids } } });
  await rootDb.landDetails.deleteMany({ where: { assetId: { in: ids } } });
  await rootDb.warehouseDetails.deleteMany({ where: { assetId: { in: ids } } });
  await rootDb.asset.deleteMany({ where: { id: { in: ids } } });
  await rootDb.$disconnect();
  rmSync(storageDir, { recursive: true, force: true });
});

describe("an entry for an assigned asset", () => {
  let first: IntakeEntry;

  it("photos alone on an approved asset are attached and leave it approved", async () => {
    const result = await submitEntry(getScopedDb(agent), agent, entry({}), [
      { kind: "PHOTO", name: "gate.png", bytes: PNG },
    ]);
    // The phone is told nothing went to review, the first time and on a retry.
    expect(result).toMatchObject({ assetId, repeated: false, review: false });
    const asset = await rootDb.asset.findUniqueOrThrow({ where: { id: assetId } });
    // A file changes nothing in the review: the asset stays in the totals.
    expect(asset).toMatchObject({ reviewStatus: "APPROVED", submittedById: null });
    const files = await rootDb.attachment.findMany({
      where: { submissionId: result.submissionId },
    });
    expect(files.map((f) => [f.kind, f.assetId])).toEqual([["PHOTO", assetId]]);
    // The same value as on record is not a change either.
    await submitEntry(getScopedDb(agent), agent, entry({ values: { district: "السلي" } }), []);
    expect((await rootDb.asset.findUniqueOrThrow({ where: { id: assetId } })).reviewStatus).toBe(
      "APPROVED",
    );
  });

  it("writes the filled-in fields, keeps the blank ones, attaches the files and joins the queue", async () => {
    first = entry({ values: { deedNumber: "DEED-INT-1", district: "", numberOfUnits: "4" } });
    const result = await submitEntry(getScopedDb(agent), agent, first, [
      { kind: "DEED", name: "صك.pdf", bytes: PDF },
      { kind: "PHOTO", name: "front.png", bytes: PNG },
    ]);
    expect(result).toMatchObject({ assetId, repeated: false, review: true });

    const asset = await rootDb.asset.findUniqueOrThrow({ where: { id: assetId } });
    expect(asset).toMatchObject({
      deedNumber: "DEED-INT-1",
      district: "السلي",
      reviewStatus: "PENDING",
      submittedById: agent.userId,
    });
    const details = await rootDb.warehouseDetails.findUniqueOrThrow({ where: { assetId } });
    expect(details).toMatchObject({ numberOfUnits: 4, services: "كهرباء" });

    const submission = await rootDb.submission.findUniqueOrThrow({
      where: { id: result.submissionId },
    });
    expect(submission).toMatchObject({
      assetId,
      source: "WEB_FORM",
      status: "PENDING",
      submittedById: agent.userId,
      reviewerId: reviewer.userId,
      enteredValues: { deedNumber: "DEED-INT-1", numberOfUnits: "4" },
    });
    const files = await rootDb.attachment.findMany({
      where: { submissionId: result.submissionId },
      orderBy: { kind: "asc" },
    });
    expect(files.map((f) => [f.kind, f.assetId, f.mimeType])).toEqual([
      ["DEED", assetId, "application/pdf"],
      ["PHOTO", assetId, "image/png"],
    ]);

    // The reviewer sees the entry as changes since the last approval.
    const { changes } = await changesSinceApproval(getScopedDb(reviewer), asset);
    const changed = changes.flatMap((c) => c.fields.map((f) => f.field)).sort();
    expect(changed).toEqual(["deedNumber", "numberOfUnits"]);
  });

  it("sent again after a dropped connection, it returns the first result and changes nothing", async () => {
    const before = await rootDb.attachment.count({ where: { assetId } });
    const again = await submitEntry(getScopedDb(agent), agent, first, [
      { kind: "PHOTO", name: "front.png", bytes: PNG },
    ]);
    expect(again).toMatchObject({ assetId, repeated: true, review: true });
    expect(
      await rootDb.submission.count({ where: { clientRequestId: first.clientRequestId } }),
    ).toBe(1);
    expect(await rootDb.attachment.count({ where: { assetId } })).toBe(before);
  });

  it("a wrong value or a file that is not a document or photo is refused, and nothing is kept", async () => {
    const bad = entry({ values: { numberOfUnits: "many" } });
    expect(await fields(submitEntry(getScopedDb(agent), agent, bad, []))).toEqual({
      numberOfUnits: "number",
    });
    const fake = entry({ values: { deedNumber: "X" } });
    expect(
      await fields(
        submitEntry(getScopedDb(agent), agent, fake, [
          { kind: "PHOTO", name: "photo.jpg", bytes: FAKE_IMAGE },
        ]),
      ),
    ).toEqual({ files: "fileType" });
    expect(
      await rootDb.submission.count({
        where: { clientRequestId: { in: [bad.clientRequestId, fake.clientRequestId] } },
      }),
    ).toBe(0);
    const asset = await rootDb.asset.findUniqueOrThrow({ where: { id: assetId } });
    expect(asset.deedNumber).toBe("DEED-INT-1");
  });

  it("the entry follows the asset's review: returned with the reason, then approved", async () => {
    const db = getScopedDb(reviewer);
    await returnAsset(db, reviewer, assetId, "الصورة غير واضحة");
    const returned = await rootDb.submission.findFirstOrThrow({
      where: { clientRequestId: first.clientRequestId },
    });
    expect(returned).toMatchObject({ status: "RETURNED", returnReason: "الصورة غير واضحة" });

    const second = await submitEntry(
      getScopedDb(agent),
      agent,
      entry({ values: { services: "كهرباء وماء" } }),
      [{ kind: "PHOTO", name: "clear.png", bytes: PNG }],
    );
    const asset = await rootDb.asset.findUniqueOrThrow({ where: { id: assetId } });
    expect(asset.reviewStatus).toBe("PENDING");
    const { lastChangeId } = await changesSinceApproval(db, asset);
    await approveAsset(db, reviewer, assetId, lastChangeId);
    const approved = await rootDb.submission.findUniqueOrThrow({
      where: { id: second.submissionId },
    });
    expect(approved).toMatchObject({ status: "APPROVED", reviewerId: reviewer.userId });
    // The returned entry keeps its own outcome.
    expect((await rootDb.submission.findUniqueOrThrow({ where: { id: returned.id } })).status).toBe(
      "RETURNED",
    );
  });
});

describe("a new asset from the field", () => {
  it("is created for the agent who found it and joins the queue", async () => {
    const result = await submitEntry(
      getScopedDb(agent),
      agent,
      entry({
        assetId: null,
        newAsset: { ownerId, type: "LAND" },
        values: {
          code: "INT-LND-1",
          city: "riyadh",
          district: "الرمال",
          insideUrbanBoundary: "yes",
        },
      }),
      [{ kind: "PHOTO", name: "plot.png", bytes: PNG }],
    );
    created.push(result.assetId);
    const asset = await rootDb.asset.findUniqueOrThrow({ where: { id: result.assetId } });
    expect(asset).toMatchObject({
      code: "INT-LND-1",
      type: "LAND",
      ownerId,
      agentId: agent.agentId,
      reviewStatus: "PENDING",
    });
    const land = await rootDb.landDetails.findUniqueOrThrow({ where: { assetId: asset.id } });
    expect(land.insideUrbanBoundary).toBe(true);
  });

  it("a code already in use is refused, and the entry is not kept", async () => {
    const dup = entry({
      assetId: null,
      newAsset: { ownerId, type: "LAND" },
      values: { code: "INT-LND-1", city: "riyadh" },
    });
    expect(await fields(submitEntry(getScopedDb(agent), agent, dup, []))).toEqual({
      code: "duplicate",
    });
    expect(await rootDb.submission.count({ where: { clientRequestId: dup.clientRequestId } })).toBe(
      0,
    );
  });

  it("a new asset needs a code", async () => {
    const noCode = entry({
      assetId: null,
      newAsset: { ownerId, type: "LAND" },
      values: { city: "riyadh" },
    });
    expect(await fields(submitEntry(getScopedDb(agent), agent, noCode, []))).toEqual({
      code: "required",
    });
  });
});

describe("scope", () => {
  it("another organization cannot send entries for this asset or under this owner", async () => {
    const other = await contextFor("agent", "b");
    const db = getScopedDb(other);
    await expect(submitEntry(db, other, entry({}), [])).rejects.toBeInstanceOf(AccessDeniedError);
    await expect(
      submitEntry(
        db,
        other,
        entry({
          assetId: null,
          newAsset: { ownerId, type: "LAND" },
          values: { code: "INT-X", city: "riyadh" },
        }),
        [],
      ),
    ).rejects.toBeInstanceOf(AccessDeniedError);
    expect(await rootDb.submission.count({ where: { submittedById: other.userId } })).toBe(0);
  });
});
