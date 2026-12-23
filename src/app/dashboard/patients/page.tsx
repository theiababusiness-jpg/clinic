import type { CSSProperties } from "react";
import Link from "next/link";
import { redirect } from "next/navigation";
import DashboardShell from "@/components/dashboard-shell";
import { actorFromSession } from "@/lib/auth/actor";
import { getCurrentSession } from "@/lib/auth/session";
import { withTenant, withTenantAsEngineer } from "@/lib/db";
import { can } from "@/modules/access/permissions";
import PatientsSearch from "./patients-search";

export const instant = false;

interface PatientRow {
  id: string;
  full_name: string;
  phone: string;
  is_minor: boolean;
  updated_text: string;
}

const q0 = "";

export default async function PatientsPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string }>;
}) {
  const session = await getCurrentSession();
  if (!session) redirect("/login");
  if (session.role === "PATIENT") redirect("/portal");

  const params = await searchParams;
  const q = (params.q ?? q0).trim();

  const isEngineerBg =
    session.role === "PLATFORM_ENGINEER" && !!session.breakGlass && !!session.tenantId;
  const tenantId = session.tenantId;

  if (!tenantId) {
    return (
      <DashboardShell>
        <main className="mx-auto max-w-3xl px-4 py-10">
          <h1 className="text-2xl font-bold">المرضى</h1>
          <p className="mt-3 rounded-2xl bg-white p-6 text-slate-700 ring-1 ring-slate-200 dark:bg-slate-900 dark:text-slate-300">
            لا سياق عيادة في جلستك. لمهندس المنصة: يحتاج منحاً نشطاً من
            العيادة لعرض بحث المرضى داخلها.
          </p>
        </main>
      </DashboardShell>
    );
  }

  const actor = actorFromSession(session);
  const allowed = can(actor, "patient:read", { tenantId });

  if (!allowed && !isEngineerBg) {
    return (
      <DashboardShell>
        <main className="mx-auto max-w-3xl px-4 py-10">
          <h1 className="text-2xl font-bold">المرضى</h1>
          <p className="mt-4 rounded-2xl bg-white p-6 text-slate-700 ring-1 ring-slate-200 dark:bg-slate-900 dark:text-slate-300">
            دورك الحالي لا يملك صلاحية بحث المرضى.
          </p>
          <Link href="/dashboard" className="mt-4 inline-block font-medium text-teal-800 hover:underline dark:text-teal-300">
            العودة إلى اللوحة
          </Link>
        </main>
      </DashboardShell>
    );
  }

  const runQuery = async (client: import("@/lib/db").DbClient) => {
    if (q) {
      return client.query<PatientRow>(
        `SELECT "id", "fullName" AS full_name, "phone", "isMinor" AS is_minor,
                "updatedAt"::text AS updated_text
         FROM "patients"
         WHERE "fullName" ILIKE $1 OR "phone" ILIKE $1
         ORDER BY "updatedAt" DESC LIMIT 50`,
        [`%${q}%`],
      );
    }
    return client.query<PatientRow>(
      `SELECT "id", "fullName" AS full_name, "phone", "isMinor" AS is_minor,
              "updatedAt"::text AS updated_text
       FROM "patients" ORDER BY "updatedAt" DESC LIMIT 50`,
    );
  };

  const patientRows = isEngineerBg
    ? (await withTenantAsEngineer(tenantId, runQuery)).rows
    : (await withTenant(tenantId, runQuery)).rows;

  const patients = patientRows.map((p) => ({
    id: p.id,
    fullName: p.full_name,
    phone: p.phone,
    isMinor: p.is_minor,
    href:
      session.role === "PLATFORM_ENGINEER"
        ? `/dashboard/patients/${p.id}`
        : `/dashboard/patients/${p.id}`,
  }));

  const rootStyle = { "--brand": "#0f766e" } as CSSProperties;

  return (
    <div style={rootStyle}>
      <DashboardShell>
        <main className="mx-auto max-w-4xl px-4 py-8">
          <p className="text-sm text-slate-500 dark:text-slate-400">
            <Link href="/dashboard" className="hover:underline">لوحة اليوم</Link>
            {isEngineerBg && " • وصول طارئ (Break-glass) نشط — جرّب كلماتك من قائمة المنح"}
          </p>
          <h1 className="mt-2 text-2xl font-bold text-slate-900 dark:text-slate-100">المرضى</h1>
          <p className="mt-2 text-slate-600 dark:text-slate-400">
            ابحث بالاسم أو رقم الجوال، ثم افتح ملف المريض.
          </p>
          <div className="mt-6">
            <PatientsSearch initialQuery={q} patients={patients} />
          </div>
        </main>
      </DashboardShell>
    </div>
  );
}
