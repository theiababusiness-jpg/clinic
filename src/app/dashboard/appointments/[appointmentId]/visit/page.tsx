import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import DashboardShell from "@/components/dashboard-shell";
import { actorFromSession } from "@/lib/auth/actor";
import { getCurrentSession } from "@/lib/auth/session";
import { withTenant } from "@/lib/db";
import { can } from "@/modules/access/permissions";
import { STATUS_LABELS_AR } from "@/modules/appointments/state-machine";
import { DENTAL_TEMPLATE, PHYSIOTHERAPY_TEMPLATE } from "@/modules/specialties/templates";
import CreateEncounterButton from "./create-encounter-button";
import LabOrderForm from "./lab-order-form";
import VisitWorkspace, { type VisitRecordItem } from "./visit-workspace";

export const instant = false;

interface ApptRow {
  status: string;
  branch_id: string;
  patient_id: string;
  patient_name: string;
  service_name_ar: string;
  specialty_code: string;
  doctor_user_id: string;
}

interface RecordRow {
  id: string;
  type: string;
  section_key: string;
  version: number;
  body: string;
  custom_fields: Record<string, unknown>;
  signed: boolean;
  created_text: string;
}

function formatRiyadh(utcWallText: string): string {
  const instantDate = new Date(`${utcWallText.replace(" ", "T")}Z`);
  return new Intl.DateTimeFormat("ar-SA-u-nu-latn", {
    timeZone: "Asia/Riyadh",
    dateStyle: "medium",
    timeStyle: "short",
  }).format(instantDate);
}

export default async function VisitPage({
  params,
}: {
  params: Promise<{ appointmentId: string }>;
}) {
  const session = await getCurrentSession();
  if (!session) redirect("/login");
  if (!session.tenantId) redirect("/dashboard");
  if (session.role === "PATIENT") redirect("/portal");
  const { appointmentId } = await params;
  const tenantId = session.tenantId;
  const actor = actorFromSession(session);

  const data = await withTenant(tenantId, async (client) => {
    const apptRes = await client.query<ApptRow>(
      `SELECT a."status", a."branchId" AS branch_id, a."patientId" AS patient_id,
              p."fullName" AS patient_name, s."name_ar" AS service_name_ar,
              sp."code" AS specialty_code, d."userId" AS doctor_user_id
       FROM "appointments" a
       JOIN "patients" p ON p."id" = a."patientId"
       JOIN "services" s ON s."id" = a."serviceId"
       JOIN "specialties" sp ON sp."id" = s."specialtyId"
       JOIN "doctor_profiles" d ON d."id" = a."doctorId"
       WHERE a."id" = $1`,
      [appointmentId],
    );
    const appt = apptRes.rows[0];
    if (!appt) return null;

    const encRes = await client.query<{ id: string; completed_at: string | null }>(
      `SELECT "id", "completedAt" AS completed_at FROM "encounters" WHERE "appointmentId" = $1`,
      [appointmentId],
    );
    const encounter = encRes.rows[0] ?? null;

    let records: RecordRow[] = [];
    if (encounter && can(actor, "clinical:read", { tenantId, branchId: appt.branch_id })) {
      const recRes = await client.query<RecordRow>(
        `SELECT "id", "type", "sectionKey" AS section_key, "version", "body",
                "customFields" AS custom_fields, ("signedAt" IS NOT NULL) AS signed,
                "createdAt"::text AS created_text
         FROM "clinical_records" WHERE "encounterId" = $1 ORDER BY "version" ASC`,
        [encounter.id],
      );
      records = recRes.rows;
    }
    let labOrders: { test_name_ar: string; status: string }[] = [];
    if (encounter) {
      const labRes = await client.query<{ test_name_ar: string; status: string }>(
        `SELECT "testNameAr" AS test_name_ar, "status" FROM "lab_orders"
         WHERE "encounterId" = $1 ORDER BY "createdAt" DESC`,
        [encounter.id],
      );
      labOrders = labRes.rows;
    }
    return { appt, encounter, records, labOrders };
  });

  if (!data) notFound();
  const { appt, encounter, records, labOrders } = data;

  const resource = { tenantId, branchId: appt.branch_id };
  const canWrite =
    can(actor, "clinical:write", resource) &&
    (session.role !== "DOCTOR" || appt.doctor_user_id === session.userId);
  const canRead = can(actor, "clinical:read", resource);
  const canSign = can(actor, "clinical:sign", resource);
  const eligibleToOpen =
    appt.status === "IN_CONSULTATION" || appt.status === "COMPLETED";

  const template =
    appt.specialty_code === "PHYSIOTHERAPY" ? PHYSIOTHERAPY_TEMPLATE : DENTAL_TEMPLATE;

  const items: VisitRecordItem[] = records.map((r) => ({
    id: r.id,
    type: r.type,
    sectionKey: r.section_key,
    version: r.version,
    body: r.body,
    customFields: r.custom_fields ?? {},
    signed: r.signed,
    createdLabel: formatRiyadh(r.created_text),
  }));

  return (
    <DashboardShell>
    <main className="mx-auto max-w-4xl px-4 py-8">
      <header>
        <p className="text-sm text-slate-500">
          <Link href="/dashboard" className="hover:underline">لوحة اليوم</Link>
          {" / "}
          <Link href={`/dashboard/patients/${appt.patient_id}`} className="hover:underline">
            {appt.patient_name}
          </Link>
        </p>
        <h1 className="mt-2 text-2xl font-bold text-slate-900">
          زيارة {appt.patient_name}
        </h1>
        <p className="mt-1 text-slate-600">
          {appt.service_name_ar} • الحالة:{" "}
          {STATUS_LABELS_AR[appt.status as keyof typeof STATUS_LABELS_AR] ?? appt.status}
          {encounter?.completed_at ? " • الزيارة منتهية" : ""}
        </p>
      </header>

      {!canRead && !canWrite ? (
        <p className="mt-6 rounded-2xl bg-white p-6 text-slate-700 ring-1 ring-slate-200">
          المحتوى السريري لهذه الزيارة غير ظاهر لدورك الحالي. تظهر لك
          العمليات التشغيلية (الحجز والحالة) من لوحة اليوم فقط.
        </p>
      ) : !encounter ? (
        <section className="mt-6 rounded-2xl bg-white p-6 ring-1 ring-slate-200">
          {eligibleToOpen && canWrite ? (
            <>
              <h2 className="font-bold text-slate-900">لم تُفتح الزيارة بعد</h2>
              <p className="mb-4 mt-1 text-slate-600">
                افتح الزيارة لبدء السجل السريري الزمني لهذا الموعد.
              </p>
              <CreateEncounterButton appointmentId={appointmentId} />
            </>
          ) : (
            <p className="text-slate-600">
              تُفتح الزيارة عندما يصل الموعد لحالة «داخل الكشف» من لوحة
              اليوم، أو تُستكمل لاحقاً إن كان مكتملاً.
            </p>
          )}
        </section>
      ) : (
        <div className="mt-6">
          <VisitWorkspace
            encounterId={encounter.id}
            completed={!!encounter.completed_at}
            canWrite={canWrite}
            canSign={canSign}
            sections={template.encounterSections}
            fields={[...template.encounterCustomFields]}
            records={items}
          />
          <section aria-label="طلبات المختبر" className="mt-6 rounded-2xl bg-white p-5 ring-1 ring-slate-200 dark:bg-slate-900 dark:ring-slate-800">
            <h2 className="font-bold text-slate-900 dark:text-slate-100">
              طلبات المختبر في هذه الزيارة
            </h2>
            {labOrders.length === 0 ? (
              <p className="mt-2 text-slate-500 dark:text-slate-400">لا طلبات بعد.</p>
            ) : (
              <ul className="mt-2 divide-y divide-slate-100 dark:divide-slate-800">
                {labOrders.map((o, i) => (
                  <li key={i} className="flex flex-wrap items-center gap-3 py-2">
                    <span className="font-medium text-slate-800 dark:text-slate-200">{o.test_name_ar}</span>
                    <span className="ms-auto rounded-full bg-teal-50 px-3 py-1 text-sm font-medium text-teal-800 ring-1 ring-teal-100 dark:bg-teal-950 dark:text-teal-300">
                      {o.status}
                    </span>
                  </li>
                ))}
              </ul>
            )}
            {canWrite && <LabOrderForm encounterId={encounter.id} />}
          </section>
        </div>
      )}
    </main>
    </DashboardShell>
  );
}
