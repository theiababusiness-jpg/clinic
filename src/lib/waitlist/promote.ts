import { randomBytes } from "node:crypto";
import type { DbClient } from "@/lib/db";
import { queueAppointmentNotification } from "@/lib/notifications/outbox";
import { riyadhPartsFromUtcWall } from "./schedule-check";

/**
 * Offers a freed slot to the earliest matching WAITING entry (FIFO).
 * Matching: same branch, doctor/service compatible (null = any),
 * preferred date equal (null = any), and slot start inside the
 * preferred window when one is set. Consent is re-checked by the
 * outbox helper before any notification is queued.
 */
export async function promoteNextForSlot(
  client: DbClient,
  slot: {
    tenantId: string;
    branchId: string;
    doctorId: string;
    serviceId: string;
    startsAtUtcWall: string;
    referenceAppointmentId: string;
  },
): Promise<string | null> {
  const { date, time } = riyadhPartsFromUtcWall(slot.startsAtUtcWall);
  const slotInstant = new Date(`${slot.startsAtUtcWall}Z`);
  if (slotInstant.getTime() <= Date.now()) return null;

  const [hh, mm] = time.split(":").map(Number);
  const startMinute = hh * 60 + mm;

  const res = await client.query<{
    id: string;
    patient_id: string;
    service_id: string | null;
  }>(
    `SELECT "id", "patientId" AS patient_id, "serviceId" AS service_id
     FROM "waitlist_entries"
     WHERE "status" = 'WAITING'
       AND "branchId" = $1
       AND ("doctorId" IS NULL OR "doctorId" = $2)
       AND ("serviceId" IS NULL OR "serviceId" = $3)
       AND ("preferredDate" IS NULL OR "preferredDate" = $4::date)
       AND (
         "windowStartMinute" IS NULL
         OR ($5 >= "windowStartMinute" AND $5 < "windowEndMinute")
       )
     ORDER BY "createdAt" ASC
     LIMIT 1
     FOR UPDATE`,
    [slot.branchId, slot.doctorId, slot.serviceId, date, startMinute],
  );
  const entry = res.rows[0];
  if (!entry) return null;

  const expiryInstant = Math.min(
    Date.now() + 24 * 3600 * 1000,
    slotInstant.getTime(),
  );
  const expiresAt = new Date(expiryInstant).toISOString().slice(0, 19);

  await client.query(
    `UPDATE "waitlist_entries" SET
       "status" = 'OFFERED',
       "proposedStartsAt" = $2,
       "proposedDoctorId" = $3,
       "proposedServiceId" = $4,
       "proposedAppointmentId" = $5,
       "offerExpiresAt" = $6,
       "updatedAt" = now()
     WHERE "id" = $1`,
    [
      entry.id,
      slot.startsAtUtcWall,
      slot.doctorId,
      slot.serviceId,
      slot.referenceAppointmentId,
      expiresAt,
    ],
  );

  await queueAppointmentNotification(client, {
    tenantId: slot.tenantId,
    patientId: entry.patient_id,
    appointmentId: slot.referenceAppointmentId,
    code: "waitlist_offer",
    scheduledAtUtcWall: new Date().toISOString().slice(0, 19),
  });

  return entry.id;
}

export function newWaitlistId(prefix: string): string {
  return `${prefix}_${randomBytes(9).toString("hex")}`;
}
