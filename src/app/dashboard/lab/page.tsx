import Link from "next/link";
import { redirect } from "next/navigation";
import DashboardShell from "@/components/dashboard-shell";
import { getCurrentSession } from "@/lib/auth/session";
import { withTenant } from "@/lib/db";
import LabBoard, { type LabOrderData } from "./lab-board";

export const instant = false;

export default async function LabPage() {
  const session = await getCurrentSession();
  if (!session) redirect("/login");
  if (!session.tenantId) redirect("/dashboard");
  if (session.role === "PATIENT") redirect("/portal");
  const tenantId = session.tenantId;

  const canResult = ["LAB", "OWNER", "CLINIC_ADMIN"].includes(session.role);

  const orders = await withTenant(tenantId, async (client) => {
    const res = await client.query<{
      id: string; test_name_ar: string; priority: string; status: string;
      patient_name: string; doctor_label: string; doctor_user_id: string;
      result_body: string | null; rejection_reason: string | null;
    }>(
      `SELECT lo."id", lo."testNameAr" AS test_name_ar, lo."priority", lo."status",
              p."fullName" AS patient_name,
              COALESCE(d."displayNameAr", u."name") AS doctor_label,
              d."userId" AS doctor_user_id,
              lo."resultBody" AS result_body,
              lo."rejectionReason" AS rejection_reason
       FROM "lab_orders" lo
       JOIN "patients" p ON p."id" = lo."patientId"
       JOIN "doctor_profiles" d ON d."id" = lo."doctorId"
       JOIN "users" u ON u."id" = d."userId"
       ORDER BY lo."createdAt" DESC LIMIT 100`,
    );
    return res.rows.map(
      (r): LabOrderData => ({
        id: r.id,
        testNameAr: r.test_name_ar,
        priority: r.priority,
        status: r.status,
        patientLabel: r.patient_name,
        doctorLabel: r.doctor_label,
        resultBody: r.result_body,
        rejectionReason: r.rejection_reason,
        canResult,
        canApprove:
          session.role === "OWNER" ||
          (session.role === "DOCTOR" && r.doctor_user_id === session.userId),
      }),
    );
  });

  return (
    <DashboardShell>
      <main className="mx-auto max-w-4xl px-4 py-8">
        <p className="text-sm text-slate-500 dark:text-slate-400">
          <Link href="/dashboard" className="hover:underline">لوحة اليوم</Link>
        </p>
        <h1 className="mt-2 text-2xl font-bold text-slate-900 dark:text-slate-100">المختبر</h1>
        <p className="mt-2 text-slate-600 dark:text-slate-400">
          طلب الطبيب ← نتيجة المختبر ← اعتماد الطبيب (يوقع النتيجة السريرية)
          ← إشعار المريض. لا يُشعَر المريض قبل الاعتماد.
        </p>
        <div className="mt-6">
          <LabBoard orders={orders} />
        </div>
      </main>
    </DashboardShell>
  );
}
