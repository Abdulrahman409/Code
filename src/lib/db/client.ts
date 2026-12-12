import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "@/generated/prisma/client";

/**
 * The base, unscoped Prisma client.
 *
 * Use it only for authentication internals, the audit writer, seeding and
 * tests. Application code must use `getScopedDb(user)` from ./scoped so every
 * query is limited to the user's organization and assignments.
 */
function createClient() {
  const adapter = new PrismaPg({ connectionString: process.env.DATABASE_URL });
  return new PrismaClient({ adapter });
}

const globalForPrisma = globalThis as unknown as {
  rootDb?: ReturnType<typeof createClient>;
};

export const rootDb = globalForPrisma.rootDb ?? createClient();

if (process.env.NODE_ENV !== "production") globalForPrisma.rootDb = rootDb;

export type RootDb = typeof rootDb;
