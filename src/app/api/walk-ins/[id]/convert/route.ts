import { randomBytes } from "node:crypto";
import { z } from "zod";
import { actorFromSession } from "@/lib/auth/actor";
import { getCurrentSession } from "@/lib/auth/session";
import { withTenant } from "@/lib/db";
import { assertCan } from "@/modules/access/permissions";
import { addMinutesToUtcWall, riyadhToday } from "@/modules/appointments/booking-window";
import { validateSlot } from "@/lib/waitlist/schedule-check";

const BodySchema = z.object({
  doctorId: z.string().min(1),
  serviceId: z.string().min(1),
  startTime: z.string().regex(/^\d{2}:\d{2}$/),
  // Optional explicit date (defaults to today Riyadh). Useful after hours
  // to pre-book the converted walk-in for the next shift.
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
});

export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const session = await getCurrentSession();
  if (!session?.tenantId) {
    return Response.json({ error: "يلزم تسجيل الدخول" }, { status: 401 });
  }
  const { id } = await params;
  let body: z.infer<typeof BodySchema>;
  try {
    body = BodySchema.parse(await request.json());
  } catch {
    return Response.json({ error: "بيانات الكشف غير صحيحة" }, { status: 400 });
  }
  const tenantId = session.tenantId;

  try {
    const appointmentId = await withTenant(tenantId, async (client) => {
      const res = await client.query<{
        status: string; patient_id: string; branch_id: string;
        doctor_id: string | null; service_id: string | null;
      }>(
        `SELECT "status", "patientId" AS patient_id, "branchId" AS branch_id,
                "doctorId" AS doctor_id, "serviceId" AS service_id
         FROM "walk_ins" WHERE "id" = $1 FOR UPDATE`,
        [id],
      );
      const entry = res.rows[0];
      if (!entry) throw Object.assign(new Error("not_found"), { status: 404 });
      if (entry.status !== "CALLED" && entry.status !== "WAITING") {
        throw Object.assign(new Error("invalid_status"), { status: 422 });
      }
      assertCan(actorFromSession(session), "appointment:create", {
        tenantId,
        branchId: entry.branch_id,
      });
      if (session.role === "DOCTOR") {
        const own = await client.query<{ id: string }>(
          `SELECT "id" FROM "doctor_profiles" WHERE "userId" = $1`,
          [session.userId],
        );
        if (own.rows[0]?.id !== body.doctorId) {
          throw Object.assign(new Error("forbidden:not_own"), { status: 403 });
        }
      }

      const today = body.date && body.date >= riyadhToday() ? body.date : riyadhToday();
      let slot;
      try {
        slot = await validateSlot(client, {
          doctorId: body.doctorId,
          branchId: entry.branch_id,
          serviceId: body.serviceId,
          date: today,
          startTime: body.startTime,
        });
      } catch (e) {
        const err = e as Error & { status?: number };
        if (err.message === "outside_schedule") {
          throw Object.assign(new Error("outside_schedule"), { status: 422 });
        }
        throw e;
      }
      if (slot.startsAt < new Date().toISOString().slice(0, 19)) {
        throw Object.assign(new Error("past_time"), { status: 422 });
      }

      const newApptId = `appt_${randomBytes(9).toString("hex")}`;
      await client.query(
        `INSERT INTO "appointments"
         ("id","tenantId","branchId","patientId","doctorId","serviceId","startsAt","endsAt","status","priceSnapshot","durationMinutesSnapshot","bookedById","updatedAt")
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,'ARRIVED',$9,$10,$11, now())`,
        [
          newApptId, tenantId, entry.branch_id, entry.patient_id,
          body.doctorId, body.serviceId, slot.startsAt,
          addMinutesToUtcWall(slot.startsAt, slot.durationMinutes),
          slot.price, slot.durationMinutes, session.userId,
        ],
      );
      await client.query(
        `INSERT INTO "appointment_transitions" ("id","tenantId","appointmentId","fromStatus","toStatus","reason","actorId")
         VALUES ($1,$2,$3,'BOOKED','ARRIVED','walk_in_converted',$4)`,
        [`tr_${randomBytes(9).toString("hex")}`, tenantId, newApptId, session.userId],
      );
      await client.query(
        `UPDATE "walk_ins" SET "status"='IN_CONSULTATION', "appointmentId"=$2,
           "doctorId"=$3, "serviceId"=$4 WHERE "id"=$1`,
        [id, newApptId, body.doctorId, body.serviceId],
      );
      return newApptId;
    });
    return Response.json({ ok: true, appointmentId }, { status: 201 });
  } catch (err) {
    const e = err as Error & { status?: number; code?: string };
    if (e.status === 404) return Response.json({ error: "سجل الحضور غير موجود" }, { status: 404 });
    if (e.message.startsWith("forbidden")) {
      return Response.json({ error: "ليست لديك صلاحية تحويل هذا الحضور لكشف" }, { status: 403 });
    }
    if (e.code === "23P01") {
      return Response.json({ error: "هذا الوقت محجوز أصلاً لهذا الطبيب" }, { status: 409 });
    }
    if (e.status === 422) {
      const arabic =
        e.message === "outside_schedule"
          ? "الوقت خارج دوام الطبيب اليوم"
          : e.message === "past_time"
            ? "لا يمكن التحويل لوقت مضى"
            : "حالة الحضور لا تسمح بالتحويل";
      return Response.json({ error: arabic }, { status: 422 });
    }
    console.error("walk-in convert failed", err);
    return Response.json({ error: "تعذّر تحويل الحضور لكشف" }, { status: 500 });
  }
}
