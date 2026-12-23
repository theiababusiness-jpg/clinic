"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";

export interface LabOrderData {
  id: string;
  testNameAr: string;
  priority: string;
  status: string;
  patientLabel: string;
  doctorLabel: string;
  resultBody: string | null;
  rejectionReason: string | null;
  canResult: boolean;
  canApprove: boolean;
}

const STATUS_LABELS: Record<string, string> = {
  ORDERED: "طلب جديد",
  RESULT_ENTERED: "نتيجة مدخلة — بانتظار الاعتماد",
  APPROVED: "معتمدة وأُشعر المريض",
  REJECTED: "رُفضت — بانتظار تصحيح",
};

function OrderCard({ order }: { order: LabOrderData }) {
  const router = useRouter();
  const [resultBody, setResultBody] = useState("");
  const [reason, setReason] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function act(path: string, body?: unknown) {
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
    else router.refresh();
  }

  function onResult(e: FormEvent) {
    e.preventDefault();
    void act(`/api/lab-orders/${order.id}/result`, { resultBody });
  }

  return (
    <article className="rounded-2xl bg-[var(--surface)] p-5 ring-1 ring-[var(--line)]">
      <div className="flex flex-wrap items-center gap-3">
        <h3 className="font-bold text-[var(--ink)]">{order.testNameAr}</h3>
        <span className="rounded-full bg-amber-50 px-2 py-0.5 text-sm font-medium text-amber-700 ring-1 ring-amber-200 dark:bg-amber-950 dark:text-amber-300">
          {order.priority === "URGENT" ? "عاجل" : "روتيني"}
        </span>
        <span className="rounded-full bg-teal-50 px-3 py-1 text-sm font-medium text-teal-800 ring-1 ring-teal-100 dark:bg-teal-950 dark:text-teal-300">
          {STATUS_LABELS[order.status] ?? order.status}
        </span>
      </div>
      <p className="mt-1 text-sm text-[var(--muted)]">
        {order.patientLabel} • الطبيب: {order.doctorLabel}
      </p>

      {order.resultBody && (
        <p className="mt-3 whitespace-pre-wrap rounded-xl bg-[var(--surface-soft)] px-4 py-3 text-[var(--ink)]">
          {order.resultBody}
        </p>
      )}
      {order.rejectionReason && (
        <p className="mt-2 text-sm text-red-600">سبب الرفض: {order.rejectionReason}</p>
      )}

      {order.canResult && (order.status === "ORDERED" || order.status === "REJECTED") && (
        <form onSubmit={onResult} className="mt-4 border-t border-[var(--line)] pt-4">
          <label htmlFor={`result-${order.id}`} className="mb-1 block font-medium">
            نتيجة المختبر *
          </label>
          <textarea
            id={`result-${order.id}`}
            required
            rows={3}
            value={resultBody}
            onChange={(e) => setResultBody(e.target.value)}
            className="w-full rounded-lg border border-[var(--line)] bg-[var(--surface)] px-3 py-2 text-[var(--ink)]"
            placeholder="قيم النتيجة ووحداتها…"
          />
          <button
            type="submit"
            disabled={busy}
            className="mt-2 rounded-lg bg-teal-700 px-4 py-2 font-medium text-white hover:bg-teal-800 disabled:opacity-60 dark:bg-teal-600"
          >
            حفظ النتيجة وإرسالها للطبيب
          </button>
        </form>
      )}

      {order.canApprove && order.status === "RESULT_ENTERED" && (
        <div className="mt-4 space-y-2 border-t border-[var(--line)] pt-4">
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              disabled={busy}
              onClick={() => void act(`/api/lab-orders/${order.id}/approve`)}
              className="rounded-lg bg-teal-700 px-4 py-2 font-bold text-white hover:bg-teal-800 disabled:opacity-60 dark:bg-teal-600"
            >
              اعتماد النتيجة وإشعار المريض
            </button>
          </div>
          <div className="flex flex-wrap items-end gap-2">
            <label className="flex-1 text-sm">
              <span className="mb-1 block font-medium">سبب الرفض (لإعادة النتيجة)</span>
              <input
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                className="w-full rounded-lg border border-[var(--line)] bg-[var(--surface)] px-3 py-2 text-[var(--ink)]"
                placeholder="مثال: إعادة المعايرة مطلوبة"
              />
            </label>
            <button
              type="button"
              disabled={busy || reason.trim().length < 3}
              onClick={() => void act(`/api/lab-orders/${order.id}/reject`, { reason: reason.trim() })}
              className="rounded-lg bg-white px-4 py-2 font-medium text-red-700 ring-1 ring-red-200 hover:bg-red-50 disabled:opacity-60 dark:bg-slate-900"
            >
              رفض وإعادة للمختبر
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

export default function LabBoard({ orders }: { orders: LabOrderData[] }) {
  if (orders.length === 0) {
    return (
      <p className="rounded-2xl bg-[var(--surface)] px-5 py-10 text-center text-[var(--muted)] ring-1 ring-[var(--line)]">
        لا طلبات مختبر بعد. ينشئ الطبيب الطلب من صفحة الزيارة.
      </p>
    );
  }
  return (
    <div className="space-y-4">
      {orders.map((o) => (
        <OrderCard key={o.id} order={o} />
      ))}
    </div>
  );
}
