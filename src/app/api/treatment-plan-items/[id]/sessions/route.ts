import { z } from "zod";
import { actorFromSession } from "@/lib/auth/actor";
import { getCurrentSession } from "@/lib/auth/session";
import { withTenant } from "@/lib/db";
import { assertCan } from "@/modules/access/permissions";

const BodySchema = z.object({
  delta: z.number().int().refine((v) => v !== 0, { message: "nonzero" }),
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
    return Response.json({ error: "كمية الجلسات غير صحيحة" }, { status: 400 });
  }
  const tenantId = session.tenantId;

  try {
    const result = await withTenant(tenantId, async (client) => {
      const res = await client.query<{
        planned: number; delivered: number; branch_id: string; plan_status: string;
      }>(
        `SELECT i."plannedSessions" AS planned, i."deliveredSessions" AS delivered,
                tp."branchId" AS branch_id, tp."status" AS plan_status
         FROM "treatment_plan_items" i
         JOIN "treatment_plans" tp ON tp."id" = i."planId"
         WHERE i."id" = $1 FOR UPDATE OF i`,
        [id],
      );
      const item = res.rows[0];
      if (!item) throw Object.assign(new Error("not_found"), { status: 404 });
      assertCan(actorFromSession(session), "clinical:write", {
        tenantId,
        branchId: item.branch_id,
      });
      if (item.planned <= 0) {
        throw Object.assign(new Error("not_session_tracked"), { status: 422 });
      }
      const nextDelivered = item.delivered + body.delta;
      if (nextDelivered < 0 || nextDelivered > item.planned) {
        throw Object.assign(new Error("out_of_range"), { status: 422 });
      }
      await client.query(
        `UPDATE "treatment_plan_items" SET "deliveredSessions" = $2 WHERE "id" = $1`,
        [id, nextDelivered],
      );
      return { planned: item.planned, delivered: nextDelivered, planStatus: item.plan_status };
    });
    return Response.json({ ok: true, ...result });
  } catch (err) {
    const e = err as Error & { status?: number };
    if (e.status === 404) return Response.json({ error: "بند الخطة غير موجود" }, { status: 404 });
    if (e.message.startsWith("forbidden")) {
      return Response.json({ error: "ليست لديك صلاحية تسجيل الجلسات" }, { status: 403 });
    }
    if (e.status === 422) {
      return Response.json(
        {
          error:
            e.message === "not_session_tracked"
              ? "هذا البند غير متعقَّب بالجلسات (عدد الجلسات المخططة صفر)"
              : "عدد الجلسات المنجزة خارج النطاق المخطط",
        },
        { status: 422 },
      );
    }
    console.error("plan session update failed", err);
    return Response.json({ error: "تعذّر تسجيل الجلسة" }, { status: 500 });
  }
}
