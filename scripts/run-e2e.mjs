// Sequential E2E runner against a running app (dev or deployed).
// Usage: npm run e2e        (E2E_BASE_URL=http://127.0.0.1:3000 by default)
// Suites are independent HTTP scenarios; each prints its own PASS/FAIL.
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const dir = "tests/e2e";
const suites = fs
  .readdirSync(dir)
  .filter((f) => f.endsWith(".mjs"))
  .sort();

const only = process.argv[2];
const selected = only ? suites.filter((f) => f.includes(only)) : suites;
if (only && selected.length === 0) {
  console.error(`no e2e suite matching: ${only}`);
  process.exit(2);
}

let failedSuites = 0;
for (const suite of selected) {
  console.log(`\n=== ${suite} ===`);
  const res = spawnSync(process.execPath, [path.join(dir, suite)], {
    stdio: "inherit",
    env: process.env,
  });
  if (res.status !== 0) failedSuites++;
}

console.log(
  `\nE2E summary: ${selected.length - failedSuites}/${selected.length} suites passed`,
);
process.exit(failedSuites ? 1 : 0);
