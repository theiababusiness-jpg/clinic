// One-shot live verification: embedded Postgres (no admin, no Docker),
// prisma migrate deploy, non-owner app role, then RLS / overlap /
// immutability checks against a real database. Run: npm run db:verify
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import EmbeddedPostgres from "embedded-postgres";
import { Client } from "pg";

const PORT = 55434; // distinct from the persistent dev DB (55433)
const OWNER_USER = "clinic";
const OWNER_PASS = "clinic123";
const APP_USER = "clinic_app";
const APP_PASS = "clinic_app123";
const DB = "clinic_saas";
const dataDir = path.join(os.tmpdir(), "clinic-saas-verify-pg");

const results = [];
function check(name, ok, detail = "") {
  results.push({ name, ok, detail });
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? ` — ${detail}` : ""}`);
}

async function expectError(fn) {
  try {
    await fn();
    return null;
  } catch (err) {
    return err;
  }
}

let pg;
try {
  fs.rmSync(dataDir, { recursive: true, force: true });
  pg = new EmbeddedPostgres({
    databaseDir: dataDir,
    user: OWNER_USER,
    password: OWNER_PASS,
    port: PORT,
    persistent: true,
    // NOTE: forcing UTF8 breaks initdb on Arabic-locale Windows hosts
    // (localized bootstrap strings are not valid UTF8). This local verify
    // cluster uses host encoding; Docker/production Postgres uses UTF8.
  });
  await pg.initialise();
  await pg.start();
  await pg.createDatabase(DB);
  check("embedded postgres started", true, `port ${PORT}`);

  const ownerUrl = `postgresql://${OWNER_USER}:${OWNER_PASS}@127.0.0.1:${PORT}/${DB}`;
  // Spawn the CLI through node directly: spawning .cmd shims without a
  // shell is rejected by modern Node (EINVAL).
  execFileSync(
    process.execPath,
    [
      path.join(process.cwd(), "node_modules", "prisma", "build", "index.js"),
      "migrate",
      "deploy",
    ],
    {
      env: { ...process.env, DATABASE_URL: ownerUrl },
      stdio: "inherit",
    },
  );
  check("prisma migrate deploy (init + RLS/guards)", true);

  const owner = new Client({ connectionString: ownerUrl });
  await owner.connect();

  // Non-owner application role: RLS applies to it, unlike owner/superuser.
  await owner.query(`
    DO $$ BEGIN
      IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = '${APP_USER}') THEN
        CREATE ROLE ${APP_USER} LOGIN PASSWORD '${APP_PASS}';
      END IF;
    END $$`);
  await owner.query(`GRANT CONNECT ON DATABASE ${DB} TO ${APP_USER}`);
  await owner.query(`GRANT USAGE ON SCHEMA public TO ${APP_USER}`);
  await owner.query(
    `GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO ${APP_USER}`,
  );
  check("non-owner app role created + granted", true);

  // ---- Seed two tenants (as owner; app role below is the real test) ----
  await owner.query(
    `INSERT INTO "tenants" ("id","slug","name_ar","name_en","updatedAt") VALUES
     ('tenant-a','clinic-a','عيادة أ','Clinic A', now()),
     ('tenant-b','clinic-b','عيادة ب','Clinic B', now())`,
  );
  await owner.query(
    `INSERT INTO "branches" ("id","tenantId","slug","name_ar","name_en")
     VALUES ('branch-a','tenant-a','main','الفرع الرئيسي','Main')`,
  );
  await owner.query(
    `INSERT INTO "specialties" ("id","tenantId","code","name_ar","name_en")
     VALUES ('spec-a','tenant-a','DENTAL','طب الأسنان','Dentistry')`,
  );
  await owner.query(
    `INSERT INTO "services" ("id","tenantId","specialtyId","code","name_ar","name_en","price","durationMinutes")
     VALUES ('svc-a','tenant-a','spec-a','CONSULT','كشف','Consultation',200,30)`,
  );
  await owner.query(
    `INSERT INTO "users" ("id","email","name") VALUES ('user-doc-a','doc@a.test','Doctor A')`,
  );
  await owner.query(
    `INSERT INTO "doctor_profiles" ("id","tenantId","userId","specialtyId")
     VALUES ('doc-a','tenant-a','user-doc-a','spec-a')`,
  );
  await owner.query(
    `INSERT INTO "patients" ("id","tenantId","fullName","phone","updatedAt") VALUES
     ('pat-a','tenant-a','Test Patient A','0500000001', now()),
     ('pat-b','tenant-b','Test Patient B','0500000002', now())`,
  );
  await owner.query(
    `INSERT INTO "patient_branches" ("patientId","branchId") VALUES ('pat-a','branch-a')`,
  );
  await owner.query(
    `INSERT INTO "audit_logs" ("id","tenantId","userId","action","entityType","entityId")
     VALUES ('audit-1','tenant-a','user-doc-a','test.seed','patient','pat-a')`,
  );
  check("seeded two tenants (owner)", true);

  const app = new Client({
    host: "127.0.0.1",
    port: PORT,
    user: APP_USER,
    password: APP_PASS,
    database: DB,
  });
  await app.connect();

  async function inTenant(tenantId, fn) {
    await app.query("BEGIN");
    await app.query("SELECT set_config('app.tenant_id', $1, true)", [tenantId]);
    try {
      const out = await fn();
      await app.query("COMMIT");
      return out;
    } catch (err) {
      await app.query("ROLLBACK");
      throw err;
    }
  }

  // 1) RLS read isolation
  const seen = await inTenant("tenant-a", async () => {
    const t = await app.query(`SELECT "id" FROM "tenants"`);
    const p = await app.query(`SELECT "id" FROM "patients" ORDER BY "id"`);
    return { tenants: t.rows.map((r) => r.id), patients: p.rows.map((r) => r.id) };
  });
  check(
    "RLS: tenant-a context sees only tenant-a rows",
    seen.tenants.length === 1 && seen.tenants[0] === "tenant-a" &&
      seen.patients.length === 1 && seen.patients[0] === "pat-a",
    JSON.stringify(seen),
  );

  // 2) RLS write isolation (WITH CHECK)
  const writeErr = await inTenant("tenant-a", async () => {
    await app.query(
      `INSERT INTO "patients" ("id","tenantId","fullName","phone","updatedAt")
       VALUES ('pat-evil','tenant-b','Evil','0500000099', now())`,
    );
  }).then(
    () => null,
    (e) => e,
  );
  check("RLS: cross-tenant INSERT rejected", !!writeErr, writeErr?.message);

  // 3) No tenant context = no rows
  const noCtx = await app.query(`SELECT count(*)::int AS c FROM "patients"`);
  check("RLS: no context sees zero patients", noCtx.rows[0].c === 0);

  // 4) Booking overlap guard + cancelled slot freed (savepoint keeps tx alive)
  const overlap = await (async () => {
    await app.query("BEGIN");
    await app.query("SELECT set_config('app.tenant_id', 'tenant-a', true)");
    try {
      await app.query(
        `INSERT INTO "appointments" ("id","tenantId","branchId","patientId","doctorId","serviceId","startsAt","endsAt","priceSnapshot","durationMinutesSnapshot","bookedById","updatedAt")
         VALUES ('appt-1','tenant-a','branch-a','pat-a','doc-a','svc-a','2027-01-01T09:00:00Z','2027-01-01T09:30:00Z',200,30,'user-doc-a', now())`,
      );
      await app.query("SAVEPOINT overlap_probe");
      const err = await expectError(() =>
        app.query(
          `INSERT INTO "appointments" ("id","tenantId","branchId","patientId","doctorId","serviceId","startsAt","endsAt","priceSnapshot","durationMinutesSnapshot","bookedById","updatedAt")
           VALUES ('appt-2','tenant-a','branch-a','pat-a','doc-a','svc-a','2027-01-01T09:15:00Z','2027-01-01T09:45:00Z',200,30,'user-doc-a', now())`,
        ),
      );
      await app.query("ROLLBACK TO SAVEPOINT overlap_probe");
      // Freed-slot probe: cancel appt-1 in the same tx, then rebook overlap.
      await app.query(`UPDATE "appointments" SET "status"='CANCELLED' WHERE "id"='appt-1'`);
      await app.query(
        `INSERT INTO "appointments" ("id","tenantId","branchId","patientId","doctorId","serviceId","startsAt","endsAt","priceSnapshot","durationMinutesSnapshot","bookedById","updatedAt")
         VALUES ('appt-2','tenant-a','branch-a','pat-a','doc-a','svc-a','2027-01-01T09:15:00Z','2027-01-01T09:45:00Z',200,30,'user-doc-a', now())`,
      );
      await app.query("COMMIT");
      return err;
    } catch (e) {
      await app.query("ROLLBACK");
      throw e;
    }
  })();
  check(
    "booking guard: overlapping insert rejected (23P01), cancelled slot rebookable",
    !!overlap && overlap.code === "23P01",
    overlap?.message,
  );

  // 5) Signed clinical record immutability
  await owner.query(
    `INSERT INTO "encounters" ("id","tenantId","patientId","appointmentId","doctorId")
     VALUES ('enc-a','tenant-a','pat-a','appt-2','doc-a')`,
  );
  await owner.query(
    `INSERT INTO "clinical_records" ("id","tenantId","encounterId","type","sectionKey","version","body","authorId","signedById","signedAt")
     VALUES ('rec-a','tenant-a','enc-a','NOTE','diagnosis',1,'original signed body','user-doc-a','user-doc-a', now())`,
  );
  const updErr = await inTenant("tenant-a", async () => {
    await app.query(`UPDATE "clinical_records" SET "body"='tampered' WHERE "id"='rec-a'`);
  }).then(() => null, (e) => e);
  check("immutability: UPDATE of signed record rejected", !!updErr, updErr?.message);

  const delErr = await inTenant("tenant-a", async () => {
    await app.query(`DELETE FROM "clinical_records" WHERE "id"='rec-a'`);
  }).then(() => null, (e) => e);
  check("immutability: DELETE of clinical record rejected", !!delErr, delErr?.message);

  const auditDelErr = await inTenant("tenant-a", async () => {
    await app.query(`DELETE FROM "audit_logs" WHERE "id"='audit-1'`);
  }).then(() => null, (e) => e);
  check("append-only: DELETE of audit log rejected", !!auditDelErr, auditDelErr?.message);

  // 6) Phase 2: submitted plan items frozen + payments append-only
  await owner.query(
    `INSERT INTO "treatment_plans" ("id","tenantId","patientId","branchId","titleAr","status","totalAmount","createdById","updatedAt")
     VALUES ('plan-vfy','tenant-a','pat-a','branch-a','Verify Plan','PENDING_APPROVAL',200,'user-doc-a', now())`,
  );
  await owner.query(
    `INSERT INTO "treatment_plan_items" ("id","tenantId","planId","descriptionAr","quantity","unitPrice","lineTotal","plannedSessions")
     VALUES ('item-vfy','tenant-a','plan-vfy','Consult',1,200,200,4)`,
  );
  const frozenErr = await inTenant("tenant-a", async () => {
    await app.query(`UPDATE "treatment_plan_items" SET "unitPrice" = 1 WHERE "id"='item-vfy'`);
  }).then(() => null, (e) => e);
  check("plan items frozen after submit", !!frozenErr, frozenErr?.message);

  // Session counter alone remains writable after submission (progress,
  // not plan content) — price/planned edits above stay frozen.
  const sessionTick = await inTenant("tenant-a", async () => {
    await app.query(
      `UPDATE "treatment_plan_items" SET "deliveredSessions" = 1 WHERE "id"='item-vfy'`,
    );
  }).then(() => null, (e) => e);
  check("session counter writable after submit", !sessionTick, sessionTick?.message);

  await owner.query(
    `INSERT INTO "payments" ("id","tenantId","patientId","planId","amount","kind","method","receivedById")
     VALUES ('pay-vfy','tenant-a','pat-a','plan-vfy',100,'PAYMENT','CASH','user-doc-a')`,
  );
  const payDelErr = await inTenant("tenant-a", async () => {
    await app.query(`DELETE FROM "payments" WHERE "id"='pay-vfy'`);
  }).then(() => null, (e) => e);
  check("payments append-only (DELETE rejected)", !!payDelErr, payDelErr?.message);

  // 7) Inventory movements are append-only
  await owner.query(
    `INSERT INTO "inventory_items" ("id","tenantId","branchId","sku","nameAr","quantityOnHand","updatedAt")
     VALUES ('inv-vfy','tenant-a','branch-a','VFY-1','Verify Item',10, now())`,
  );
  await owner.query(
    `INSERT INTO "stock_movements" ("id","tenantId","itemId","branchId","kind","quantityDelta","recordedById")
     VALUES ('mov-vfy','tenant-a','inv-vfy','branch-a','IN',10,'user-doc-a')`,
  );
  const movDelErr = await inTenant("tenant-a", async () => {
    await app.query(`DELETE FROM "stock_movements" WHERE "id"='mov-vfy'`);
  }).then(() => null, (e) => e);
  check("stock movements append-only (DELETE rejected)", !!movDelErr, movDelErr?.message);

  const stillThere = await owner.query(
    `SELECT "body" FROM "clinical_records" WHERE "id"='rec-a'`,
  );
  check(
    "signed record body unchanged after attacks",
    stillThere.rows[0]?.body === "original signed body",
  );

  await app.end();
  await owner.end();
} catch (err) {
  check("fatal", false, err?.stack || String(err));
} finally {
  if (pg) {
    try {
      await pg.stop();
    } catch {
      /* already stopped */
    }
  }
}

const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} checks passed`);
process.exit(failed.length ? 1 : 0);
