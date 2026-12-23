import Link from "next/link";
import { redirect } from "next/navigation";
import DashboardShell from "@/components/dashboard-shell";
import { getCurrentSession } from "@/lib/auth/session";
import { withTenant } from "@/lib/db";

export const instant = false;

const STATUS_LABELS: Record<string, string> = {
  BOOKED: "محجوز",
  CONFIRMED: "مؤكد",
  ARRIVED: "حضر",
  WAITING: "في الانتظار",
  IN_CONSULTATION: "داخل الكشف",
  COMPLETED: "مكتمل",
  CANCELLED: "ملغي",
  NO_SHOW: "لم يحضر",
};

function fmtMoney(v: string | number): string {
  const n = typeof v === "string" ? Number(v) : v;
  return Number.isInteger(n) ? String(n) : n.toFixed(2);
}

export default async function ReportsPage({
  searchParams,
}: {
  searchParams: Promise<{ days?: string }>;
}) {
  const session = await getCurrentSession();
  if (!session) redirect("/login");
  if (!session.tenantId) redirect("/dashboard");
  if (session.role === "PATIENT") redirect("/portal");

  const params = await searchParams;
  const requested = Number(params.days ?? "30");
  const days = [7, 30, 90].includes(requested) ? requested : 30;

  if (!["OWNER", "CLINIC_ADMIN"].includes(session.role)) {
    return (
      <DashboardShell>
        <main className="mx-auto max-w-3xl px-4 py-10">
          <h1 className="text-2xl font-bold text-slate-900 dark:text-slate-100">تقارير العيادة</h1>
          <p className="mt-4 rounded-2xl bg-white p-6 text-slate-700 ring-1 ring-slate-200 dark:bg-slate-900 dark:text-slate-300 dark:ring-slate-800">
            تقارير المالك والإدارة متاحة لحسابات المالك ومدير العيادة فقط.
          </p>
          <Link href="/dashboard" className="mt-4 inline-block font-medium text-teal-800 hover:underline dark:text-teal-300">
            العودة إلى اللوحة
          </Link>
        </main>
      </DashboardShell>
    );
  }

  const tenantId = session.tenantId;
  const data = await withTenant(tenantId, async (client) => {
    const sinceSql = `(now() AT TIME ZONE 'UTC') - ($1::int * interval '1 day')`;
    const countsRes = await client.query<{ status: string; c: number }>(
      `SELECT "status", count(*)::int AS c FROM "appointments"
       WHERE "startsAt" >= ${sinceSql} GROUP BY "status"`,
      [days],
    );
    const revenueRes = await client.query<{ total: string; movements: number }>(
      `SELECT COALESCE(SUM("amount"),0)::text AS total, count(*)::int AS movements
       FROM "payments" WHERE "receivedAt" >= ${sinceSql}`,
      [days],
    );
    const plansRes = await client.query<{ approved: number; approved_total: string }>(
      `SELECT count(*)::int AS approved, COALESCE(SUM(tp."totalAmount"),0)::text AS approved_total
       FROM "plan_approvals" pa
       JOIN "treatment_plans" tp ON tp."id" = pa."planId"
       WHERE pa."action" = 'APPROVED' AND pa."createdAt" >= ${sinceSql}`,
      [days],
    );
    const labRes = await client.query<{ approved: number }>(
      `SELECT count(*)::int AS approved FROM "lab_orders"
       WHERE "approvedAt" >= ${sinceSql}`,
      [days],
    );
    const newPatientsRes = await client.query<{ c: number }>(
      `SELECT count(*)::int AS c FROM "patients" WHERE "createdAt" >= ${sinceSql}`,
      [days],
    );
    const branchesRes = await client.query<{
      name_ar: string; appointments: number; no_shows: number; revenue: string;
    }>(
      `SELECT b."name_ar",
              (SELECT count(*)::int FROM "appointments" a
               WHERE a."branchId" = b."id" AND a."startsAt" >= ${sinceSql}) AS appointments,
              (SELECT count(*)::int FROM "appointments" a
               WHERE a."branchId" = b."id" AND a."startsAt" >= ${sinceSql} AND a."status" = 'NO_SHOW') AS no_shows,
              (SELECT COALESCE(SUM(p."amount"),0)::text FROM "payments" p
               WHERE p."branchId" = b."id" AND p."receivedAt" >= ${sinceSql}) AS revenue
       FROM "branches" b ORDER BY b."name_ar" ASC`,
      [days],
    );
    const servicesRes = await client.query<{ description_ar: string; revenue: string }>(
      `SELECT ii."descriptionAr" AS description_ar, SUM(ii."lineTotal")::text AS revenue
       FROM "invoice_items" ii
       JOIN "invoices" inv ON inv."id" = ii."invoiceId"
       WHERE inv."createdAt" >= ${sinceSql}
       GROUP BY ii."descriptionAr" ORDER BY SUM(ii."lineTotal") DESC LIMIT 8`,
      [days],
    );
    const methodsRes = await client.query<{ method: string; total: string; c: number }>(
      `SELECT "method", SUM("amount")::text AS total, count(*)::int AS c
       FROM "payments" WHERE "receivedAt" >= ${sinceSql}
       GROUP BY "method" ORDER BY SUM("amount") DESC`,
      [days],
    );
    return {
      countsRes,
      revenueRes,
      plansRes,
      labRes,
      newPatientsRes,
      branchesRes,
      servicesRes,
      methodsRes,
    };
  });

  const counts = new Map(data.countsRes.rows.map((r) => [r.status, r.c]));
  const totalAppts = [...counts.values()].reduce((a, b) => a + b, 0);
  const noShows = counts.get("NO_SHOW") ?? 0;
  const noShowRate = totalAppts > 0 ? Math.round((noShows / totalAppts) * 100) : 0;
  const maxServiceRevenue = Math.max(
    1,
    ...data.servicesRes.rows.map((r) => Number(r.revenue)),
  );

  const kpis = [
    { label: `مواعيد آخر ${days} يوماً`, value: totalAppts },
    { label: "مكتملة", value: counts.get("COMPLETED") ?? 0 },
    { label: "نسبة الغياب", value: `${noShowRate}٪` },
    { label: "صافي المدفوعات (ر.س)", value: fmtMoney(data.revenueRes.rows[0]?.total ?? "0") },
    { label: "خطط معتمدة", value: data.plansRes.rows[0]?.approved ?? 0 },
    { label: "نتائج مختبر معتمدة", value: data.labRes.rows[0]?.approved ?? 0 },
    { label: "مرضى جدد", value: data.newPatientsRes.rows[0]?.c ?? 0 },
    { label: "حركات مالية", value: data.revenueRes.rows[0]?.movements ?? 0 },
  ];

  return (
    <DashboardShell>
      <main className="mx-auto max-w-5xl px-4 py-8">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold text-slate-900 dark:text-slate-100">تقارير العيادة</h1>
            <p className="mt-1 text-slate-600 dark:text-slate-400">
              نظرة مجمعة لفروعك خلال الفترة المختارة.
            </p>
          </div>
          <div className="flex gap-2" role="group" aria-label="الفترة">
            {[7, 30, 90].map((d) => (
              <Link
                key={d}
                href={`/dashboard/reports?days=${d}`}
                aria-current={days === d ? "page" : undefined}
                className={
                  days === d
                    ? "rounded-full bg-teal-700 px-4 py-2 font-bold text-white dark:bg-teal-500 dark:text-slate-950"
                    : "rounded-full bg-white px-4 py-2 font-medium ring-1 ring-slate-200 hover:bg-slate-50 dark:bg-slate-900 dark:ring-slate-700"
                }
              >
                {d} يوماً
              </Link>
            ))}
          </div>
        </div>

        <section aria-label="مؤشرات الفترة" className="mt-6 grid grid-cols-2 gap-3 md:grid-cols-4">
          {kpis.map((kpi) => (
            <div key={kpi.label} className="glass rounded-2xl p-5">
              <p className="text-sm text-[var(--muted)]">{kpi.label}</p>
              <p className="mt-1 text-3xl font-bold" style={{ color: "var(--brand)" }}>
                {kpi.value}
              </p>
            </div>
          ))}
        </section>

        <section aria-label="أداء الفروع" className="mt-6 rounded-2xl bg-white ring-1 ring-slate-200 dark:bg-slate-900 dark:ring-slate-800">
          <h2 className="border-b border-slate-200 px-5 py-4 font-bold text-slate-900 dark:border-slate-800 dark:text-slate-100">
            حسب الفرع
          </h2>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[520px] text-start">
              <thead>
                <tr className="text-sm text-slate-500 dark:text-slate-400">
                  <th className="px-5 py-3 font-medium">الفرع</th>
                  <th className="px-5 py-3 font-medium">المواعيد</th>
                  <th className="px-5 py-3 font-medium">لم يحضر</th>
                  <th className="px-5 py-3 font-medium">صافي المدفوعات (ر.س)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {data.branchesRes.rows.map((b) => (
                  <tr key={b.name_ar}>
                    <td className="px-5 py-3 font-medium text-slate-900 dark:text-slate-100">{b.name_ar}</td>
                    <td className="px-5 py-3">{b.appointments}</td>
                    <td className="px-5 py-3">{b.no_shows}</td>
                    <td className="px-5 py-3">{fmtMoney(b.revenue)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        <div className="mt-6 grid gap-6 md:grid-cols-2">
          <section aria-label="حالات المواعيد" className="rounded-2xl bg-white p-5 ring-1 ring-slate-200 dark:bg-slate-900 dark:ring-slate-800">
            <h2 className="font-bold text-slate-900 dark:text-slate-100">حالات المواعيد</h2>
            <ul className="mt-3 space-y-2">
              {Object.entries(STATUS_LABELS).map(([key, label]) => (
                <li key={key} className="flex items-center gap-3">
                  <span className="w-28 text-slate-600 dark:text-slate-400">{label}</span>
                  <span className="h-2.5 flex-1 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                    <span
                      className="block h-full rounded-full bg-teal-600"
                      style={{ width: `${totalAppts ? ((counts.get(key) ?? 0) / totalAppts) * 100 : 0}%` }}
                    />
                  </span>
                  <span className="w-10 text-left font-medium" dir="ltr">{counts.get(key) ?? 0}</span>
                </li>
              ))}
            </ul>
          </section>

          <section aria-label="أعلى الخدمات إيراداً" className="rounded-2xl bg-white p-5 ring-1 ring-slate-200 dark:bg-slate-900 dark:ring-slate-800">
            <h2 className="font-bold text-slate-900 dark:text-slate-100">أعلى بنود الفواتير إيراداً</h2>
            {data.servicesRes.rows.length === 0 ? (
              <p className="mt-3 text-slate-500 dark:text-slate-400">لا فواتير في الفترة.</p>
            ) : (
              <ul className="mt-3 space-y-2">
                {data.servicesRes.rows.map((s) => (
                  <li key={s.description_ar} className="flex items-center gap-3">
                    <span className="w-40 truncate text-slate-700 dark:text-slate-300">{s.description_ar}</span>
                    <span className="h-2.5 flex-1 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                      <span
                        className="block h-full rounded-full bg-teal-600"
                        style={{ width: `${(Number(s.revenue) / maxServiceRevenue) * 100}%` }}
                      />
                    </span>
                    <span className="w-20 text-left font-medium" dir="ltr">{fmtMoney(s.revenue)}</span>
                  </li>
                ))}
              </ul>
            )}
            <h3 className="mt-5 font-bold text-slate-900 dark:text-slate-100">المدفوعات حسب الطريقة</h3>
            {data.methodsRes.rows.length === 0 ? (
              <p className="mt-2 text-slate-500 dark:text-slate-400">لا مدفوعات في الفترة.</p>
            ) : (
              <ul className="mt-2 space-y-1 text-slate-700 dark:text-slate-300">
                {data.methodsRes.rows.map((m) => (
                  <li key={m.method} className="flex gap-3">
                    <span dir="ltr">{m.method}</span>
                    <span className="text-slate-400">({m.c})</span>
                    <span className="ms-auto font-medium">{fmtMoney(m.total)} ر.س</span>
                  </li>
                ))}
              </ul>
            )}
            <p className="mt-4 text-sm text-slate-400">
              قيمة الخطط المعتمدة في الفترة: {fmtMoney(data.plansRes.rows[0]?.approved_total ?? "0")} ر.س
            </p>
          </section>
        </div>
      </main>
    </DashboardShell>
  );
}
