import Link from "next/link";
import { redirect } from "next/navigation";
import DashboardShell from "@/components/dashboard-shell";
import { getCurrentSession } from "@/lib/auth/session";
import { withTenant } from "@/lib/db";
import WalkInBoard, { type WalkInData } from "./walkin-board";

export const instant = false;

function formatTime(utcWallText: string): string {
  const d = new Date(`${utcWallText.replace(" ", "T")}Z`);
  return new Intl.DateTimeFormat("ar-SA-u-nu-latn", {
    timeZone: "Asia/Riyadh",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).format(d);
}

export default async function WalkInsPage() {
  const session = await getCurrentSession();
  if (!session) redirect("/login");
  if (!session.tenantId) redirect("/dashboard");
  if (session.role === "PATIENT") redirect("/portal");
  const tenantId = session.tenantId;

  const canManage = ["OWNER", "CLINIC_ADMIN", "RECEPTION", "DOCTOR"].includes(session.role);

  const data = await withTenant(tenantId, async (client) => {
    const listRes = await client.query<{
      id: string; patient_label: string; doctor_label: string | null;
      service_label: string | null; status: string;
      checked_text: string; has_appointment: boolean;
    }>(
      `SELECT w."id", p."fullName" AS patient_label,
              d."displayNameAr" AS doctor_label, s."name_ar" AS service_label,
              w."status", w."checkedInAt"::text AS checked_text,
              (w."appointmentId" IS NOT NULL) AS has_appointment
       FROM "walk_ins" w
       JOIN "patients" p ON p."id" = w."patientId"
       LEFT JOIN "doctor_profiles" d ON d."id" = w."doctorId"
       LEFT JOIN "services" s ON s."id" = w."serviceId"
       ORDER BY w."checkedInAt" ASC LIMIT 100`,
    );
    const patients = await client.query<{ id: string; label: string }>(
      `SELECT "id", "fullName" || ' — ' || "phone" AS label FROM "patients" ORDER BY "fullName" ASC LIMIT 100`,
    );
    const branches = await client.query<{ id: string; label: string }>(
      `SELECT "id", "name_ar" AS label FROM "branches" ORDER BY "name_ar" ASC`,
    );
    const doctors = await client.query<{ id: string; label: string }>(
      `SELECT d."id", COALESCE(d."displayNameAr", u."name") AS label
       FROM "doctor_profiles" d JOIN "users" u ON u."id" = d."userId" ORDER BY label ASC`,
    );
    const services = await client.query<{ id: string; label: string }>(
      `SELECT "id", "name_ar" AS label FROM "services" WHERE "isActive" ORDER BY "name_ar" ASC`,
    );
    return { listRes, patients: patients.rows, branches: branches.rows, doctors: doctors.rows, services: services.rows };
  });

  const entries: WalkInData[] = data.listRes.rows.map((e) => ({
    id: e.id,
    patientLabel: e.patient_label,
    doctorLabel: e.doctor_label ?? "بدون طبيب محدد",
    serviceLabel: e.service_label ?? "يُحدد عند الكشف",
    status: e.status,
    checkedInLabel: formatTime(e.checked_text),
    hasAppointment: e.has_appointment,
  }));

  return (
    <DashboardShell>
      <main className="mx-auto max-w-4xl px-4 py-8">
        <p className="text-sm text-slate-500 dark:text-slate-400">
          <Link href="/dashboard" className="hover:underline">لوحة اليوم</Link>
        </p>
        <h1 className="mt-2 text-2xl font-bold text-slate-900 dark:text-slate-100">الحضور المباشر (Walk-in)</h1>
        <p className="mt-2 text-slate-600 dark:text-slate-400">
          سجّل القادم دون موعد، استدعه بترتيب الحضور، ثم حوّله لكشف فعلي بموعد Arrived.
        </p>
        <div className="mt-6">
          <WalkInBoard
            entries={entries}
            patients={data.patients}
            branches={data.branches}
            doctors={data.doctors}
            services={data.services}
            canManage={canManage}
          />
        </div>
      </main>
    </DashboardShell>
  );
}
