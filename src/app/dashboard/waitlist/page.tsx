import Link from "next/link";
import { redirect } from "next/navigation";
import DashboardShell from "@/components/dashboard-shell";
import { getCurrentSession } from "@/lib/auth/session";
import { withTenant } from "@/lib/db";
import { riyadhToday } from "@/modules/appointments/booking-window";
import WaitlistBoard, {
  type NoShowData,
  type WaitlistEntryData,
} from "./waitlist-board";

export const instant = false;

const STATUS_LABELS: Record<string, string> = {
  WAITING: "بانتظار عرض",
  OFFERED: "معروض عليه موعد",
  BOOKED: "تم الحجز",
  DECLINED: "رفض العرض",
  EXPIRED: "انتهى العرض",
  CANCELLED: "ملغي",
};

const TASK_STATUS_LABELS: Record<string, string> = {
  OPEN: "مفتوحة",
  IN_PROGRESS: "قيد التنفيذ",
  DONE: "منجزة",
  CANCELLED: "ملغاة",
};

function formatRiyadh(utcWallText: string): string {
  const d = new Date(`${utcWallText.replace(" ", "T")}Z`);
  return new Intl.DateTimeFormat("ar-SA-u-nu-latn", {
    timeZone: "Asia/Riyadh",
    dateStyle: "medium",
    timeStyle: "short",
  }).format(d);
}

function fmtMinutes(m: number | null): string {
  if (m === null) return "";
  return `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
}

export default async function WaitlistPage() {
  const session = await getCurrentSession();
  if (!session) redirect("/login");
  if (!session.tenantId) redirect("/dashboard");
  if (session.role === "PATIENT") redirect("/portal");
  const tenantId = session.tenantId;

  const canManage = ["OWNER", "CLINIC_ADMIN", "RECEPTION", "DOCTOR"].includes(session.role);
  // 30-day window is computed in SQL (now() at UTC) inside the queries below.

  const data = await withTenant(tenantId, async (client) => {
    const entriesRes = await client.query<{
      id: string; patient_label: string; doctor_label: string | null;
      service_label: string | null; preferred_date_text: string | null;
      window_start: number | null; window_end: number | null; status: string;
      proposed_text: string | null; expires_text: string | null;
      doctor_id: string | null; service_id: string | null; branch_id: string;
    }>(
      `SELECT w."id", p."fullName" AS patient_label,
              d."displayNameAr" AS doctor_label, s."name_ar" AS service_label,
              w."preferredDate"::text AS preferred_date_text,
              w."windowStartMinute" AS window_start, w."windowEndMinute" AS window_end,
              w."status",
              w."proposedStartsAt"::text AS proposed_text,
              w."offerExpiresAt"::text AS expires_text,
              w."doctorId" AS doctor_id, w."serviceId" AS service_id,
              w."branchId" AS branch_id
       FROM "waitlist_entries" w
       JOIN "patients" p ON p."id" = w."patientId"
       LEFT JOIN "doctor_profiles" d ON d."id" = w."doctorId"
       LEFT JOIN "services" s ON s."id" = w."serviceId"
       ORDER BY w."createdAt" DESC LIMIT 100`,
    );
    const noShowsRes = await client.query<{
      id: string; patient_label: string; service_label: string;
      starts_text: string; reason: string | null; task_status: string | null;
    }>(
      `SELECT a."id", p."fullName" AS patient_label, s."name_ar" AS service_label,
              a."startsAt"::text AS starts_text,
              (SELECT t."reason" FROM "appointment_transitions" t
               WHERE t."appointmentId" = a."id" AND t."toStatus" = 'NO_SHOW'
               ORDER BY t."createdAt" DESC LIMIT 1) AS reason,
              task."status" AS task_status
       FROM "appointments" a
       JOIN "patients" p ON p."id" = a."patientId"
       JOIN "services" s ON s."id" = a."serviceId"
       LEFT JOIN "tasks" task ON task."id" = a."followUpTaskId"
       WHERE a."status" = 'NO_SHOW'
       ORDER BY a."startsAt" DESC LIMIT 20`,
    );
    const countsRes = await client.query<{ status: string; c: number }>(
      `SELECT "status", count(*)::int AS c FROM "appointments"
       WHERE "startsAt" >= (now() AT TIME ZONE 'UTC') - interval '30 days' GROUP BY "status"`,
    );
    const reasonsRes = await client.query<{ reason: string | null; c: number }>(
      `SELECT t."reason", count(*)::int AS c
       FROM "appointment_transitions" t
       JOIN "appointments" a ON a."id" = t."appointmentId"
       WHERE t."toStatus" = 'NO_SHOW'
         AND a."startsAt" >= (now() AT TIME ZONE 'UTC') - interval '30 days'
       GROUP BY t."reason" ORDER BY c DESC LIMIT 5`,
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
    return {
      entriesRes,
      noShowsRes,
      countsRes,
      reasonsRes,
      patients: patients.rows,
      branches: branches.rows,
      doctors: doctors.rows,
      services: services.rows,
    };
  });

  const entries: WaitlistEntryData[] = data.entriesRes.rows.map((e) => ({
    id: e.id,
    patientLabel: e.patient_label,
    doctorLabel: e.doctor_label ?? "أي طبيب",
    serviceLabel: e.service_label ?? "أي خدمة",
    preferredLabel: [
      e.preferred_date_text ? `التاريخ المفضل ${e.preferred_date_text}` : "أي تاريخ",
      e.window_start !== null && e.window_end !== null
        ? `${fmtMinutes(e.window_start)}–${fmtMinutes(e.window_end)}`
        : "",
      e.status === "WAITING" ? "" : "",
    ]
      .filter(Boolean)
      .join(" • "),
    status: e.status,
    proposedLabel: e.proposed_text ? formatRiyadh(e.proposed_text) : null,
    expiresLabel: e.expires_text ? formatRiyadh(e.expires_text) : null,
    doctorId: e.doctor_id,
    serviceId: e.service_id,
    branchId: e.branch_id,
  }));

  const noShows: NoShowData[] = data.noShowsRes.rows.map((n) => ({
    id: n.id,
    patientLabel: n.patient_label,
    serviceLabel: n.service_label,
    dateLabel: formatRiyadh(n.starts_text),
    reasonLabel: n.reason ?? "بدون سبب مسجل",
    taskStatusLabel: n.task_status
      ? (TASK_STATUS_LABELS[n.task_status] ?? n.task_status)
      : null,
  }));

  const counts = new Map(data.countsRes.rows.map((r) => [r.status, r.c]));
  const total30 = [...counts.values()].reduce((a, b) => a + b, 0);
  const noShow30 = counts.get("NO_SHOW") ?? 0;
  const noShowRate = total30 > 0 ? Math.round((noShow30 / total30) * 100) : 0;
  const waitingNow = entries.filter((e) => e.status === "WAITING").length;

  const kpis = [
    { label: "مواعيد آخر 30 يوماً", value: total30 },
    { label: "حالات لم يحضر", value: noShow30 },
    { label: "نسبة الغياب", value: `${noShowRate}٪` },
    { label: "بانتظار عرض الآن", value: waitingNow },
  ];

  return (
    <DashboardShell>
      <main className="mx-auto max-w-4xl px-4 py-8">
        <p className="text-sm text-slate-500 dark:text-slate-400">
          <Link href="/dashboard" className="hover:underline">لوحة اليوم</Link>
        </p>
        <h1 className="mt-2 text-2xl font-bold text-slate-900 dark:text-slate-100">
          قائمة الانتظار ومتابعة الغياب
        </h1>
        <p className="mt-2 text-slate-600 dark:text-slate-400">
          عند إلغاء موعد يُعرض وقته تلقائياً على أول طلب مطابق، وعند غياب
          مريض تُفتح مهمة متابعة فوراً.
        </p>

        <section aria-label="مؤشرات آخر 30 يوماً" className="mt-6 grid grid-cols-2 gap-3 md:grid-cols-4">
          {kpis.map((kpi) => (
            <div key={kpi.label} className="glass rounded-2xl p-5">
              <p className="text-sm text-[var(--muted)]">{kpi.label}</p>
              <p className="mt-1 text-3xl font-bold" style={{ color: "var(--brand)" }}>
                {kpi.value}
              </p>
            </div>
          ))}
        </section>

        {data.reasonsRes.rows.length > 0 && (
          <p className="mt-3 text-sm text-slate-500 dark:text-slate-400">
            أسباب الغياب (30 يوماً):{" "}
            {data.reasonsRes.rows
              .map((r) => `${r.reason ?? "بدون سبب"} (${r.c})`)
              .join(" • ")}
          </p>
        )}

        <div className="mt-6">
          <WaitlistBoard
            entries={entries}
            noShows={noShows}
            patients={data.patients}
            branches={data.branches}
            doctors={data.doctors}
            services={data.services}
            canManage={canManage}
            defaultDate={riyadhToday()}
          />
        </div>

        <p className="mt-4 text-sm text-slate-400">
          حالات الطلبات: {Object.values(STATUS_LABELS).join(" • ")}
        </p>
      </main>
    </DashboardShell>
  );
}
