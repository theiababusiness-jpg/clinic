"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";

export interface PlanItemData {
  id?: string;
  descriptionAr: string;
  quantity: number;
  unitPrice: string;
  lineTotal: string;
  plannedSessions?: number;
  deliveredSessions?: number;
}

export interface PlanApprovalData {
  action: string;
  actorRole: string;
  actorName: string;
  method: string;
  guardianName: string | null;
  createdLabel: string;
}

export interface PlanData {
  id: string;
  titleAr: string;
  status: string;
  totalAmount: string;
  currency: string;
  items: PlanItemData[];
  approvals: PlanApprovalData[];
  invoiceNumber: string | null;
  invoiceStatus: string | null;
  supersedesPlanId?: string | null;
}

export interface PaymentData {
  id: string;
  kind: string;
  method: string;
  amount: string;
  reference: string | null;
  receivedLabel: string;
}

export interface ServiceOption {
  id: string;
  label: string;
  price: string;
}

export interface OptionItemLite {
  id: string;
  label: string;
}

const STATUS_LABELS: Record<string, string> = {
  DRAFT: "مسودة",
  PENDING_APPROVAL: "بانتظار الموافقة",
  APPROVED: "معتمدة",
  REJECTED: "مرفوضة",
};

const METHOD_LABELS: Record<string, string> = {
  CASH: "نقدي",
  CARD: "بطاقة",
  TRANSFER: "تحويل",
  OTHER: "أخرى",
};

function fmtMoney(v: string): string {
  const n = Number(v);
  return Number.isInteger(n) ? String(n) : n.toFixed(2);
}

interface LineRow {
  serviceId: string;
  descriptionAr: string;
  quantity: number;
  unitPrice: number;
  plannedSessions: number;
}

interface Props {
  mode: "staff" | "portal";
  patientId: string;
  patientName: string;
  isMinor: boolean;
  services: ServiceOption[];
  branches: OptionItemLite[];
  plans: PlanData[];
  payments: PaymentData[];
  balance: string;
  canWrite: boolean;
  canRecordPayment: boolean;
}

function PlanCard({
  plan,
  mode,
  patientName,
  isMinor,
  onRefresh,
  canWrite,
}: {
  plan: PlanData;
  mode: "staff" | "portal";
  patientName: string;
  isMinor: boolean;
  onRefresh: () => void;
  canWrite?: boolean;
}) {
  const router = useRouter();
  const [approverName, setApproverName] = useState(patientName);
  const [guardianName, setGuardianName] = useState("");
  const [guardianPhone, setGuardianPhone] = useState("");
  const [note, setNote] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function act(path: string, body: unknown) {
    setBusy(true);
    setError(null);
    const res = await fetch(path, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body ?? {}),
    });
    const data = (await res.json().catch(() => ({}))) as { error?: string };
    setBusy(false);
    if (!res.ok) setError(data.error ?? "تعذّر تنفيذ العملية");
    else {
      onRefresh();
      router.refresh();
    }
  }

  const inputClass =
    "rounded-lg border border-[var(--line)] bg-[var(--surface)] px-3 py-2 text-[var(--ink)]";

  return (
    <article className="rounded-2xl bg-[var(--surface)] p-5 ring-1 ring-[var(--line)]">
      <div className="flex flex-wrap items-center gap-3">
        <h3 className="font-bold text-[var(--ink)]">{plan.titleAr}</h3>
        <span className="rounded-full bg-teal-50 px-3 py-1 text-sm font-medium text-teal-800 ring-1 ring-teal-100 dark:bg-teal-950 dark:text-teal-300">
          {STATUS_LABELS[plan.status] ?? plan.status}
        </span>
        {plan.invoiceNumber && (
          <span className="text-sm text-[var(--muted)]">
            فاتورة <span dir="ltr">{plan.invoiceNumber}</span>
            {plan.invoiceStatus ? ` (${plan.invoiceStatus})` : ""}
          </span>
        )}
      </div>

      {plan.supersedesPlanId && (
        <p className="mt-2 rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-800 ring-1 ring-amber-100 dark:bg-amber-950 dark:text-amber-200 dark:ring-amber-900">
          نسخة معدّلة (مسودة) تحل محل النسخة المعتمدة الأصلية — لا تُنفّذ حتى
          تُعتمد بموافقة جديدة، وتُحسب جلساتها من الصفر.
        </p>
      )}

      <ul className="mt-3 divide-y divide-[var(--line)] text-sm">
        {plan.items.map((item, i) => (
          <li key={i} className="flex flex-wrap items-center gap-2 py-1.5">
            <span className="text-[var(--ink)]">{item.descriptionAr}</span>
            {(item.plannedSessions ?? 0) > 0 && (
              <span className="rounded-full bg-[var(--surface-soft)] px-2 py-0.5 text-xs text-[var(--muted)] ring-1 ring-[var(--line)]">
                الجلسات: {item.deliveredSessions ?? 0}/{item.plannedSessions}
              </span>
            )}
            <span className="ms-auto text-[var(--muted)]">
              {item.quantity} × {fmtMoney(item.unitPrice)} = {fmtMoney(item.lineTotal)} {plan.currency}
            </span>
            {mode === "staff" && canWrite && item.id && (item.plannedSessions ?? 0) > 0 && (
              <span className="flex gap-1">
                <button
                  type="button"
                  disabled={busy || (item.deliveredSessions ?? 0) <= 0}
                  onClick={() => void act(`/api/treatment-plan-items/${item.id}/sessions`, { delta: -1 })}
                  className="rounded-md bg-white px-2 py-1 text-xs font-medium ring-1 ring-[var(--line)] disabled:opacity-50 dark:bg-slate-900"
                  aria-label="إنقاص جلسة منجزة"
                >
                  −
                </button>
                <button
                  type="button"
                  disabled={busy || (item.deliveredSessions ?? 0) >= (item.plannedSessions ?? 0)}
                  onClick={() => void act(`/api/treatment-plan-items/${item.id}/sessions`, { delta: 1 })}
                  className="rounded-md bg-teal-700 px-2 py-1 text-xs font-bold text-white disabled:opacity-50 dark:bg-teal-600"
                >
                  + جلسة منجزة
                </button>
              </span>
            )}
          </li>
        ))}
      </ul>

      {mode === "staff" && canWrite && plan.status === "APPROVED" && (
        <button
          type="button"
          disabled={busy}
          onClick={() =>
            void act(`/api/treatment-plans/${plan.id}/revise`, {
              items: plan.items.map((item) => ({
                descriptionAr: item.descriptionAr,
                quantity: item.quantity,
                unitPrice: Number(item.unitPrice),
                plannedSessions: item.plannedSessions ?? 0,
              })),
            })
          }
          className="mt-4 rounded-lg bg-white px-4 py-2 font-medium text-teal-800 ring-1 ring-teal-200 hover:bg-teal-50 disabled:opacity-60 dark:bg-slate-900 dark:text-teal-200"
        >
          إنشاء نسخة معدّلة (تتطلب موافقة جديدة)
        </button>
      )}
      <p className="mt-2 font-bold text-[var(--ink)]">
        الإجمالي: {fmtMoney(plan.totalAmount)} {plan.currency}
      </p>

      {plan.approvals.length > 0 && (
        <ul className="mt-3 space-y-1 border-t border-[var(--line)] pt-3 text-sm text-[var(--muted)]">
          {plan.approvals.map((a, i) => (
            <li key={i}>
              {a.action === "SUBMITTED" ? "قُدمت" : a.action === "APPROVED" ? "اعتُمدت" : "رُفضت"} بواسطة{" "}
              {a.actorName} ({a.actorRole}) — {a.method === "PORTAL" ? "عبر البوابة" : "في العيادة"}
              {a.guardianName ? ` — ولي الأمر: ${a.guardianName}` : ""} • {a.createdLabel}
            </li>
          ))}
        </ul>
      )}

      {mode === "staff" && (plan.status === "DRAFT" || plan.status === "REJECTED") && (
        <button
          type="button"
          disabled={busy}
          onClick={() => void act(`/api/treatment-plans/${plan.id}/submit`, {})}
          className="mt-4 rounded-lg bg-teal-700 px-4 py-2 font-medium text-white hover:bg-teal-800 disabled:opacity-60 dark:bg-teal-600"
        >
          تقديم للموافقة
        </button>
      )}

      {plan.status === "PENDING_APPROVAL" && (
        <div className="mt-4 space-y-3 border-t border-[var(--line)] pt-4">
          {mode === "staff" && (
            <div className="grid gap-3 sm:grid-cols-3">
              <div>
                <label htmlFor={`appr-${plan.id}`} className="mb-1 block text-sm font-medium">
                  اسم المعتمِد (المريض{isMinor ? " أو ولي الأمر" : ""})
                </label>
                <input
                  id={`appr-${plan.id}`}
                  value={approverName}
                  onChange={(e) => setApproverName(e.target.value)}
                  className={`${inputClass} w-full`}
                />
              </div>
              {isMinor && (
                <>
                  <div>
                    <label htmlFor={`guard-${plan.id}`} className="mb-1 block text-sm font-medium">
                      اسم ولي الأمر *
                    </label>
                    <input
                      id={`guard-${plan.id}`}
                      value={guardianName}
                      onChange={(e) => setGuardianName(e.target.value)}
                      className={`${inputClass} w-full`}
                    />
                  </div>
                  <div>
                    <label htmlFor={`gphone-${plan.id}`} className="mb-1 block text-sm font-medium">
                      جوال ولي الأمر *
                    </label>
                    <input
                      id={`gphone-${plan.id}`}
                      dir="ltr"
                      value={guardianPhone}
                      onChange={(e) => setGuardianPhone(e.target.value)}
                      className={`${inputClass} w-full text-left`}
                    />
                  </div>
                </>
              )}
            </div>
          )}
          <div>
            <label htmlFor={`note-${plan.id}`} className="mb-1 block text-sm font-medium">
              ملاحظة (اختياري، مطلوبة عملياً عند الرفض)
            </label>
            <input
              id={`note-${plan.id}`}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              className={`${inputClass} w-full`}
            />
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              disabled={busy}
              onClick={() =>
                void act(`/api/treatment-plans/${plan.id}/approve`, {
                  approverName: mode === "portal" ? undefined : approverName,
                  guardianName: guardianName || undefined,
                  guardianPhone: guardianPhone || undefined,
                  notes: note || undefined,
                })
              }
              className="rounded-lg bg-teal-700 px-4 py-2 font-bold text-white hover:bg-teal-800 disabled:opacity-60 dark:bg-teal-600"
            >
              {mode === "portal" ? "أوافق وأعتمد الخطة" : "تسجيل موافقة واعتماد"}
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() =>
                void act(`/api/treatment-plans/${plan.id}/reject`, {
                  approverName: mode === "portal" ? undefined : approverName,
                  notes: note || undefined,
                })
              }
              className="rounded-lg bg-white px-4 py-2 font-medium text-red-700 ring-1 ring-red-200 hover:bg-red-50 disabled:opacity-60 dark:bg-slate-900"
            >
              رفض الخطة
            </button>
          </div>
        </div>
      )}

      {error && (
        <p role="alert" className="mt-2 text-sm text-red-600">
          {error}
        </p>
      )}
    </article>
  );
}

export default function TreatmentPlans(props: Props) {
  const router = useRouter();
  const [lines, setLines] = useState<LineRow[]>([
    { serviceId: "", descriptionAr: "", quantity: 1, unitPrice: 0, plannedSessions: 0 },
  ]);
  const [titleAr, setTitleAr] = useState("");
  const [branchId, setBranchId] = useState(props.branches[0]?.id ?? "");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function onCreate(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    const res = await fetch("/api/treatment-plans", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        patientId: props.patientId,
        branchId,
        titleAr,
        items: lines.map((l) => ({
          serviceId: l.serviceId || undefined,
          descriptionAr: l.descriptionAr,
          quantity: l.quantity,
          unitPrice: l.unitPrice,
          plannedSessions: l.plannedSessions,
        })),
      }),
    });
    const data = (await res.json().catch(() => ({}))) as { error?: string };
    setBusy(false);
    if (!res.ok) setError(data.error ?? "تعذّر إنشاء الخطة");
    else {
      setTitleAr("");
      setLines([{ serviceId: "", descriptionAr: "", quantity: 1, unitPrice: 0, plannedSessions: 0 }]);
      router.refresh();
    }
  }

  async function onPayment(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    const f = new FormData(e.currentTarget);
    const res = await fetch("/api/payments", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        patientId: props.patientId,
        planId: String(f.get("planId") || "") || undefined,
        branchId: String(f.get("branchId") || "") || undefined,
        amount: Number(f.get("amount")),
        kind: String(f.get("kind")),
        method: String(f.get("method")),
        reference: String(f.get("reference") || "") || undefined,
      }),
    });
    const data = (await res.json().catch(() => ({}))) as { error?: string };
    setBusy(false);
    if (!res.ok) setError(data.error ?? "تعذّر تسجيل الدفعة");
    else router.refresh();
  }

  function updateLine(index: number, patch: Partial<LineRow>) {
    setLines((prev) => prev.map((l, i) => (i === index ? { ...l, ...patch } : l)));
  }

  function onService(index: number, serviceId: string) {
    const svc = props.services.find((s) => s.id === serviceId);
    updateLine(index, {
      serviceId,
      descriptionAr: svc ? svc.label.split(" (")[0] : "",
      unitPrice: svc ? Number(svc.price) : 0,
    });
  }

  const inputClass =
    "w-full rounded-lg border border-[var(--line)] bg-[var(--surface)] px-3 py-2 text-[var(--ink)]";
  const labelClass = "mb-1 block text-sm font-medium";

  return (
    <div className="space-y-4">
      {props.mode === "staff" && props.canWrite && (
        <form onSubmit={onCreate} className="rounded-2xl bg-[var(--surface)] p-5 ring-1 ring-[var(--line)]">
          <h3 className="font-bold text-[var(--ink)]">خطة علاج / عرض سعر جديد</h3>
          <div className="mt-3 grid gap-3 sm:grid-cols-2">
            <div>
              <label htmlFor="plan-title" className={labelClass}>عنوان الخطة *</label>
              <input
                id="plan-title"
                required
                value={titleAr}
                onChange={(e) => setTitleAr(e.target.value)}
                className={inputClass}
                placeholder="خطة علاج الأسنان — مرحلة أولى"
              />
            </div>
            <div>
              <label htmlFor="plan-branch" className={labelClass}>الفرع</label>
              <select id="plan-branch" value={branchId} onChange={(e) => setBranchId(e.target.value)} required className={inputClass}>
                {props.branches.map((b) => (
                  <option key={b.id} value={b.id}>{b.label}</option>
                ))}
              </select>
            </div>
          </div>

          <div className="mt-4 space-y-3">
            {lines.map((line, i) => (
              <div key={i} className="grid gap-2 rounded-xl bg-[var(--surface-soft)] p-3 sm:grid-cols-[1.2fr_1fr_70px_100px_90px_auto]">
                <select
                  aria-label="خدمة"
                  value={line.serviceId}
                  onChange={(e) => onService(i, e.target.value)}
                  className={inputClass}
                >
                  <option value="">بند يدوي…</option>
                  {props.services.map((s) => (
                    <option key={s.id} value={s.id}>{s.label}</option>
                  ))}
                </select>
                <input
                  aria-label="وصف البند"
                  required
                  value={line.descriptionAr}
                  onChange={(e) => updateLine(i, { descriptionAr: e.target.value })}
                  className={inputClass}
                  placeholder="وصف البند"
                />
                <input
                  aria-label="الكمية"
                  type="number"
                  min={1}
                  required
                  value={line.quantity}
                  onChange={(e) => updateLine(i, { quantity: Number(e.target.value) })}
                  className={inputClass}
                />
                <input
                  aria-label="سعر الوحدة"
                  type="number"
                  min={0}
                  step="0.01"
                  required
                  value={line.unitPrice}
                  onChange={(e) => updateLine(i, { unitPrice: Number(e.target.value) })}
                  className={inputClass}
                />
                <input
                  aria-label="الجلسات المخططة"
                  type="number"
                  min={0}
                  title="الجلسات المخططة (0 = غير متعقب بالجلسات)"
                  value={line.plannedSessions}
                  onChange={(e) => updateLine(i, { plannedSessions: Number(e.target.value) })}
                  className={inputClass}
                />
                <button
                  type="button"
                  disabled={lines.length <= 1}
                  onClick={() => setLines((prev) => prev.filter((_, j) => j !== i))}
                  className="rounded-lg px-3 py-2 text-red-600 hover:bg-red-50 disabled:opacity-40 dark:hover:bg-red-950"
                >
                  حذف
                </button>
              </div>
            ))}
          </div>
          <div className="mt-3 flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() =>
                setLines((prev) => [...prev, { serviceId: "", descriptionAr: "", quantity: 1, unitPrice: 0, plannedSessions: 0 }])
              }
              className="rounded-lg bg-white px-4 py-2 font-medium text-teal-800 ring-1 ring-teal-200 hover:bg-teal-50 dark:bg-slate-900"
            >
              + بند آخر
            </button>
            <button
              type="submit"
              disabled={busy || !branchId}
              className="rounded-lg bg-teal-700 px-5 py-2 font-bold text-white hover:bg-teal-800 disabled:opacity-60 dark:bg-teal-600"
            >
              {busy ? "جارٍ الحفظ…" : "حفظ الخطة كمسودة"}
            </button>
          </div>
          <p className="mt-2 text-sm text-[var(--muted)]">
            الإجمالي الحالي: {fmtMoney(lines.reduce((s, l) => s + l.quantity * l.unitPrice, 0).toFixed(2))} ر.س
          </p>
        </form>
      )}

      {props.plans.length === 0 ? (
        <p className="rounded-2xl bg-[var(--surface)] px-5 py-6 text-[var(--muted)] ring-1 ring-[var(--line)]">
          لا خطط علاج بعد.
        </p>
      ) : (
        props.plans.map((plan) => (
          <PlanCard
            key={plan.id}
            plan={plan}
            mode={props.mode}
            patientName={props.patientName}
            isMinor={props.isMinor}
            onRefresh={() => undefined}
            canWrite={props.canWrite}
          />
        ))
      )}

      <section aria-label="المدفوعات" className="rounded-2xl bg-[var(--surface)] p-5 ring-1 ring-[var(--line)]">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="font-bold text-[var(--ink)]">المدفوعات والمتبقي</h3>
          <p className="font-bold" style={{ color: "var(--brand)" }}>
            صافي المدفوع: {fmtMoney(props.balance)} ر.س
          </p>
        </div>
        {props.payments.length === 0 ? (
          <p className="mt-3 text-[var(--muted)]">لا حركات مالية مسجلة.</p>
        ) : (
          <ul className="mt-3 divide-y divide-[var(--line)] text-sm">
            {props.payments.map((p) => (
              <li key={p.id} className="flex flex-wrap gap-2 py-2">
                <span className={p.kind === "REFUND" ? "font-bold text-red-600" : "font-bold text-teal-700"}>
                  {p.kind === "REFUND" ? fmtMoney(p.amount) : `+${fmtMoney(p.amount)}`}
                </span>
                <span>{METHOD_LABELS[p.method] ?? p.method}</span>
                {p.reference && <span dir="ltr" className="text-[var(--muted)]">#{p.reference}</span>}
                <span className="ms-auto text-[var(--muted)]">{p.receivedLabel}</span>
              </li>
            ))}
          </ul>
        )}

        {props.mode === "staff" && props.canRecordPayment && (
          <form onSubmit={onPayment} className="mt-5 border-t border-[var(--line)] pt-4">
            <h4 className="font-bold text-[var(--ink)]">تسجيل حركة مالية</h4>
            <div className="mt-3 grid gap-3 sm:grid-cols-3">
              <div>
                <label htmlFor="pay-plan" className={labelClass}>الخطة (اختياري)</label>
                <select id="pay-plan" name="planId" className={inputClass} defaultValue="">
                  <option value="">بدون خطة محددة</option>
                  {props.plans.map((p) => (
                    <option key={p.id} value={p.id}>{p.titleAr}</option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="pay-branch" className={labelClass}>الفرع (اختياري)</label>
                <select id="pay-branch" name="branchId" className={inputClass} defaultValue="">
                  <option value="">عام</option>
                  {props.branches.map((b) => (
                    <option key={b.id} value={b.id}>{b.label}</option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="pay-amount" className={labelClass}>المبلغ *</label>
                <input id="pay-amount" name="amount" type="number" min="0.01" step="0.01" required className={inputClass} />
              </div>
              <div>
                <label htmlFor="pay-kind" className={labelClass}>النوع</label>
                <select id="pay-kind" name="kind" className={inputClass} defaultValue="PAYMENT">
                  <option value="PAYMENT">دفعة واردة</option>
                  <option value="REFUND">استرداد (صادر)</option>
                </select>
              </div>
              <div>
                <label htmlFor="pay-method" className={labelClass}>الطريقة</label>
                <select id="pay-method" name="method" className={inputClass} defaultValue="CASH">
                  <option value="CASH">نقدي</option>
                  <option value="CARD">بطاقة</option>
                  <option value="TRANSFER">تحويل</option>
                  <option value="OTHER">أخرى</option>
                </select>
              </div>
              <div>
                <label htmlFor="pay-ref" className={labelClass}>مرجع (اختياري)</label>
                <input id="pay-ref" name="reference" dir="ltr" className={inputClass} />
              </div>
            </div>
            <button type="submit" disabled={busy} className="mt-4 rounded-lg bg-teal-700 px-5 py-2 font-bold text-white hover:bg-teal-800 disabled:opacity-60 dark:bg-teal-600">
              تسجيل الحركة
            </button>
          </form>
        )}
        {error && (
          <p role="alert" className="mt-2 text-sm text-red-600">
            {error}
          </p>
        )}
      </section>
    </div>
  );
}
