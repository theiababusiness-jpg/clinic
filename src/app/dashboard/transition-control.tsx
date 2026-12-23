"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import {
  REASON_REQUIRED_STATUSES,
  STATUS_LABELS_AR,
  TRANSITIONS,
  type AppointmentStatus,
} from "@/modules/appointments/state-machine";

const STATUS_STYLES: Record<AppointmentStatus, string> = {
  BOOKED: "bg-slate-100 text-slate-700 ring-slate-200 dark:bg-slate-800 dark:text-slate-200 dark:ring-slate-700",
  CONFIRMED: "bg-blue-50 text-blue-700 ring-blue-200 dark:bg-blue-950 dark:text-blue-300 dark:ring-blue-900",
  ARRIVED: "bg-cyan-50 text-cyan-700 ring-cyan-200 dark:bg-cyan-950 dark:text-cyan-300 dark:ring-cyan-900",
  WAITING: "bg-amber-50 text-amber-700 ring-amber-200 dark:bg-amber-950 dark:text-amber-300 dark:ring-amber-900",
  IN_CONSULTATION: "bg-violet-50 text-violet-700 ring-violet-200 dark:bg-violet-950 dark:text-violet-300 dark:ring-violet-900",
  COMPLETED: "bg-emerald-50 text-emerald-700 ring-emerald-200 dark:bg-emerald-950 dark:text-emerald-300 dark:ring-emerald-900",
  CANCELLED: "bg-red-50 text-red-700 ring-red-200 dark:bg-red-950 dark:text-red-300 dark:ring-red-900",
  NO_SHOW: "bg-rose-50 text-rose-700 ring-rose-200 dark:bg-rose-950 dark:text-rose-300 dark:ring-rose-900",
};

const REASON_LABELS: Record<string, string> = {
  patient_request: "بطلب المريض",
  doctor_unavailable: "الطبيب غير متاح",
  therapist_unavailable: "المعالج غير متاح",
  emergency: "ظرف طارئ",
  other: "سبب آخر",
};

interface Props {
  appointmentId: string;
  currentStatus: AppointmentStatus;
  cancellationReasons: readonly string[];
}

export default function TransitionControl({
  appointmentId,
  currentStatus,
  cancellationReasons,
}: Props) {
  const router = useRouter();
  const [pendingTarget, setPendingTarget] = useState<AppointmentStatus | null>(null);
  const [reason, setReason] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const nextStatuses = TRANSITIONS[currentStatus];

  async function confirm(target: AppointmentStatus, targetReason?: string) {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(`/api/appointments/${appointmentId}/transition`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ to: target, reason: targetReason }),
      });
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        setError(data.error ?? "تعذّر تغيير الحالة");
        return;
      }
      setPendingTarget(null);
      setReason("");
      router.refresh();
    } catch {
      setError("تعذّر الاتصال بالخادم");
    } finally {
      setBusy(false);
    }
  }

  function onPick(target: AppointmentStatus) {
    if (REASON_REQUIRED_STATUSES.includes(target)) {
      setPendingTarget(target);
      setReason(cancellationReasons[0] ?? "other");
    } else {
      void confirm(target);
    }
  }

  return (
    <div className="ms-auto">
      <span
        className={`inline-block rounded-full px-3 py-1 text-sm font-medium ring-1 ${STATUS_STYLES[currentStatus]}`}
      >
        {STATUS_LABELS_AR[currentStatus]}
      </span>
      {nextStatuses.length > 0 && (
        <span className="mt-1 flex flex-wrap gap-1">
          {nextStatuses.map((s) => (
            <button
              key={s}
              type="button"
              disabled={busy}
              onClick={() => onPick(s)}
              className="rounded-md bg-white px-2 py-1 text-xs font-medium text-teal-800 ring-1 ring-teal-200 hover:bg-teal-50 disabled:opacity-60 dark:bg-slate-800 dark:text-teal-200 dark:ring-teal-800 dark:hover:bg-slate-700"
            >
              {STATUS_LABELS_AR[s]}
            </button>
          ))}
        </span>
      )}
      {pendingTarget && (
        <span className="mt-2 flex flex-wrap items-center gap-2">
          <label htmlFor={`reason-${appointmentId}`} className="text-sm text-slate-600">
            السبب:
          </label>
          <select
            id={`reason-${appointmentId}`}
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            className="rounded-md border border-slate-300 px-2 py-1 text-sm"
          >
            {cancellationReasons.map((r) => (
              <option key={r} value={r}>
                {REASON_LABELS[r] ?? r}
              </option>
            ))}
          </select>
          <button
            type="button"
            disabled={busy || !reason}
            onClick={() => void confirm(pendingTarget, reason)}
            className="rounded-md bg-red-600 px-3 py-1 text-sm font-medium text-white hover:bg-red-700 disabled:opacity-60"
          >
            تأكيد {STATUS_LABELS_AR[pendingTarget]}
          </button>
          <button
            type="button"
            onClick={() => setPendingTarget(null)}
            className="rounded-md px-2 py-1 text-sm text-slate-500 hover:text-slate-800"
          >
            إلغاء
          </button>
        </span>
      )}
      {error && (
        <p role="alert" className="mt-1 text-sm text-red-600">
          {error}
        </p>
      )}
    </div>
  );
}
