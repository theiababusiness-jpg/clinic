import { defineConfig } from "prisma/config";

// Fallback only lets `prisma generate`/`validate` run on a fresh clone or
// CI without secrets (e.g. Hostinger's install step). Real migrations and
// runtime always use the DATABASE_URL from the environment.
const fallbackUrl =
  "postgresql://clinic:clinic@127.0.0.1:5432/clinic_saas?schema=public";

export default defineConfig({
  schema: "prisma/schema.prisma",
  migrations: {
    path: "prisma/migrations",
  },
  datasource: {
    url: process.env.DATABASE_URL ?? fallbackUrl,
  },
});
