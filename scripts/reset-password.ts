/**
 * Gives a user a new one-time password when nobody can reset it in the app,
 * for example when the admin has lost their own password.
 *
 *   docker compose run --rm migrate npx tsx scripts/reset-password.ts --email admin@example.sa
 *
 * Prints the one-time password. The user must change it at the next sign-in.
 */
import { parseArgs } from "node:util";
import { resetPasswordByEmail } from "../src/lib/admin/reset-password";
import { rootDb } from "../src/lib/db/client";

async function main() {
  const { values } = parseArgs({ options: { email: { type: "string" } } });
  if (!values.email) {
    console.error("Usage: tsx scripts/reset-password.ts --email <email>");
    process.exit(1);
  }
  const result = await resetPasswordByEmail(rootDb, values.email);
  console.log(`Password reset: ${result.email}`);
  console.log(`One-time password: ${result.tempPassword}`);
  console.log(
    "It must be changed at the next sign-in. It is not stored anywhere in readable form.",
  );
}

main()
  .catch((err) => {
    console.error(err instanceof Error ? err.message : err);
    process.exitCode = 1;
  })
  .finally(() => rootDb.$disconnect());
