// Seeds the demo dental clinic. Idempotent (fixed ids + ON CONFLICT).
// Local: while `npm run db:dev` is up, run `npm run db:seed`.
// Production (Supabase): set DATABASE_URL (owner) + CLINIC_APP_PASSWORD
// and run via scripts/seed-prod.mjs (guarded by SEED_DEMO=1) — demo only,
// change the seeded passwords right after first login.
import { execFileSync } from "node:child_process";
import { randomBytes, scryptSync } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { Client } from "pg";

const PORT = 55433;
// Local default; production (Supabase) passes DATABASE_URL (owner) via env.
const ownerUrl =
  process.env.DATABASE_URL ??
  `postgresql://clinic:clinic123@127.0.0.1:${PORT}/clinic_saas`;
const PASSWORD = process.env.SEED_PASSWORD ?? "Clinic123!";

function hashPassword(pw) {
  const salt = randomBytes(16).toString("hex");
  return `scrypt:${salt}:${scryptSync(pw, salt, 64).toString("hex")}`;
}

function riyadhToday() {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Riyadh",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date()); // YYYY-MM-DD
}

function riyadhTimeToUtcWall(dateStr, hhmm) {
  // Riyadh is UTC+3 (no DST): local wall time -> UTC wall string for TIMESTAMP cols.
  return new Date(`${dateStr}T${hhmm}:00+03:00`).toISOString().slice(0, 19);
}

function plusDays(dateStr, days) {
  const d = new Date(`${dateStr}T12:00:00+03:00`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

execFileSync(
  process.execPath,
  [path.join(process.cwd(), "node_modules", "prisma", "build", "index.js"), "migrate", "deploy"],
  { env: { ...process.env, DATABASE_URL: ownerUrl }, stdio: "inherit" },
);

const db = new Client({ connectionString: ownerUrl });
await db.connect();

// (Re)grant the non-owner app role AFTER migrations: grants only cover
// tables existing at grant time, so a fresh DB needs this ordering.
const appPw = (process.env.CLINIC_APP_PASSWORD ?? "clinic_app123").replaceAll("'", "''");
await db.query(`
  DO $$ BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'clinic_app') THEN
      CREATE ROLE clinic_app LOGIN PASSWORD '${appPw}';
    END IF;
  END $$`);
await db.query(`ALTER ROLE clinic_app WITH PASSWORD '${appPw}'`);
const { rows: dbNameRows } = await db.query(`SELECT current_database() AS db`);
const dbName = dbNameRows[0].db;
if (!/^[A-Za-z0-9_]+$/.test(dbName)) throw new Error(`Unexpected database name: ${dbName}`);
await db.query(`GRANT CONNECT ON DATABASE "${dbName}" TO clinic_app`);
await db.query(`GRANT USAGE ON SCHEMA public TO clinic_app`);
await db.query(
  `GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO clinic_app`,
);

const pw = hashPassword(PASSWORD);
const today = riyadhToday();
const tomorrow = plusDays(today, 1);

// Tenant + subscription + branch
await db.query(
  `INSERT INTO "tenants" ("id","slug","name_ar","name_en","updatedAt","brand_color","taglineAr","taglineEn","aboutAr","aboutEn")
   VALUES ('tenant-demo','noor-dental','عيادة النور لطب الأسنان','Noor Dental Clinic', now(), '#0f766e',
     'ابتسامة صحية تبدأ بموعد واضح ومتابعة حتى اكتمال العلاج',
     'A healthy smile starts with a clear appointment and follow-up',
     'نؤمن أن العلاج الجيد يبدأ بتنظيم جيد: مواعيد واضحة، وملف طبي يرافقك، وتذكيرات تحترم خصوصيتك، وخطة علاج تعرف تكلفتها وخطواتها قبل أن تبدأ.',
     'Great care starts with great organization: clear appointments, a record that follows you, privacy-respecting reminders, and a plan you understand before it starts.')
   ON CONFLICT ("id") DO UPDATE SET "brand_color" = EXCLUDED."brand_color", "taglineAr" = EXCLUDED."taglineAr", "taglineEn" = EXCLUDED."taglineEn", "aboutAr" = EXCLUDED."aboutAr", "aboutEn" = EXCLUDED."aboutEn"`,
);
await db.query(
  `INSERT INTO "subscriptions" ("id","tenantId","status","planCode","updatedAt")
   VALUES ('sub-demo','tenant-demo','TRIAL','phase1', now()) ON CONFLICT DO NOTHING`,
);
await db.query(
  `INSERT INTO "branches" ("id","tenantId","slug","name_ar","name_en")
   VALUES ('branch-demo','tenant-demo','main','الفرع الرئيسي','Main Branch')
   ON CONFLICT DO NOTHING`,
);

// Specialties (both test templates exist as data on the same core)
await db.query(
  `INSERT INTO "specialties" ("id","tenantId","code","name_ar","name_en") VALUES
   ('spec-dental','tenant-demo','DENTAL','طب الأسنان','Dentistry'),
   ('spec-physio','tenant-demo','PHYSIOTHERAPY','العلاج الطبيعي','Physiotherapy'),
   ('spec-derm','tenant-demo','DERMATOLOGY','الأمراض الجلدية','Dermatology'),
   ('spec-gp','tenant-demo','GENERAL_PRACTICE','الطب العام','General Practice')
   ON CONFLICT DO NOTHING`,
);

// Services
const services = [
  ["svc-consult", "spec-dental", "CONSULT", "كشف وتشخيص", "Consultation & diagnosis", 200, 30, false],
  ["svc-cleaning", "spec-dental", "CLEANING", "تنظيف وتلميع الأسنان", "Cleaning & polishing", 250, 45, false],
  ["svc-followup", "spec-dental", "FOLLOWUP", "مراجعة علاج", "Treatment review", 100, 20, false],
  ["svc-pt-session", "spec-physio", "PT_SESSION", "جلسة علاج طبيعي", "Physiotherapy session", 180, 45, true],
  ["svc-derm-consult", "spec-derm", "DERM_CONSULT", "كشف جلدية", "Dermatology consultation", 220, 20, false],
  ["svc-gp-visit", "spec-gp", "GP_VISIT", "زيارة طب عام", "General practice visit", 150, 15, false],
];
for (const s of services) {
  await db.query(
    `INSERT INTO "services"
     ("id","tenantId","specialtyId","code","name_ar","name_en","price","durationMinutes","preparationRequired")
     VALUES ($1,'tenant-demo',$2,$3,$4,$5,$6,$7,$8) ON CONFLICT DO NOTHING`,
    s,
  );
}

// Users (dev passwords only — SEED_PASSWORD env or default Clinic123!)
const users = [
  ["user-owner", "owner@noor.test", "مالك العيادة", false],
  ["user-reception", "reception@noor.test", "موظف الاستقبال", false],
  ["user-doctor", "doctor@noor.test", "طبيب الأسنان", false],
  ["user-patient", "patient@noor.test", "سارة محمد التجريبية", false],
  ["user-lab", "lab@noor.test", "فني المختبر", false],
  ["user-engineer", "platform@clinic-saas.local", "مهندس المنصة", true],
];
for (const [id, email, name, eng] of users) {
  await db.query(
    `INSERT INTO "users" ("id","email","name","passwordHash","isPlatformEngineer")
     VALUES ($1,$2,$3,$4,$5)
     ON CONFLICT (email) DO UPDATE SET "passwordHash" = EXCLUDED."passwordHash"`,
    [id, email, name, pw, eng],
  );
}

// Memberships
const memberships = [
  ["mem-owner", "user-owner", "OWNER", [], null],
  ["mem-reception", "user-reception", "RECEPTION", ["branch-demo"], null],
  ["mem-doctor", "user-doctor", "DOCTOR", ["branch-demo"], null],
  ["mem-patient", "user-patient", "PATIENT", [], "pat-demo-1"],
  ["mem-lab", "user-lab", "LAB", ["branch-demo"], null],
];
for (const [id, userId, role, branchIds, patientId] of memberships) {
  await db.query(
    `INSERT INTO "memberships" ("id","userId","tenantId","role","branchIds","patientId")
     VALUES ($1,$2,'tenant-demo',$3,$4,$5)
     ON CONFLICT ("userId","tenantId") DO UPDATE SET "role" = EXCLUDED."role", "branchIds" = EXCLUDED."branchIds", "patientId" = EXCLUDED."patientId"`,
    [id, userId, role, branchIds, patientId],
  );
}

// Doctor + weekly schedule Mon-Fri 09:00-17:00 + one leave exception tomorrow
await db.query(
  `INSERT INTO "doctor_profiles" ("id","tenantId","userId","specialtyId","displayNameAr","displayNameEn")
   VALUES ('doc-demo','tenant-demo','user-doctor','spec-dental','د. أحمد (أسنان)','Dr. Ahmed (Dentist)')
   ON CONFLICT DO NOTHING`,
);
for (const weekday of [1, 2, 3, 4, 5]) {
  await db.query(
    `INSERT INTO "doctor_schedules" ("id","tenantId","doctorId","branchId","weekday","startMinute","endMinute")
     VALUES ($1,'tenant-demo','doc-demo','branch-demo',$2,540,1020)
     ON CONFLICT DO NOTHING`,
    [`sched-demo-${weekday}`, weekday],
  );
}
await db.query(
  `INSERT INTO "schedule_exceptions" ("id","tenantId","doctorId","branchId","date","type","reason")
   VALUES ('exc-demo-leave','tenant-demo','doc-demo','branch-demo',$1,'DAY_OFF','إجازة تجريبية')
   ON CONFLICT DO NOTHING`,
  [tomorrow],
);

// Patients + branch links + consents
const patients = [
  ["pat-demo-1", "سارة محمد التجريبية", "0555000001"],
  ["pat-demo-2", "خالد عمر التجريبي", "0555000002"],
];
for (const [id, name, phone] of patients) {
  await db.query(
    `INSERT INTO "patients" ("id","tenantId","fullName","phone","updatedAt")
     VALUES ($1,'tenant-demo',$2,$3, now()) ON CONFLICT DO NOTHING`,
    [id, name, phone],
  );
  await db.query(
    `INSERT INTO "patient_branches" ("patientId","branchId") VALUES ($1,'branch-demo')
     ON CONFLICT DO NOTHING`,
    [id],
  );
  await db.query(
    `INSERT INTO "consents" ("id","tenantId","patientId","type","status","source","capturedById")
     VALUES ($1,'tenant-demo',$2,'TREATMENT_COMMS','GRANTED','clinic','user-reception')
     ON CONFLICT DO NOTHING`,
    [`consent-${id}`, id],
  );
}

// Minor patient (guardian flows) — linked to pat-demo-1's guardian phone pattern
await db.query(
  `INSERT INTO "patients" ("id","tenantId","fullName","phone","isMinor","guardianName","guardianPhone","updatedAt")
   VALUES ('pat-demo-3','tenant-demo','نورة خالد التجريبية','0555000003', true,'خالد عمر التجريبي','0555000002', now())
   ON CONFLICT DO NOTHING`,
);
await db.query(
  `INSERT INTO "patient_branches" ("patientId","branchId") VALUES ('pat-demo-3','branch-demo') ON CONFLICT DO NOTHING`,
);
await db.query(
  `INSERT INTO "consents" ("id","tenantId","patientId","type","status","source","capturedById")
   VALUES ('consent-pat-demo-3','tenant-demo','pat-demo-3','TREATMENT_COMMS','GRANTED','clinic-guardian','user-reception')
   ON CONFLICT DO NOTHING`,
);

// Today's appointments (Riyadh local 09:00 / 09:30 / 10:15)
const appts = [
  ["appt-demo-1", "pat-demo-1", "svc-consult", "09:00", "09:30", "CONFIRMED", 200, 30],
  ["appt-demo-2", "pat-demo-2", "svc-cleaning", "09:30", "10:15", "WAITING", 250, 45],
  ["appt-demo-3", "pat-demo-1", "svc-followup", "10:15", "10:35", "BOOKED", 100, 20],
];
for (const [id, patientId, serviceId, from, to, status, price, dur] of appts) {
  await db.query(
    `INSERT INTO "appointments"
     ("id","tenantId","branchId","patientId","doctorId","serviceId","startsAt","endsAt","status","priceSnapshot","durationMinutesSnapshot","bookedById","updatedAt")
     VALUES ($1,'tenant-demo','branch-demo',$2,'doc-demo',$3,$4,$5,$6,$7,$8,'user-reception', now())
     ON CONFLICT DO NOTHING`,
    [
      id,
      patientId,
      serviceId,
      riyadhTimeToUtcWall(today, from),
      riyadhTimeToUtcWall(today, to),
      status,
      price,
      dur,
    ],
  );
}

// Versioned custom-field schema for dental encounters (mirrors templates.ts)
await db.query(
  `INSERT INTO "custom_field_schemas" ("id","tenantId","specialtyId","entityType","version","fields")
   VALUES ('cfs-dental-encounter','tenant-demo','spec-dental','ENCOUNTER',1,$1)
   ON CONFLICT DO NOTHING`,
  [
    JSON.stringify([
      { key: "toothNumber", labelAr: "رقم السن", labelEn: "Tooth number", type: "number", required: true },
      { key: "painScale", labelAr: "شدة الألم", labelEn: "Pain scale", type: "select", required: true, options: ["none", "mild", "moderate", "severe"] },
    ]),
  ],
);

// One internal task + one in-app notification template (no clinical details)
await db.query(
  `INSERT INTO "tasks" ("id","tenantId","branchId","patientId","assigneeId","titleAr","titleEn","dueAt")
   VALUES ('task-demo-1','tenant-demo','branch-demo','pat-demo-1','user-reception','متابعة تأكيد موعد الغد','Confirm tomorrow appointment', now() + interval '1 day')
   ON CONFLICT DO NOTHING`,
);
await db.query(
  `INSERT INTO "notification_templates" ("id","tenantId","code","channel","language","version","body")
   VALUES ('ntpl-reminder-ar','tenant-demo','appointment_reminder','IN_APP','ar',1,'تذكير: لديك موعد غداً في العيادة. للاستفسار تواصل معنا.')
   ON CONFLICT DO NOTHING`,
);
await db.query(
  `INSERT INTO "audit_logs" ("id","tenantId","userId","action","entityType","entityId")
   VALUES ('audit-seed','tenant-demo','user-engineer','seed.dev','tenant','tenant-demo')
   ON CONFLICT DO NOTHING`,
);

// Inventory demo stock + opening movements
const inventorySeed = [
  ["inv-gloves", "GLOVE-M", "قفازات فحص مقاس M", "Exam gloves M", "pcs", 120, 20, 120],
  ["inv-masks", "MASK-3PLY", "كمامات طبية", "Medical masks", "pcs", 300, 50, 300],
  ["inv-disinfect", "DISINFECT-1L", "مطهر أسطح 1 لتر", "Surface disinfectant 1L", "bottle", 15, 10, 15],
];
for (const [id, sku, nameAr, nameEn, unit, qty, reorder, moveQty] of inventorySeed) {
  await db.query(
    `INSERT INTO "inventory_items" ("id","tenantId","branchId","sku","nameAr","nameEn","unit","quantityOnHand","reorderLevel","updatedAt")
     VALUES ($1,'tenant-demo','branch-demo',$2,$3,$4,$5,$6,$7, now()) ON CONFLICT DO NOTHING`,
    [id, sku, nameAr, nameEn, unit, qty, reorder],
  );
  await db.query(
    `INSERT INTO "stock_movements" ("id","tenantId","itemId","branchId","kind","quantityDelta","reason","recordedById")
     VALUES ($1,'tenant-demo',$2,'branch-demo','IN',$3,'رصيد افتتاحي','user-owner') ON CONFLICT DO NOTHING`,
    [`mov-seed-${id}`, id, moveQty],
  );
}

// Seeded patient document in local storage (same key scheme as the app).
const docDir = path.join(os.tmpdir(), "clinic-saas-documents", "tenant-demo", "pat-demo-1");
await fs.promises.mkdir(docDir, { recursive: true });
await fs.promises.writeFile(
  path.join(docDir, "seed-referral.txt"),
  "SEED-REFERRAL-DOC\nخطاب إحالة تجريبي — بيانات تطوير فقط.\n",
  "utf8",
);
await db.query(
  `INSERT INTO "clinical_documents" ("id","tenantId","patientId","kind","storageKey","mimeType","uploadedById")
   VALUES ('doc-seed-1','tenant-demo','pat-demo-1','referral','tenant-demo/pat-demo-1/seed-referral.txt','text/plain','user-doctor')
   ON CONFLICT DO NOTHING`,
);

await db.end();
console.log("SEED_OK tenant=tenant-demo (noor-dental)");
console.log(`Dev logins (password: ${PASSWORD}):`);
console.log("  owner@noor.test / reception@noor.test / doctor@noor.test / patient@noor.test / lab@noor.test");
console.log("  platform@clinic-saas.local (engineer, no clinic data access)");
console.log(`Today (${today}, Asia/Riyadh): 3 appointments seeded.`);
