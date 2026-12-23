// Notification + waitlist worker (no external provider needed).
// Every cycle (default 30s):
//   1. Expires overdue waitlist offers and promotes the next match.
//   2. Marks due IN_APP deliveries SENT.
//   3. Leaves WHATSAPP/SMS PENDING (real adapters plug in here later).
// Runs as the owner connection (cross-tenant jobs); delivery rows and
// consent checks were already created transactionally in the outbox.
//
// Usage: npm run worker:notifications
// Env: WORKER_INTERVAL_MS (default 30000), DATABASE_URL (owner, required
// outside local dev; falls back to the local embedded dev DB).

import { randomBytes } from "node:crypto";
import { Client } from "pg";

const INTERVAL_MS = Number(process.env.WORKER_INTERVAL_MS ?? 30_000);
const connectionString =
  process.env.DATABASE_URL ??
  "postgresql://clinic:clinic123@127.0.0.1:55433/clinic_saas";

const db = new Client({ connectionString });
await db.connect();
console.log(`[worker] connected, interval=${INTERVAL_MS}ms`);

function wallNow() {
  return new Date().toISOString().slice(0, 19);
}

async function expireOffersAndPromote() {
  const due = await db.query(
    `SELECT "id", "tenantId", "branchId",
            "proposedStartsAt"::text AS proposed_starts_at,
            "proposedDoctorId" AS proposed_doctor_id,
            "proposedServiceId" AS proposed_service_id,
            "proposedAppointmentId" AS proposed_appointment_id
     FROM "waitlist_entries"
     WHERE "status" = 'OFFERED' AND "offerExpiresAt" IS NOT NULL
       AND "offerExpiresAt" <= $1::timestamp`,
    [wallNow()],
  );

  for (const entry of due.rows) {
    await db.query(
      `UPDATE "waitlist_entries" SET "status"='EXPIRED', "updatedAt"=now() WHERE "id"=$1`,
      [entry.id],
    );
    if (entry.proposed_starts_at && entry.proposed_doctor_id && entry.proposed_service_id) {
      await promoteNext(entry);
    }
  }
  return due.rows.length;
}

async function promoteNext(slot) {
  const instant = new Date(`${slot.proposed_starts_at.replace(" ", "T")}Z`);
  if (instant.getTime() <= Date.now()) return null;
  const date = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Riyadh",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(instant);
  const time = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Riyadh",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).format(instant);
  const [hh, mm] = time.split(":").map(Number);
  const startMinute = hh * 60 + mm;

  const res = await db.query(
    `SELECT "id", "patientId" AS patient_id
     FROM "waitlist_entries"
     WHERE "tenantId" = $6 AND "status" = 'WAITING' AND "branchId" = $1
       AND ("doctorId" IS NULL OR "doctorId" = $2)
       AND ("serviceId" IS NULL OR "serviceId" = $3)
       AND ("preferredDate" IS NULL OR "preferredDate" = $4::date)
       AND ("windowStartMinute" IS NULL OR ($5 >= "windowStartMinute" AND $5 < "windowEndMinute"))
     ORDER BY "createdAt" ASC LIMIT 1`,
    [slot.branchId, slot.proposed_doctor_id, slot.proposed_service_id, date, startMinute, slot.tenantId],
  );
  const next = res.rows[0];
  if (!next) return null;

  const consent = await db.query(
    `SELECT "status" FROM "consents"
     WHERE "patientId" = $1 AND "type" = 'TREATMENT_COMMS'
     ORDER BY "grantedAt" DESC LIMIT 1`,
    [next.patient_id],
  );
  const granted = consent.rows[0]?.status === "GRANTED";
  const expiresAt = new Date(
    Math.min(Date.now() + 24 * 3600 * 1000, instant.getTime()),
  )
    .toISOString()
    .slice(0, 19);

  await db.query(
    `UPDATE "waitlist_entries" SET "status"='OFFERED',
       "proposedStartsAt"=$2, "proposedDoctorId"=$3, "proposedServiceId"=$4,
       "proposedAppointmentId"=$5, "offerExpiresAt"=$6, "updatedAt"=now()
     WHERE "id"=$1`,
    [
      next.id,
      slot.proposed_starts_at,
      slot.proposed_doctor_id,
      slot.proposed_service_id,
      slot.proposed_appointment_id ?? slot.id,
      expiresAt,
    ],
  );

  const payload = JSON.stringify({
    code: "waitlist_offer",
    appointmentId: slot.proposed_appointment_id ?? slot.id,
  });
  await db.query(
    `INSERT INTO "notification_deliveries"
     ("id","tenantId","patientId","channel","status","payload","scheduledAt","sentAt")
     VALUES ($1,$2,$3,'IN_APP',$4,$5,$6,$7)`,
    [
      `ndl_${randomBytes(9).toString("hex")}`,
      slot.tenantId,
      next.patient_id,
      granted ? "SENT" : "SKIPPED_NO_CONSENT",
      payload,
      wallNow(),
      granted ? new Date().toISOString() : null,
    ],
  );
  await db.query(
    `INSERT INTO "notification_deliveries"
     ("id","tenantId","patientId","channel","status","payload","scheduledAt")
     VALUES ($1,$2,$3,'WHATSAPP','PENDING',$4,$5)`,
    [
      `ndl_${randomBytes(9).toString("hex")}`,
      slot.tenantId,
      next.patient_id,
      payload,
      wallNow(),
    ],
  );
  return next.id;
}

async function deliverDueInApp() {
  const res = await db.query(
    `UPDATE "notification_deliveries" SET "status"='SENT', "sentAt"=now()
     WHERE "channel" = 'IN_APP' AND "status" = 'PENDING' AND "scheduledAt" <= $1::timestamp`,
    [wallNow()],
  );
  return res.rowCount ?? 0;
}

async function cycle() {
  try {
    const expired = await expireOffersAndPromote();
    const sent = await deliverDueInApp();
    if (expired > 0 || sent > 0) {
      console.log(`[worker] expired=${expired} inAppSent=${sent} at ${new Date().toISOString()}`);
    }
  } catch (err) {
    console.error("[worker] cycle failed:", err.message);
  }
}

await cycle();
const timer = setInterval(cycle, INTERVAL_MS);
let stopping = false;
async function stop() {
  if (stopping) return;
  stopping = true;
  clearInterval(timer);
  await db.end().catch(() => undefined);
  process.exit(0);
}
process.on("SIGINT", stop);
process.on("SIGTERM", stop);
