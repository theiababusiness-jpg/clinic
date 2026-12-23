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

  // Resolve the active clinic template snapshot (fallback: built-in text).
  // Frozen into the payload so later template edits never rewrite history.
  const templateRes = await client.query<{ body: string; subject: string | null }>(
    `SELECT "body", "subject" FROM "notification_templates"
     WHERE "tenantId" = $1 AND "code" = $2 AND "channel" = 'IN_APP'
       AND "language" = 'ar' AND "isActive"
     ORDER BY "version" DESC LIMIT 1`,
    [input.tenantId, input.code],
  );
  const templateBody =
    templateRes.rows[0]?.body ??
    ({
      appointment_created: "تم تأكيد حجز موعدك. نراك قريباً بإذن الله.",
      appointment_reminder: "تذكير: لديك موعد قادم في العيادة.",
      appointment_cancelled: "تم إلغاء موعدك. تواصل معنا لإعادة الحجز إن رغبت.",
      waitlist_offer: "توفر موعد جديد يناسب طلبك — راجع بوابتك للقبول.",
      no_show_followup: "لم نتمكن من استقبالك في موعدك الأخير. يسعدنا إعادة حجزك.",
      lab_result_ready: "نتيجة المختبر الخاصة بك جاهزة في بوابتك.",
    } satisfies Record<string, string>)[input.code];

  const payload = JSON.stringify({
    code: input.code,
    appointmentId: input.appointmentId,
    body: templateBody,
    subject: templateRes.rows[0]?.subject ?? null,
  });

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
