import { randomBytes } from "node:crypto";
import { actorFromSession } from "@/lib/auth/actor";
import { getCurrentSession } from "@/lib/auth/session";
import { withTenant } from "@/lib/db";
import { collectFullExport } from "@/lib/data-transfer/full-export";
import { assertCan } from "@/modules/access/permissions";

/** Full JSON handover export (owner/admin only), audited on every download. */
export async function GET() {
  const session = await getCurrentSession();
  if (!session?.tenantId) {
    return Response.json({ error: "يلزم تسجيل الدخول" }, { status: 401 });
  }
  const tenantId = session.tenantId;
  try {
    assertCan(actorFromSession(session), "export:data", { tenantId });
  } catch {
    return Response.json({ error: "التصدير الكامل للمالك/المدير فقط" }, { status: 403 });
  }
  if (session.role !== "OWNER" && session.role !== "CLINIC_ADMIN") {
    return Response.json({ error: "التصدير الكامل للمالك/المدير فقط" }, { status: 403 });
  }

  const payload = await withTenant(tenantId, async (client) => {
    const data = await collectFullExport(client);
    await client.query(
      `INSERT INTO "audit_logs" ("id","tenantId","userId","action","entityType","entityId","metadata")
       VALUES ($1,$2,$3,'data.export_full','tenant',$2,$4)`,
      [
        `audit_${randomBytes(9).toString("hex")}`,
        tenantId,
        session.userId,
        JSON.stringify({ tables: Object.keys(data.counts).length }),
      ],
    );
    return data;
  });

  return new Response(JSON.stringify(payload, null, 2), {
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Content-Disposition": `attachment; filename="clinic-full-export.json"`,
      "Cache-Control": "private, no-store",
    },
  });
}
