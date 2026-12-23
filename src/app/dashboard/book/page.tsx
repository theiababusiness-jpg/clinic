import Link from "next/link";
import { redirect } from "next/navigation";
import DashboardShell from "@/components/dashboard-shell";
import { getCurrentSession } from "@/lib/auth/session";
import { withTenant } from "@/lib/db";
import { can } from "@/modules/access/permissions";
import { riyadhToday } from "@/modules/appointments/booking-window";
import BookingForm, { type OptionItem } from "./booking-form";

export const instant = false;

export default async function BookAppointmentPage() {
  const session = await getCurrentSession();
  if (!session) redirect("/login");
  if (!session.tenantId) redirect("/dashboard");
  if (session.role === "PATIENT") redirect("/portal");

  const tenantId = session.tenantId;
  const allowed = can(session, "appointment:create", { tenantId });

  if (!allowed) {
    return (
      <DashboardShell>
      <main className="mx-auto max-w-3xl px-4 py-10">
        <h1 className="text-2xl font-bold text-slate-900">إنشاء موعد</h1>
        <p className="mt-4 rounded-2xl bg-white p-6 text-slate-700 ring-1 ring-slate-200">
          إنشاء المواعيد من صلاحيات الاستقبال وإدارة العيادة. حسابك الحالي
          ({session.role}) لا يملك هذه الصلاحية، لكنه يستطيع متابعة جدول
          اليوم من اللوحة.
        </p>
        <Link href="/dashboard" className="mt-4 inline-block font-medium text-teal-800 hover:underline">
          العودة إلى اللوحة
        </Link>
      </main>
      </DashboardShell>
    );
  }

  const data = await withTenant(tenantId, async (client) => {
    const patients = await client.query<{ id: string; label: string }>(
      `SELECT "id", "fullName" || ' — ' || "phone" AS label
       FROM "patients" ORDER BY "fullName" ASC LIMIT 100`,
    );
    const services = await client.query<{ id: string; label: string }>(
      `SELECT "id", "name_ar" || ' (' || "durationMinutes" || ' دقيقة)' AS label
       FROM "services" WHERE "isActive" ORDER BY "price" ASC`,
    );
    const doctors = await client.query<{ id: string; label: string }>(
      `SELECT d."id", COALESCE(d."displayNameAr", u."name") AS label
       FROM "doctor_profiles" d JOIN "users" u ON u."id" = d."userId"
       ORDER BY label ASC`,
    );
    const branches = await client.query<{ id: string; label: string }>(
      `SELECT "id", "name_ar" AS label FROM "branches" WHERE "isActive" ORDER BY "name_ar" ASC`,
    );
    return {
      patients: patients.rows,
      services: services.rows,
      doctors: doctors.rows,
      branches: branches.rows,
    };
  });

  const asOptions = (rows: { id: string; label: string }[]): OptionItem[] => rows;

  return (
    <DashboardShell>
    <main className="mx-auto max-w-4xl px-4 py-8">
      <h1 className="text-2xl font-bold text-slate-900">حجز موعد جديد</h1>
      <p className="mt-2 text-slate-600">
        يُتحقق من دوام الطبيب ومنع التعارض في الخادم، وتُلتقط مدة الخدمة
        وسعرها كما هي عند الحجز.
      </p>
      <BookingForm
        patients={asOptions(data.patients)}
        services={asOptions(data.services)}
        doctors={asOptions(data.doctors)}
        branches={asOptions(data.branches)}
        defaultDate={riyadhToday()}
      />
      <Link href="/dashboard" className="mt-4 inline-block font-medium text-teal-800 hover:underline">
        العودة إلى جدول اليوم
      </Link>
    </main>
    </DashboardShell>
  );
}
