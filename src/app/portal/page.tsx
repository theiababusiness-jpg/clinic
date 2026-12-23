import type { CSSProperties } from "react";
import { redirect } from "next/navigation";
import ThemeToggle from "@/components/theme-toggle";
import { getCurrentSession } from "@/lib/auth/session";
import { withTenant } from "@/lib/db";
import { STATUS_LABELS_AR } from "@/modules/appointments/state-machine";
import LogoutButton from "@/app/dashboard/logout-button";
import ConsentControl from "@/app/dashboard/patients/[id]/consent-control";
import { riyadhToday } from "@/modules/appointments/booking-window";
import PortalBookingForm from "./booking-form";
import WaitlistActions from "./waitlist-actions";
import TreatmentPlans, {
  type PaymentData,
  type PlanData,
} from "@/app/dashboard/patients/[id]/treatment-plans";

export const instant = false;

const CODE_LABELS: Record<string, string> = {
  appointment_created: "تأكيد حجز موعد",
  appointment_reminder: "تذكير بموعد قادم",
  appointment_cancelled: "إشعار إلغاء موعد",
  waitlist_offer: "عرض موعد من قائمة الانتظار",
  no_show_followup: "متابعة من العيادة",
  lab_result_ready: "نتيجة مختبر جاهزة",
};

function formatRiyadh(utcWallText: string): string {
  const d = new Date(`${utcWallText.replace(" ", "T")}Z`);
  return new Intl.DateTimeFormat("ar-SA-u-nu-latn", {
    timeZone: "Asia/Riyadh",
    dateStyle: "medium",
    timeStyle: "short",
  }).format(d);
}

const CONSENT_TYPES = ["TREATMENT_COMMS", "MARKETING", "DATA_SHARING"] as const;

export default async function PortalPage() {
  const session = await getCurrentSession();
  if (!session) redirect("/login");
  if (session.role !== "PATIENT") redirect("/dashboard");
  if (!session.tenantId || !session.patientRecordId) {
    return (
      <main className="mx-auto max-w-xl px-4 py-16 text-center">
        <h1 className="text-2xl font-bold">حسابك غير مرتبط بملف مريض بعد</h1>
        <p className="mt-3 text-[var(--muted)]">
          تواصل مع العيادة لربط حسابك بملفك قبل استخدام البوابة.
        </p>
        <div className="mt-6 flex justify-center">
          <LogoutButton />
        </div>
      </main>
    );
  }

  const tenantId = session.tenantId;
  const patientId = session.patientRecordId;

  const data = await withTenant(tenantId, async (client) => {
    const tenantRes = await client.query<{ name_ar: string; brand_color: string; slug: string }>(
      `SELECT "name_ar", "brand_color", "slug" FROM "tenants" WHERE "id" = $1`,
      [tenantId],
    );
    const patRes = await client.query<{ full_name: string; is_minor: boolean }>(
      `SELECT "fullName" AS full_name, "isMinor" AS is_minor
       FROM "patients" WHERE "id" = $1`,
      [patientId],
    );
    const apptRes = await client.query<{
      id: string; starts_text: string; status: string; service_name_ar: string;
    }>(
      `SELECT a."id", a."startsAt"::text AS starts_text, a."status", s."name_ar" AS service_name_ar
       FROM "appointments" a JOIN "services" s ON s."id" = a."serviceId"
       WHERE a."patientId" = $1 ORDER BY a."startsAt" DESC LIMIT 20`,
      [patientId],
    );
    const notifRes = await client.query<{
      id: string; code: string | null; body: string | null;
      scheduled_text: string; status: string;
    }>(
      `SELECT "id", "payload"->>'code' AS code, "payload"->>'body' AS body,
              "scheduledAt"::text AS scheduled_text, "status"
       FROM "notification_deliveries"
       WHERE "patientId" = $1 AND "channel" = 'IN_APP'
       ORDER BY "scheduledAt" DESC LIMIT 20`,
      [patientId],
    );
    const docsRes = await client.query<{ id: string; kind: string; created_text: string }>(
      `SELECT "id", "kind", "createdAt"::text AS created_text
       FROM "clinical_documents" WHERE "patientId" = $1 ORDER BY "createdAt" DESC LIMIT 20`,
      [patientId],
    );
    const waitRes = await client.query<{
      id: string; status: string; proposed_text: string | null; service_name: string | null;
    }>(
      `SELECT w."id", w."status",
              w."proposedStartsAt"::text AS proposed_text,
              s."name_ar" AS service_name
       FROM "waitlist_entries" w
       LEFT JOIN "services" s ON s."id" = COALESCE(w."proposedServiceId", w."serviceId")
       WHERE w."patientId" = $1 ORDER BY w."createdAt" DESC LIMIT 10`,
      [patientId],
    );
    const consentRes = await client.query<{ type: string; status: string }>(
      `SELECT "type", "status" FROM "consents" WHERE "patientId" = $1 ORDER BY "grantedAt" DESC`,
      [patientId],
    );
    const effective = new Map<string, string>();
    for (const row of consentRes.rows) {
      if (!effective.has(row.type)) effective.set(row.type, row.status);
    }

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
      [patientId],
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
      [patientId],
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
      [patientId],
    );
    const paymentsRes = await client.query<{
      id: string; kind: string; method: string; amount: string;
      reference: string | null; received_text: string;
    }>(
      `SELECT "id", "kind", "method", "amount"::text AS amount, "reference",
              "receivedAt"::text AS received_text
       FROM "payments" WHERE "patientId" = $1 ORDER BY "receivedAt" DESC LIMIT 50`,
      [patientId],
    );
    const balanceRes = await client.query<{ total: string }>(
      `SELECT COALESCE(SUM("amount"),0)::text AS total FROM "payments" WHERE "patientId" = $1`,
      [patientId],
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

    const servicesRes = await client.query<{ id: string; label: string }>(
      `SELECT "id", "name_ar" || ' (' || "durationMinutes" || ' دقيقة)' AS label
       FROM "services" WHERE "isActive" ORDER BY "price" ASC`,
    );
    const doctorsRes = await client.query<{ id: string; label: string }>(
      `SELECT d."id", COALESCE(d."displayNameAr", u."name") AS label
       FROM "doctor_profiles" d JOIN "users" u ON u."id" = d."userId" ORDER BY label ASC`,
    );
    const branchesRes = await client.query<{ id: string; label: string }>(
      `SELECT b."id", b."name_ar" AS label
       FROM "patient_branches" pb JOIN "branches" b ON b."id" = pb."branchId"
       WHERE pb."patientId" = $1 ORDER BY b."name_ar" ASC`,
      [patientId],
    );

    return {
      tenant: tenantRes.rows[0] ?? null,
      services: servicesRes.rows,
      doctors: doctorsRes.rows,
      branches: branchesRes.rows,
      patientName: patRes.rows[0]?.full_name ?? session.name,
      isMinor: patRes.rows[0]?.is_minor ?? false,
      plans,
      payments,
      balance: balanceRes.rows[0]?.total ?? "0",
      appointments: apptRes.rows,
      notifications: notifRes.rows,
      documents: docsRes.rows,
      waitlist: waitRes.rows,
      consents: CONSENT_TYPES.map((t) => ({
        type: t,
        status: effective.get(t) ?? "WITHDRAWN",
      })),
    };
  });

  const brand = data.tenant?.brand_color ?? "#0f766e";
  const rootStyle = { "--brand": brand } as CSSProperties;
  const nowWall = new Date().toISOString().slice(0, 19);
  const upcoming = data.appointments.filter((a) => a.starts_text >= nowWall);
  const past = data.appointments.filter((a) => a.starts_text < nowWall);

  return (
    <div style={rootStyle} className="min-h-screen bg-[var(--surface-soft)] text-[var(--ink)]">
      <header className="glass sticky top-0 z-10 border-b border-[var(--line)]">
        <div className="mx-auto flex max-w-5xl items-center justify-between gap-3 px-4 py-3">
          <div className="flex items-center gap-3">
            <span
              aria-hidden="true"
              className="flex h-10 w-10 items-center justify-center rounded-xl font-bold text-white shadow"
              style={{ background: "var(--brand)" }}
            >
              {(data.tenant?.name_ar ?? "ع").replace(/^عيادة\s*/, "").charAt(0)}
            </span>
            <div>
              <p className="font-bold leading-tight">{data.tenant?.name_ar ?? "بوابة المريض"}</p>
              <p className="text-sm text-[var(--muted)]">بوابة المريض</p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <ThemeToggle />
            <LogoutButton />
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-5xl px-4 py-8">
        <h1 className="text-2xl font-bold sm:text-3xl">أهلاً، {data.patientName}</h1>
        <p className="mt-2 text-[var(--muted)]">
          مواعيدك وإشعاراتك ومستنداتك وموافقاتك — في مكان واحد خاص بك فقط.
        </p>

        <section aria-label="حجز موعد جديد" className="mt-8">
          <h2 className="mb-4 text-xl font-bold">احجز موعداً جديداً</h2>
          <PortalBookingForm
            patientId={patientId}
            services={data.services}
            doctors={data.doctors}
            branches={data.branches}
            defaultDate={riyadhToday()}
          />
        </section>

        <section aria-label="مواعيدي القادمة" className="mt-8">
          <h2 className="text-xl font-bold">مواعيدي القادمة</h2>
          {upcoming.length === 0 ? (
            <p className="mt-3 rounded-2xl bg-[var(--surface)] px-5 py-6 text-[var(--muted)] ring-1 ring-[var(--line)]">
              لا مواعيد قادمة حالياً. تواصل مع العيادة لحجز موعدك.
            </p>
          ) : (
            <ul className="mt-4 grid gap-3 sm:grid-cols-2">
              {upcoming.map((a) => (
                <li key={a.id} className="glass lift-card rounded-2xl p-5">
                  <p className="font-bold">{a.service_name_ar}</p>
                  <p className="mt-1 text-[var(--muted)]">{formatRiyadh(a.starts_text)}</p>
                  <span className="mt-3 inline-block rounded-full bg-teal-50 px-3 py-1 text-sm font-medium text-teal-800 ring-1 ring-teal-100 dark:bg-teal-950 dark:text-teal-300">
                    {STATUS_LABELS_AR[a.status as keyof typeof STATUS_LABELS_AR] ?? a.status}
                  </span>
                </li>
              ))}
            </ul>
          )}
          {past.length > 0 && (
            <p className="mt-3 text-sm text-[var(--muted)]">
              أحدث المواعيد: {past.slice(0, 3).map((a) => a.service_name_ar).join("، ")}
            </p>
          )}
        </section>

        <section aria-label="إشعاراتي" className="mt-8 rounded-2xl bg-[var(--surface)] ring-1 ring-[var(--line)]">
          <h2 className="border-b border-[var(--line)] px-5 py-4 font-bold">إشعاراتي</h2>
          {data.notifications.length === 0 ? (
            <p className="px-5 py-6 text-[var(--muted)]">لا إشعارات بعد.</p>
          ) : (
            <ul className="divide-y divide-[var(--line)]">
              {data.notifications.map((n) => (
                <li key={n.id} className="flex flex-wrap items-center gap-3 px-5 py-3">
                  <span className="min-w-0">
                    <span className="block font-medium">{CODE_LABELS[n.code ?? ""] ?? "إشعار"}</span>
                    {n.body && <span className="block truncate text-sm text-[var(--muted)]">{n.body}</span>}
                  </span>
                  <span className="text-sm text-[var(--muted)]">{formatRiyadh(n.scheduled_text)}</span>
                  <span className="ms-auto text-sm text-[var(--muted)]">
                    {n.status === "SENT" ? "وصل" : n.status}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section aria-label="مستنداتي" className="mt-8 rounded-2xl bg-[var(--surface)] ring-1 ring-[var(--line)]">
          <h2 className="border-b border-[var(--line)] px-5 py-4 font-bold">مستنداتي</h2>
          {data.documents.length === 0 ? (
            <p className="px-5 py-6 text-[var(--muted)]">لا مستندات بعد.</p>
          ) : (
            <ul className="divide-y divide-[var(--line)]">
              {data.documents.map((d) => (
                <li key={d.id} className="flex flex-wrap items-center gap-3 px-5 py-3">
                  <span className="font-medium">{d.kind}</span>
                  <span className="text-sm text-[var(--muted)]">{formatRiyadh(d.created_text)}</span>
                  <a
                    href={`/api/documents/${d.id}/download`}
                    className="ms-auto rounded-md px-3 py-1 text-sm font-medium text-white"
                    style={{ background: "var(--brand)" }}
                  >
                    تنزيل
                  </a>
                </li>
              ))}
            </ul>
          )}
        </section>

        {data.waitlist.length > 0 && (
          <section aria-label="عروض قائمة الانتظار" className="mt-8 rounded-2xl bg-[var(--surface)] ring-1 ring-[var(--line)]">
            <h2 className="border-b border-[var(--line)] px-5 py-4 font-bold">عروض قائمة الانتظار</h2>
            <ul className="divide-y divide-[var(--line)]">
              {data.waitlist.map((w) => (
                <li key={w.id} className="flex flex-wrap items-center gap-3 px-5 py-4">
                  <span className="font-medium">{w.service_name ?? "موعد"}</span>
                  {w.proposed_text && <span>{formatRiyadh(w.proposed_text)}</span>}
                  <span className="rounded-full bg-teal-50 px-3 py-1 text-sm font-medium text-teal-800 ring-1 ring-teal-100 dark:bg-teal-950 dark:text-teal-300">
                    {w.status === "OFFERED"
                      ? "معروض عليك"
                      : w.status === "BOOKED"
                        ? "تم الحجز"
                        : w.status === "WAITING"
                          ? "بانتظار عرض"
                          : w.status}
                  </span>
                  {w.status === "OFFERED" && <WaitlistActions entryId={w.id} />}
                </li>
              ))}
            </ul>
          </section>
        )}

        <section aria-label="خطط علاجي" className="mt-8">
          <h2 className="mb-4 text-xl font-bold">خطط علاجي ومدفوعاتي</h2>
          <TreatmentPlans
            mode="portal"
            patientId={patientId}
            patientName={data.patientName}
            isMinor={data.isMinor}
            services={[]}
            branches={[]}
            plans={data.plans}
            payments={data.payments}
            balance={data.balance}
            canWrite={false}
            canRecordPayment={false}
          />
        </section>

        <section aria-label="موافقاتي" className="mt-8 rounded-2xl bg-[var(--surface)] p-5 ring-1 ring-[var(--line)]">
          <h2 className="font-bold">موافقاتي</h2>
          <p className="mt-1 text-sm text-[var(--muted)]">
            يمكنك سحب أي موافقة متى شئت — وسيُحفظ القرار وتاريخه.
          </p>
          <ConsentControl patientId={patientId} canManage consents={data.consents} />
        </section>
      </main>
    </div>
  );
}
