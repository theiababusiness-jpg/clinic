import Link from "next/link";
import { redirect } from "next/navigation";
import DashboardShell from "@/components/dashboard-shell";
import { actorFromSession } from "@/lib/auth/actor";
import { getCurrentSession } from "@/lib/auth/session";
import { queryGlobal, withTenant } from "@/lib/db";
import { can } from "@/modules/access/permissions";
import BreakGlassPanel, { type EngineerOption, type GrantItem } from "./break-glass-panel";
import BrandPicker from "./brand-picker";
import DataPanel from "./data-panel";
import ClinicSettingsForms, { type OptionItem, type ServiceItem } from "./settings-forms";
import PasswordChangeForm from "./password-change-form";

export const instant = false;

const WEEKDAYS = ["الأحد", "الاثنين", "الثلاثاء", "الأربعاء", "الخميس", "الجمعة", "السبت"];
const EXC_LABELS: Record<string, string> = {
  LEAVE: "إجازة",
  DAY_OFF: "عطلة",
  EXTRA_HOURS: "ساعات إضافية",
};

function fmtMinutes(m: number): string {
  return `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
}

export default async function ClinicSettingsPage() {
  const session = await getCurrentSession();
  if (!session) redirect("/login");
  if (!session.tenantId) redirect("/dashboard");
  if (session.role === "PATIENT") redirect("/portal");
  const tenantId = session.tenantId;
  const actor = actorFromSession(session);

  const canServices = can(actor, "service:manage", { tenantId });
  const canSchedules = can(actor, "schedule:manage", { tenantId });

  const data = await withTenant(tenantId, async (client) => {
    const specialties = await client.query<OptionItem>(
      `SELECT "id", "name_ar" AS label FROM "specialties" ORDER BY "name_ar"`,
    );
    const doctors = await client.query<OptionItem>(
      `SELECT d."id", COALESCE(d."displayNameAr", u."name") AS label
       FROM "doctor_profiles" d JOIN "users" u ON u."id" = d."userId" ORDER BY label`,
    );
    const branches = await client.query<OptionItem>(
      `SELECT "id", "name_ar" AS label FROM "branches" ORDER BY "name_ar"`,
    );
    const servicesRes = await client.query<{
      id: string; name_ar: string; code: string; price: string;
      duration_minutes: number; is_active: boolean;
    }>(
      `SELECT "id", "name_ar", "code", "price"::text AS price,
              "durationMinutes" AS duration_minutes, "isActive" AS is_active
       FROM "services" ORDER BY "price" ASC`,
    );
    const docName = new Map(doctors.rows.map((d) => [d.id, d.label]));
    const branchName = new Map(branches.rows.map((b) => [b.id, b.label]));

    const schedRes = await client.query<{
      id: string; doctor_id: string; branch_id: string;
      weekday: number; start_minute: number; end_minute: number;
    }>(
      `SELECT "id", "doctorId" AS doctor_id, "branchId" AS branch_id,
              "weekday", "startMinute" AS start_minute, "endMinute" AS end_minute
       FROM "doctor_schedules" ORDER BY "weekday" ASC`,
    );
    const excRes = await client.query<{
      id: string; doctor_id: string; branch_id: string;
      date_text: string; type: string; reason: string | null;
    }>(
      `SELECT "id", "doctorId" AS doctor_id, "branchId" AS branch_id,
              "date"::text AS date_text, "type", "reason"
       FROM "schedule_exceptions" ORDER BY "date" DESC LIMIT 30`,
    );

    const grantsRes = await client.query<{
      id: string; engineer_label: string; reason: string;
      expires_text: string; active: boolean;
    }>(
      `SELECT g."id", u."name" AS engineer_label, g."reason",
              g."expiresAt"::text AS expires_text,
              (g."revokedAt" IS NULL AND g."expiresAt" > (now() AT TIME ZONE 'UTC')) AS active
       FROM "break_glass_grants" g
       JOIN "users" u ON u."id" = g."engineerUserId"
       ORDER BY g."createdAt" DESC LIMIT 20`,
    );

    const tenantRes = await client.query<{
      retention_years: number | null; non_medical_days: number | null; brand_color: string;
    }>(`SELECT "retentionYears" AS retention_years, "nonMedicalRetentionDays" AS non_medical_days, "brand_color" FROM "tenants" WHERE "id" = $1`, [tenantId]);
    const medCountRes = await client.query<{ c: number }>(
      `SELECT count(*)::int AS c FROM "clinical_records"`,
    );
    return {
      retentionYears: tenantRes.rows[0]?.retention_years ?? null,
      nonMedicalDays: tenantRes.rows[0]?.non_medical_days ?? null,
      brandColor: tenantRes.rows[0]?.brand_color ?? "#0f766e",
      medicalRecords: medCountRes.rows[0]?.c ?? 0,
      grants: grantsRes.rows.map(
        (g): GrantItem => ({
          id: g.id,
          engineerName: g.engineer_label,
          reason: g.reason,
          expiresLabel: new Intl.DateTimeFormat("ar-SA-u-nu-latn", {
            timeZone: "Asia/Riyadh",
            dateStyle: "medium",
            timeStyle: "short",
          }).format(new Date(`${g.expires_text.replace(" ", "T")}Z`)),
          active: g.active,
        }),
      ),
      specialties: specialties.rows,
      doctors: doctors.rows,
      branches: branches.rows,
      services: servicesRes.rows.map(
        (s): ServiceItem => ({
          id: s.id,
          nameAr: s.name_ar,
          code: s.code,
          price: s.price,
          durationMinutes: s.duration_minutes,
          isActive: s.is_active,
        }),
      ),
      schedules: schedRes.rows.map((s) => ({
        id: s.id,
        label: `${docName.get(s.doctor_id) ?? "طبيب"} — ${WEEKDAYS[s.weekday]} ${fmtMinutes(s.start_minute)}–${fmtMinutes(s.end_minute)} (${branchName.get(s.branch_id) ?? ""})`,
      })),
      exceptions: excRes.rows.map((e) => ({
        id: e.id,
        label: `${EXC_LABELS[e.type] ?? e.type} ${e.date_text} — ${docName.get(e.doctor_id) ?? "طبيب"} (${branchName.get(e.branch_id) ?? ""})${e.reason ? ` — ${e.reason}` : ""}`,
      })),
    };
  });

  const engineers = await queryGlobal<EngineerOption>(
    `SELECT "id", "name" || ' (' || "email" || ')' AS label
     FROM "users" WHERE "isPlatformEngineer" ORDER BY "name" ASC`,
  ).catch(() => [] as EngineerOption[]);

  const canGrant = session.role === "OWNER" || session.role === "CLINIC_ADMIN";

  return (
    <DashboardShell>
    <main className="mx-auto max-w-4xl px-4 py-8">
      <p className="text-sm text-slate-500">
        <Link href="/dashboard" className="hover:underline">لوحة اليوم</Link>
      </p>
      <h1 className="mt-2 text-2xl font-bold text-slate-900">إعدادات العيادة</h1>
      <p className="mt-2 text-slate-600">
        الخدمات والدوام تُعدّل أسعارها ومددها بأثر مستقبلي فقط — المواعيد
        القائمة تحتفظ بلقطتها وقت الحجز.
      </p>
      <div className="mt-6">
        <ClinicSettingsForms
          specialties={data.specialties}
          doctors={data.doctors}
          branches={data.branches}
          services={data.services}
          schedules={data.schedules}
          exceptions={data.exceptions}
          canManageServices={canServices}
          canManageSchedules={canSchedules}
        />
      </div>
      <div className="mt-6">
        <BrandPicker initialColor={data.brandColor} canManage={canGrant} />
      </div>
      <div className="mt-6">
        <PasswordChangeForm />
      </div>
      <div className="mt-6">
        <BreakGlassPanel grants={data.grants} engineers={engineers} canGrant={canGrant} />
      </div>
      <div className="mt-6">
        <DataPanel
          branches={data.branches}
          retentionYears={data.retentionYears}
          nonMedicalDays={data.nonMedicalDays}
          medicalRecords={data.medicalRecords}
          canManage={canGrant}
        />
      </div>
      <p className="mt-4 text-sm text-slate-500 dark:text-slate-400">
        للبحث عن مريض: <Link href="/dashboard/patients" className="text-brand hover:underline ">صفحة المرضى</Link>
      </p>
    </main>
    </DashboardShell>
  );
}
