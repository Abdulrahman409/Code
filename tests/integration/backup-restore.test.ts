import { execFileSync, spawnSync } from "node:child_process";
import {
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  utimesSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { Pool } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { resetDatabase } from "../support/reset-db";

/**
 * Phase 9 "done when": a restore from backup works (NFR-08).
 *
 * Runs the real scripts/backup.sh and scripts/restore.sh against PostgreSQL
 * directly (RESTORE_DIRECT=1), on a database of its own filled with the demo
 * seed plus one uploaded file. The backup is restored into an empty database
 * and every table must come back with exactly the same rows.
 */

const base = new URL(
  process.env.TEST_DATABASE_URL ?? "postgresql://app:app@localhost:5432/portfolio_test",
);
const SOURCE = "backup_restore_source";
const TARGET = "backup_restore_check";
const urlFor = (db: string) => {
  const u = new URL(base);
  u.pathname = `/${db}`;
  return u.toString();
};
const env = {
  ...process.env,
  PGHOST: base.hostname,
  PGPORT: base.port || "5432",
  PGUSER: decodeURIComponent(base.username),
  PGPASSWORD: decodeURIComponent(base.password),
  PGDATABASE: SOURCE,
  POSTGRES_DB: SOURCE,
  RESTORE_TARGET: TARGET,
  RESTORE_DIRECT: "1",
};

const admin = new Pool({ connectionString: base.toString() });
const pools: Pool[] = [];
const pool = (db: string) => {
  const p = new Pool({ connectionString: urlFor(db) });
  pools.push(p);
  return p;
};

let work: string;
let backups: string;
let storage: string;

function backup() {
  return execFileSync("sh", ["scripts/backup.sh"], {
    env: { ...env, BACKUP_OUT: backups, STORAGE_IN: storage },
    encoding: "utf8",
  });
}

function restore(file: string) {
  return spawnSync("bash", ["scripts/restore.sh", file], { env, encoding: "utf8" });
}

/** The newest backup the script wrote (not the damaged copies this test makes). */
const newest = (suffix: string) =>
  path.join(
    backups,
    readdirSync(backups)
      .filter((f) => new RegExp(`^${SOURCE}-\\d{8}-\\d{6}${suffix.replace(".", "\\.")}$`).test(f))
      .sort()
      .at(-1)!,
  );

/** Every table with a fingerprint of all its rows, so equal means the same content. */
async function fingerprint(db: Pool) {
  const { rows: tables } = await db.query<{ name: string }>(
    `SELECT quote_ident(table_name) AS name FROM information_schema.tables
     WHERE table_schema = 'public' AND table_type = 'BASE TABLE' ORDER BY table_name`,
  );
  const out: Record<string, { rows: number; md5: string | null }> = {};
  for (const { name } of tables) {
    const { rows } = await db.query<{ n: string; md5: string | null }>(
      `SELECT count(*) AS n, md5(string_agg(t::text, '|' ORDER BY t::text)) AS md5 FROM ${name} t`,
    );
    out[name] = { rows: Number(rows[0].n), md5: rows[0].md5 };
  }
  return out;
}

beforeAll(async () => {
  work = mkdtempSync(path.join(tmpdir(), "backup-restore-"));
  backups = path.join(work, "backups");
  storage = path.join(work, "storage");
  mkdirSync(backups);
  mkdirSync(path.join(storage, "test"), { recursive: true });

  await admin.query(`DROP DATABASE IF EXISTS ${SOURCE} WITH (FORCE)`);
  await admin.query(`CREATE DATABASE ${SOURCE}`);
  resetDatabase(urlFor(SOURCE));

  // One uploaded photo, recorded in the database and present in the files folder.
  const src = pool(SOURCE);
  const { rows } = await src.query<{ org: string; asset: string; user: string }>(
    `SELECT a."organizationId" AS org, a.id AS asset, u.id AS user
     FROM "Asset" a JOIN "user" u ON u."organizationId" = a."organizationId"
     WHERE a.code = 'A-LND-001' AND u.email = 'manager.a@example.test'`,
  );
  const bytes = Buffer.from("restore test photo");
  writeFileSync(path.join(storage, "test", "photo.png"), bytes);
  await src.query(
    `INSERT INTO "Attachment" (id, "organizationId", "assetId", kind, "storageKey", "fileName",
       "mimeType", "sizeBytes", "checksumSha256", "uploadedById")
     VALUES ('backup-restore-photo', $1, $2, 'PHOTO', 'test/photo.png', 'photo.png',
       'image/png', $3, 'test', $4)`,
    [rows[0].org, rows[0].asset, bytes.length, rows[0].user],
  );
}, 120_000);

afterAll(async () => {
  await Promise.all(pools.map((p) => p.end()));
  await admin.query(`DROP DATABASE IF EXISTS ${TARGET} WITH (FORCE)`);
  await admin.query(`DROP DATABASE IF EXISTS ${SOURCE} WITH (FORCE)`);
  await admin.end();
  rmSync(work, { recursive: true, force: true });
});

describe("backup and restore", () => {
  it("restores a backup into an empty database with every row the same", async () => {
    const out = backup();
    expect(out).toMatch(/backup written: backup_restore_source-.*\.dump/);
    expect(out).toMatch(/files written: .*\.files\.tar\.gz/);

    const result = restore(newest(".dump"));
    expect(result.status, result.stderr).toBe(0);
    expect(result.stdout).toContain("Checksum OK.");
    expect(result.stdout).toContain("Attachments: 1 recorded, 0 without a file in the archive.");
    expect(result.stdout).toContain("Restore test passed.");

    const before = await fingerprint(pool(SOURCE));
    // Its own connection, closed before the next restore drops this database.
    const check = new Pool({ connectionString: urlFor(TARGET) });
    const after = await fingerprint(check);
    await check.end();
    expect(Object.keys(after).length).toBeGreaterThan(20);
    expect(after).toEqual(before);
    // The seed is really in there, not two empty databases.
    expect(after['"Asset"'].rows).toBeGreaterThan(0);
    expect(after['"Payment"'].rows).toBeGreaterThan(0);
    expect(after['"Attachment"'].rows).toBe(1);
  }, 120_000);

  it("refuses a damaged backup file", () => {
    const file = newest(".dump");
    const damaged = path.join(backups, "damaged.dump");
    const bytes = readFileSync(file);
    bytes[Math.floor(bytes.length / 2)] ^= 0xff;
    writeFileSync(damaged, bytes);
    writeFileSync(
      `${damaged}.sha256`,
      readFileSync(`${file}.sha256`, "utf8").replace(/ .*/, " damaged.dump\n"),
    );

    const result = restore(damaged);
    expect(result.status).not.toBe(0);
    expect(result.stdout).toContain("Checksum mismatch: the backup file is damaged.");
  });

  it("fails when an uploaded file is missing from the files archive", async () => {
    rmSync(path.join(storage, "test", "photo.png"));
    backup();
    const result = restore(newest(".dump"));
    expect(result.status).not.toBe(0);
    expect(result.stdout).toContain("Attachments: 1 recorded, 1 without a file in the archive.");
    expect(result.stdout).not.toContain("Restore test passed.");
  }, 120_000);

  it("keeps 14 days of backups and deletes older ones", () => {
    const old = path.join(backups, `${SOURCE}-20000101-020000.dump`);
    const recent = path.join(backups, `${SOURCE}-recent.dump`);
    writeFileSync(old, "old");
    writeFileSync(recent, "recent");
    const twentyDaysAgo = new Date(Date.now() - 20 * 86_400_000);
    utimesSync(old, twentyDaysAgo, twentyDaysAgo);
    const tenDaysAgo = new Date(Date.now() - 10 * 86_400_000);
    utimesSync(recent, tenDaysAgo, tenDaysAgo);

    backup();
    const left = readdirSync(backups);
    expect(left).not.toContain(path.basename(old));
    expect(left).toContain(path.basename(recent));
  }, 120_000);
});
