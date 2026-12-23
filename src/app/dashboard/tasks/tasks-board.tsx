"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import type { OptionItem } from "../clinic/settings-forms";

export interface TaskItem {
  id: string;
  titleAr: string;
  status: string;
  assigneeLabel: string;
  patientLabel: string | null;
  dueLabel: string | null;
  isMine: boolean;
}

const STATUS_LABELS: Record<string, string> = {
  OPEN: "مفتوحة",
  IN_PROGRESS: "قيد التنفيذ",
  DONE: "منجزة",
  CANCELLED: "ملغاة",
};

interface Props {
  tasks: TaskItem[];
  users: OptionItem[];
  patients: OptionItem[];
  branches: OptionItem[];
  canCreate: boolean;
}

export default function TasksBoard({ tasks, users, patients, branches, canCreate }: Props) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function patch(id: string, status: string) {
    setBusy(true);
    setError(null);
    const res = await fetch(`/api/tasks/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status }),
    });
    const data = (await res.json().catch(() => ({}))) as { error?: string };
    if (!res.ok) setError(data.error ?? "تعذّر تحديث المهمة");
    else router.refresh();
    setBusy(false);
  }

  async function onCreate(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    setBusy(true);
    const f = new FormData(e.currentTarget);
    const res = await fetch("/api/tasks", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        titleAr: String(f.get("titleAr")).trim(),
        assigneeId: String(f.get("assigneeId")),
        branchId: String(f.get("branchId") || "") || undefined,
        patientId: String(f.get("patientId") || "") || undefined,
        dueDate: String(f.get("dueDate") || "") || undefined,
      }),
    });
    const data = (await res.json().catch(() => ({}))) as { error?: string };
    setBusy(false);
    if (!res.ok) setError(data.error ?? "تعذّر إنشاء المهمة");
    else router.refresh();
  }

  const selectClass =
    "w-full rounded-lg border border-slate-300 px-3 py-2 focus:border-teal-600";
  const labelClass = "mb-1 block font-medium text-slate-800";

  return (
    <div>
      {error && (
        <p role="alert" className="mb-4 rounded-lg bg-red-50 px-3 py-2 text-red-700 ring-1 ring-red-100">
          {error}
        </p>
      )}

      <section aria-label="قائمة المهام" className="rounded-2xl bg-white ring-1 ring-slate-200">
        {tasks.length === 0 ? (
          <p className="px-5 py-8 text-slate-500">لا مهام حالياً.</p>
        ) : (
          <ul className="divide-y divide-slate-100">
            {tasks.map((t) => (
              <li key={t.id} className="flex flex-wrap items-center gap-3 px-5 py-4">
                <span className="font-medium text-slate-900">{t.titleAr}</span>
                <span className="text-sm text-slate-500">المسؤول: {t.assigneeLabel}</span>
                {t.patientLabel && <span className="text-sm text-slate-500">{t.patientLabel}</span>}
                {t.dueLabel && <span className="text-sm text-slate-400">الاستحقاق: {t.dueLabel}</span>}
                <span className="rounded-full bg-teal-50 px-2 py-0.5 text-sm font-medium text-teal-800 ring-1 ring-teal-100">
                  {STATUS_LABELS[t.status] ?? t.status}
                </span>
                <span className="ms-auto flex gap-1">
                  {t.status === "OPEN" && (
                    <button type="button" disabled={busy} onClick={() => void patch(t.id, "IN_PROGRESS")} className="rounded-md bg-white px-2 py-1 text-sm text-teal-800 ring-1 ring-teal-200 hover:bg-teal-50 disabled:opacity-60">
                      بدء
                    </button>
                  )}
                  {t.status !== "DONE" && t.status !== "CANCELLED" && (
                    <button type="button" disabled={busy} onClick={() => void patch(t.id, "DONE")} className="rounded-md bg-teal-700 px-2 py-1 text-sm font-medium text-white hover:bg-teal-800 disabled:opacity-60">
                      إنجاز
                    </button>
                  )}
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>

      {canCreate && (
        <form onSubmit={onCreate} className="mt-6 rounded-2xl bg-white p-6 ring-1 ring-slate-200">
          <h2 className="font-bold text-slate-900">مهمة جديدة</h2>
          <div className="mt-3 grid gap-3 sm:grid-cols-2">
            <div className="sm:col-span-2">
              <label htmlFor="task-title" className={labelClass}>عنوان المهمة *</label>
              <input id="task-title" name="titleAr" required className={selectClass} />
            </div>
            <div>
              <label htmlFor="task-assignee" className={labelClass}>المسؤول</label>
              <select id="task-assignee" name="assigneeId" required className={selectClass}>
                {users.map((u) => (
                  <option key={u.id} value={u.id}>{u.label}</option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="task-branch" className={labelClass}>الفرع (اختياري)</label>
              <select id="task-branch" name="branchId" className={selectClass} defaultValue="">
                <option value="">بدون فرع محدد</option>
                {branches.map((b) => (
                  <option key={b.id} value={b.id}>{b.label}</option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="task-patient" className={labelClass}>المريض (اختياري)</label>
              <select id="task-patient" name="patientId" className={selectClass} defaultValue="">
                <option value="">بدون مريض</option>
                {patients.map((p) => (
                  <option key={p.id} value={p.id}>{p.label}</option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="task-due" className={labelClass}>تاريخ الاستحقاق</label>
              <input id="task-due" name="dueDate" type="date" className={selectClass} />
            </div>
          </div>
          <button type="submit" disabled={busy} className="mt-4 rounded-lg bg-teal-700 px-6 py-2.5 font-bold text-white hover:bg-teal-800 disabled:opacity-60">
            إضافة المهمة
          </button>
        </form>
      )}
    </div>
  );
}
