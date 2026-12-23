// Restore drill: spins a FRESH embedded Postgres, applies all migrations,
// restores the latest backup, and compares row counts per table.
// Run: npm run db:backup && npm run db:restore-drill [backupPath]
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import EmbeddedPostgres from "embedded-postgres";
import { Client } from "pg";
import { TABLES } from "./backup-tables.mjs";

const JSONB_COLUMNS = new Set([
  "appointments.customFields",
  "clinical_records.customFields",
  "custom_field_schemas.fields",
  "notification_deliveries.payload",
  "audit_logs.metadata",
]);

const PORT = 55435;
const DB = "clinic_saas";
const dataDir = path.join(os.tmpdir(), "clinic-restore-drill-pg");
const backupDir =
  process.env.BACKUP_DIR ?? path.join(os.tmpdir(), "clinic-backups");

function latestBackup(explicit) {
  if (explicit) return explicit;
  const files = fs
    .readdirSync(backupDir)
    .filter((f) => f.endsWith(".json"))
    .map((f) => path.join(backupDir, f))
    .sort((a, b) => fs.statSync(b).mtimeMs - fs.statSync(a).mtimeMs);
  if (!files[0]) throw new Error(`no backup found in ${backupDir}`);
  return files[0];
}

const backupPath = latestBackup(process.argv[2]);
const backup = JSON.parse(fs.readFileSync(backupPath, "utf8"));
const recomputed = createHash("sha256")
  .update(JSON.stringify(backup.tables))
  .digest("hex");
console.log(`backup=${backupPath}`);
console.log(`sha256 ${recomputed === backup.manifest.sha256 ? "MATCH" : "MISMATCH"}`);
if (recomputed !== backup.manifest.sha256) process.exit(1);

fs.rmSync(dataDir, { recursive: true, force: true });
const pg = new EmbeddedPostgres({
  databaseDir: dataDir,
  user: "clinic",
  password: "clinic123",
  port: PORT,
  persistent: true,
});

let failures = 0;
let client;
try {
  await pg.initialise();
  await pg.start();
  await pg.createDatabase(DB);
  const ownerUrl = `postgresql://clinic:clinic123@127.0.0.1:${PORT}/${DB}`;
  execFileSync(
    process.execPath,
    [path.join(process.cwd(), "node_modules", "prisma", "build", "index.js"), "migrate", "deploy"],
    { env: { ...process.env, DATABASE_URL: ownerUrl }, stdio: "ignore" },
  );

  client = new Client({ connectionString: ownerUrl });
  await client.connect();
  await client.query("SET session_replication_role = replica");

  for (const table of [...TABLES].reverse()) {
    await client.query(`DELETE FROM "${table}"`);
  }
  for (const table of TABLES) {
    const rows = backup.tables[table] ?? [];
    for (let i = 0; i < rows.length; i += 100) {
      const batch = rows.slice(i, i + 100);
      const cols = Object.keys(batch[0]);
      const values = [];
      const params = [];
      batch.forEach((row) => {
        const placeholders = cols.map((c) => {
          const value = row[c];
          params.push(
            JSONB_COLUMNS.has(`${table}.${c}`) && value !== null && typeof value === "object"
              ? JSON.stringify(value)
              : value,
          );
          return `$${params.length}`;
        });
        values.push(`(${placeholders.join(",")})`);
      });
      await client.query(
        `INSERT INTO "${table}" (${cols.map((c) => `"${c}"`).join(",")}) VALUES ${values.join(",")}`,
        params,
      );
    }
  }
  await client.query("RESET session_replication_role");

  for (const table of TABLES) {
    const res = await client.query(`SELECT count(*)::int AS c FROM "${table}"`);
    const expected = backup.manifest.tables[table] ?? 0;
    const ok = res.rows[0].c === expected;
    if (!ok) failures++;
    console.log(`${ok ? "PASS" : "FAIL"} ${table}: expected ${expected}, got ${res.rows[0].c}`);
  }
  await client.end();
} finally {
  try {
    await client?.end();
  } catch {
    /* already closed */
  }
  try {
    await pg.stop();
  } catch {
    /* already stopped */
  }
  try {
    await new Promise((r) => setTimeout(r, 500));
    fs.rmSync(dataDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 300 });
  } catch (err) {
    console.warn(`cleanup warning (temp dir left behind): ${err.message}`);
  }
}

console.log(failures === 0 ? "RESTORE_DRILL_OK" : `RESTORE_DRILL_FAILED (${failures})`);
process.exit(failures ? 1 : 0);
