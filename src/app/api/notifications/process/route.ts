import { actorFromSession } from "@/lib/auth/actor";
import { getCurrentSession } from "@/lib/auth/session";
import { withTenant } from "@/lib/db";
import { assertCan } from "@/modules/access/permissions";

/**
 * Dev simulation of the provider dispatch step: due PENDING deliveries are
 * marked SENT. In production this becomes a worker calling the real
 * WhatsApp/SMS adapters; consent screening already happened at queue time.
 */
export async function POST() {
  const session = await getCurrentSession();
  if (!session?.tenantId) {
    return Response.json({ error: "يلزم تسجيل الدخول" }, { status: 401 });
  }
  const tenantId = session.tenantId;
  try {
    assertCan(actorFromSession(session), "export:data", { tenantId });
  } catch {
    return Response.json({ error: "ليست لديك صلاحية تشغيل الإشعارات" }, { status: 403 });
  }
  const count = await withTenant(tenantId, async (client) => {
    const res = await client.query(
      `UPDATE "notification_deliveries"
       SET "status" = 'SENT', "sentAt" = now()
       WHERE "status" = 'PENDING' AND "scheduledAt" <= (now() AT TIME ZONE 'UTC')`,
    );
    return res.rowCount ?? 0;
  });
  return Response.json({ ok: true, processed: count });
}
