import { randomBytes } from "node:crypto";
import { actorFromSession } from "@/lib/auth/actor";
import { getCurrentSession } from "@/lib/auth/session";
import { withTenant } from "@/lib/db";
import { queueAppointmentNotification } from "@/lib/notifications/outbox";
import { assertCan } from "@/modules/access/permissions";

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
    await withTenant(tenantId, async (client) => {
      const res = await client.query<{
        status: string; branch_id: string; doctor_user_id: string;
        patient_id: string; result_record_id: string | null; encounter_id: string;
      }>(
        `SELECT lo."status", a."branchId" AS branch_id, d."userId" AS doctor_user_id,
                lo."patientId" AS patient_id, lo."resultRecordId" AS result_record_id,
                lo."encounterId" AS encounter_id
         FROM "lab_orders" lo
         JOIN "encounters" e ON e."id" = lo."encounterId"
         JOIN "appointments" a ON a."id" = e."appointmentId"
         JOIN "doctor_profiles" d ON d."id" = lo."doctorId"
         WHERE lo."id" = $1 FOR UPDATE OF lo`,
        [id],
      );
      const order = res.rows[0];
      if (!order) throw Object.assign(new Error("not_found"), { status: 404 });
      assertCan(actorFromSession(session), "clinical:sign", {
        tenantId,
        branchId: order.branch_id,
      });
      if (session.role === "DOCTOR" && order.doctor_user_id !== session.userId) {
        throw Object.assign(new Error("forbidden:not_own_order"), { status: 403 });
      }
      if (order.status !== "RESULT_ENTERED") {
        throw Object.assign(new Error("invalid_status"), { status: 422 });
      }

      await client.query(
        `UPDATE "lab_orders" SET "status"='APPROVED', "approvedById"=$2,
           "approvedAt"=now(), "updatedAt"=now() WHERE "id"=$1`,
        [id, session.userId],
      );
      if (order.result_record_id) {
        await client.query(
          `UPDATE "clinical_records" SET "signedById"=$2, "signedAt"=now()
           WHERE "id"=$1 AND "signedAt" IS NULL`,
          [order.result_record_id, session.userId],
        );
      }
      await client.query(
        `INSERT INTO "audit_logs" ("id","tenantId","userId","action","entityType","entityId")
         VALUES ($1,$2,$3,'lab.approve','lab_order',$4)`,
        [`audit_${randomBytes(9).toString("hex")}`, tenantId, session.userId, id],
      );
      await queueAppointmentNotification(client, {
        tenantId,
        patientId: order.patient_id,
        appointmentId: id,
        code: "lab_result_ready",
        scheduledAtUtcWall: new Date().toISOString().slice(0, 19),
      });
    });
    return Response.json({ ok: true });
  } catch (err) {
    const e = err as Error & { status?: number };
    if (e.status === 404) return Response.json({ error: "طلب المختبر غير موجود" }, { status: 404 });
    if (e.message.startsWith("forbidden")) {
      return Response.json({ error: "لا يعتمد النتيجة إلا طبيب الطلب" }, { status: 403 });
    }
    if (e.status === 422) {
      return Response.json({ error: "لا نتيجة مدخلة لاعتمادها بعد" }, { status: 422 });
    }
    console.error("lab approve failed", err);
    return Response.json({ error: "تعذّر اعتماد النتيجة" }, { status: 500 });
  }
}
