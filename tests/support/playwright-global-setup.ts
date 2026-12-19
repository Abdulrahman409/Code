import { mkdir, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { Client } from "pg";
import { E2E_DATABASE_URL, E2E_MAP_DIR, E2E_STORAGE_DIR } from "../../playwright.config";
import { resetDatabase } from "./reset-db";

/** Creates the e2e database if needed, migrates and seeds it, and empties the test files folder. */
export default async function setup() {
  const url = new URL(E2E_DATABASE_URL);
  const name = url.pathname.slice(1);
  const admin = new URL(E2E_DATABASE_URL);
  admin.pathname = "/postgres";
  const client = new Client({ connectionString: admin.toString() });
  await client.connect();
  const exists = await client.query("SELECT 1 FROM pg_database WHERE datname = $1", [name]);
  if (exists.rowCount === 0) await client.query(`CREATE DATABASE "${name}"`);
  await client.end();
  resetDatabase(E2E_DATABASE_URL);
  await rm(E2E_STORAGE_DIR, { recursive: true, force: true });
  await writeFakeMap(E2E_MAP_DIR);
}

/** Stand-in map files with known bytes, so the map route can be tested without a real map. */
export const FAKE_MAP_BYTES = Buffer.from(Array.from({ length: 1000 }, (_, i) => i % 256));
async function writeFakeMap(dir: string) {
  await rm(dir, { recursive: true, force: true });
  await mkdir(path.join(dir, "fonts", "Noto Sans Regular"), { recursive: true });
  await mkdir(path.join(dir, "sprites"), { recursive: true });
  await writeFile(path.join(dir, "kingdom.pmtiles"), FAKE_MAP_BYTES);
  await writeFile(path.join(dir, "cities.pmtiles"), FAKE_MAP_BYTES);
  await writeFile(
    path.join(dir, "fonts", "Noto Sans Regular", "0-255.pbf"),
    Buffer.from([1, 2, 3]),
  );
  await writeFile(path.join(dir, "sprites", "light.json"), "{}");
}
