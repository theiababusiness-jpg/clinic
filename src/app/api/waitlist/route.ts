import { randomBytes } from "node:crypto";
import { z } from "zod";
import { actorFromSession } from "@/lib/auth/actor";
import { getCurrentSession } from "@/lib/auth/session";
import { withTenant } from "@/lib/db";
import { assertCan } from "@/modules/access/permissions";
import { hhmmToMinutes } from "@/modules/appointments/booking-window";

const BodySchema = z
  .object({
    patientId: z.string().min(1),
    branchId: z.string().min(1),
    doctorId: z.string().min(1).optional(),
    serviceId: z.string().min(1).optional(),
    preferredDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
    windowStart: z.string().regex(/^\d{2}:\d{2}$/).optional(),
    windowEnd: z.string().regex(/^\d{2}:\d{2}$/).optional(),
    notes: z.string().max(500).optional(),
  })
  .refine((b) => (b.windowStart === undefined) === (b.windowEnd === undefined), {
    message: "window both or neither",
  })
  .refine(
    (b) =>
      !b.windowStart || !b.windowEnd || hhmmToMinutes(b.windowEnd) > hhmmToMinutes(b.windowStart),
    { message: "window order" },
  );

const CREATE_ROLES = ["OWNER", "CLINIC_ADMIN", "RECEPTION", "DOCTOR"];

export async function POST(request: Request) {
  const session = await getCurrentSession();
  if (!session?.tenantId) {
    return Response.json({ error: "يلزم تسجيل الدخول" }, { status: 401 });
  }
  if (!CREATE_ROLES.includes(session.role)) {
    return Response.json({ error: "ليست لديك صلاحية إضافة لقائمة الانتظار" }, { status: 403 });
  }
  let body: z.infer<typeof BodySchema>;
  try {
    body = BodySchema.parse(await request.json());
  } catch {
    return Response.json({ error: "بيانات القائمة غير صحيحة" }, { status: 400 });
  }
  const tenantId = session.tenantId;
  try {
    assertCan(actorFromSession(session), "appointment:read", {
      tenantId,
      branchId: body.branchId,
      patientId: body.patientId,
    });
  } catch {
    return Response.json({ error: "الفرع أو المريض خارج نطاق صلاحيتك" }, { status: 403 });
  }

  try {
    const id = `wait_${randomBytes(9).toString("hex")}`;
    await withTenant(tenantId, async (client) => {
      const pat = await client.query(`SELECT "id" FROM "patients" WHERE "id" = $1`, [body.patientId]);
      if (!pat.rows[0]) throw Object.assign(new Error("patient_not_found"), { status: 422 });
      await client.query(
        `INSERT INTO "waitlist_entries"
         ("id","tenantId","patientId","branchId","doctorId","serviceId","preferredDate","windowStartMinute","windowEndMinute","notes","createdById","updatedAt")
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11, now())`,
        [
          id, tenantId, body.patientId, body.branchId,
          body.doctorId ?? null, body.serviceId ?? null,
          body.preferredDate ?? null,
          body.windowStart ? hhmmToMinutes(body.windowStart) : null,
          body.windowEnd ? hhmmToMinutes(body.windowEnd) : null,
          body.notes?.trim() || null,
          session.userId,
        ],
      );
    });
    return Response.json({ ok: true, id }, { status: 201 });
  } catch (err) {
    const e = err as Error & { status?: number };
    if (e.status === 422) {
      return Response.json({ error: "المريض غير موجود في هذه العيادة" }, { status: 422 });
    }
    console.error("waitlist create failed", err);
    return Response.json({ error: "تعذّر إضافة المريض للقائمة" }, { status: 500 });
  }
}
