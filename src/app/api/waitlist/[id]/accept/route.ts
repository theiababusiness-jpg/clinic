import { randomBytes } from "node:crypto";
import { getCurrentSession } from "@/lib/auth/session";
import { withTenant } from "@/lib/db";
import { queueAppointmentNotification } from "@/lib/notifications/outbox";
import { addMinutesToUtcWall } from "@/modules/appointments/booking-window";
import {
  riyadhPartsFromUtcWall,
  validateSlot,
} from "@/lib/waitlist/schedule-check";

const STAFF_ROLES = ["OWNER", "CLINIC_ADMIN", "RECEPTION"];

export async function POST(
  _request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const session = await getCurrentSession();
  if (!session?.tenantId) {
    return Response.json({ error: "يلزم تسجيل الدخول" }, { status: 401 });
  }
  const { id } = await params;
  const tenantId = session.tenantId;

  try {
    const appointmentId = await withTenant(tenantId, async (client) => {
      const res = await client.query<{
        status: string; patient_id: string; branch_id: string;
        proposed_starts_at: string | null; proposed_doctor_id: string | null;
        proposed_service_id: string | null; offer_expires_at: string | null;
      }>(
        `SELECT "status", "patientId" AS patient_id, "branchId" AS branch_id,
                "proposedStartsAt"::text AS proposed_starts_at,
                "proposedDoctorId" AS proposed_doctor_id,
                "proposedServiceId" AS proposed_service_id,
                "offerExpiresAt"::text AS offer_expires_at
         FROM "waitlist_entries" WHERE "id" = $1 FOR UPDATE`,
        [id],
      );
      const entry = res.rows[0];
      if (!entry) throw Object.assign(new Error("not_found"), { status: 404 });

      const isOwnPatient =
        session.role === "PATIENT" && session.patientRecordId === entry.patient_id;
      if (!isOwnPatient && !STAFF_ROLES.includes(session.role)) {
        throw Object.assign(new Error("forbidden"), { status: 403 });
      }
      if (entry.status !== "OFFERED" || !entry.proposed_starts_at || !entry.proposed_doctor_id || !entry.proposed_service_id) {
        throw Object.assign(new Error("invalid_status"), { status: 422 });
      }
      const nowWall = new Date().toISOString().slice(0, 19);
      if (entry.offer_expires_at && entry.offer_expires_at <= nowWall) {
        await client.query(
          `UPDATE "waitlist_entries" SET "status"='EXPIRED', "updatedAt"=now() WHERE "id"=$1`,
          [id],
        );
        throw Object.assign(new Error("offer_expired"), { status: 422 });
      }

      const { date, time } = riyadhPartsFromUtcWall(entry.proposed_starts_at);
      const slot = await validateSlot(client, {
        doctorId: entry.proposed_doctor_id,
        branchId: entry.branch_id,
        serviceId: entry.proposed_service_id,
        date,
        startTime: time,
      });
      const proposedNormalized = entry.proposed_starts_at.replace(" ", "T").slice(0, 19);
      if (slot.startsAt !== proposedNormalized) {
        throw Object.assign(new Error("slot_mismatch"), { status: 422 });
      }

      const newApptId = `appt_${randomBytes(9).toString("hex")}`;
      await client.query(
        `INSERT INTO "appointments"
         ("id","tenantId","branchId","patientId","doctorId","serviceId","startsAt","endsAt","status","priceSnapshot","durationMinutesSnapshot","bookedById","updatedAt")
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,'BOOKED',$9,$10,$11, now())`,
        [
          newApptId, tenantId, entry.branch_id, entry.patient_id,
          entry.proposed_doctor_id, entry.proposed_service_id,
          slot.startsAt, slot.endsAt, slot.price, slot.durationMinutes, session.userId,
        ],
      );
      await client.query(
        `INSERT INTO "appointment_transitions" ("id","tenantId","appointmentId","fromStatus","toStatus","reason","actorId")
         VALUES ($1,$2,$3,'BOOKED','BOOKED','waitlist_accepted',$4)`,
        [`tr_${randomBytes(9).toString("hex")}`, tenantId, newApptId, session.userId],
      );
      await client.query(
        `UPDATE "waitlist_entries" SET "status"='BOOKED', "bookedAppointmentId"=$2, "updatedAt"=now() WHERE "id"=$1`,
        [id, newApptId],
      );
      await queueAppointmentNotification(client, {
        tenantId,
        patientId: entry.patient_id,
        appointmentId: newApptId,
        code: "appointment_created",
        scheduledAtUtcWall: new Date().toISOString().slice(0, 19),
      });
      await queueAppointmentNotification(client, {
        tenantId,
        patientId: entry.patient_id,
        appointmentId: newApptId,
        code: "appointment_reminder",
        scheduledAtUtcWall: addMinutesToUtcWall(slot.startsAt, -24 * 60),
      });
      return newApptId;
    });
    return Response.json({ ok: true, appointmentId }, { status: 201 });
  } catch (err) {
    const e = err as Error & { status?: number; code?: string };
    if (e.status === 404) return Response.json({ error: "طلب القائمة غير موجود" }, { status: 404 });
    if (e.message === "forbidden") {
      return Response.json({ error: "ليست لديك صلاحية قبول هذا العرض" }, { status: 403 });
    }
    if (e.code === "23P01") {
      return Response.json({ error: "الوقت لم يعد متاحاً، حجز شخص آخر أسبق" }, { status: 409 });
    }
    if (e.status === 422) {
      const arabic =
        e.message === "offer_expired"
          ? "انتهى وقت عرض الموعد"
          : e.message === "outside_schedule"
            ? "الوقت المعروض خارج الدوام"
            : "حالة طلب القائمة لا تسمح بالقبول";
      return Response.json({ error: arabic }, { status: 422 });
    }
    console.error("waitlist accept failed", err);
    return Response.json({ error: "تعذّر قبول العرض" }, { status: 500 });
  }
}
