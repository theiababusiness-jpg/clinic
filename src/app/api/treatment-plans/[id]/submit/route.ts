import { randomBytes } from "node:crypto";
import { actorFromSession } from "@/lib/auth/actor";
import { getCurrentSession } from "@/lib/auth/session";
import { withTenant } from "@/lib/db";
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
      const res = await client.query<{ status: string; branch_id: string }>(
        `SELECT "status", "branchId" AS branch_id FROM "treatment_plans"
         WHERE "id" = $1 FOR UPDATE`,
        [id],
      );
      const plan = res.rows[0];
      if (!plan) throw Object.assign(new Error("not_found"), { status: 404 });
      assertCan(actorFromSession(session), "clinical:write", {
        tenantId,
        branchId: plan.branch_id,
      });
      if (plan.status !== "DRAFT" && plan.status !== "REJECTED") {
        throw Object.assign(new Error("invalid_status"), { status: 422 });
      }
      await client.query(
        `UPDATE "treatment_plans" SET "status"='PENDING_APPROVAL', "updatedAt"=now() WHERE "id"=$1`,
        [id],
      );
      await client.query(
        `INSERT INTO "plan_approvals" ("id","tenantId","planId","action","actorRole","actorName","method")
         VALUES ($1,$2,$3,'SUBMITTED','STAFF',$4,'IN_CLINIC')`,
        [`appr_${randomBytes(9).toString("hex")}`, tenantId, id, session.name],
      );
    });
    return Response.json({ ok: true });
  } catch (err) {
    const e = err as Error & { status?: number };
    if (e.status === 404) return Response.json({ error: "الخطة غير موجودة" }, { status: 404 });
    if (e.message.startsWith("forbidden")) {
      return Response.json({ error: "ليست لديك صلاحية تقديم الخطة" }, { status: 403 });
    }
    if (e.status === 422) {
      return Response.json({ error: "لا يمكن تقديم خطة بهذه الحالة" }, { status: 422 });
    }
    console.error("plan submit failed", err);
    return Response.json({ error: "تعذّر تقديم الخطة" }, { status: 500 });
  }
}
