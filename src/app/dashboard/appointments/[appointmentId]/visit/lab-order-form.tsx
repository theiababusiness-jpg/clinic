"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";

export default function LabOrderForm({ encounterId }: { encounterId: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    const f = new FormData(e.currentTarget);
    const res = await fetch("/api/lab-orders", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        encounterId,
        testNameAr: String(f.get("testNameAr")).trim(),
        priority: String(f.get("priority")),
        notes: String(f.get("notes") || "").trim() || undefined,
      }),
    });
    const data = (await res.json().catch(() => ({}))) as { error?: string };
    setBusy(false);
    if (!res.ok) setError(data.error ?? "تعذّر إنشاء الطلب");
    else {
      e.currentTarget.reset();
      router.refresh();
    }
  }

  const inputClass =
    "rounded-lg border border-[var(--line)] bg-[var(--surface)] px-3 py-2 text-[var(--ink)]";

  return (
    <form onSubmit={onSubmit} className="mt-4 border-t border-[var(--line)] pt-4">
      <div className="flex flex-wrap items-end gap-3">
        <label className="text-sm">
          <span className="mb-1 block font-medium">اسم التحليل *</span>
          <input name="testNameAr" required className={inputClass} placeholder="صورة دم كاملة CBC" />
        </label>
        <label className="text-sm">
          <span className="mb-1 block font-medium">الأولوية</span>
          <select name="priority" className={inputClass} defaultValue="ROUTINE">
            <option value="ROUTINE">روتيني</option>
            <option value="URGENT">عاجل</option>
          </select>
        </label>
        <label className="flex-1 text-sm">
          <span className="mb-1 block font-medium">ملاحظات للتمريض/المختبر</span>
          <input name="notes" className={`${inputClass} w-full`} />
        </label>
        <button
          type="submit"
          disabled={busy}
          className="rounded-lg bg-teal-700 px-4 py-2 font-medium text-white hover:bg-teal-800 disabled:opacity-60 dark:bg-teal-600"
        >
          {busy ? "جارٍ الإنشاء…" : "طلب مختبر"}
        </button>
      </div>
      {error && (
        <p role="alert" className="mt-2 text-sm text-red-600">
          {error}
        </p>
      )}
      <p className="mt-2 text-sm text-[var(--muted)]">
        تتبع التنفيذ من <Link href="/dashboard/lab" className="text-teal-700 hover:underline dark:text-teal-300">لوحة المختبر</Link>
      </p>
    </form>
  );
}
