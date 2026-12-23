import { getCurrentSession } from "@/lib/auth/session";
import { withTenant } from "@/lib/db";

const STAFF_ROLES = ["OWNER", "CLINIC_ADMIN", "RECEPTION", "DOCTOR"];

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
      const res = await client.query<{ status: string; patient_id: string }>(
        `SELECT "status", "patientId" AS patient_id FROM "waitlist_entries"
         WHERE "id" = $1 FOR UPDATE`,
        [id],
      );
      const entry = res.rows[0];
      if (!entry) throw Object.assign(new Error("not_found"), { status: 404 });
      const isOwnPatient =
        session.role === "PATIENT" && session.patientRecordId === entry.patient_id;
      if (!isOwnPatient && !STAFF_ROLES.includes(session.role)) {
        throw Object.assign(new Error("forbidden"), { status: 403 });
      }
      if (entry.status === "BOOKED") {
        throw Object.assign(new Error("already_booked"), { status: 422 });
      }
      await client.query(
        `UPDATE "waitlist_entries" SET "status"='CANCELLED', "updatedAt"=now() WHERE "id"=$1`,
        [id],
      );
    });
    return Response.json({ ok: true });
  } catch (err) {
    const e = err as Error & { status?: number };
    if (e.status === 404) return Response.json({ error: "طلب القائمة غير موجود" }, { status: 404 });
    if (e.message === "forbidden") {
      return Response.json({ error: "ليست لديك صلاحية إلغاء هذا الطلب" }, { status: 403 });
    }
    if (e.status === 422) {
      return Response.json({ error: "الطلب تم حجزه فعلياً ولا يُلغى من القائمة" }, { status: 422 });
    }
    console.error("waitlist cancel failed", err);
    return Response.json({ error: "تعذّر إلغاء الطلب" }, { status: 500 });
  }
}
