import { z } from "zod";
import { getCurrentSession } from "@/lib/auth/session";
import { withTenant } from "@/lib/db";

const BodySchema = z.object({
  status: z.enum(["OPEN", "IN_PROGRESS", "DONE", "CANCELLED"]),
});

export async function PATCH(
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
    return Response.json({ error: "طلب غير صحيح" }, { status: 400 });
  }
  const tenantId = session.tenantId;

  try {
    await withTenant(tenantId, async (client) => {
      const res = await client.query<{ assignee_id: string; branch_id: string | null }>(
        `SELECT "assigneeId" AS assignee_id, "branchId" AS branch_id
         FROM "tasks" WHERE "id" = $1 FOR UPDATE`,
        [id],
      );
      const task = res.rows[0];
      if (!task) throw Object.assign(new Error("not_found"), { status: 404 });

      const branchAllowed =
        session.role === "OWNER" ||
        session.role === "CLINIC_ADMIN" ||
        !task.branch_id ||
        session.branchIds.includes(task.branch_id);
      const roleAllowed = ["OWNER", "CLINIC_ADMIN", "RECEPTION", "DOCTOR"].includes(session.role);
      const isAssignee = task.assignee_id === session.userId;
      if (!roleAllowed || !(isAssignee || session.role === "OWNER" || session.role === "CLINIC_ADMIN" || session.role === "RECEPTION")) {
        throw Object.assign(new Error("forbidden"), { status: 403 });
      }
      if (!branchAllowed && !isAssignee) {
        throw Object.assign(new Error("forbidden"), { status: 403 });
      }

      await client.query(
        `UPDATE "tasks" SET "status" = $1,
           "completedAt" = CASE WHEN $2 = 'DONE' THEN now() ELSE NULL END
         WHERE "id" = $3`,
        [body.status, body.status, id],
      );
    });
    return Response.json({ ok: true });
  } catch (err) {
    const e = err as Error & { status?: number };
    if (e.status === 404) return Response.json({ error: "المهمة غير موجودة" }, { status: 404 });
    if (e.message === "forbidden") {
      return Response.json({ error: "ليست لديك صلاحية تعديل هذه المهمة" }, { status: 403 });
    }
    console.error("task patch failed", err);
    return Response.json({ error: "تعذّر تعديل المهمة" }, { status: 500 });
  }
}
