import { actorFromSession } from "@/lib/auth/actor";
import { getCurrentSession } from "@/lib/auth/session";
import { withTenant } from "@/lib/db";
import { assertCan } from "@/modules/access/permissions";

export async function POST(
  _request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const session = await getCurrentSession();
  if (!session?.tenantId) {
    return Response.json({ error: "يلزم تسجيل الدخول" }, { status: 401 });
  }
  const { id } = await params;
  const tenantId = session.tenantId;

  try {
    await withTenant(tenantId, async (client) => {
      const res = await client.query<{
        branch_id: string;
        doctor_user_id: string;
        signed_at: string | null;
      }>(
        `SELECT a."branchId" AS branch_id, d."userId" AS doctor_user_id,
                r."signedAt" AS signed_at
         FROM "clinical_records" r
         JOIN "encounters" e ON e."id" = r."encounterId"
         JOIN "appointments" a ON a."id" = e."appointmentId"
         JOIN "doctor_profiles" d ON d."id" = e."doctorId"
         WHERE r."id" = $1 FOR UPDATE OF r`,
        [id],
      );
      const rec = res.rows[0];
      if (!rec) throw Object.assign(new Error("not_found"), { status: 404 });
      assertCan(actorFromSession(session), "clinical:sign", {
        tenantId,
        branchId: rec.branch_id,
      });
      if (session.role === "DOCTOR" && rec.doctor_user_id !== session.userId) {
        throw Object.assign(new Error("forbidden:not_own_encounter"), { status: 403 });
      }
      if (rec.signed_at) {
        throw Object.assign(new Error("already_signed"), { status: 409 });
      }
      await client.query(
        `UPDATE "clinical_records" SET "signedById"=$1, "signedAt"=now() WHERE "id"=$2`,
        [session.userId, id],
      );
    });
    return Response.json({ ok: true });
  } catch (err) {
    const e = err as Error & { status?: number };
    if (e.status === 404) return Response.json({ error: "السجل غير موجود" }, { status: 404 });
    if (e.message === "already_signed") {
      return Response.json({ error: "هذا السجل معتمد أصلاً" }, { status: 409 });
    }
    if (e.message.startsWith("forbidden")) {
      return Response.json({ error: "ليست لديك صلاحية اعتماد هذا السجل" }, { status: 403 });
    }
    console.error("record sign failed", err);
    return Response.json({ error: "تعذّر اعتماد السجل حالياً" }, { status: 500 });
  }
}
