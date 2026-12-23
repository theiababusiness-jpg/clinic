import Link from "next/link";
import { redirect } from "next/navigation";
import DashboardShell from "@/components/dashboard-shell";
import { actorFromSession } from "@/lib/auth/actor";
import { getCurrentSession } from "@/lib/auth/session";
import { withTenant } from "@/lib/db";
import { can } from "@/modules/access/permissions";
import ProcessButton from "./process-button";

export const instant = false;

const CODE_LABELS: Record<string, string> = {
  appointment_created: "تأكيد حجز",
  appointment_reminder: "تذكير موعد",
  appointment_cancelled: "إلغاء موعد",
  waitlist_offer: "عرض موعد من الانتظار",
  no_show_followup: "متابعة غياب",
  lab_result_ready: "نتيجة مختبر جاهزة",
};

const STATUS_LABELS: Record<string, string> = {
  PENDING: "معلق",
  SENT: "أُرسل",
  FAILED: "فشل",
  SKIPPED_NO_CONSENT: "تخطي — لا موافقة",
};

function formatRiyadh(utcWallText: string): string {
  const d = new Date(`${utcWallText.replace(" ", "T")}Z`);
  return new Intl.DateTimeFormat("ar-SA-u-nu-latn", {
    timeZone: "Asia/Riyadh",
    dateStyle: "medium",
    timeStyle: "short",
  }).format(d);
}

export default async function NotificationsPage() {
  const session = await getCurrentSession();
  if (!session) redirect("/login");
  if (!session.tenantId) redirect("/dashboard");
  if (session.role === "PATIENT") redirect("/portal");
  const tenantId = session.tenantId;
  const canProcess = can(actorFromSession(session), "export:data", { tenantId });

  const deliveries = await withTenant(tenantId, async (client) => {
    const res = await client.query<{
      id: string;
      channel: string;
      status: string;
      code: string | null;
      scheduled_text: string;
      patient_name: string | null;
    }>(
      `SELECT n."id", n."channel", n."status",
              n."payload"->>'code' AS code,
              n."scheduledAt"::text AS scheduled_text,
              p."fullName" AS patient_name
       FROM "notification_deliveries" n
       LEFT JOIN "patients" p ON p."id" = n."patientId"
       ORDER BY n."scheduledAt" DESC LIMIT 50`,
    );
    return res.rows;
  });

  return (
    <DashboardShell>
    <main className="mx-auto max-w-4xl px-4 py-8">
      <p className="text-sm text-slate-500">
        <Link href="/dashboard" className="hover:underline">لوحة اليوم</Link>
      </p>
      <div className="mt-2 flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-bold text-slate-900">سجل الإشعارات</h1>
        {canProcess && <ProcessButton />}
      </div>
      <p className="mt-2 text-slate-600">
        تُفحص موافقة المريض قبل أي إرسال، ولا تحمل الإشعارات أي تفاصيل
        سريرية — رمز القالب فقط.
      </p>

      <section className="mt-6 rounded-2xl bg-white ring-1 ring-slate-200">
        {deliveries.length === 0 ? (
          <p className="px-5 py-8 text-slate-500">لا إشعارات مسجلة بعد.</p>
        ) : (
          <ul className="divide-y divide-slate-100">
            {deliveries.map((d) => (
              <li key={d.id} className="flex flex-wrap items-center gap-3 px-5 py-3">
                <span className="font-medium text-slate-900">
                  {CODE_LABELS[d.code ?? ""] ?? d.code ?? "إشعار"}
                </span>
                <span dir="ltr" className="text-sm text-slate-500">{d.channel}</span>
                {d.patient_name && <span className="text-slate-700">{d.patient_name}</span>}
                <span className="text-sm text-slate-400">{formatRiyadh(d.scheduled_text)}</span>
                <span className="ms-auto rounded-full bg-teal-50 px-2 py-0.5 text-sm font-medium text-teal-800 ring-1 ring-teal-100">
                  {STATUS_LABELS[d.status] ?? d.status}
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </main>
    </DashboardShell>
  );
}
