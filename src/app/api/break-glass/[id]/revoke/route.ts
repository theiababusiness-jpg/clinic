import { randomBytes } from "node:crypto";
import { getCurrentSession } from "@/lib/auth/session";
import { withTenant } from "@/lib/db";

export async function POST(
  _request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const session = await getCurrentSession();
  if (!session?.tenantId) {
    return Response.json({ error: "يلزم تسجيل الدخول" }, { status: 401 });
  }
  if (session.role !== "OWNER" && session.role !== "CLINIC_ADMIN") {
    return Response.json({ error: "الإلغاء من صلاحيات مالك العيادة أو مديرها" }, { status: 403 });
  }
  const { id } = await params;
  const tenantId = session.tenantId;

  try {
    const updated = await withTenant(tenantId, async (client) => {
      const res = await client.query<{ id: string }>(
        `UPDATE "break_glass_grants" SET "revokedAt" = now()
         WHERE "id" = $1 AND "revokedAt" IS NULL RETURNING "id"`,
        [id],
      );
      if (!res.rows[0]) return false;
      await client.query(
        `INSERT INTO "audit_logs" ("id","tenantId","userId","action","entityType","entityId")
         VALUES ($1,$2,$3,'break_glass.revoke','break_glass_grant',$4)`,
        [`audit_${randomBytes(9).toString("hex")}`, tenantId, session.userId, id],
      );
      return true;
    });
    if (!updated) {
      return Response.json({ error: "المنح غير موجود أو ملغى أصلاً" }, { status: 404 });
    }
    return Response.json({ ok: true });
  } catch (err) {
    console.error("break-glass revoke failed", err);
    return Response.json({ error: "تعذّر إلغاء المنح" }, { status: 500 });
  }
}
