import { z } from "zod";
import { getCurrentSession } from "@/lib/auth/session";
import { withTenant } from "@/lib/db";
import { queueAppointmentNotification } from "@/lib/notifications/outbox";
import { riyadhToday } from "@/modules/appointments/booking-window";
import { validateSlot } from "@/lib/waitlist/schedule-check";

const BodySchema = z.object({
  doctorId: z.string().min(1),
  serviceId: z.string().min(1),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  startTime: z.string().regex(/^\d{2}:\d{2}$/),
});

const STAFF_ROLES = ["OWNER", "CLINIC_ADMIN", "RECEPTION"];

export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const session = await getCurrentSession();
  if (!session?.tenantId) {
    return Response.json({ error: "يلزم تسجيل الدخول" }, { status: 401 });
  }
  if (!STAFF_ROLES.includes(session.role) && session.role !== "DOCTOR") {
    return Response.json({ error: "ليست لديك صلاحية عرض موعد" }, { status: 403 });
  }
  const { id } = await params;
  let body: z.infer<typeof BodySchema>;
  try {
    body = BodySchema.parse(await request.json());
  } catch {
    return Response.json({ error: "بيانات العرض غير صحيحة" }, { status: 400 });
  }
  const tenantId = session.tenantId;

  try {
    await withTenant(tenantId, async (client) => {
      const res = await client.query<{
        status: string; branch_id: string; patient_id: string;
      }>(
        `SELECT "status", "branchId" AS branch_id, "patientId" AS patient_id
         FROM "waitlist_entries" WHERE "id" = $1 FOR UPDATE`,
        [id],
      );
      const entry = res.rows[0];
      if (!entry) throw Object.assign(new Error("not_found"), { status: 404 });
      if (entry.status !== "WAITING") {
        throw Object.assign(new Error("invalid_status"), { status: 422 });
      }
      if (body.date < riyadhToday()) {
        throw Object.assign(new Error("past_time"), { status: 422 });
      }
      const slot = await validateSlot(client, {
        doctorId: body.doctorId,
        branchId: entry.branch_id,
        serviceId: body.serviceId,
        date: body.date,
        startTime: body.startTime,
      });
      const expiryInstant = Math.min(
        Date.now() + 24 * 3600 * 1000,
        new Date(`${slot.startsAt}Z`).getTime(),
      );
      await client.query(
        `UPDATE "waitlist_entries" SET "status"='OFFERED',
           "proposedStartsAt"=$2, "proposedDoctorId"=$3, "proposedServiceId"=$4,
           "proposedAppointmentId"=NULL, "offerExpiresAt"=$5, "updatedAt"=now()
         WHERE "id"=$1`,
        [
          id, slot.startsAt, body.doctorId, body.serviceId,
          new Date(expiryInstant).toISOString().slice(0, 19),
        ],
      );
      await queueAppointmentNotification(client, {
        tenantId,
        patientId: entry.patient_id,
        appointmentId: id,
        code: "waitlist_offer",
        scheduledAtUtcWall: new Date().toISOString().slice(0, 19),
      });
    });
    return Response.json({ ok: true });
  } catch (err) {
    const e = err as Error & { status?: number };
    if (e.status === 404) return Response.json({ error: "طلب القائمة غير موجود" }, { status: 404 });
    if (e.message === "outside_schedule") {
      return Response.json({ error: "الوقت المقترح خارج دوام الطبيب" }, { status: 422 });
    }
    if (e.status === 422) {
      return Response.json(
        { error: e.message === "past_time" ? "لا يمكن عرض وقت مضى" : "حالة طلب القائمة لا تسمح بالعرض" },
        { status: 422 },
      );
    }
    console.error("waitlist offer failed", err);
    return Response.json({ error: "تعذّر تسجيل العرض" }, { status: 500 });
  }
}
