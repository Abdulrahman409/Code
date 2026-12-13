import { rm } from "node:fs/promises";
import { Client } from "pg";
import { E2E_DATABASE_URL, E2E_STORAGE_DIR } from "../../playwright.config";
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
}
