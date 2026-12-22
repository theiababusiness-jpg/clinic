import { randomBytes } from "node:crypto";
import { actorFromSession } from "@/lib/auth/actor";
import { getCurrentSession } from "@/lib/auth/session";
import { withTenant } from "@/lib/db";
import { assertCan } from "@/modules/access/permissions";
import {
  validateTransition,
  type AppointmentStatus,
} from "@/modules/appointments/state-machine";

export async function POST(
  _request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const session = await getCurrentSession();
  if (!session?.tenantId) {
    return Response.json({ error: "يلزم تسجيل الدخول" }, { status: 401 });
  }
  const { id: encounterId } = await params;
  const tenantId = session.tenantId;

  try {
    await withTenant(tenantId, async (client) => {
      const res = await client.query<{
        branch_id: string;
        doctor_user_id: string;
        appointment_id: string;
        appointment_status: AppointmentStatus;
        completed_at: string | null;
      }>(
        `SELECT a."branchId" AS branch_id, d."userId" AS doctor_user_id,
                a."id" AS appointment_id, a."status" AS appointment_status,
                e."completedAt" AS completed_at
         FROM "encounters" e
         JOIN "appointments" a ON a."id" = e."appointmentId"
         JOIN "doctor_profiles" d ON d."id" = e."doctorId"
         WHERE e."id" = $1 FOR UPDATE OF e, a`,
        [encounterId],
      );
      const enc = res.rows[0];
      if (!enc) throw Object.assign(new Error("not_found"), { status: 404 });
      assertCan(actorFromSession(session), "clinical:write", {
        tenantId,
        branchId: enc.branch_id,
      });
      if (session.role === "DOCTOR" && enc.doctor_user_id !== session.userId) {
        throw Object.assign(new Error("forbidden:not_own_encounter"), { status: 403 });
      }

      if (!enc.completed_at) {
        await client.query(
          `UPDATE "encounters" SET "completedAt" = now() WHERE "id" = $1`,
          [encounterId],
        );
      }
      if (enc.appointment_status === "IN_CONSULTATION") {
        const check = validateTransition({ from: "IN_CONSULTATION", to: "COMPLETED" });
        if (!check.ok) throw Object.assign(new Error(check.error), { status: 422 });
        await client.query(
          `UPDATE "appointments" SET "status"='COMPLETED', "updatedAt"=now() WHERE "id"=$1`,
          [enc.appointment_id],
        );
        await client.query(
          `INSERT INTO "appointment_transitions" ("id","tenantId","appointmentId","fromStatus","toStatus","reason","actorId")
           VALUES ($1,$2,$3,'IN_CONSULTATION','COMPLETED','visit_completed',$4)`,
          [`tr_${randomBytes(9).toString("hex")}`, tenantId, enc.appointment_id, session.userId],
        );
      }
    });
    return Response.json({ ok: true });
  } catch (err) {
    const e = err as Error & { status?: number };
    if (e.status === 404) return Response.json({ error: "الزيارة غير موجودة" }, { status: 404 });
    if (e.message.startsWith("forbidden")) {
      return Response.json({ error: "ليست لديك صلاحية إنهاء هذه الزيارة" }, { status: 403 });
    }
    console.error("encounter complete failed", err);
    return Response.json({ error: "تعذّر إنهاء الزيارة حالياً" }, { status: 500 });
  }
}
