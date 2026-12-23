import { z } from "zod";
import { getCurrentSession } from "@/lib/auth/session";
import { queryGlobal, withTenant } from "@/lib/db";

const BodySchema = z.object({
  retentionYears: z.number().int().min(1).max(100).nullable().optional(),
  nonMedicalRetentionDays: z.number().int().min(30).max(3650).nullable().optional(),
});

function isAdmin(session: { role: string }): boolean {
  return session.role === "OWNER" || session.role === "CLINIC_ADMIN";
}

export async function GET() {
  const session = await getCurrentSession();
  if (!session?.tenantId) {
    return Response.json({ error: "يلزم تسجيل الدخول" }, { status: 401 });
  }
  if (!isAdmin(session)) {
    return Response.json({ error: "إعدادات الاحتفاظ للمالك/المدير فقط" }, { status: 403 });
  }
  const tenantId = session.tenantId;

  const report = await withTenant(tenantId, async (client) => {
    const tenant = await client.query<{ retention_years: number | null; non_medical_days: number | null }>(
      `SELECT "retentionYears" AS retention_years, "nonMedicalRetentionDays" AS non_medical_days
       FROM "tenants" WHERE "id" = $1`,
      [tenantId],
    );
    const counts = await client.query<{ medical_records: number; patients: number; tasks_done: number; notifications_sent: number }>(
      `SELECT
         (SELECT count(*)::int FROM "clinical_records") AS medical_records,
         (SELECT count(*)::int FROM "patients") AS patients,
         (SELECT count(*)::int FROM "tasks" WHERE "status" IN ('DONE','CANCELLED')) AS tasks_done,
         (SELECT count(*)::int FROM "notification_deliveries" WHERE "status" = 'SENT') AS notifications_sent`,
    );
    return { tenant: tenant.rows[0] ?? null, counts: counts.rows[0] ?? null };
  });

  return Response.json({
    retentionYears: report.tenant?.retention_years ?? null,
    nonMedicalRetentionDays: report.tenant?.non_medical_days ?? null,
    // Medical records are never auto-deleted here; this is a report only.
    medicalRecordsRetained: report.counts?.medical_records ?? 0,
    patients: report.counts?.patients ?? 0,
    closedTasks: report.counts?.tasks_done ?? 0,
    sentNotifications: report.counts?.notifications_sent ?? 0,
  });
}

export async function PATCH(request: Request) {
  const session = await getCurrentSession();
  if (!session?.tenantId) {
    return Response.json({ error: "يلزم تسجيل الدخول" }, { status: 401 });
  }
  if (!isAdmin(session)) {
    return Response.json({ error: "إعدادات الاحتفاظ للمالك/المدير فقط" }, { status: 403 });
  }
  let body: z.infer<typeof BodySchema>;
  try {
    body = BodySchema.parse(await request.json());
  } catch {
    return Response.json({ error: "قيم الاحتفاظ غير صحيحة" }, { status: 400 });
  }
  const tenantId = session.tenantId;

  await withTenant(tenantId, async (client) => {
    await client.query(
      `UPDATE "tenants" SET
         "retentionYears" = COALESCE($2, "retentionYears"),
         "nonMedicalRetentionDays" = COALESCE($3, "nonMedicalRetentionDays")
       WHERE "id" = $1`,
      [
        tenantId,
        body.retentionYears === undefined ? null : body.retentionYears,
        body.nonMedicalRetentionDays === undefined ? null : body.nonMedicalRetentionDays,
      ],
    );
  });

  void queryGlobal;
  return Response.json({ ok: true });
}
