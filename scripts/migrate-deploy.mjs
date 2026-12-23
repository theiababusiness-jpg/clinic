// Runs `prisma migrate deploy` only when DATABASE_URL is configured.
// - No DATABASE_URL: skip with exit 0 so local `npm run build` works
//   without a database (prisma.config.ts has a localhost fallback that
//   would otherwise make migrate try and fail).
// - DATABASE_URL set but unreachable / migration error: fail loudly so
//   broken deployments do not ship.
import { spawnSync } from "node:child_process";
import path from "node:path";

if (!process.env.DATABASE_URL) {
  console.log("[migrate-deploy] skipped (DATABASE_URL not set)");
  process.exit(0);
}

const result = spawnSync(
  process.execPath,
  [
    path.join(process.cwd(), "node_modules", "prisma", "build", "index.js"),
    "migrate",
    "deploy",
  ],
  { stdio: "inherit", env: process.env },
);
process.exit(result.status ?? 1);
