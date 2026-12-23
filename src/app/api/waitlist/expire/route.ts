import { getCurrentSession } from "@/lib/auth/session";
import { withTenant } from "@/lib/db";
import { promoteNextForSlot } from "@/lib/waitlist/promote";

const STAFF_ROLES = ["OWNER", "CLINIC_ADMIN", "RECEPTION"];

export async function POST() {
  const session = await getCurrentSession();
  if (!session?.tenantId) {
    return Response.json({ error: "يلزم تسجيل الدخول" }, { status: 401 });
  }
  if (!STAFF_ROLES.includes(session.role)) {
    return Response.json({ error: "ليست لديك صلاحية تشغيل انتهاء العروض" }, { status: 403 });
  }
  const tenantId = session.tenantId;

  const expiredCount = await withTenant(tenantId, async (client) => {
    const nowWall = new Date().toISOString().slice(0, 19);
    const due = await client.query<{
      id: string; branch_id: string;
      proposed_starts_at: string | null; proposed_doctor_id: string | null;
      proposed_service_id: string | null; proposed_appointment_id: string | null;
    }>(
      `SELECT "id", "branchId" AS branch_id,
              "proposedStartsAt"::text AS proposed_starts_at,
              "proposedDoctorId" AS proposed_doctor_id,
              "proposedServiceId" AS proposed_service_id,
              "proposedAppointmentId" AS proposed_appointment_id
       FROM "waitlist_entries"
       WHERE "status" = 'OFFERED' AND "offerExpiresAt" IS NOT NULL AND "offerExpiresAt" <= $1::timestamp
       FOR UPDATE`,
      [nowWall],
    );
    for (const entry of due.rows) {
      await client.query(
        `UPDATE "waitlist_entries" SET "status"='EXPIRED', "updatedAt"=now() WHERE "id"=$1`,
        [entry.id],
      );
      if (entry.proposed_starts_at && entry.proposed_doctor_id && entry.proposed_service_id) {
        await promoteNextForSlot(client, {
          tenantId,
          branchId: entry.branch_id,
          doctorId: entry.proposed_doctor_id,
          serviceId: entry.proposed_service_id,
          startsAtUtcWall: entry.proposed_starts_at,
          referenceAppointmentId: entry.proposed_appointment_id ?? entry.id,
        });
      }
    }
    return due.rows.length;
  });

  return Response.json({ ok: true, expired: expiredCount });
}
