import Link from "next/link";
import { redirect } from "next/navigation";

// Authenticated runtime route: block prerendering instead of caching
// behind cookies()/DB access (Next 16 Cache Components).
export const instant = false;

import DashboardShell from "@/components/dashboard-shell";
import LocaleToggle from "@/components/locale-toggle";
import ThemeToggle from "@/components/theme-toggle";
import { getCurrentSession } from "@/lib/auth/session";
import { queryGlobal, withTenant } from "@/lib/db";
import type { Role } from "@/modules/access/permissions";
import type { AppointmentStatus } from "@/modules/appointments/state-machine";
import {
  DENTAL_TEMPLATE,
  PHYSIOTHERAPY_TEMPLATE,
} from "@/modules/specialties/templates";
import LogoutButton from "./logout-button";
import PlatformConsole, {
  type PlatformGrant,
  type PlatformSubscription,
  type PlatformTenant,
} from "./platform-console";
import TodayList, { type TodayAppointment } from "./today-list";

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
    const [rows, subsRows, grantsRows] = await Promise.all([
      queryGlobal<{ tenants: PlatformTenant[] }>(
        `SELECT platform_list_tenants() AS tenants`,
      ),
      queryGlobal<{ subs: PlatformSubscription[] }>(
        `SELECT platform_list_subscriptions() AS subs`,
      ).catch(() => [{ subs: [] as PlatformSubscription[] }]),
      queryGlobal<{ grants: PlatformGrant[] }>(
        `SELECT platform_list_break_glass($1) AS grants`,
        [session.userId],
      ).catch(() => [{ grants: [] as PlatformGrant[] }]),
    ]);
    const tenants = rows[0]?.tenants ?? [];
    const subscriptions = subsRows[0]?.subs ?? [];
    const grants = grantsRows[0]?.grants ?? [];
    return (
      <main className="mx-auto max-w-4xl px-4 py-8">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-xl font-semibold tracking-tight text-zinc-900 dark:text-zinc-100">
              لوحة مهندس المنصة
            </h1>
            <p className="mt-1 text-sm text-[var(--muted)]">
              {session.name} — <span dir="ltr">{session.email}</span>
            </p>
          </div>
          <div className="flex items-center gap-2">
            <ThemeToggle />
            <LocaleToggle />
            <LogoutButton />
          </div>
        </div>

        <section className="mt-6 rounded-lg border border-[var(--line)] bg-[var(--surface)] p-5">
          <h2 className="text-base font-semibold">العزل افتراضياً</h2>
          <p className="mt-2 text-sm leading-relaxed text-[var(--muted)]">
            لا يملك حساب المهندس أي وصول افتراضي إلى بيانات مرضى أي عيادة،
            وهذه اللوحة تدير العيادات والفروع والحسابات فقط دون أي محتوى
            سريري. عدد العيادات:{" "}
            <strong className="text-[var(--ink)] tabular-nums">{tenants.length}</strong>.
            الوصول لبيانات عيادة بعينها يكون بموافقتها ومدة محددة وسجل
            تدقيق (Break-glass).
          </p>
          <ul className="mt-4 space-y-1 text-sm">
            {tenants.map((t) => (
              <li key={t.id} className="flex flex-wrap gap-2">
                <span className="font-medium">{t.nameAr}</span>
                <span dir="ltr" className="text-[var(--muted)]">
                  /{t.slug} — {t.branches.length} فرع
                </span>
              </li>
            ))}
          </ul>
        </section>

        <div className="mt-6">
          <PlatformConsole tenants={tenants} subscriptions={subscriptions} grants={grants} />
        </div>
      </main>
    );
  }

  if (session.role === "PATIENT") redirect("/portal");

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
  const waiting = appointments.filter(
    (a) => a.status === "WAITING" || a.status === "ARRIVED",
  ).length;
  const inConsultation = appointments.filter(
    (a) => a.status === "IN_CONSULTATION",
  ).length;

  const todayItems: TodayAppointment[] = appointments.map((a) => ({
    id: a.id,
    patientId: a.patient_id,
    patientName: a.patient_name,
    serviceName: a.service_name_ar,
    specialtyCode: a.specialty_code,
    status: a.status as AppointmentStatus,
    startLabel: formatRiyadhTime(a.starts_at_text),
    endLabel: formatRiyadhTime(a.ends_at_text),
  }));

  const kpis = [
    { label: `مواعيد اليوم (${label})`, value: appointments.length },
    { label: "في الانتظار / حضر", value: waiting },
    { label: "داخل الكشف", value: inConsultation },
    { label: "مكتملة", value: completed },
    { label: "ملغاة / لم يحضر", value: cancelled },
  ];

  return (
    <DashboardShell>
      <main className="mx-auto max-w-6xl px-4 py-6 sm:px-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <h1 className="text-xl font-semibold tracking-tight sm:text-2xl">جدول اليوم</h1>
            <p className="mt-1 text-sm text-[var(--muted)]">
              {session.name} — {ROLE_LABELS[session.role]} •{" "}
              {branchNames.length ? branchNames.join("، ") : "كل الفروع"}
            </p>
          </div>
          <Link
            href="/dashboard/book"
            className="btn-primary inline-flex items-center gap-2 rounded-md px-4 py-2 text-sm font-semibold"
          >
            <span aria-hidden="true" className="text-lg leading-none">+</span>
            حجز جديد
          </Link>
        </div>

        <section aria-label="ملخص اليوم" className="mt-6 grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-5">
          {kpis.map((kpi) => (
            <div
              key={kpi.label}
              className="rounded-lg border border-[var(--line)] bg-[var(--surface)] p-4"
            >
              <p className="text-xs text-[var(--muted)]">{kpi.label}</p>
              <p dir="ltr" className="mt-1 text-start text-2xl font-semibold tabular-nums" style={{ color: "var(--brand)" }}>
                {kpi.value}
              </p>
            </div>
          ))}
        </section>

        <TodayList
          appointments={todayItems}
          cancellationReasons={{
            DENTAL: DENTAL_TEMPLATE.cancellationReasons,
            PHYSIOTHERAPY: PHYSIOTHERAPY_TEMPLATE.cancellationReasons,
          }}
        />
      </main>
    </DashboardShell>
  );
}
