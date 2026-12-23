"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";

export interface GrantItem {
  id: string;
  engineerName: string;
  reason: string;
  expiresLabel: string;
  active: boolean;
}

export interface EngineerOption {
  id: string;
  label: string;
}

interface Props {
  grants: GrantItem[];
  engineers: EngineerOption[];
  canGrant: boolean;
}

export default function BreakGlassPanel({ grants, engineers, canGrant }: Props) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function onGrant(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    const f = new FormData(e.currentTarget);
    const res = await fetch("/api/break-glass", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        engineerUserId: String(f.get("engineerUserId")),
        reason: String(f.get("reason")).trim(),
        hours: Number(f.get("hours")),
      }),
    });
    const data = (await res.json().catch(() => ({}))) as { error?: string };
    setBusy(false);
    if (!res.ok) setError(data.error ?? "تعذّر إنشاء المنح");
    else router.refresh();
  }

  async function revoke(id: string) {
    setBusy(true);
    setError(null);
    const res = await fetch(`/api/break-glass/${id}/revoke`, { method: "POST" });
    const data = (await res.json().catch(() => ({}))) as { error?: string };
    setBusy(false);
    if (!res.ok) setError(data.error ?? "تعذّر الإلغاء");
    else router.refresh();
  }

  const inputClass =
    "rounded-lg border border-[var(--line)] bg-[var(--surface)] px-3 py-2 text-[var(--ink)]";

  return (
    <section aria-label="الوصول الطارئ للمهندس" className="rounded-2xl bg-[var(--surface)] p-6 ring-1 ring-[var(--line)]">
      <h2 className="font-bold text-[var(--ink)]">الوصول الطارئ للمهندس (Break-glass)</h2>
      <p className="mt-1 text-sm text-[var(--muted)]">
        منح قراءة مؤقتة لمهندس المنصة لعيادتك فقط، بمدة تنتهي تلقائياً أو
        عند إلغائها، وكل منح وإلغاء يُسجل في التدقيق. لا وصول بلا منح نشط.
      </p>

      {grants.length === 0 ? (
        <p className="mt-4 text-[var(--muted)]">لا منح سابقة لهذه العيادة.</p>
      ) : (
        <ul className="mt-4 divide-y divide-[var(--line)]">
          {grants.map((g) => (
            <li key={g.id} className="flex flex-wrap items-center gap-3 py-2">
              <span className="font-medium text-[var(--ink)]">{g.engineerName}</span>
              <span className="text-sm text-[var(--muted)]">{g.reason}</span>
              <span className="text-sm text-[var(--muted)]">حتى: {g.expiresLabel}</span>
              <span className={g.active ? "rounded-full bg-teal-50 px-2 py-0.5 text-sm font-medium text-teal-800 ring-1 ring-teal-100 dark:bg-teal-950 dark:text-teal-300" : "rounded-full bg-slate-100 px-2 py-0.5 text-sm text-slate-600 dark:bg-slate-800 dark:text-slate-300"}>
                {g.active ? "نشط" : "منتهٍ/ملغى"}
              </span>
              {canGrant && g.active && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void revoke(g.id)}
                  className="ms-auto rounded-md bg-white px-3 py-1 text-sm font-medium text-red-700 ring-1 ring-red-200 hover:bg-red-50 disabled:opacity-60 dark:bg-slate-900"
                >
                  إلغاء فوري
                </button>
              )}
            </li>
          ))}
        </ul>
      )}

      {canGrant && (
        <form onSubmit={onGrant} className="mt-5 border-t border-[var(--line)] pt-5">
          <h3 className="font-bold text-[var(--ink)]">منح وصول مؤقت جديد</h3>
          {error && (
            <p role="alert" className="mt-2 rounded-lg bg-red-50 px-3 py-2 text-red-700 ring-1 ring-red-100 dark:bg-red-950 dark:text-red-200">
              {error}
            </p>
          )}
          <div className="mt-3 grid gap-3 sm:grid-cols-3">
            <label className="text-sm">
              <span className="mb-1 block font-medium">مهندس المنصة</span>
              <select name="engineerUserId" required className={`${inputClass} w-full`}>
                {engineers.map((e) => (
                  <option key={e.id} value={e.id}>{e.label}</option>
                ))}
              </select>
            </label>
            <label className="text-sm">
              <span className="mb-1 block font-medium">المدة (ساعات)</span>
              <select name="hours" required className={`${inputClass} w-full`} defaultValue={4}>
                <option value={1}>ساعة</option>
                <option value={4}>4 ساعات</option>
                <option value={12}>12 ساعة</option>
                <option value={24}>24 ساعة</option>
                <option value={72}>72 ساعة</option>
              </select>
            </label>
            <label className="text-sm sm:col-span-1">
              <span className="mb-1 block font-medium">السبب *</span>
              <input name="reason" required minLength={5} className={`${inputClass} w-full`} placeholder="دعم فني لحل مشكلة…" />
            </label>
          </div>
          <button type="submit" disabled={busy} className="mt-4 rounded-lg bg-teal-700 px-5 py-2 font-bold text-white hover:bg-teal-800 disabled:opacity-60 dark:bg-teal-600">
            منح الوصول المؤقت
          </button>
        </form>
      )}
    </section>
  );
}
