import { randomBytes } from "node:crypto";
import { z } from "zod";
import { getCurrentSession } from "@/lib/auth/session";
import { withTenant } from "@/lib/db";
import { queueAppointmentNotification } from "@/lib/notifications/outbox";

const BodySchema = z
  .object({ assigneeId: z.string().min(1).optional() })
  .default({});

const STAFF_ROLES = ["OWNER", "CLINIC_ADMIN", "RECEPTION", "DOCTOR"];

export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const session = await getCurrentSession();
  if (!session?.tenantId) {
    return Response.json({ error: "يلزم تسجيل الدخول" }, { status: 401 });
  }
  if (!STAFF_ROLES.includes(session.role)) {
    return Response.json({ error: "ليست لديك صلاحية متابعة الغياب" }, { status: 403 });
  }
  const { id } = await params;
  const body = BodySchema.parse(await request.json().catch(() => ({})));
  const tenantId = session.tenantId;

  try {
    const result = await withTenant(tenantId, async (client) => {
      const res = await client.query<{
        status: string; patient_id: string; branch_id: string;
        follow_up_task_id: string | null; patient_name: string;
      }>(
        `SELECT a."status", a."patientId" AS patient_id, a."branchId" AS branch_id,
                a."followUpTaskId" AS follow_up_task_id, p."fullName" AS patient_name
         FROM "appointments" a JOIN "patients" p ON p."id" = a."patientId"
         WHERE a."id" = $1 FOR UPDATE OF a`,
        [id],
      );
      const appt = res.rows[0];
      if (!appt) throw Object.assign(new Error("not_found"), { status: 404 });
      if (appt.status !== "NO_SHOW") {
        throw Object.assign(new Error("not_no_show"), { status: 422 });
      }

      if (appt.follow_up_task_id) {
        const existing = await client.query<{ status: string }>(
          `SELECT "status" FROM "tasks" WHERE "id" = $1`,
          [appt.follow_up_task_id],
        );
        if (existing.rows[0] && existing.rows[0].status !== "DONE" && existing.rows[0].status !== "CANCELLED") {
          return { taskId: appt.follow_up_task_id, reused: true };
        }
      }

      let assigneeId = body.assigneeId;
      if (!assigneeId) {
        if (session.role === "RECEPTION") {
          assigneeId = session.userId;
        } else {
          const member = await client.query<{ user_id: string }>(
            `SELECT "userId" AS user_id FROM "memberships"
             WHERE "role" IN ('RECEPTION','OWNER','CLINIC_ADMIN')
             ORDER BY CASE "role" WHEN 'RECEPTION' THEN 0 WHEN 'OWNER' THEN 1 ELSE 2 END, "id" ASC
             LIMIT 1`,
          );
          assigneeId = member.rows[0]?.user_id;
        }
      }
      if (!assigneeId) throw Object.assign(new Error("no_assignee"), { status: 422 });

      const taskId = `task_${randomBytes(9).toString("hex")}`;
      await client.query(
        `INSERT INTO "tasks" ("id","tenantId","branchId","patientId","assigneeId","titleAr","titleEn","dueAt")
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`,
        [
          taskId, tenantId, appt.branch_id, appt.patient_id, assigneeId,
          `متابعة غياب: ${appt.patient_name}`, "No-show follow-up",
          new Date(Date.now() + 24 * 3600 * 1000).toISOString(),
        ],
      );
      await client.query(
        `UPDATE "appointments" SET "followUpTaskId" = $2 WHERE "id" = $1`,
        [id, taskId],
      );
      await queueAppointmentNotification(client, {
        tenantId,
        patientId: appt.patient_id,
        appointmentId: id,
        code: "no_show_followup",
        scheduledAtUtcWall: new Date().toISOString().slice(0, 19),
      });
      return { taskId, reused: false };
    });
    return Response.json({ ok: true, ...result }, { status: result.reused ? 200 : 201 });
  } catch (err) {
    const e = err as Error & { status?: number };
    if (e.status === 404) return Response.json({ error: "الموعد غير موجود" }, { status: 404 });
    if (e.status === 422) {
      return Response.json(
        { error: e.message === "no_assignee" ? "لا يوجد مسؤول متابعة في العيادة" : "المتابعة للمواعيد التي لم يحضر صاحبها فقط" },
        { status: 422 },
      );
    }
    console.error("follow-up failed", err);
    return Response.json({ error: "تعذّر إنشاء مهمة المتابعة" }, { status: 500 });
  }
}
