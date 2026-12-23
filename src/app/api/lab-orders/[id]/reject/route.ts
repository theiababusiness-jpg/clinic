import { z } from "zod";
import { actorFromSession } from "@/lib/auth/actor";
import { getCurrentSession } from "@/lib/auth/session";
import { withTenant } from "@/lib/db";
import { assertCan } from "@/modules/access/permissions";

const BodySchema = z.object({ reason: z.string().min(3).max(500) });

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
    return Response.json({ error: "سبب الرفض مطلوب" }, { status: 400 });
  }
  const tenantId = session.tenantId;

  try {
    await withTenant(tenantId, async (client) => {
      const res = await client.query<{
        status: string; branch_id: string; doctor_user_id: string;
      }>(
        `SELECT lo."status", a."branchId" AS branch_id, d."userId" AS doctor_user_id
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
        `UPDATE "lab_orders" SET "status"='REJECTED', "rejectionReason"=$2, "updatedAt"=now()
         WHERE "id"=$1`,
        [id, body.reason],
      );
    });
    return Response.json({ ok: true });
  } catch (err) {
    const e = err as Error & { status?: number };
    if (e.status === 404) return Response.json({ error: "طلب المختبر غير موجود" }, { status: 404 });
    if (e.message.startsWith("forbidden")) {
      return Response.json({ error: "لا يرفض النتيجة إلا طبيب الطلب" }, { status: 403 });
    }
    if (e.status === 422) {
      return Response.json({ error: "لا نتيجة مدخلة لرفضها" }, { status: 422 });
    }
    console.error("lab reject failed", err);
    return Response.json({ error: "تعذّر رفض النتيجة" }, { status: 500 });
  }
}
