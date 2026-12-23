// Production guard for the demo seed: runs scripts/seed-dev.mjs only
// when SEED_DEMO=1 (set deliberately in the host's environment for one
// deployment, then removed). Everything else skips with exit 0 so the
// build chain can call this unconditionally.
import { spawnSync } from "node:child_process";
import path from "node:path";

if (process.env.SEED_DEMO !== "1") {
  console.log("[seed-prod] skipped (SEED_DEMO is not '1')");
  process.exit(0);
}

const result = spawnSync(
  process.execPath,
  [path.join(process.cwd(), "scripts", "seed-dev.mjs")],
  { stdio: "inherit", env: process.env },
);
process.exit(result.status ?? 1);
