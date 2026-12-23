"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import type { OptionItem } from "./settings-forms";

interface Props {
  branches: OptionItem[];
  retentionYears: number | null;
  nonMedicalDays: number | null;
  medicalRecords: number;
  canManage: boolean;
}

interface PreviewResult {
  total: number;
  valid: number;
  alreadyExisting: number;
  invalid: number;
  errors: { rowNumber: number; message: string }[];
}

const NOTIFICATION_CODES = [
  "appointment_created",
  "appointment_reminder",
  "appointment_cancelled",
  "waitlist_offer",
  "no_show_followup",
  "lab_result_ready",
] as const;

export default function DataPanel(props: Props) {
  const router = useRouter();
  const [branchId, setBranchId] = useState(props.branches[0]?.id ?? "");
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<PreviewResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [retYears, setRetYears] = useState(props.retentionYears?.toString() ?? "");
  const [nonMedDays, setNonMedDays] = useState(props.nonMedicalDays?.toString() ?? "");

  async function doPreview(e: FormEvent) {
    e.preventDefault();
    if (!file) {
      setError("اختر ملف CSV أولاً");
      return;
    }
    setBusy(true);
    setError(null);
    const fd = new FormData();
    fd.set("file", file);
    const res = await fetch("/api/data/import/patients/preview", { method: "POST", body: fd });
    const data = (await res.json().catch(() => ({}))) as PreviewResult & { error?: string };
    setBusy(false);
    if (!res.ok) setError(data.error ?? "تعذّرت المعاينة");
    else setPreview(data);
  }

  async function doCommit() {
    if (!file || !branchId) {
      setError("اختر الفرع والملف قبل التنفيذ");
      return;
    }
    setBusy(true);
    setError(null);
    const fd = new FormData();
    fd.set("file", file);
    fd.set("branchId", branchId);
    const res = await fetch("/api/data/import/patients/commit", { method: "POST", body: fd });
    const data = (await res.json().catch(() => ({}))) as { error?: string; created?: number; skippedExisting?: number };
    setBusy(false);
    if (!res.ok) setError(data.error ?? "تعذّر الاستيراد");
    else {
      setPreview(null);
      setFile(null);
      router.refresh();
    }
  }

  async function saveRetention(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    const res = await fetch("/api/data/retention", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        retentionYears: retYears ? Number(retYears) : null,
        nonMedicalRetentionDays: nonMedDays ? Number(nonMedDays) : null,
      }),
    });
    const data = (await res.json().catch(() => ({}))) as { error?: string };
    setBusy(false);
    if (!res.ok) setError(data.error ?? "تعذّر حفظ سياسة الاحتفاظ");
    else router.refresh();
  }

  const inputClass =
    "rounded-lg border border-[var(--line)] bg-[var(--surface)] px-3 py-2 text-[var(--ink)]";

  return (
    <section aria-label="نقل البيانات والاحتفاظ" className="rounded-2xl bg-[var(--surface)] p-6 ring-1 ring-[var(--line)]">
      <h2 className="font-bold text-[var(--ink)]">نقل البيانات والاحتفاظ</h2>

      {props.canManage ? (
        <>
          <form onSubmit={doPreview} className="mt-4 border-b border-[var(--line)] pb-5">
            <h3 className="font-bold text-[var(--ink)]">استيراد مرضى (CSV)</h3>
            <p className="mt-1 text-sm text-[var(--muted)]">
              أعمدة إلزامية: <span dir="ltr">fullName, phone</span> — واختيارية: email, nationalId, birthDate (YYYY-MM-DD), gender.
              المعاينة لا تحفظ شيئاً.
            </p>
            <div className="mt-3 flex flex-wrap items-end gap-3">
              <label className="text-sm">
                <span className="mb-1 block font-medium">الفرع</span>
                <select value={branchId} onChange={(e) => setBranchId(e.target.value)} required className={inputClass}>
                  {props.branches.map((b) => (
                    <option key={b.id} value={b.id}>{b.label}</option>
                  ))}
                </select>
              </label>
              <label className="text-sm">
                <span className="mb-1 block font-medium">ملف CSV</span>
                <input
                  type="file"
                  accept=".csv,text/csv"
                  required
                  onChange={(e) => setFile(e.target.files?.[0] ?? null)}
                  className="block text-sm"
                />
              </label>
              <button type="submit" disabled={busy} className="rounded-lg bg-teal-700 px-4 py-2 font-medium text-white hover:bg-teal-800 disabled:opacity-60 dark:bg-teal-600">
                معاينة
              </button>
            </div>

            {preview && (
              <div className="mt-4 rounded-xl bg-[var(--surface-soft)] p-4 text-sm">
                <p>
                  الإجمالي: <strong>{preview.total}</strong> • صالح وجديد: <strong>{preview.valid}</strong> • موجود
                  مسبقاً: <strong>{preview.alreadyExisting}</strong> • غير صالح: <strong>{preview.invalid}</strong>
                </p>
                {preview.errors.length > 0 && (
                  <ul className="mt-2 list-disc ps-5 text-red-600">
                    {preview.errors.slice(0, 8).map((er, i) => (
                      <li key={i}>صف {er.rowNumber}: {er.message}</li>
                    ))}
                  </ul>
                )}
                <button
                  type="button"
                  disabled={busy || preview.valid === 0}
                  onClick={() => void doCommit()}
                  className="mt-3 rounded-lg bg-teal-700 px-4 py-2 font-bold text-white hover:bg-teal-800 disabled:opacity-60 dark:bg-teal-600"
                >
                  تنفيذ الاستيراد
                </button>
              </div>
            )}
          </form>

          <form
            onSubmit={async (e) => {
              e.preventDefault();
              setBusy(true);
              setError(null);
              const f = new FormData(e.currentTarget);
              const res = await fetch("/api/notification-templates", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                  code: String(f.get("code")),
                  channel: String(f.get("channel")),
                  language: String(f.get("language")),
                  subject: String(f.get("subject") || "").trim() || undefined,
                  body: String(f.get("body")).trim(),
                }),
              });
              const data = (await res.json().catch(() => ({}))) as { error?: string };
              setBusy(false);
              if (!res.ok) setError(data.error ?? "تعذّر حفظ القالب");
              else router.refresh();
            }}
            className="mt-5 border-b border-[var(--line)] pb-5"
          >
            <h3 className="font-bold text-[var(--ink)]">قوالب الإشعارات</h3>
            <p className="mt-1 text-sm text-[var(--muted)]">
              تُجمد نسخة القالب داخل كل إرسال — تعديل القالب لا يغير رسائل سابقة، ولا تُكتب تفاصيل سريرية في النصوص.
            </p>
            <div className="mt-3 grid gap-3 sm:grid-cols-3">
              <label className="text-sm">
                <span className="mb-1 block font-medium">رمز الحدث</span>
                <select name="code" required className={inputClass}>
                  {NOTIFICATION_CODES.map((c) => (
                    <option key={c} value={c} dir="ltr">{c}</option>
                  ))}
                </select>
              </label>
              <label className="text-sm">
                <span className="mb-1 block font-medium">القناة</span>
                <select name="channel" className={inputClass}>
                  <option value="IN_APP">داخل التطبيق</option>
                  <option value="WHATSAPP" dir="ltr">WHATSAPP</option>
                  <option value="SMS" dir="ltr">SMS</option>
                  <option value="EMAIL" dir="ltr">EMAIL</option>
                </select>
              </label>
              <label className="text-sm">
                <span className="mb-1 block font-medium">اللغة</span>
                <select name="language" className={inputClass}>
                  <option value="ar">العربية</option>
                  <option value="en">English</option>
                </select>
              </label>
              <label className="text-sm sm:col-span-3">
                <span className="mb-1 block font-medium">عنوان (اختياري)</span>
                <input name="subject" className={`${inputClass} w-full`} />
              </label>
              <label className="text-sm sm:col-span-3">
                <span className="mb-1 block font-medium">نص الرسالة *</span>
                <textarea name="body" required rows={3} className={`${inputClass} w-full`} placeholder="نص عام بلا تفاصيل طبية…" />
              </label>
            </div>
            <button type="submit" disabled={busy} className="mt-3 rounded-lg bg-teal-700 px-4 py-2 font-medium text-white hover:bg-teal-800 disabled:opacity-60 dark:bg-teal-600">
              حفظ كنسخة نشطة جديدة
            </button>
          </form>

          <div className="mt-5 border-b border-[var(--line)] pb-5">
            <h3 className="font-bold text-[var(--ink)]">تصدير بيانات العيادة</h3>
            <p className="mt-1 text-sm text-[var(--muted)]">
              للمالك/المدير فقط. عند انتهاء الاشتراك تُصدَّر هذه المجموعات وفق سياسة العيادة.
            </p>
            <div className="mt-3 flex flex-wrap gap-2">
              <a
                href="/api/data/export/full"
                className="rounded-lg bg-teal-700 px-4 py-2 font-bold text-white hover:bg-teal-800 dark:bg-teal-600"
              >
                تصدير شامل كامل (JSON)
              </a>
              {(["patients", "appointments", "payments", "plans"] as const).map((kind) => (
                <a
                  key={kind}
                  href={`/api/data/export?kind=${kind}`}
                  className="rounded-lg bg-white px-4 py-2 text-sm font-medium text-teal-800 ring-1 ring-teal-200 hover:bg-teal-50 dark:bg-slate-900"
                >
                  تصدير {kind === "patients" ? "المرضى" : kind === "appointments" ? "المواعيد" : kind === "payments" ? "المدفوعات" : "الخطط"}
                </a>
              ))}
            </div>
          </div>

          <form onSubmit={saveRetention} className="mt-5">
            <h3 className="font-bold text-[var(--ink)]">سياسة الاحتفاظ</h3>
            <p className="mt-1 text-sm text-[var(--muted)]">
              السجلات الطبية المعتمدة: <strong>{props.medicalRecords}</strong> — لا تُحذف آلياً أبداً مهما كانت
              الإعدادات؛ التقرير هنا معلوماتي فقط.
            </p>
            <div className="mt-3 grid gap-3 sm:grid-cols-2">
              <label className="text-sm">
                <span className="mb-1 block font-medium">احتفاظ السجلات الطبية (سنوات)</span>
                <input
                  type="number"
                  min={1}
                  max={100}
                  value={retYears}
                  onChange={(e) => setRetYears(e.target.value)}
                  className={`${inputClass} w-full`}
                  placeholder="يُثبّت بمرجعية نظامية قبل الإطلاق"
                />
              </label>
              <label className="text-sm">
                <span className="mb-1 block font-medium">احتفاظ البيانات غير الطبية (أيام، ≥30)</span>
                <input
                  type="number"
                  min={30}
                  value={nonMedDays}
                  onChange={(e) => setNonMedDays(e.target.value)}
                  className={`${inputClass} w-full`}
                />
              </label>
            </div>
            <button type="submit" disabled={busy} className="mt-4 rounded-lg bg-teal-700 px-5 py-2 font-bold text-white hover:bg-teal-800 disabled:opacity-60 dark:bg-teal-600">
              حفظ سياسة الاحتفاظ
            </button>
            <div className="mt-4 flex flex-wrap gap-2 border-t border-[var(--line)] pt-4">
              <button
                type="button"
                disabled={busy}
                onClick={async () => {
                  setBusy(true);
                  const res = await fetch("/api/data/retention/purge", {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({ scope: "closed_tasks" }),
                  });
                  const data = (await res.json().catch(() => ({}))) as { error?: string; deleted?: number };
                  setBusy(false);
                  if (!res.ok) setError(data.error ?? "تعذّر التنفيذ");
                  else router.refresh();
                }}
                className="rounded-lg bg-white px-4 py-2 text-sm font-medium text-red-700 ring-1 ring-red-200 hover:bg-red-50 disabled:opacity-60 dark:bg-slate-900"
              >
                حذف المهام المغلقة المنتهية فقط
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={async () => {
                  setBusy(true);
                  const res = await fetch("/api/data/retention/purge", {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({ scope: "sent_notifications" }),
                  });
                  const data = (await res.json().catch(() => ({}))) as { error?: string; deleted?: number };
                  setBusy(false);
                  if (!res.ok) setError(data.error ?? "تعذّر التنفيذ");
                  else router.refresh();
                }}
                className="rounded-lg bg-white px-4 py-2 text-sm font-medium text-red-700 ring-1 ring-red-200 hover:bg-red-50 disabled:opacity-60 dark:bg-slate-900"
              >
                حذف الإشعارات المرسلة المنتهية فقط
              </button>
            </div>
            <p className="mt-2 text-xs text-[var(--muted)]">
              الحذف يعمل فقط بعد ضبط مدة البيانات غير الطبية، ولا يشمل السجلات الطبية أو المرضى أو المدفوعات أبداً.
            </p>
          </form>
        </>
      ) : (
        <p className="mt-3 text-[var(--muted)]">إدارة نقل البيانات والاحتفاظ من صلاحيات المالك/المدير.</p>
      )}

      {error && (
        <p role="alert" className="mt-3 rounded-lg bg-red-50 px-3 py-2 text-red-700 ring-1 ring-red-100 dark:bg-red-950 dark:text-red-200">
          {error}
        </p>
      )}
    </section>
  );
}
