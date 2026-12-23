"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  REASON_REQUIRED_STATUSES,
  STATUS_LABELS_AR,
  TRANSITIONS,
  type AppointmentStatus,
} from "@/modules/appointments/state-machine";

const STATUS_STYLES: Record<AppointmentStatus, string> = {
  BOOKED: "bg-zinc-100 text-zinc-700 ring-zinc-200 dark:bg-zinc-800 dark:text-zinc-200 dark:ring-zinc-700",
  CONFIRMED: "bg-blue-50 text-blue-800 ring-blue-200 dark:bg-blue-950 dark:text-blue-200 dark:ring-blue-900",
  ARRIVED: "bg-cyan-50 text-cyan-800 ring-cyan-200 dark:bg-cyan-950 dark:text-cyan-200 dark:ring-cyan-900",
  WAITING: "bg-amber-50 text-amber-800 ring-amber-200 dark:bg-amber-950 dark:text-amber-200 dark:ring-amber-900",
  IN_CONSULTATION: "bg-violet-50 text-violet-800 ring-violet-200 dark:bg-violet-950 dark:text-violet-200 dark:ring-violet-900",
  COMPLETED: "bg-emerald-50 text-emerald-800 ring-emerald-200 dark:bg-emerald-950 dark:text-emerald-200 dark:ring-emerald-900",
  CANCELLED: "bg-rose-50 text-rose-800 ring-rose-200 dark:bg-rose-950 dark:text-rose-200 dark:ring-rose-900",
  NO_SHOW: "bg-orange-50 text-orange-800 ring-orange-200 dark:bg-orange-950 dark:text-orange-200 dark:ring-orange-900",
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
  const [menuOpen, setMenuOpen] = useState(false);
  const [pendingTarget, setPendingTarget] = useState<AppointmentStatus | null>(null);
  const [reason, setReason] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  const nextStatuses = TRANSITIONS[currentStatus];

  useEffect(() => {
    if (!menuOpen) return;
    function onDocClick(e: MouseEvent) {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    }
    document.addEventListener("mousedown", onDocClick);
    return () => document.removeEventListener("mousedown", onDocClick);
  }, [menuOpen]);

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
      setMenuOpen(false);
      router.refresh();
    } catch {
      setError("تعذّر الاتصال بالخادم");
    } finally {
      setBusy(false);
    }
  }

  function onPick(target: AppointmentStatus) {
    setMenuOpen(false);
    if (REASON_REQUIRED_STATUSES.includes(target)) {
      setPendingTarget(target);
      setReason(cancellationReasons[0] ?? "other");
    } else {
      void confirm(target);
    }
  }

  return (
    <div className="flex items-center gap-2">
      <span
        className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium ring-1 ${STATUS_STYLES[currentStatus]}`}
      >
        <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-current opacity-70" />
        {STATUS_LABELS_AR[currentStatus]}
      </span>

      {nextStatuses.length > 0 && !pendingTarget && (
        <div ref={menuRef} className="relative">
          <button
            type="button"
            aria-haspopup="menu"
            aria-expanded={menuOpen}
            aria-label="إجراءات الموعد"
            disabled={busy}
            onClick={() => setMenuOpen((v) => !v)}
            className="rounded-md border border-[var(--line)] bg-[var(--surface)] px-2 py-1 text-sm leading-none text-[var(--muted)] hover:border-zinc-300 hover:text-[var(--ink)] disabled:opacity-60 dark:hover:border-zinc-600"
          >
            •••
          </button>
          {menuOpen && (
            <div
              role="menu"
              className="absolute end-0 top-full z-30 mt-1 min-w-[170px] rounded-md border border-[var(--line)] bg-[var(--surface)] py-1 shadow-sm"
            >
              {nextStatuses.map((s) => (
                <button
                  key={s}
                  type="button"
                  role="menuitem"
                  disabled={busy}
                  onClick={() => onPick(s)}
                  className="flex w-full items-center px-3 py-1.5 text-start text-sm text-[var(--ink)] hover:bg-[var(--surface-soft)] disabled:opacity-60"
                >
                  {STATUS_LABELS_AR[s]}
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      {pendingTarget && (
        <span className="flex flex-wrap items-center gap-2">
          <label htmlFor={`reason-${appointmentId}`} className="text-sm text-[var(--muted)]">
            السبب:
          </label>
          <select
            id={`reason-${appointmentId}`}
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            className="rounded-md border border-[var(--line)] bg-[var(--surface)] px-2 py-1 text-sm"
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
            className="rounded-md bg-rose-700 px-3 py-1 text-sm font-medium text-white hover:bg-rose-800 disabled:opacity-60"
          >
            تأكيد {STATUS_LABELS_AR[pendingTarget]}
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => setPendingTarget(null)}
            className="rounded-md px-2 py-1 text-sm text-[var(--muted)] hover:text-[var(--ink)]"
          >
            تراجع
          </button>
        </span>
      )}

      {error && (
        <span role="alert" className="text-sm text-rose-700 dark:text-rose-300">
          {error}
        </span>
      )}
    </div>
  );
}
