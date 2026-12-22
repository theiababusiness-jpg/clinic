import { randomBytes } from "node:crypto";
import { z } from "zod";
import { actorFromSession } from "@/lib/auth/actor";
import { getCurrentSession } from "@/lib/auth/session";
import { withTenant } from "@/lib/db";
import { assertCan } from "@/modules/access/permissions";

const BodySchema = z.object({ appointmentId: z.string().min(1) });

export async function POST(request: Request) {
  const session = await getCurrentSession();
  if (!session?.tenantId) {
    return Response.json({ error: "يلزم تسجيل الدخول" }, { status: 401 });
  }
  let body: z.infer<typeof BodySchema>;
  try {
    body = BodySchema.parse(await request.json());
  } catch {
    return Response.json({ error: "طلب غير صحيح" }, { status: 400 });
  }

  const tenantId = session.tenantId;
  try {
    const result = await withTenant(tenantId, async (client) => {
      const res = await client.query<{
        id: string;
        status: string;
        branch_id: string;
        doctor_id: string;
        doctor_user_id: string;
      }>(
        `SELECT a."id", a."status", a."branchId" AS branch_id,
                a."doctorId" AS doctor_id, d."userId" AS doctor_user_id
         FROM "appointments" a
         JOIN "doctor_profiles" d ON d."id" = a."doctorId"
         WHERE a."id" = $1 FOR UPDATE OF a`,
        [body.appointmentId],
      );
      const appt = res.rows[0];
      if (!appt) throw Object.assign(new Error("not_found"), { status: 404 });

      assertCan(actorFromSession(session), "clinical:write", {
        tenantId,
        branchId: appt.branch_id,
      });
      if (session.role === "DOCTOR" && appt.doctor_user_id !== session.userId) {
        throw Object.assign(new Error("forbidden:not_own_appointment"), { status: 403 });
      }
      if (appt.status !== "IN_CONSULTATION" && appt.status !== "COMPLETED") {
        throw Object.assign(new Error("appointment_not_in_consultation"), { status: 422 });
      }

      const existing = await client.query<{ id: string }>(
        `SELECT "id" FROM "encounters" WHERE "appointmentId" = $1`,
        [body.appointmentId],
      );
      if (existing.rows[0]) return { id: existing.rows[0].id, created: false };

      const id = `enc_${randomBytes(9).toString("hex")}`;
      await client.query(
        `INSERT INTO "encounters" ("id","tenantId","patientId","appointmentId","doctorId")
         SELECT $1,$2,a."patientId",a."id",a."doctorId" FROM "appointments" a WHERE a."id"=$3`,
        [id, tenantId, body.appointmentId],
      );
      await client.query(
        `INSERT INTO "audit_logs" ("id","tenantId","userId","action","entityType","entityId")
         VALUES ($1,$2,$3,'encounter.create','appointment',$4)`,
        [`audit_${randomBytes(9).toString("hex")}`, tenantId, session.userId, body.appointmentId],
      );
      return { id, created: true };
    });
    return Response.json({ ok: true, ...result }, { status: result.created ? 201 : 200 });
  } catch (err) {
    const e = err as Error & { status?: number };
    if (e.status === 404) return Response.json({ error: "الموعد غير موجود" }, { status: 404 });
    if (e.message.startsWith("forbidden")) {
      return Response.json({ error: "ليست لديك صلاحية فتح زيارة لهذا الموعد" }, { status: 403 });
    }
    if (e.message === "appointment_not_in_consultation") {
      return Response.json(
        { error: "لا تُفتح الزيارة إلا عند وصول المريض لحالة داخل الكشف أو بعد اكتمال الموعد" },
        { status: 422 },
      );
    }
    console.error("encounter create failed", err);
    return Response.json({ error: "تعذّر فتح الزيارة حالياً" }, { status: 500 });
  }
}
