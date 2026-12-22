// Persistent local dev Postgres (embedded, no admin/Docker needed).
// Run: npm run db:dev   (keep running while developing; Ctrl+C stops it)
// Data lives outside the repo: %TEMP%/clinic-saas-dev-pg
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import EmbeddedPostgres from "embedded-postgres";
import { Client } from "pg";

const PORT = 55433;
const DB = "clinic_saas";
const dataDir = path.join(os.tmpdir(), "clinic-saas-dev-pg");
const versionFile = path.join(dataDir, "PG_VERSION");

if (!fs.existsSync(versionFile)) {
  fs.rmSync(dataDir, { recursive: true, force: true });
}

const pg = new EmbeddedPostgres({
  databaseDir: dataDir,
  user: "clinic",
  password: "clinic123",
  port: PORT,
  persistent: true,
});

if (!fs.existsSync(versionFile)) {
  await pg.initialise();
}
await pg.start();

// Ensure database exists.
const maint = new Client({
  host: "127.0.0.1",
  port: PORT,
  user: "clinic",
  password: "clinic123",
  database: "postgres",
});
await maint.connect();
const dbRow = await maint.query("SELECT 1 FROM pg_database WHERE datname = $1", [DB]);
await maint.end();
if (!dbRow.rows[0]) {
  await pg.createDatabase(DB);
}

// Ensure non-owner app role (RLS applies to it).
const owner = new Client({
  host: "127.0.0.1",
  port: PORT,
  user: "clinic",
  password: "clinic123",
  database: DB,
});
await owner.connect();
await owner.query(`
  DO $$ BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'clinic_app') THEN
      CREATE ROLE clinic_app LOGIN PASSWORD 'clinic_app123';
    END IF;
  END $$`);
await owner.query(`GRANT CONNECT ON DATABASE ${DB} TO clinic_app`);
await owner.query(`GRANT USAGE ON SCHEMA public TO clinic_app`);
await owner.query(
  `GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO clinic_app`,
);
await owner.end();

console.log(
  `DEV_DB_READY postgresql://clinic_app:clinic_app123@127.0.0.1:${PORT}/${DB}`,
);

let stopping = false;
async function stop() {
  if (stopping) return;
  stopping = true;
  try {
    await pg.stop();
  } finally {
    process.exit(0);
  }
}
process.on("SIGINT", stop);
process.on("SIGTERM", stop);
setInterval(() => {}, 1 << 30);
