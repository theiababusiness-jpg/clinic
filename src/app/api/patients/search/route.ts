import { actorFromSession } from "@/lib/auth/actor";
import { getCurrentSession } from "@/lib/auth/session";
import { withTenant, withTenantAsEngineer } from "@/lib/db";
import { assertCan } from "@/modules/access/permissions";

export async function GET(request: Request) {
  const session = await getCurrentSession();
  if (!session) {
    return Response.json({ error: "يلزم تسجيل الدخول" }, { status: 401 });
  }

  const url = new URL(request.url);
  const q = (url.searchParams.get("q") ?? "").trim();

  const isEngineerBg =
    session.role === "PLATFORM_ENGINEER" && !!session.breakGlass && !!session.tenantId;
  const effectiveTenantId = isEngineerBg ? session.tenantId : session.tenantId;
  if (!effectiveTenantId) {
    return Response.json({ error: "لا سياق عيادة متاح" }, { status: 403 });
  }

  const actor = actorFromSession(session);
  try {
    assertCan(actor, "patient:read", { tenantId: effectiveTenantId });
  } catch {
    return Response.json({ error: "ليست لديك صلاحية بحث المرضى" }, { status: 403 });
  }

  const run = isEngineerBg
    ? (fn: (client: import("@/lib/db").DbClient) => Promise<import("pg").QueryResult<Record<string, unknown>>>) =>
        withTenantAsEngineer(effectiveTenantId as string, fn)
    : (fn: (client: import("@/lib/db").DbClient) => Promise<import("pg").QueryResult<Record<string, unknown>>>) =>
        withTenant(effectiveTenantId as string, fn);

  const rows = await run(async (client) => {
    if (!q) {
      return client.query(
        `SELECT "id", "fullName" AS full_name, "phone", "updatedAt"::text AS updated_text
         FROM "patients" ORDER BY "createdAt" DESC LIMIT 50`,
      );
    }
    return client.query(
      `SELECT "id", "fullName" AS full_name, "phone", "updatedAt"::text AS updated_text
       FROM "patients"
       WHERE "fullName" ILIKE $1 OR "phone" ILIKE $1
       ORDER BY "createdAt" DESC LIMIT 50`,
      [`%${q}%`],
    );
  });

  return Response.json({
    patients: rows.rows.map((r) => ({
      id: r.id as string,
      fullName: r.full_name as string,
      phone: r.phone as string,
    })),
  });
}
