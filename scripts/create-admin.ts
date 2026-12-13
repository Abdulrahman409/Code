/**
 * Creates the first administrator (and the organization) on a new server.
 *
 *   docker compose run --rm migrate npx tsx scripts/create-admin.ts \
 *     --org "اسم الجهة" --email admin@example.sa --name "اسم المسؤول"
 *
 * Prints a one-time password. Give it to the admin in person; they must
 * change it at the first sign-in. Running it again with the same organization
 * name adds another admin to that organization.
 */
import { parseArgs } from "node:util";
import { createAdmin } from "../src/lib/admin/create-admin";
import { rootDb } from "../src/lib/db/client";

async function main() {
  const { values } = parseArgs({
    options: {
      org: { type: "string" },
      email: { type: "string" },
      name: { type: "string" },
    },
  });
  if (!values.org || !values.email || !values.name) {
    console.error(
      'Usage: tsx scripts/create-admin.ts --org "<organization>" --email <email> --name "<full name>"',
    );
    process.exit(1);
  }
  const result = await createAdmin(rootDb, {
    organization: values.org,
    email: values.email,
    name: values.name,
  });
  console.log(
    result.organizationCreated
      ? "Organization created."
      : "Organization already existed; admin added to it.",
  );
  console.log(`Admin created: ${values.email.trim().toLowerCase()}`);
  console.log(`One-time password: ${result.tempPassword}`);
  console.log(
    "It must be changed at the first sign-in. It is not stored anywhere in readable form.",
  );
}

main()
  .catch((err) => {
    console.error(err instanceof Error ? err.message : err);
    process.exitCode = 1;
  })
  .finally(() => rootDb.$disconnect());
