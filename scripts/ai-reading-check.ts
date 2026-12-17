/**
 * Measures AI reading on the 20 invented deeds and leases
 * (tests/fixtures/intake). Two steps, run on the Mac from the portfolio folder:
 *
 *   docker compose run --rm --no-deps migrate npx tsx scripts/ai-reading-check.ts send
 *   docker compose run --rm --no-deps migrate npx tsx scripts/ai-reading-check.ts report
 *
 * "send" signs in to the running app as a user (by default the demo agent,
 * agent.a@example.test with SEED_PASSWORD; or CHECK_EMAIL and CHECK_PASSWORD)
 * and sends 10 new test assets, each with one deed and one lease, through
 * the same route the phone form uses. The app then reads them with its own
 * API key; this script never holds the key. The owner must have AI reading
 * consent recorded on the Owners page.
 *
 * "report" compares the app's readings with the answer key and prints the
 * share of correct values: in total, by deed and lease, by field, and above
 * or below the low-confidence threshold, plus calls and tokens used.
 * All the data is invented, so values are printed in full.
 */
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import path from "node:path";
import { rootDb } from "../src/lib/db/client";
import {
  checkReading,
  share,
  summarize,
  type FieldResult,
  type KeyDocument,
} from "../src/lib/ai-reading/answer-key";
import type { Suggestions } from "../src/lib/ai-reading/types";

const DIR = path.join(__dirname, "../tests/fixtures/intake");
const PREFIX = "TEST-AI";
type Key = {
  assets: { code: string; type: string; deed: string; lease: string }[];
  documents: KeyDocument[];
};
const key = JSON.parse(readFileSync(path.join(DIR, "invented-documents.json"), "utf8")) as Key;
const doc = (id: string) => key.documents.find((d) => d.id === id)!;

const APP = process.env.CHECK_APP_URL ?? "http://app:3000";
const ORIGIN = process.env.BETTER_AUTH_URL ?? "https://localhost";

function fail(message: string): never {
  console.error(message);
  process.exit(1);
}

async function signIn(email: string, password: string): Promise<string> {
  const res = await fetch(`${APP}/api/auth/sign-in/email`, {
    method: "POST",
    headers: { "content-type": "application/json", origin: ORIGIN },
    body: JSON.stringify({ email, password }),
  });
  if (!res.ok)
    fail(`Sign-in failed for ${email} (HTTP ${res.status}). Check the email and password.`);
  const cookies = res.headers.getSetCookie().map((c) => c.split(";")[0]);
  if (cookies.length === 0) fail("Sign-in gave no session.");
  return cookies.join("; ");
}

async function send() {
  const email = (process.env.CHECK_EMAIL ?? "agent.a@example.test").toLowerCase();
  const password = process.env.CHECK_PASSWORD ?? process.env.SEED_PASSWORD;
  if (!password) fail("Set CHECK_PASSWORD (or SEED_PASSWORD) for the user who sends.");

  const user = await rootDb.user.findFirst({
    where: { email },
    select: { organizationId: true },
  });
  if (!user?.organizationId) fail(`No user ${email} in an organization.`);

  const threshold = await rootDb.setting.findFirst({
    where: { organizationId: user.organizationId, key: "AI_LOW_CONFIDENCE_THRESHOLD" },
  });
  if (!threshold)
    fail(
      "No low-confidence threshold is set, so AI reading will not run. Set it on the settings page.",
    );

  const owners = await rootDb.owner.findMany({
    where: { organizationId: user.organizationId, aiReadingConsent: true },
    select: { id: true, name: true },
    orderBy: { name: "asc" },
  });
  const wanted = process.env.CHECK_OWNER;
  const owner = wanted ? owners.find((o) => o.name === wanted) : owners[0];
  if (!owner) {
    fail(
      owners.length === 0
        ? "No owner has AI reading consent. Record it on the Owners page first (use an invented test owner)."
        : `No consented owner named "${wanted}". Consented: ${owners.map((o) => o.name).join(", ")}`,
    );
  }
  if (!wanted && owners.length > 1) {
    console.log(`Several owners have consent; using "${owner.name}". Set CHECK_OWNER to choose.`);
  }

  const cookie = await signIn(email, password);
  const run = randomUUID().slice(0, 6).toUpperCase();
  console.log(`Sending 10 test assets (codes ${PREFIX}-xx-${run}) for owner "${owner.name}"...`);

  for (const [i, asset] of key.assets.entries()) {
    const code = `${PREFIX}-${String(i + 1).padStart(2, "0")}-${run}`;
    const form = new FormData();
    // Only the code: the deed values are what the AI is asked to read.
    form.set(
      "entry",
      JSON.stringify({
        clientRequestId: randomUUID(),
        assetId: null,
        newAsset: { ownerId: owner.id, type: asset.type },
        values: { code },
      }),
    );
    for (const id of [asset.deed, asset.lease]) {
      const d = doc(id);
      form.append("kind", d.kind);
      form.append(
        "file",
        new Blob([readFileSync(path.join(DIR, d.file))], { type: "image/jpeg" }),
        d.file,
      );
    }
    const res = await fetch(`${APP}/api/intake`, {
      method: "POST",
      headers: { cookie, origin: ORIGIN },
      body: form,
    });
    if (res.status !== 201)
      fail(`${code}: the app refused the entry (HTTP ${res.status}): ${await res.text()}`);
    console.log(`  ${code}: sent`);
  }

  console.log("Waiting for the readings (up to 5 minutes)...");
  const limit = Number(process.env.CHECK_WAIT_SECONDS ?? 300);
  for (let waited = 0; waited < limit; waited += 10) {
    const done = await readingsDone(run);
    process.stdout.write(`  ${done.read} of 20 files read, ${done.calls} calls so far\r`);
    if (done.read === 20) break;
    if (waited === 60 && done.calls === 0) {
      console.log();
      console.log(
        "  No calls yet. Check ANTHROPIC_API_KEY in .env, then run: docker compose up -d app",
      );
    }
    await new Promise((r) => setTimeout(r, 10_000));
  }
  console.log();
  console.log(`Done. Now run the report: ... ai-reading-check.ts report ${run}`);
}

async function runAssets(run?: string) {
  const assets = await rootDb.asset.findMany({
    where: { code: { startsWith: `${PREFIX}-`, ...(run ? { endsWith: `-${run}` } : {}) } },
    select: { id: true, code: true, createdAt: true },
    orderBy: { createdAt: "desc" },
  });
  if (assets.length === 0) return { run: run ?? "", assets };
  const latest = run ?? assets[0].code.split("-").pop()!;
  return { run: latest, assets: assets.filter((a) => a.code.endsWith(`-${latest}`)) };
}

async function readingsDone(run: string) {
  const { assets } = await runAssets(run);
  const subs = await rootDb.submission.findMany({
    where: { assetId: { in: assets.map((a) => a.id) } },
    select: { suggestedValues: true },
  });
  const read = subs.reduce(
    (n, s) => n + ((s.suggestedValues as Suggestions | null)?.readings.length ?? 0),
    0,
  );
  const calls = await rootDb.aiReadingCall.count({
    where: { assetId: { in: assets.map((a) => a.id) } },
  });
  return { read, calls };
}

const pct = (t: { correct: number; total: number }) =>
  `${(share(t) * 100).toFixed(1)}% (${t.correct} of ${t.total})`;

async function report(runArg?: string) {
  const { run, assets } = await runAssets(runArg);
  if (assets.length === 0) fail("No test assets found. Run the send step first.");
  const ids = assets.map((a) => a.id);
  const subs = await rootDb.submission.findMany({
    where: { assetId: { in: ids } },
    select: { suggestedValues: true },
  });
  const files = await rootDb.attachment.findMany({
    where: { assetId: { in: ids } },
    select: { id: true, fileName: true },
  });
  const nameOf = new Map(files.map((f) => [f.id, f.fileName]));

  let threshold = 0.8;
  const results: { id: string; kind: "DEED" | "LEASE"; models: string[]; fields: FieldResult[] }[] =
    [];
  for (const s of subs) {
    const sug = s.suggestedValues as Suggestions | null;
    if (!sug) continue;
    threshold = sug.threshold;
    for (const r of sug.readings) {
      const d = key.documents.find((k) => k.file === nameOf.get(r.attachmentId));
      if (!d) continue;
      results.push({ id: d.id, kind: d.kind, models: r.models, fields: checkReading(d, r.fields) });
    }
  }
  results.sort((a, b) => a.id.localeCompare(b.id));
  const missing = key.documents.filter((d) => !results.some((r) => r.id === d.id)).map((d) => d.id);

  const calls = await rootDb.aiReadingCall.findMany({
    where: { assetId: { in: ids } },
    select: { model: true, succeeded: true, inputTokens: true, outputTokens: true },
  });

  console.log(`AI reading check, run ${run}: ${results.length} of 20 documents read.`);
  if (missing.length > 0) console.log(`Not read: ${missing.join(", ")}`);
  console.log();
  for (const r of results) {
    const ok = r.fields.filter((f) => f.correct).length;
    console.log(`${r.id}  ${ok}/${r.fields.length} correct  (${r.models.join(" then ")})`);
    for (const f of r.fields.filter((x) => !x.correct)) {
      console.log(
        `     ${f.field}: read ${JSON.stringify(f.read)}, expected ${JSON.stringify(f.expected)}, confidence ${f.confidence.toFixed(2)}`,
      );
    }
  }

  const s = summarize(results, threshold);
  console.log();
  console.log(`Correct values: ${pct(s.all)}`);
  for (const [k, t] of s.byKind) console.log(`  ${k === "DEED" ? "Deeds " : "Leases"}: ${pct(t)}`);
  console.log(`By field:`);
  for (const [k, t] of [...s.byField].sort()) console.log(`  ${k.padEnd(26)} ${pct(t)}`);
  console.log(`Against the ${Math.round(threshold * 100)}% threshold:`);
  for (const k of ["above", "below"]) {
    const t = s.byConfidence.get(k);
    if (t) console.log(`  ${k === "above" ? "At or above" : "Below"}: ${pct(t)}`);
  }
  const tokens = (k: "inputTokens" | "outputTokens") => calls.reduce((n, c) => n + (c[k] ?? 0), 0);
  const byModel = new Map<string, number>();
  for (const c of calls) byModel.set(c.model, (byModel.get(c.model) ?? 0) + 1);
  console.log(
    `Calls: ${calls.length} (${[...byModel].map(([m, n]) => `${m} ${n}`).join(", ")}), failed ${calls.filter((c) => !c.succeeded).length}; tokens in ${tokens("inputTokens")}, out ${tokens("outputTokens")}.`,
  );
}

async function main() {
  const [step, arg] = process.argv.slice(2);
  if (step === "send") await send();
  else if (step === "report") await report(arg);
  else fail("Usage: tsx scripts/ai-reading-check.ts send | report [run]");
}

main()
  .catch((err) => {
    console.error(err instanceof Error ? err.message : err);
    process.exitCode = 1;
  })
  .finally(() => rootDb.$disconnect());
