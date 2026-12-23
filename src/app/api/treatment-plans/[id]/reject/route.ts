import { randomBytes } from "node:crypto";
import { z } from "zod";
import { actorFromSession } from "@/lib/auth/actor";
import { getCurrentSession } from "@/lib/auth/session";
import { withTenant } from "@/lib/db";
import { assertCan } from "@/modules/access/permissions";

const BodySchema = z
  .object({
    approverName: z.string().max(200).optional(),
    notes: z.string().max(500).optional(),
  })
  .default({});

export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const session = await getCurrentSession();
  if (!session?.tenantId) {
    return Response.json({ error: "يلزم تسجيل الدخول" }, { status: 401 });
  }
  const { id } = await params;
  const body = BodySchema.parse(await request.json().catch(() => ({})));
  const tenantId = session.tenantId;

  try {
    await withTenant(tenantId, async (client) => {
      const res = await client.query<{
        status: string; branch_id: string; patient_id: string; is_minor: boolean;
      }>(
        `SELECT tp."status", tp."branchId" AS branch_id, tp."patientId" AS patient_id,
                p."isMinor" AS is_minor
         FROM "treatment_plans" tp JOIN "patients" p ON p."id" = tp."patientId"
         WHERE tp."id" = $1 FOR UPDATE OF tp`,
        [id],
      );
      const plan = res.rows[0];
      if (!plan) throw Object.assign(new Error("not_found"), { status: 404 });
      if (plan.status !== "PENDING_APPROVAL") {
        throw Object.assign(new Error("invalid_status"), { status: 422 });
      }

      let actorRole: string;
      let actorName: string;
      let method: string;
      if (session.role === "PATIENT") {
        if (session.patientRecordId !== plan.patient_id) {
          throw Object.assign(new Error("forbidden:not_own_plan"), { status: 403 });
        }
        actorRole = "PATIENT";
        actorName = session.name;
        method = "PORTAL";
      } else {
        assertCan(actorFromSession(session), "clinical:write", {
          tenantId,
          branchId: plan.branch_id,
        });
        if (!body.approverName?.trim()) {
          throw Object.assign(new Error("approver_required"), { status: 422 });
        }
        actorRole = plan.is_minor ? "GUARDIAN" : "PATIENT";
        actorName = body.approverName.trim();
        method = "IN_CLINIC";
      }

      await client.query(
        `UPDATE "treatment_plans" SET "status"='REJECTED', "updatedAt"=now() WHERE "id"=$1`,
        [id],
      );
      await client.query(
        `INSERT INTO "plan_approvals" ("id","tenantId","planId","action","actorRole","actorName","method","notes")
         VALUES ($1,$2,$3,'REJECTED',$4,$5,$6,$7)`,
        [
          `appr_${randomBytes(9).toString("hex")}`, tenantId, id, actorRole, actorName, method,
          body.notes?.trim() || null,
        ],
      );
    });
    return Response.json({ ok: true });
  } catch (err) {
    const e = err as Error & { status?: number };
    if (e.status === 404) return Response.json({ error: "الخطة غير موجودة" }, { status: 404 });
    if (e.message.startsWith("forbidden")) {
      return Response.json({ error: "ليست لديك صلاحية رفض هذه الخطة" }, { status: 403 });
    }
    if (e.status === 422) {
      return Response.json(
        {
          error:
            e.message === "approver_required"
              ? "اسم المسجِّل إلزامي عند التسجيل في العيادة"
              : "لا يمكن رفض خطة بهذه الحالة",
        },
        { status: 422 },
      );
    }
    console.error("plan reject failed", err);
    return Response.json({ error: "تعذّر رفض الخطة" }, { status: 500 });
  }
}
