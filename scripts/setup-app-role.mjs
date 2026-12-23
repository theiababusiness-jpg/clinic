// Ensures the non-owner `clinic_app` role exists with table grants so
// Row-Level Security applies to runtime queries (src/lib/db.ts).
// Runs as part of `npm run build` after `prisma migrate deploy`.
// Env: DATABASE_URL (owner connection, required to do anything),
//      CLINIC_APP_PASSWORD (role password; must match DATABASE_URL_APP).
// Missing either one: logs a warning and exits 0 so local builds and
// pre-database deployments are not blocked.
import { Client } from "pg";

const url = process.env.DATABASE_URL;
const password = process.env.CLINIC_APP_PASSWORD;

if (!url || !password) {
  console.warn(
    "[setup-app-role] skipped: DATABASE_URL and/or CLINIC_APP_PASSWORD not set",
  );
  process.exit(0);
}

const pw = password.replaceAll("'", "''");
const db = new Client({ connectionString: url });
await db.connect();
try {
  await db.query(`
    DO $$ BEGIN
      IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'clinic_app') THEN
        CREATE ROLE clinic_app LOGIN PASSWORD '${pw}';
      END IF;
    END $$`);
  await db.query(`ALTER ROLE clinic_app WITH PASSWORD '${pw}'`);

  const { rows } = await db.query(`SELECT current_database() AS db`);
  const dbName = rows[0].db;
  if (!/^[A-Za-z0-9_]+$/.test(dbName)) {
    throw new Error(`Unexpected database name: ${dbName}`);
  }
  await db.query(`GRANT CONNECT ON DATABASE "${dbName}" TO clinic_app`);
  await db.query(`GRANT USAGE ON SCHEMA public TO clinic_app`);
  await db.query(
    `GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO clinic_app`,
  );
  await db.query(
    `GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO clinic_app`,
  );
  await db.query(
    `ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO clinic_app`,
  );
  console.log("[setup-app-role] clinic_app role ready");
} finally {
  await db.end();
}
