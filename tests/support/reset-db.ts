import { execSync } from "node:child_process";

/** Applies migrations and loads fresh seed data into the given database. */
export function resetDatabase(databaseUrl: string) {
  const env = { ...process.env, DATABASE_URL: databaseUrl, ALLOW_DB_RESET: "true" };
  execSync("npx prisma migrate deploy", { env, stdio: "pipe" });
  execSync("npx tsx prisma/seed.ts", { env, stdio: "pipe" });
}
