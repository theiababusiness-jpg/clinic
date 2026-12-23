import type { CSSProperties } from "react";
import Link from "next/link";
import { redirect } from "next/navigation";

// Authenticated runtime route: block prerendering instead of caching
// behind cookies()/DB access (Next 16 Cache Components).
export const instant = false;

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
      <main className="mx-auto max-w-4xl px-4 py-10">
        <div className="flex items-center justify-between gap-4">
          <h1 className="text-2xl font-bold text-slate-900 dark:text-slate-100">لوحة مهندس المنصة</h1>
          <div className="flex items-center gap-2">
            <ThemeToggle />
            <LogoutButton />
          </div>
        </div>
        <p className="mt-2 text-slate-600 dark:text-slate-400">
          {session.name} — {session.email}
        </p>
        <section className="mt-6 rounded-2xl bg-white p-6 ring-1 ring-slate-200 dark:bg-slate-900 dark:ring-slate-800">
          <h2 className="font-bold text-slate-900 dark:text-slate-100">العزل افتراضياً</h2>
          <p className="mt-2 leading-relaxed text-slate-600 dark:text-slate-400">
            لا يملك حساب المهندس أي وصول افتراضي إلى بيانات مرضى أي عيادة،
            وهذه اللوحة تدير العيادات والفروع والحسابات فقط دون أي محتوى
            سريري. عدد العيادات:{" "}
            <strong className="text-slate-900 dark:text-slate-100">{tenants.length}</strong>.
            الوصول لبيانات عيادة بعينها يكون بموافقتها ومدة محددة وسجل
            تدقيق (Break-glass).
          </p>
          <ul className="mt-4 space-y-1 text-slate-700 dark:text-slate-300">
            {tenants.map((t) => (
              <li key={t.id}>
                {t.nameAr}{" "}
                <span dir="ltr" className="text-slate-400">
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

  const { appointments, branchNames, tenantSlug, brandColor } = await withTenant(
    tenantId,
    async (client) => {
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
      const tenant = await client.query<{ slug: string; brand_color: string }>(
        `SELECT "slug", "brand_color" FROM "tenants" WHERE "id" = $1`,
        [tenantId],
      );
      return {
        appointments: appts.rows,
        branchNames: branches.rows.map((r) => r.name_ar),
        tenantSlug: tenant.rows[0]?.slug ?? "",
        brandColor: tenant.rows[0]?.brand_color ?? "#0f766e",
      };
    },
  );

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

  const navItems = [
    { href: "/dashboard", label: "لوحة اليوم", active: true },
    { href: "/dashboard/book", label: "حجز جديد", active: false },
    { href: "/dashboard/clinic", label: "إعدادات العيادة", active: false },
    { href: "/dashboard/tasks", label: "المهام", active: false },
    { href: "/dashboard/notifications", label: "الإشعارات", active: false },
  ];

  const kpis = [
    { label: `مواعيد اليوم (${label})`, value: appointments.length },
    { label: "في الانتظار / حضر", value: waiting },
    { label: "داخل الكشف", value: inConsultation },
    { label: "مكتملة", value: completed },
    { label: "ملغاة / لم يحضر", value: cancelled },
  ];

  const rootStyle = { "--brand": brandColor } as CSSProperties;

  return (
    <div
      style={rootStyle}
      className="min-h-screen bg-[var(--surface-soft)] text-[var(--ink)]"
    >
      <div className="flex">
        {/* Sidebar (desktop) */}
        <aside className="sticky top-0 hidden h-screen w-72 shrink-0 flex-col border-e border-[var(--line)] bg-[var(--surface)] lg:flex">
          <div className="flex items-center gap-3 px-5 py-5">
            <span
              aria-hidden="true"
              className="flex h-11 w-11 items-center justify-center rounded-xl text-lg font-bold text-white shadow"
              style={{ background: "var(--brand)" }}
            >
              {(session.tenantNameAr ?? "ع").replace(/^عيادة\s*/, "").charAt(0)}
            </span>
            <div className="min-w-0">
              <p className="truncate font-bold">{session.tenantNameAr ?? "لوحة العيادة"}</p>
              <p className="truncate text-sm text-[var(--muted)]">
                {branchNames.length ? branchNames.join("، ") : "كل الفروع"}
              </p>
            </div>
          </div>

          <nav aria-label="التنقل الرئيسي" className="space-y-1 px-3">
            {navItems.map((item) => (
              <Link
                key={item.href}
                href={item.href}
                aria-current={item.active ? "page" : undefined}
                className={
                  item.active
                    ? "block rounded-xl px-4 py-2.5 font-bold text-white shadow"
                    : "block rounded-xl px-4 py-2.5 text-[var(--muted)] hover:bg-[var(--surface-soft)] hover:text-[var(--ink)]"
                }
                style={item.active ? { background: "var(--brand)" } : undefined}
              >
                {item.label}
              </Link>
            ))}
            {tenantSlug && (
              <a
                href={`/clinic/${tenantSlug}`}
                target="_blank"
                rel="noreferrer"
                className="block rounded-xl px-4 py-2.5 text-[var(--muted)] hover:bg-[var(--surface-soft)] hover:text-[var(--ink)]"
              >
                موقع العيادة ↗
              </a>
            )}
          </nav>

          <div className="mt-auto border-t border-[var(--line)] p-4">
            <p className="font-medium">{session.name}</p>
            <p className="truncate text-sm text-[var(--muted)]">
              {ROLE_LABELS[session.role]} • <span dir="ltr">{session.email}</span>
            </p>
            <div className="mt-3 flex items-center gap-2">
              <ThemeToggle />
              <LogoutButton />
            </div>
          </div>
        </aside>

        {/* Main column */}
        <div className="min-w-0 flex-1">
          {/* Mobile top bar */}
          <header className="glass sticky top-0 z-10 flex items-center justify-between gap-3 border-b border-[var(--line)] px-4 py-3 lg:hidden">
            <p className="truncate font-bold">{session.tenantNameAr ?? "لوحة العيادة"}</p>
            <div className="flex shrink-0 items-center gap-2">
              <ThemeToggle />
              <LogoutButton />
            </div>
          </header>

          <main className="mx-auto max-w-6xl px-4 py-6 sm:px-6">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div>
                <h1 className="text-2xl font-bold sm:text-3xl">جدول اليوم</h1>
                <p className="mt-1 text-[var(--muted)]">
                  {session.name} — {ROLE_LABELS[session.role]} •{" "}
                  {branchNames.length ? branchNames.join("، ") : "كل الفروع"}
                </p>
              </div>
              <Link
                href="/dashboard/book"
                className="rounded-full px-5 py-2.5 font-bold text-white shadow transition hover:-translate-y-0.5 hover:opacity-95"
                style={{ background: "var(--brand)" }}
              >
                + حجز جديد
              </Link>
            </div>

            {/* Mobile nav chips */}
            <nav aria-label="التنقل" className="mt-4 flex gap-2 overflow-x-auto pb-1 lg:hidden">
              {navItems.slice(1).map((item) => (
                <Link
                  key={item.href}
                  href={item.href}
                  className="shrink-0 rounded-full bg-[var(--surface)] px-4 py-2 text-sm font-medium ring-1 ring-[var(--line)]"
                >
                  {item.label}
                </Link>
              ))}
            </nav>

            <section aria-label="ملخص اليوم" className="mt-6 grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-5">
              {kpis.map((kpi) => (
                <div key={kpi.label} className="glass lift-card rounded-2xl p-5">
                  <p className="text-sm text-[var(--muted)]">{kpi.label}</p>
                  <p className="mt-1 text-3xl font-bold" style={{ color: "var(--brand)" }}>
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
        </div>
      </div>
    </div>
  );
}
