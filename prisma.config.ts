import "dotenv/config";
import { defineConfig } from "prisma/config";

export default defineConfig({
  schema: "prisma/schema.prisma",
  migrations: {
    path: "prisma/migrations",
    seed: "tsx prisma/seed.ts",
  },
  datasource: {
    // Not required for `prisma generate` (Docker build, CI install), which
    // never connects. Migrate and seed fail clearly if it is missing.
    url: process.env.DATABASE_URL ?? "",
  },
});
