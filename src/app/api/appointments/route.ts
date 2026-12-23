import { randomBytes } from "node:crypto";
import { z } from "zod";
import { getCurrentSession } from "@/lib/auth/session";
import { withTenant } from "@/lib/db";
import { assertCan, type Actor } from "@/modules/access/permissions";
import {
  addMinutesToUtcWall,
  hhmmToMinutes,
  riyadhLocalToUtcWall,
  riyadhToday,
  weekdayOfRiyadhDate,
} from "@/modules/appointments/booking-window";
import { queueAppointmentNotification } from "@/lib/notifications/outbox";
import { validateCustomFields } from "@/modules/custom-fields/schema";
import { DENTAL_TEMPLATE, PHYSIOTHERAPY_TEMPLATE } from "@/modules/specialties/templates";

const BodySchema = z
  .object({
    branchId: z.string().min(1),
    doctorId: z.string().min(1),
    serviceId: z.string().min(1),
    date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    startTime: z.string().regex(/^\d{2}:\d{2}$/),
    chiefComplaint: z.string().max(500).optional(),
    patientId: z.string().min(1).optional(),
    newPatient: z
      .object({
        fullName: z.string().min(2).max(200),
        phone: z.string().min(8).max(20),
        consentToTreatmentComms: z.boolean(),
      })
      .optional(),
  })
  .refine((b) => !!b.patientId !== !!b.newPatient, {
    message: "patientId xor newPatient",
  });

function newId(prefix: string): string {
  return `${prefix}_${randomBytes(9).toString("hex")}`;
}

export async function POST(request: Request) {
  const session = await getCurrentSession();
  if (!session?.tenantId) {
    return Response.json({ error: "يلزم تسجيل الدخول" }, { status: 401 });
  }

  let body: z.infer<typeof BodySchema>;
  try {
    body = BodySchema.parse(await request.json());
  } catch {
    return Response.json({ error: "بيانات الحجز غير مكتملة أو غير صحيحة" }, { status: 400 });
  }

  const actor: Actor = {
    userId: session.userId,
    tenantId: session.tenantId,
    role: session.role,
    branchIds: session.branchIds,
  };

  const isPatientSelf =
    session.role === "PATIENT" &&
    !!body.patientId &&
    body.patientId === session.patientRecordId &&
    !body.newPatient;
  if (session.role === "PATIENT" && !isPatientSelf) {
    return Response.json({ error: "يمكنك الحجز لملفك الشخصي فقط" }, { status: 403 });
  }
  if (!isPatientSelf) {
    try {
      assertCan(actor, "appointment:create", {
        tenantId: session.tenantId,
        branchId: body.branchId,
      });
    } catch {
      return Response.json({ error: "ليست لديك صلاحية إنشاء المواعيد" }, { status: 403 });
    }
  }

  const tenantId = session.tenantId;

  try {
    const appointmentId = await withTenant(tenantId, async (client) => {
      const serviceRes = await client.query<{
        price: string;
        duration_minutes: number;
        specialty_code: string;
      }>(
        `SELECT "price", "durationMinutes" AS duration_minutes,
                sp."code" AS specialty_code
         FROM "services" s JOIN "specialties" sp ON sp."id" = s."specialtyId"
         WHERE s."id" = $1 AND s."isActive"`,
        [body.serviceId],
      );
      const service = serviceRes.rows[0];
      if (!service) throw Object.assign(new Error("service_not_found"), { status: 422 });

      const doctorRes = await client.query(
        `SELECT "id" FROM "doctor_profiles" WHERE "id" = $1`,
        [body.doctorId],
      );
      if (!doctorRes.rows[0]) throw Object.assign(new Error("doctor_not_found"), { status: 422 });

      // Validate optional chief complaint against the specialty template.
      const template =
        service.specialty_code === "PHYSIOTHERAPY"
          ? PHYSIOTHERAPY_TEMPLATE
          : DENTAL_TEMPLATE;
      const customFields: Record<string, unknown> = {};
      if (body.chiefComplaint?.trim()) {
        customFields.chiefComplaint = body.chiefComplaint.trim();
        const valid = validateCustomFields(template.appointmentCustomFields, customFields);
        if (!valid.ok) throw Object.assign(new Error("invalid_custom_field"), { status: 422 });
      }

      // Reject bookings in the past (clinic-local Riyadh time).
      const today = riyadhToday();
      const nowParts = new Intl.DateTimeFormat("en-GB", {
        timeZone: "Asia/Riyadh",
        hour: "2-digit",
        minute: "2-digit",
        hourCycle: "h23",
      }).format(new Date());
      if (body.date < today || (body.date === today && body.startTime <= nowParts)) {
        throw Object.assign(new Error("past_time"), { status: 422 });
      }

      // Schedule guard (weekly hours + leave/day-off exceptions).
      const startMinute = hhmmToMinutes(body.startTime);
      const endMinute = startMinute + service.duration_minutes;
      const weekday = weekdayOfRiyadhDate(body.date);

      const sched = await client.query<{ start_minute: number; end_minute: number }>(
        `SELECT "startMinute" AS start_minute, "endMinute" AS end_minute
         FROM "doctor_schedules"
         WHERE "doctorId" = $1 AND "branchId" = $2 AND "weekday" = $3`,
        [body.doctorId, body.branchId, weekday],
      );
      const exc = await client.query<{ type: string }>(
        `SELECT "type" FROM "schedule_exceptions"
         WHERE "doctorId" = $1 AND "branchId" = $2 AND "date" = $3
           AND "type" IN ('LEAVE','DAY_OFF')`,
        [body.doctorId, body.branchId, body.date],
      );
      if (
        exc.rows[0] ||
        !sched.rows[0] ||
        startMinute < sched.rows[0].start_minute ||
        endMinute > sched.rows[0].end_minute
      ) {
        throw Object.assign(new Error("outside_schedule"), { status: 422 });
      }

      // Patient: existing or newly created (with consent capture).
      let patientId = body.patientId;
      if (body.newPatient) {
        patientId = newId("pat");
        await client.query(
          `INSERT INTO "patients" ("id","tenantId","fullName","phone","updatedAt")
           VALUES ($1,$2,$3,$4, now())`,
          [patientId, tenantId, body.newPatient.fullName, body.newPatient.phone],
        );
        await client.query(
          `INSERT INTO "patient_branches" ("patientId","branchId") VALUES ($1,$2)
           ON CONFLICT DO NOTHING`,
          [patientId, body.branchId],
        );
        await client.query(
          `INSERT INTO "consents" ("id","tenantId","patientId","type","status","source","capturedById","withdrawnAt")
           VALUES ($1,$2,$3,'TREATMENT_COMMS',$4,'booking',$5,$6)`,
          [
            newId("consent"),
            tenantId,
            patientId,
            body.newPatient.consentToTreatmentComms ? "GRANTED" : "WITHDRAWN",
            session.userId,
            body.newPatient.consentToTreatmentComms ? null : new Date(),
          ],
        );
      } else {
        const pat = await client.query(
          `SELECT "id" FROM "patients" WHERE "id" = $1`,
          [patientId],
        );
        if (!pat.rows[0]) throw Object.assign(new Error("patient_not_found"), { status: 422 });
        if (session.role === "PATIENT") {
          const linked = await client.query(
            `SELECT "branchId" FROM "patient_branches"
             WHERE "patientId" = $1 AND "branchId" = $2`,
            [patientId, body.branchId],
          );
          if (!linked.rows[0]) {
            throw Object.assign(new Error("forbidden:branch_not_linked"), { status: 403 });
          }
        }
      }

      const startsAt = riyadhLocalToUtcWall(body.date, body.startTime);
      const endsAt = addMinutesToUtcWall(startsAt, service.duration_minutes);
      const id = newId("appt");

      await client.query(
        `INSERT INTO "appointments"
         ("id","tenantId","branchId","patientId","doctorId","serviceId","startsAt","endsAt","status","priceSnapshot","durationMinutesSnapshot","bookedById","customFields","updatedAt")
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,'BOOKED',$9,$10,$11,$12, now())`,
        [
          id,
          tenantId,
          body.branchId,
          patientId,
          body.doctorId,
          body.serviceId,
          startsAt,
          endsAt,
          service.price,
          service.duration_minutes,
          session.userId,
          JSON.stringify(customFields),
        ],
      );
      await client.query(
        `INSERT INTO "appointment_transitions" ("id","tenantId","appointmentId","fromStatus","toStatus","reason","actorId")
         VALUES ($1,$2,$3,'BOOKED','BOOKED','created',$4)`,
        [newId("tr"), tenantId, id, session.userId],
      );
      const nowUtcWall = new Date().toISOString().slice(0, 19);
      await queueAppointmentNotification(client, {
        tenantId,
        patientId: patientId as string,
        appointmentId: id,
        code: "appointment_created",
        scheduledAtUtcWall: nowUtcWall,
      });
      await queueAppointmentNotification(client, {
        tenantId,
        patientId: patientId as string,
        appointmentId: id,
        code: "appointment_reminder",
        scheduledAtUtcWall: addMinutesToUtcWall(startsAt, -24 * 60),
      });
      return id;
    });

    return Response.json({ ok: true, id: appointmentId }, { status: 201 });
  } catch (err) {
    const e = err as Error & { status?: number; code?: string };
    if (e.code === "23P01") {
      return Response.json(
        { error: "هذا الوقت محجوز لهذا الطبيب، اختر وقتاً آخر" },
        { status: 409 },
      );
    }
    if (e.message.startsWith("forbidden")) {
      return Response.json({ error: "هذا الفرع ليس ضمن فروع ملفك" }, { status: 403 });
    }
    if (e.message === "past_time") {
      return Response.json({ error: "لا يمكن الحجز في وقت مضى" }, { status: 422 });
    }
    if (e.message === "outside_schedule") {
      return Response.json(
        { error: "الوقت خارج دوام الطبيب في هذا الفرع أو في يوم إجازة" },
        { status: 422 },
      );
    }
    if (e.status === 422) {
      return Response.json({ error: "بيانات الحجز لا تطابق خدمات العيادة" }, { status: 422 });
    }
    console.error("booking failed", err);
    return Response.json({ error: "تعذّر إنشاء الحجز حالياً" }, { status: 500 });
  }
}
