import { getCurrentSession } from "@/lib/auth/session";
import { withTenant } from "@/lib/db";

const ROLES = ["OWNER", "CLINIC_ADMIN", "RECEPTION", "DOCTOR"];

export async function POST(
  _request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const session = await getCurrentSession();
  if (!session?.tenantId) {
    return Response.json({ error: "يلزم تسجيل الدخول" }, { status: 401 });
  }
  if (!ROLES.includes(session.role)) {
    return Response.json({ error: "ليست لديك صلاحية إلغاء الحضور" }, { status: 403 });
  }
  const { id } = await params;
  const tenantId = session.tenantId;

  try {
    await withTenant(tenantId, async (client) => {
      const res = await client.query<{ status: string; branch_id: string }>(
        `SELECT "status", "branchId" AS branch_id FROM "walk_ins" WHERE "id" = $1 FOR UPDATE`,
        [id],
      );
      const entry = res.rows[0];
      if (!entry) throw Object.assign(new Error("not_found"), { status: 404 });
      if (entry.status === "IN_CONSULTATION" || entry.status === "DONE") {
        throw Object.assign(new Error("already_converted"), { status: 422 });
      }
      if (
        session.role !== "OWNER" &&
        session.role !== "CLINIC_ADMIN" &&
        session.branchIds.length > 0 &&
        !session.branchIds.includes(entry.branch_id)
      ) {
        throw Object.assign(new Error("forbidden:branch"), { status: 403 });
      }
      await client.query(
        `UPDATE "walk_ins" SET "status"='CANCELLED' WHERE "id"=$1`,
        [id],
      );
    });
    return Response.json({ ok: true });
  } catch (err) {
    const e = err as Error & { status?: number };
    if (e.status === 404) return Response.json({ error: "سجل الحضور غير موجود" }, { status: 404 });
    if (e.message.startsWith("forbidden")) {
      return Response.json({ error: "خارج نطاق فرعك" }, { status: 403 });
    }
    if (e.status === 422) {
      return Response.json({ error: "الحضور تحوّل لكشف فعلياً ولا يُلغى من القائمة" }, { status: 422 });
    }
    console.error("walk-in cancel failed", err);
    return Response.json({ error: "تعذّر إلغاء الحضور" }, { status: 500 });
  }
}
