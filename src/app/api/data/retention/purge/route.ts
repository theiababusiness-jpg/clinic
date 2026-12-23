import { randomBytes } from "node:crypto";
import { z } from "zod";
import { getCurrentSession } from "@/lib/auth/session";
import { withTenant } from "@/lib/db";

const BodySchema = z.object({
  // Explicit scope: only closed tasks and old sent notifications can purge.
  scope: z.enum(["closed_tasks", "sent_notifications"]),
});

const ADMIN_ROLES = ["OWNER", "CLINIC_ADMIN"];

export async function POST(request: Request) {
  const session = await getCurrentSession();
  if (!session?.tenantId) {
    return Response.json({ error: "يلزم تسجيل الدخول" }, { status: 401 });
  }
  if (!ADMIN_ROLES.includes(session.role)) {
    return Response.json({ error: "تنفيذ الاحتفاظ للمالك/المدير فقط" }, { status: 403 });
  }
  let body: z.infer<typeof BodySchema>;
  try {
    body = BodySchema.parse(await request.json());
  } catch {
    return Response.json({ error: "نطاق الحذف مطلوب" }, { status: 400 });
  }
  const tenantId = session.tenantId;

  const result = await withTenant(tenantId, async (client) => {
    const tenant = await client.query<{ days: number | null }>(
      `SELECT "nonMedicalRetentionDays" AS days FROM "tenants" WHERE "id" = $1`,
      [tenantId],
    );
    const days = tenant.rows[0]?.days;
    if (!days) {
      throw Object.assign(new Error("policy_not_set"), { status: 422 });
    }
    const cutoff = new Date(Date.now() - days * 24 * 3600 * 1000).toISOString();

    let deleted = 0;
    if (body.scope === "closed_tasks") {
      const res = await client.query(
        `DELETE FROM "tasks"
         WHERE "status" IN ('DONE','CANCELLED') AND "createdAt" < $1::timestamp
           AND "id" NOT IN (SELECT "followUpTaskId" FROM "appointments" WHERE "followUpTaskId" IS NOT NULL)`,
        [cutoff],
      );
      deleted = res.rowCount ?? 0;
    } else {
      const res = await client.query(
        `DELETE FROM "notification_deliveries"
         WHERE "status" = 'SENT' AND "scheduledAt" < $1::timestamp`,
        [cutoff],
      );
      deleted = res.rowCount ?? 0;
    }

    await client.query(
      `INSERT INTO "audit_logs" ("id","tenantId","userId","action","entityType","entityId","metadata")
       VALUES ($1,$2,$3,'retention.purge','tenant',$2,$4)`,
      [
        `audit_${randomBytes(9).toString("hex")}`, tenantId, session.userId,
        JSON.stringify({ scope: body.scope, days, deleted }),
      ],
    );
    return { deleted, days };
  });

  return Response.json({ ok: true, ...result });
}
