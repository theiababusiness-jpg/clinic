import { randomBytes } from "node:crypto";
import { z } from "zod";
import { actorFromSession } from "@/lib/auth/actor";
import { getCurrentSession } from "@/lib/auth/session";
import { withTenant } from "@/lib/db";
import { assertCan } from "@/modules/access/permissions";

const BodySchema = z.object({
  titleAr: z.string().min(2).max(300),
  titleEn: z.string().max(300).optional(),
  assigneeId: z.string().min(1),
  branchId: z.string().min(1).optional(),
  patientId: z.string().min(1).optional(),
  dueDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
});

const TASK_ROLES = ["OWNER", "CLINIC_ADMIN", "RECEPTION", "DOCTOR"] as const;

export async function POST(request: Request) {
  const session = await getCurrentSession();
  if (!session?.tenantId) {
    return Response.json({ error: "يلزم تسجيل الدخول" }, { status: 401 });
  }
  if (!(TASK_ROLES as readonly string[]).includes(session.role)) {
    return Response.json({ error: "ليست لديك صلاحية إنشاء المهام" }, { status: 403 });
  }
  let body: z.infer<typeof BodySchema>;
  try {
    body = BodySchema.parse(await request.json());
  } catch {
    return Response.json({ error: "بيانات المهمة غير صحيحة" }, { status: 400 });
  }
  const tenantId = session.tenantId;
  if (body.branchId) {
    try {
      assertCan(actorFromSession(session), "appointment:read", {
        tenantId,
        branchId: body.branchId,
      });
    } catch {
      return Response.json({ error: "الفرع خارج نطاق صلاحيتك" }, { status: 403 });
    }
  }

  try {
    const id = `task_${randomBytes(9).toString("hex")}`;
    await withTenant(tenantId, async (client) => {
      const assignee = await client.query(
        `SELECT "id" FROM "memberships" WHERE "userId" = $1`,
        [body.assigneeId],
      );
      if (!assignee.rows[0]) {
        throw Object.assign(new Error("assignee_not_member"), { status: 422 });
      }
      await client.query(
        `INSERT INTO "tasks" ("id","tenantId","branchId","patientId","assigneeId","titleAr","titleEn","dueAt")
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`,
        [
          id, tenantId, body.branchId ?? null, body.patientId ?? null,
          body.assigneeId, body.titleAr, body.titleEn ?? body.titleAr,
          body.dueDate ?? null,
        ],
      );
    });
    return Response.json({ ok: true, id }, { status: 201 });
  } catch (err) {
    const e = err as Error & { status?: number };
    if (e.status === 422) {
      return Response.json({ error: "المسؤول ليس عضواً في هذه العيادة" }, { status: 422 });
    }
    console.error("task create failed", err);
    return Response.json({ error: "تعذّر إنشاء المهمة" }, { status: 500 });
  }
}
