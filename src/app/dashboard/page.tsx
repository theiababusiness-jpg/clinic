import Link from "next/link";
import { redirect } from "next/navigation";

// Authenticated runtime route: block prerendering instead of caching
// behind cookies()/DB access (Next 16 Cache Components).
export const instant = false;
import { getCurrentSession } from "@/lib/auth/session";
import { queryGlobal, withTenant } from "@/lib/db";
import type { Role } from "@/modules/access/permissions";
import type { AppointmentStatus } from "@/modules/appointments/state-machine";
import {
  DENTAL_TEMPLATE,
  PHYSIOTHERAPY_TEMPLATE,
} from "@/modules/specialties/templates";
import LogoutButton from "./logout-button";
import TransitionControl from "./transition-control";

const ROLE_LABELS: Record<Role, string> = {
  OWNER: "مالك العيادة",
  CLINIC_ADMIN: "مدير العيادة",
  RECEPTION: "الاستقبال",
  DOCTOR: "طبيب",
  LAB: "مختبر",
  PATIENT: "مريض",
  PLATFORM_ENGINEER: "مهندس المنصة",
};

interface AppointmentRow {
  id: string;
  starts_at_text: string;
  ends_at_text: string;
  status: string;
  patient_name: string;
  patient_id: string;
  service_name_ar: string;
  specialty_code: string;
}

/** DB TIMESTAMPs are UTC walls; format them as Asia/Riyadh local times. */
function formatRiyadhTime(utcWallText: string): string {
  const instant = new Date(`${utcWallText.replace(" ", "T")}Z`);
  return new Intl.DateTimeFormat("ar-SA-u-nu-latn", {
    timeZone: "Asia/Riyadh",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).format(instant);
}

function riyadhTodayBoundsUtcWall(): { start: string; end: string; label: string } {
  const today = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Riyadh",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
  const startInstant = new Date(`${today}T00:00:00+03:00`);
  const endInstant = new Date(startInstant.getTime() + 24 * 3600 * 1000);
  return {
    start: startInstant.toISOString().slice(0, 19),
    end: endInstant.toISOString().slice(0, 19),
    label: today,
  };
}

export default async function DashboardPage() {
  const session = await getCurrentSession();
  if (!session) redirect("/login");

  if (session.role === "PLATFORM_ENGINEER" || !session.tenantId) {
    const counts = await queryGlobal<{ tenants: number }>(
      `SELECT (SELECT count(*) FROM "tenants")::int AS tenants`,
    );
    return (
      <main className="mx-auto max-w-3xl px-4 py-10">
        <div className="flex items-center justify-between gap-4">
          <h1 className="text-2xl font-bold text-slate-900">لوحة مهندس المنصة</h1>
          <LogoutButton />
        </div>
        <p className="mt-2 text-slate-600">
          {session.name} — {session.email}
        </p>
        <section className="mt-6 rounded-2xl bg-white p-6 ring-1 ring-slate-200">
          <h2 className="font-bold text-slate-900">العزل افتراضياً</h2>
          <p className="mt-2 leading-relaxed text-slate-600">
            لا يملك حساب المهندس أي وصول افتراضي إلى بيانات مرضى أي عيادة.
            عدد العيادات المسجلة على المنصة:{" "}
            <strong className="text-slate-900">{counts[0]?.tenants ?? 0}</strong>.
            الوصول لبيانات عيادة بعينها يكون لاحقاً بموافقتها ومدة محددة
            وسجل تدقيق (Break-glass).
          </p>
        </section>
      </main>
    );
  }

  const { start, end, label } = riyadhTodayBoundsUtcWall();
  const tenantId = session.tenantId;

  const { appointments, branchNames } = await withTenant(tenantId, async (client) => {
    const appts = await client.query<AppointmentRow>(
      `SELECT a."id",
              a."startsAt"::text AS starts_at_text,
              a."endsAt"::text AS ends_at_text,
              a."status",
              p."fullName" AS patient_name, p."id" AS patient_id,
              s."name_ar" AS service_name_ar,
              sp."code" AS specialty_code
       FROM "appointments" a
       JOIN "patients" p ON p."id" = a."patientId"
       JOIN "services" s ON s."id" = a."serviceId"
       JOIN "specialties" sp ON sp."id" = s."specialtyId"
       WHERE a."startsAt" >= $1 AND a."startsAt" < $2
       ORDER BY a."startsAt" ASC`,
      [start, end],
    );
    const branches = await client.query<{ name_ar: string }>(
      `SELECT "name_ar" FROM "branches" ORDER BY "name_ar" ASC`,
    );
    return {
      appointments: appts.rows,
      branchNames: branches.rows.map((r) => r.name_ar),
    };
  });

  const completed = appointments.filter((a) => a.status === "COMPLETED").length;
  const cancelled = appointments.filter(
    (a) => a.status === "CANCELLED" || a.status === "NO_SHOW",
  ).length;

  return (
    <main className="mx-auto max-w-5xl px-4 py-8">
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">
            {session.tenantNameAr ?? "لوحة العيادة"}
          </h1>
          <p className="mt-1 text-slate-600">
            {session.name} — {ROLE_LABELS[session.role]} •{" "}
            {branchNames.length ? branchNames.join("، ") : "كل الفروع"}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link
            href="/dashboard/book"
            className="rounded-lg bg-teal-700 px-4 py-2 font-medium text-white hover:bg-teal-800"
          >
            حجز جديد
          </Link>
          <Link href="/dashboard/clinic" className="rounded-lg bg-white px-4 py-2 font-medium text-teal-900 ring-1 ring-teal-200 hover:bg-teal-50">
            إعدادات العيادة
          </Link>
          <Link href="/dashboard/tasks" className="rounded-lg bg-white px-4 py-2 font-medium text-teal-900 ring-1 ring-teal-200 hover:bg-teal-50">
            المهام
          </Link>
          <Link href="/dashboard/notifications" className="rounded-lg bg-white px-4 py-2 font-medium text-teal-900 ring-1 ring-teal-200 hover:bg-teal-50">
            الإشعارات
          </Link>
          <LogoutButton />
        </div>
      </header>

      <section aria-label="ملخص اليوم" className="mt-6 grid gap-3 sm:grid-cols-3">
        <div className="rounded-2xl bg-white p-5 ring-1 ring-slate-200">
          <p className="text-sm text-slate-500">مواعيد اليوم ({label})</p>
          <p className="mt-1 text-3xl font-bold text-slate-900">{appointments.length}</p>
        </div>
        <div className="rounded-2xl bg-white p-5 ring-1 ring-slate-200">
          <p className="text-sm text-slate-500">مكتملة</p>
          <p className="mt-1 text-3xl font-bold text-teal-700">{completed}</p>
        </div>
        <div className="rounded-2xl bg-white p-5 ring-1 ring-slate-200">
          <p className="text-sm text-slate-500">ملغاة / لم يحضر</p>
          <p className="mt-1 text-3xl font-bold text-red-600">{cancelled}</p>
        </div>
      </section>

      <section aria-label="مواعيد اليوم" className="mt-6 rounded-2xl bg-white ring-1 ring-slate-200">
        <h2 className="border-b border-slate-200 px-5 py-4 font-bold text-slate-900">
          جدول اليوم
        </h2>
        {appointments.length === 0 ? (
          <p className="px-5 py-8 text-slate-500">
            لا مواعيد اليوم. سيظهر هنا كل حجز جديد فور إنشائه من الاستقبال.
          </p>
        ) : (
          <ul className="divide-y divide-slate-100">
            {appointments.map((a) => (
              <li key={a.id} className="flex flex-wrap items-center gap-3 px-5 py-4">
                <span dir="ltr" className="font-mono text-sm text-slate-700">
                  {formatRiyadhTime(a.starts_at_text)}–{formatRiyadhTime(a.ends_at_text)}
                </span>
                <Link
                  href={`/dashboard/patients/${a.patient_id}`}
                  className="font-medium text-slate-900 hover:text-teal-800 hover:underline"
                >
                  {a.patient_name}
                </Link>
                <span className="text-slate-500">{a.service_name_ar}</span>
                {(a.status === "IN_CONSULTATION" || a.status === "COMPLETED") && (
                  <Link
                    href={`/dashboard/appointments/${a.id}/visit`}
                    className="rounded-md bg-teal-700 px-2 py-1 text-xs font-medium text-white hover:bg-teal-800"
                  >
                    الزيارة
                  </Link>
                )}
                <TransitionControl
                  appointmentId={a.id}
                  currentStatus={a.status as AppointmentStatus}
                  cancellationReasons={
                    a.specialty_code === "PHYSIOTHERAPY"
                      ? PHYSIOTHERAPY_TEMPLATE.cancellationReasons
                      : DENTAL_TEMPLATE.cancellationReasons
                  }
                />
              </li>
            ))}
          </ul>
        )}
      </section>
    </main>
  );
}
