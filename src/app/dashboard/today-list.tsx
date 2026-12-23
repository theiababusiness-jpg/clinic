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

export function TodaySkeleton() {
  return (
    <div className="mt-4 rounded-lg border border-[var(--line)] bg-[var(--surface)]" aria-busy="true">
      <div className="space-y-3 p-4">
        {[0, 1, 2].map((i) => (
          <div key={i} className="flex items-center gap-4">
            <div className="skeleton h-4 w-24" />
            <div className="skeleton h-4 flex-1" />
            <div className="skeleton h-6 w-20 rounded-full" />
          </div>
        ))}
      </div>
    </div>
  );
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
      <div className="mb-3 flex items-end justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold text-[var(--ink)]">قائمة مواعيد اليوم</h2>
          <p className="mt-1 text-xs text-[var(--muted)]">
            {visible.length === appointments.length
              ? `${appointments.length} موعداً`
              : `${visible.length} من ${appointments.length} موعداً`}
          </p>
        </div>
      </div>

      <div className="flex flex-col gap-3 lg:flex-row lg:items-center">
        <div className="flex-1">
          <label htmlFor="today-search" className="sr-only">
            بحث في مواعيد اليوم
          </label>
          <input
            id="today-search"
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="بحث فوري باسم المريض أو الخدمة…"
            className="input-brand w-full rounded-md border border-[var(--line)] bg-[var(--surface)] px-4 py-2 text-sm text-[var(--ink)] placeholder:text-[var(--muted)] focus:outline-none"
          />
        </div>
        <div className="flex flex-wrap gap-1.5" role="group" aria-label="تصفية حسب الحالة">
          {FILTERS.map((f) => {
            const active = filter === f.key;
            return (
              <button
                key={f.key}
                type="button"
                onClick={() => setFilter(f.key)}
                aria-pressed={active}
                className={
                  active
                    ? "rounded-md px-3 py-1.5 text-sm font-medium text-white"
                    : "rounded-md border border-[var(--line)] bg-[var(--surface)] px-3 py-1.5 text-sm text-[var(--muted)] hover:text-[var(--ink)]"
                }
                style={active ? { background: "var(--brand)" } : undefined}
              >
                {f.label}{" "}
                <span className="tabular-nums">{counts.get(f.key) ?? 0}</span>
              </button>
            );
          })}
        </div>
      </div>

      {visible.length === 0 ? (
        <div className="mt-4 rounded-lg border border-dashed border-[var(--line)] bg-[var(--surface)] px-5 py-10 text-center">
          <p className="font-medium text-[var(--ink)]">
            {appointments.length === 0 ? "لا مواعيد اليوم" : "لا نتائج مطابقة"}
          </p>
          <p className="mt-1 text-sm text-[var(--muted)]">
            {appointments.length === 0
              ? "سيظهر هنا كل حجز جديد فور إنشائه من الاستقبال."
              : "جرّب كلمة بحث أخرى أو غيّر تصفية الحالة."}
          </p>
          {appointments.length === 0 && (
            <Link
              href="/dashboard/book"
              className="btn-primary mt-4 inline-block rounded-md px-4 py-2 text-sm font-semibold"
            >
              إنشاء أول حجز
            </Link>
          )}
        </div>
      ) : (
        <div className="mt-4 overflow-x-auto rounded-lg border border-[var(--line)] bg-[var(--surface)]">
          <table className="w-full min-w-[720px] text-start">
            <thead>
              <tr className="border-b border-[var(--line)] text-xs text-[var(--muted)]">
                <th scope="col" className="px-4 py-2.5 text-start font-medium">الوقت</th>
                <th scope="col" className="px-4 py-2.5 text-start font-medium">المريض والخدمة</th>
                <th scope="col" className="px-4 py-2.5 text-start font-medium">الحالة والإجراء</th>
                <th scope="col" className="px-4 py-2.5 text-end font-medium">الزيارة</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--line)]">
              {visible.map((a) => (
                <tr key={a.id} className="hover:bg-[var(--surface-soft)]">
                  <td className="px-4 py-3 align-middle">
                    <span dir="ltr" className="whitespace-nowrap text-sm font-medium tabular-nums">
                      {a.startLabel}–{a.endLabel}
                    </span>
                  </td>
                  <td className="min-w-0 px-4 py-3 align-middle">
                    <Link
                      href={`/dashboard/patients/${a.patientId}`}
                      className="font-semibold text-[var(--ink)] hover:underline"
                    >
                      {a.patientName}
                    </Link>
                    <span className="block truncate text-sm text-[var(--muted)]">{a.serviceName}</span>
                  </td>
                  <td className="px-4 py-3 align-middle">
                    <TransitionControl
                      appointmentId={a.id}
                      currentStatus={a.status}
                      cancellationReasons={
                        cancellationReasons[a.specialtyCode] ?? cancellationReasons.DENTAL ?? []
                      }
                    />
                  </td>
                  <td className="px-4 py-3 text-end align-middle">
                    {(a.status === "IN_CONSULTATION" || a.status === "COMPLETED") && (
                      <Link
                        href={`/dashboard/appointments/${a.id}/visit`}
                        className="inline-block rounded-md px-3 py-1.5 text-sm font-medium text-white hover:opacity-90"
                        style={{ background: "var(--brand)" }}
                      >
                        فتح الزيارة
                      </Link>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
