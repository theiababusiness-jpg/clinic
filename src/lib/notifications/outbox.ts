import { randomBytes } from "node:crypto";
import type { DbClient } from "@/lib/db";

/**
 * Transactional outbox for appointment notifications.
 * - Consent gate: TREATMENT_COMMS must be effectively GRANTED, otherwise a
 *   single SKIPPED_NO_CONSENT row is recorded and nothing is sent.
 * - IN_APP is marked SENT immediately (patient portal reads it later);
 *   WHATSAPP stays PENDING until a real provider adapter dispatches it.
 * - Payload carries only a template code + appointment id: no clinical
 *   details, no free text, by policy.
 */
export async function queueAppointmentNotification(
  client: DbClient,
  input: {
    tenantId: string;
    patientId: string;
    appointmentId: string;
    code:
      | "appointment_created"
      | "appointment_reminder"
      | "appointment_cancelled"
      | "waitlist_offer"
      | "no_show_followup"
      | "lab_result_ready";
    scheduledAtUtcWall: string;
  },
): Promise<void> {
  const consentRes = await client.query<{ status: string }>(
    `SELECT "status" FROM "consents"
     WHERE "patientId" = $1 AND "type" = 'TREATMENT_COMMS'
     ORDER BY "grantedAt" DESC LIMIT 1`,
    [input.patientId],
  );
  const granted = consentRes.rows[0]?.status === "GRANTED";
  const payload = JSON.stringify({ code: input.code, appointmentId: input.appointmentId });

  if (!granted) {
    await client.query(
      `INSERT INTO "notification_deliveries"
       ("id","tenantId","patientId","channel","status","payload","scheduledAt")
       VALUES ($1,$2,$3,'IN_APP','SKIPPED_NO_CONSENT',$4,$5)`,
      [
        `ndl_${randomBytes(9).toString("hex")}`,
        input.tenantId,
        input.patientId,
        payload,
        input.scheduledAtUtcWall,
      ],
    );
    return;
  }

  await client.query(
    `INSERT INTO "notification_deliveries"
     ("id","tenantId","patientId","channel","status","payload","scheduledAt","sentAt")
     VALUES ($1,$2,$3,'IN_APP','SENT',$4,$5, now())`,
    [
      `ndl_${randomBytes(9).toString("hex")}`,
      input.tenantId,
      input.patientId,
      payload,
      input.scheduledAtUtcWall,
    ],
  );
  await client.query(
    `INSERT INTO "notification_deliveries"
     ("id","tenantId","patientId","channel","status","payload","scheduledAt")
     VALUES ($1,$2,$3,'WHATSAPP','PENDING',$4,$5)`,
    [
      `ndl_${randomBytes(9).toString("hex")}`,
      input.tenantId,
      input.patientId,
      payload,
      input.scheduledAtUtcWall,
    ],
  );
}
