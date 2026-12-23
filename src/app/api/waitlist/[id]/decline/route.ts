import { getCurrentSession } from "@/lib/auth/session";
import { withTenant } from "@/lib/db";
import { promoteNextForSlot } from "@/lib/waitlist/promote";

const STAFF_ROLES = ["OWNER", "CLINIC_ADMIN", "RECEPTION"];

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
        status: string; patient_id: string; branch_id: string;
        proposed_starts_at: string | null; proposed_doctor_id: string | null;
        proposed_service_id: string | null; proposed_appointment_id: string | null;
      }>(
        `SELECT "status", "patientId" AS patient_id, "branchId" AS branch_id,
                "proposedStartsAt"::text AS proposed_starts_at,
                "proposedDoctorId" AS proposed_doctor_id,
                "proposedServiceId" AS proposed_service_id,
                "proposedAppointmentId" AS proposed_appointment_id
         FROM "waitlist_entries" WHERE "id" = $1 FOR UPDATE`,
        [id],
      );
      const entry = res.rows[0];
      if (!entry) throw Object.assign(new Error("not_found"), { status: 404 });

      const isOwnPatient =
        session.role === "PATIENT" && session.patientRecordId === entry.patient_id;
      if (!isOwnPatient && !STAFF_ROLES.includes(session.role)) {
        throw Object.assign(new Error("forbidden"), { status: 403 });
      }
      if (entry.status !== "OFFERED") {
        throw Object.assign(new Error("invalid_status"), { status: 422 });
      }

      await client.query(
        `UPDATE "waitlist_entries" SET "status"='DECLINED', "updatedAt"=now() WHERE "id"=$1`,
        [id],
      );

      if (entry.proposed_starts_at && entry.proposed_doctor_id && entry.proposed_service_id) {
        await promoteNextForSlot(client, {
          tenantId,
          branchId: entry.branch_id,
          doctorId: entry.proposed_doctor_id,
          serviceId: entry.proposed_service_id,
          startsAtUtcWall: entry.proposed_starts_at,
          referenceAppointmentId: entry.proposed_appointment_id ?? id,
        });
      }
    });
    return Response.json({ ok: true });
  } catch (err) {
    const e = err as Error & { status?: number };
    if (e.status === 404) return Response.json({ error: "طلب القائمة غير موجود" }, { status: 404 });
    if (e.message === "forbidden") {
      return Response.json({ error: "ليست لديك صلاحية رفض هذا العرض" }, { status: 403 });
    }
    if (e.status === 422) {
      return Response.json({ error: "لا عرض قائم لرفضه" }, { status: 422 });
    }
    console.error("waitlist decline failed", err);
    return Response.json({ error: "تعذّر تسجيل الرفض" }, { status: 500 });
  }
}
