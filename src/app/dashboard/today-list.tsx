"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import type { AppointmentStatus } from "@/modules/appointments/state-machine";
import TransitionControl from "./transition-control";

export interface TodayAppointment {
  id: string;
  patientId: string;
  patientName: string;
  serviceName: string;
  specialtyCode: string;
  status: AppointmentStatus;
  startLabel: string;
  endLabel: string;
}

const FILTERS: { key: string; label: string }[] = [
  { key: "ALL", label: "الكل" },
  { key: "WAITING", label: "في الانتظار" },
  { key: "IN_CONSULTATION", label: "داخل الكشف" },
  { key: "COMPLETED", label: "مكتمل" },
  { key: "PROBLEMS", label: "ملغي/غياب" },
];

function matchesFilter(status: AppointmentStatus, filter: string): boolean {
  if (filter === "ALL") return true;
  if (filter === "PROBLEMS") return status === "CANCELLED" || status === "NO_SHOW";
  if (filter === "WAITING") return status === "WAITING" || status === "ARRIVED";
  return status === filter;
}

export default function TodayList({
  appointments,
  cancellationReasons,
}: {
  appointments: TodayAppointment[];
  cancellationReasons: Record<string, readonly string[]>;
}) {
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState("ALL");

  const counts = useMemo(() => {
    const map = new Map<string, number>();
    for (const a of appointments) {
      map.set("ALL", (map.get("ALL") ?? 0) + 1);
      const key = matchesFilter(a.status, "WAITING") ? "WAITING" : a.status;
      map.set(key, (map.get(key) ?? 0) + 1);
      if (a.status === "CANCELLED" || a.status === "NO_SHOW") {
        map.set("PROBLEMS", (map.get("PROBLEMS") ?? 0) + 1);
      }
    }
    return map;
  }, [appointments]);

  const visible = appointments.filter((a) => {
    if (!matchesFilter(a.status, filter)) return false;
    const q = query.trim();
    if (!q) return true;
    return a.patientName.includes(q) || a.serviceName.includes(q);
  });

  return (
    <section aria-label="مواعيد اليوم" className="mt-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
        <div className="relative flex-1">
          <label htmlFor="today-search" className="sr-only">
            بحث في مواعيد اليوم
          </label>
          <input
            id="today-search"
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="ابحث باسم المريض أو الخدمة…"
            className="w-full rounded-full border border-[var(--line)] bg-[var(--surface)] px-5 py-2.5 text-[var(--ink)] placeholder:text-[var(--muted)] focus:border-teal-600"
          />
        </div>
        <div className="flex flex-wrap gap-1.5" role="group" aria-label="تصفية حسب الحالة">
          {FILTERS.map((f) => (
            <button
              key={f.key}
              type="button"
              onClick={() => setFilter(f.key)}
              aria-pressed={filter === f.key}
              className={
                filter === f.key
                  ? "rounded-full bg-teal-700 px-3 py-1.5 text-sm font-medium text-white dark:bg-teal-500 dark:text-slate-950"
                  : "rounded-full bg-[var(--surface)] px-3 py-1.5 text-sm text-[var(--muted)] ring-1 ring-[var(--line)] hover:text-[var(--ink)]"
              }
            >
              {f.label} {counts.get(f.key) ? `(${counts.get(f.key)})` : ""}
            </button>
          ))}
        </div>
      </div>

      {visible.length === 0 ? (
        <p className="mt-4 rounded-2xl bg-[var(--surface)] px-5 py-10 text-center text-[var(--muted)] ring-1 ring-[var(--line)]">
          {appointments.length === 0
            ? "لا مواعيد اليوم. سيظهر هنا كل حجز جديد فور إنشائه من الاستقبال."
            : "لا نتائج مطابقة للبحث أو التصفية الحالية."}
        </p>
      ) : (
        <ul className="mt-4 space-y-3">
          {visible.map((a) => (
            <li
              key={a.id}
              className="rounded-2xl bg-[var(--surface)] p-4 ring-1 ring-[var(--line)] transition hover:shadow-md md:p-5"
            >
              <div className="grid items-center gap-3 md:grid-cols-[120px_1.2fr_1fr_auto]">
                <span dir="ltr" className="font-mono text-sm font-medium text-[var(--muted)]">
                  {a.startLabel}–{a.endLabel}
                </span>
                <span className="min-w-0">
                  <Link
                    href={`/dashboard/patients/${a.patientId}`}
                    className="font-bold text-[var(--ink)] hover:text-teal-700 hover:underline dark:hover:text-teal-300"
                  >
                    {a.patientName}
                  </Link>
                  <span className="block truncate text-sm text-[var(--muted)]">{a.serviceName}</span>
                </span>
                <span>
                  {(a.status === "IN_CONSULTATION" || a.status === "COMPLETED") && (
                    <Link
                      href={`/dashboard/appointments/${a.id}/visit`}
                      className="rounded-md bg-teal-700 px-3 py-1.5 text-sm font-medium text-white hover:bg-teal-800"
                    >
                      فتح الزيارة
                    </Link>
                  )}
                </span>
                <TransitionControl
                  appointmentId={a.id}
                  currentStatus={a.status}
                  cancellationReasons={
                    cancellationReasons[a.specialtyCode] ?? cancellationReasons.DENTAL ?? []
                  }
                />
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
