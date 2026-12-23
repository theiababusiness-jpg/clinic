// JSON logical backup of the dev database (owner connection).
// Production should additionally use managed pg_dump / base backups;
// this script proves backup+restore mechanics portably without psql.
// Sessions are intentionally excluded (bearer hashes are not backed up).
// Run: npm run db:backup [outputPath]
import { createHash } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { Client } from "pg";
import { TABLES } from "./backup-tables.mjs";

const url =
  process.env.DATABASE_URL_OWNER ??
  "postgresql://clinic:clinic123@127.0.0.1:55433/clinic_saas";
const backupDir =
  process.env.BACKUP_DIR ?? path.join(os.tmpdir(), "clinic-backups");

const client = new Client({ connectionString: url });
await client.connect();

const tables = {};
const counts = {};
for (const table of TABLES) {
  const res = await client.query(`SELECT * FROM "${table}"`);
  tables[table] = res.rows;
  counts[table] = res.rows.length;
}
await client.end();

const payload = JSON.stringify(tables);
const manifest = {
  createdAt: new Date().toISOString(),
  tables: counts,
  totalRows: Object.values(counts).reduce((a, b) => a + b, 0),
  sha256: createHash("sha256").update(payload).digest("hex"),
  note: "sessions excluded; document file bytes are not included (metadata only)",
};

fs.mkdirSync(backupDir, { recursive: true });
const stamp = new Date().toISOString().replace(/[:.]/g, "-");
const outPath = process.argv[2] ?? path.join(backupDir, `clinic-backup-${stamp}.json`);
fs.writeFileSync(outPath, JSON.stringify({ manifest, tables }));
console.log(JSON.stringify({ ok: true, path: outPath, ...manifest }, null, 2));
