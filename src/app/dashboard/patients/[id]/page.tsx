import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import DashboardShell from "@/components/dashboard-shell";
import { actorFromSession } from "@/lib/auth/actor";
import { getCurrentSession } from "@/lib/auth/session";
import { withTenant } from "@/lib/db";
import { can } from "@/modules/access/permissions";
import { STATUS_LABELS_AR } from "@/modules/appointments/state-machine";
import ConsentControl from "./consent-control";
import DocumentUpload from "./document-upload";
import TreatmentPlans, {
  type PaymentData,
  type PlanData,
} from "./treatment-plans";

export const instant = false;

interface PatientRow {
  full_name: string;
  phone: string;
  is_minor: boolean;
  guardian_name: string | null;
  guardian_phone: string | null;
}

interface ConsentRow {
  type: string;
  status: string;
}

interface ApptRow {
  id: string;
  starts_text: string;
  status: string;
  service_name_ar: string;
  encounter_id: string | null;
}

interface DocRow {
  id: string;
  kind: string;
  created_text: string;
}

interface TimelineRow {
  body: string;
  type: string;
  section_key: string;
  version: number;
  signed: boolean;
  created_text: string;
  service_name_ar: string;
}

function formatRiyadh(utcWallText: string): string {
  const d = new Date(`${utcWallText.replace(" ", "T")}Z`);
  return new Intl.DateTimeFormat("ar-SA-u-nu-latn", {
    timeZone: "Asia/Riyadh",
    dateStyle: "medium",
    timeStyle: "short",
  }).format(d);
}

const CONSENT_TYPES = ["TREATMENT_COMMS", "MARKETING", "DATA_SHARING"] as const;

export default async function PatientPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const session = await getCurrentSession();
  if (!session) redirect("/login");
  if (!session.tenantId) redirect("/dashboard");
  const { id } = await params;
  const tenantId = session.tenantId;
  const actor = actorFromSession(session);

  if (!can(actor, "patient:read", { tenantId, patientId: id })) {
    return (
      <DashboardShell>
      <main className="mx-auto max-w-3xl px-4 py-10">
        <h1 className="text-2xl font-bold text-slate-900">المريض</h1>
        <p className="mt-4 rounded-2xl bg-white p-6 text-slate-700 ring-1 ring-slate-200">
          لا يملك دورك الحالي صلاحية عرض ملفات المرضى.
        </p>
        <Link href="/dashboard" className="mt-4 inline-block font-medium text-teal-800 hover:underline">
          العودة إلى اللوحة
        </Link>
      </main>
      </DashboardShell>
    );
  }

  const canClinicalRead = can(actor, "clinical:read", { tenantId });
  const canUpload = ["OWNER", "CLINIC_ADMIN", "RECEPTION", "DOCTOR"].includes(
    session.role,
  );
  const canWritePlans = can(actor, "clinical:write", { tenantId });
  const canRecordPayment = ["OWNER", "CLINIC_ADMIN", "RECEPTION"].includes(session.role);
  const canConsentManage = can(actor, "consent:manage", { tenantId, patientId: id });

  const data = await withTenant(tenantId, async (client) => {
    const patRes = await client.query<PatientRow>(
      `SELECT "fullName" AS full_name, "phone", "isMinor" AS is_minor,
              "guardianName" AS guardian_name, "guardianPhone" AS guardian_phone
       FROM "patients" WHERE "id" = $1`,
      [id],
    );
    const patient = patRes.rows[0];
    if (!patient) return null;

    const branchRes = await client.query<{ name_ar: string }>(
      `SELECT b."name_ar" FROM "patient_branches" pb
       JOIN "branches" b ON b."id" = pb."branchId"
       WHERE pb."patientId" = $1 ORDER BY b."name_ar"`,
      [id],
    );

    const consentRes = await client.query<ConsentRow>(
      `SELECT "type", "status" FROM "consents"
       WHERE "patientId" = $1 ORDER BY "grantedAt" DESC`,
      [id],
    );
    const effective = new Map<string, string>();
    for (const row of consentRes.rows) {
      if (!effective.has(row.type)) effective.set(row.type, row.status);
    }

    const apptRes = await client.query<ApptRow>(
      `SELECT a."id", a."startsAt"::text AS starts_text, a."status",
              s."name_ar" AS service_name_ar, e."id" AS encounter_id
       FROM "appointments" a
       JOIN "services" s ON s."id" = a."serviceId"
       LEFT JOIN "encounters" e ON e."appointmentId" = a."id"
       WHERE a."patientId" = $1 ORDER BY a."startsAt" DESC LIMIT 20`,
      [id],
    );

    const plansRes = await client.query<{
      id: string; title_ar: string; status: string; total_amount: string;
      currency: string; invoice_number: string | null; invoice_status: string | null;
      supersedes_plan_id: string | null;
    }>(
      `SELECT tp."id", tp."titleAr" AS title_ar, tp."status",
              tp."totalAmount"::text AS total_amount, tp."currency",
              inv."number" AS invoice_number, inv."status" AS invoice_status,
              tp."supersedesPlanId" AS supersedes_plan_id
       FROM "treatment_plans" tp
       LEFT JOIN "invoices" inv ON inv."planId" = tp."id"
       WHERE tp."patientId" = $1 ORDER BY tp."createdAt" DESC`,
      [id],
    );
    const itemsRes = await client.query<{
      id: string; plan_id: string; description_ar: string; quantity: number;
      unit_price: string; line_total: string; planned_sessions: number; delivered_sessions: number;
    }>(
      `SELECT i."id", i."planId" AS plan_id, i."descriptionAr" AS description_ar, i."quantity",
              i."unitPrice"::text AS unit_price, i."lineTotal"::text AS line_total,
              i."plannedSessions" AS planned_sessions, i."deliveredSessions" AS delivered_sessions
       FROM "treatment_plan_items" i
       JOIN "treatment_plans" tp ON tp."id" = i."planId"
       WHERE tp."patientId" = $1 ORDER BY i."id" ASC`,
      [id],
    );
    const approvalsRes = await client.query<{
      plan_id: string; action: string; actor_role: string; actor_name: string;
      method: string; guardian_name: string | null; created_text: string;
    }>(
      `SELECT a."planId" AS plan_id, a."action", a."actorRole" AS actor_role,
              a."actorName" AS actor_name, a."method", a."guardianName" AS guardian_name,
              a."createdAt"::text AS created_text
       FROM "plan_approvals" a
       JOIN "treatment_plans" tp ON tp."id" = a."planId"
       WHERE tp."patientId" = $1 ORDER BY a."createdAt" ASC`,
      [id],
    );
    const paymentsRes = await client.query<{
      id: string; kind: string; method: string; amount: string;
      reference: string | null; received_text: string;
    }>(
      `SELECT "id", "kind", "method", "amount"::text AS amount, "reference",
              "receivedAt"::text AS received_text
       FROM "payments" WHERE "patientId" = $1 ORDER BY "receivedAt" DESC LIMIT 50`,
      [id],
    );
    const balanceRes = await client.query<{ total: string }>(
      `SELECT COALESCE(SUM("amount"),0)::text AS total FROM "payments" WHERE "patientId" = $1`,
      [id],
    );
    const servicesRes = await client.query<{ id: string; label: string; price: string }>(
      `SELECT "id", "name_ar" || ' (' || "durationMinutes" || ' دقيقة)' AS label,
              "price"::text AS price
       FROM "services" WHERE "isActive" ORDER BY "price" ASC`,
    );
    const branchOptsRes = await client.query<{ id: string; label: string }>(
      `SELECT "id", "name_ar" AS label FROM "branches" ORDER BY "name_ar" ASC`,
    );

    const plans: PlanData[] = plansRes.rows.map((p) => ({
      id: p.id,
      titleAr: p.title_ar,
      status: p.status,
      totalAmount: p.total_amount,
      currency: p.currency,
      invoiceNumber: p.invoice_number,
      invoiceStatus: p.invoice_status,
      supersedesPlanId: p.supersedes_plan_id,
      items: itemsRes.rows
        .filter((i) => i.plan_id === p.id)
        .map((i) => ({
          id: i.id,
          descriptionAr: i.description_ar,
          quantity: i.quantity,
          unitPrice: i.unit_price,
          lineTotal: i.line_total,
          plannedSessions: i.planned_sessions,
          deliveredSessions: i.delivered_sessions,
        })),
      approvals: approvalsRes.rows
        .filter((a) => a.plan_id === p.id)
        .map((a) => ({
          action: a.action,
          actorRole: a.actor_role,
          actorName: a.actor_name,
          method: a.method,
          guardianName: a.guardian_name,
          createdLabel: formatRiyadh(a.created_text),
        })),
    }));
    const payments: PaymentData[] = paymentsRes.rows.map((p) => ({
      id: p.id,
      kind: p.kind,
      method: p.method,
      amount: p.amount,
      reference: p.reference,
      receivedLabel: formatRiyadh(p.received_text),
    }));

    const docsRes = await client.query<DocRow>(
      `SELECT "id", "kind", "createdAt"::text AS created_text
       FROM "clinical_documents" WHERE "patientId" = $1 ORDER BY "createdAt" DESC LIMIT 30`,
      [id],
    );

    let timeline: TimelineRow[] = [];
    if (canClinicalRead) {
      const tl = await client.query<TimelineRow>(
        `SELECT r."body", r."type", r."sectionKey" AS section_key, r."version",
                (r."signedAt" IS NOT NULL) AS signed,
                r."createdAt"::text AS created_text, s."name_ar" AS service_name_ar
         FROM "clinical_records" r
         JOIN "encounters" e ON e."id" = r."encounterId"
         JOIN "appointments" a ON a."id" = e."appointmentId"
         JOIN "services" s ON s."id" = a."serviceId"
         WHERE a."patientId" = $1 ORDER BY r."createdAt" DESC LIMIT 20`,
        [id],
      );
      timeline = tl.rows;
    }

    return {
      patient,
      branchNames: branchRes.rows.map((r) => r.name_ar),
      consents: CONSENT_TYPES.map((t) => ({
        type: t,
        status: effective.get(t) ?? "WITHDRAWN",
      })),
      appointments: apptRes.rows,
      documents: docsRes.rows,
      plans,
      payments,
      balance: balanceRes.rows[0]?.total ?? "0",
      services: servicesRes.rows,
      branchOptions: branchOptsRes.rows,
      timeline,
    };
  });

  if (!data) notFound();

  return (
    <DashboardShell>
    <main className="mx-auto max-w-4xl px-4 py-8">
      <p className="text-sm text-slate-500">
        <Link href="/dashboard" className="hover:underline">لوحة اليوم</Link>
      </p>
      <h1 className="mt-2 text-2xl font-bold text-slate-900">{data.patient.full_name}</h1>
      <p className="mt-1 text-slate-600">
        <span dir="ltr">{data.patient.phone}</span>
        {data.branchNames.length > 0 && <> • {data.branchNames.join("، ")}</>}
        {data.patient.is_minor && (
          <> • قاصر{data.patient.guardian_name ? ` — ولي الأمر: ${data.patient.guardian_name}` : ""}</>
        )}
      </p>

      <section aria-label="موافقات التواصل" className="mt-6 rounded-2xl bg-white p-5 ring-1 ring-slate-200">
        <h2 className="font-bold text-slate-900">موافقات المريض</h2>
        <ConsentControl patientId={id} canManage={canConsentManage} consents={data.consents} />
      </section>

      <section aria-label="مواعيد المريض" className="mt-6 rounded-2xl bg-white ring-1 ring-slate-200">
        <h2 className="border-b border-slate-200 px-5 py-4 font-bold text-slate-900">
          سجل المواعيد
        </h2>
        {data.appointments.length === 0 ? (
          <p className="px-5 py-6 text-slate-500">لا مواعيد مسجلة بعد.</p>
        ) : (
          <ul className="divide-y divide-slate-100">
            {data.appointments.map((a) => (
              <li key={a.id} className="flex flex-wrap items-center gap-3 px-5 py-3">
                <span className="text-slate-700">{formatRiyadh(a.starts_text)}</span>
                <span className="font-medium text-slate-900">{a.service_name_ar}</span>
                <span className="rounded-full bg-teal-50 px-2 py-0.5 text-sm text-teal-800 ring-1 ring-teal-100">
                  {STATUS_LABELS_AR[a.status as keyof typeof STATUS_LABELS_AR] ?? a.status}
                </span>
                <Link
                  href={`/dashboard/appointments/${a.id}/visit`}
                  className="ms-auto font-medium text-teal-800 hover:underline"
                >
                  {a.encounter_id ? "فتح الزيارة" : "الزيارة"}
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section aria-label="مستندات المريض" className="mt-6 rounded-2xl bg-white ring-1 ring-slate-200">
        <h2 className="border-b border-slate-200 px-5 py-4 font-bold text-slate-900">
          المستندات
        </h2>
        <div className="px-5 py-4">
          {data.documents.length === 0 ? (
            <p className="text-slate-500">لا مستندات بعد.</p>
          ) : (
            <ul className="divide-y divide-slate-100">
              {data.documents.map((d) => (
                <li key={d.id} className="flex flex-wrap items-center gap-3 py-2.5">
                  <span className="font-medium text-slate-800">{d.kind}</span>
                  <span className="text-sm text-slate-500">{formatRiyadh(d.created_text)}</span>
                  <a
                    href={`/api/documents/${d.id}/download`}
                    className="ms-auto rounded-md bg-white px-3 py-1 text-sm font-medium text-teal-800 ring-1 ring-teal-200 hover:bg-teal-50"
                  >
                    تنزيل
                  </a>
                </li>
              ))}
            </ul>
          )}
          {canUpload && <DocumentUpload patientId={id} />}
        </div>
      </section>

      <section aria-label="خطط العلاج والمدفوعات" className="mt-6">
        <h2 className="mb-4 text-xl font-bold text-slate-900 dark:text-slate-100">
          خطط العلاج والمدفوعات
        </h2>
        <TreatmentPlans
          mode="staff"
          patientId={id}
          patientName={data.patient.full_name}
          isMinor={data.patient.is_minor}
          services={data.services}
          branches={data.branchOptions}
          plans={data.plans}
          payments={data.payments}
          balance={data.balance}
          canWrite={canWritePlans}
          canRecordPayment={canRecordPayment}
        />
      </section>

      <section aria-label="الخط الزمني السريري" className="mt-6 rounded-2xl bg-white ring-1 ring-slate-200">
        <h2 className="border-b border-slate-200 px-5 py-4 font-bold text-slate-900">
          الخط الزمني السريري
        </h2>
        {!canClinicalRead ? (
          <p className="px-5 py-6 text-slate-500">
            المحتوى السريري غير ظاهر لدورك الحالي. تظهر لك البيانات
            التشغيلية (المواعيد والحالة) فقط.
          </p>
        ) : data.timeline.length === 0 ? (
          <p className="px-5 py-6 text-slate-500">لا سجلات سريرية بعد.</p>
        ) : (
          <ol className="divide-y divide-slate-100">
            {data.timeline.map((t, i) => (
              <li key={i} className="px-5 py-4">
                <p className="text-sm text-slate-500">
                  {formatRiyadh(t.created_text)} • {t.service_name_ar} • v{t.version}
                  {t.signed ? " • معتمد" : " • مسودة"}
                </p>
                <p className="mt-1 whitespace-pre-wrap leading-relaxed text-slate-700">{t.body}</p>
              </li>
            ))}
          </ol>
        )}
      </section>
    </main>
    </DashboardShell>
  );
}
