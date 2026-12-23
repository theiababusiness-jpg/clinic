"use client";

import { useMemo, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import type { OptionItem } from "@/app/dashboard/clinic/settings-forms";

interface Props {
  patientId: string;
  services: OptionItem[];
  doctors: OptionItem[];
  branches: OptionItem[];
  defaultDate: string;
}

function timeOptions(): string[] {
  const out: string[] = [];
  for (let m = 8 * 60; m <= 20 * 60; m += 15) {
    out.push(`${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`);
  }
  return out;
}

export default function PortalBookingForm(props: Props) {
  const router = useRouter();
  const times = useMemo(() => timeOptions(), []);
  const [branchId, setBranchId] = useState(props.branches[0]?.id ?? "");
  const [doctorId, setDoctorId] = useState(props.doctors[0]?.id ?? "");
  const [serviceId, setServiceId] = useState(props.services[0]?.id ?? "");
  const [date, setDate] = useState(props.defaultDate);
  const [startTime, setStartTime] = useState("10:00");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    setDone(false);
    const res = await fetch("/api/appointments", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        patientId: props.patientId,
        branchId,
        doctorId,
        serviceId,
        date,
        startTime,
      }),
    });
    const data = (await res.json().catch(() => ({}))) as { error?: string };
    setBusy(false);
    if (!res.ok) setError(data.error ?? "تعذّر الحجز");
    else {
      setDone(true);
      router.refresh();
    }
  }

  const inputClass =
    "w-full rounded-lg border border-[var(--line)] bg-[var(--surface)] px-3 py-2 text-[var(--ink)]";
  const labelClass = "mb-1 block text-sm font-medium";

  return (
    <form onSubmit={onSubmit} className="glass rounded-2xl p-6">
      <div className="grid gap-3 sm:grid-cols-2">
        <div>
          <label htmlFor="pb-branch" className={labelClass}>الفرع</label>
          <select id="pb-branch" value={branchId} onChange={(e) => setBranchId(e.target.value)} required className={inputClass}>
            {props.branches.map((b) => (
              <option key={b.id} value={b.id}>{b.label}</option>
            ))}
          </select>
        </div>
        <div>
          <label htmlFor="pb-service" className={labelClass}>الخدمة</label>
          <select id="pb-service" value={serviceId} onChange={(e) => setServiceId(e.target.value)} required className={inputClass}>
            {props.services.map((s) => (
              <option key={s.id} value={s.id}>{s.label}</option>
            ))}
          </select>
        </div>
        <div>
          <label htmlFor="pb-doctor" className={labelClass}>الطبيب</label>
          <select id="pb-doctor" value={doctorId} onChange={(e) => setDoctorId(e.target.value)} required className={inputClass}>
            {props.doctors.map((d) => (
              <option key={d.id} value={d.id}>{d.label}</option>
            ))}
          </select>
        </div>
        <div className="grid grid-cols-2 gap-2">
          <div>
            <label htmlFor="pb-date" className={labelClass}>التاريخ</label>
            <input id="pb-date" type="date" required value={date} onChange={(e) => setDate(e.target.value)} className={inputClass} />
          </div>
          <div>
            <label htmlFor="pb-time" className={labelClass}>الوقت</label>
            <select id="pb-time" value={startTime} onChange={(e) => setStartTime(e.target.value)} className={inputClass}>
              {times.map((t) => (
                <option key={t} value={t}>{t}</option>
              ))}
            </select>
          </div>
        </div>
      </div>
      {error && (
        <p role="alert" className="mt-3 rounded-lg bg-red-50 px-3 py-2 text-red-700 ring-1 ring-red-100 dark:bg-red-950 dark:text-red-200">
          {error}
        </p>
      )}
      {done && (
        <p className="mt-3 rounded-lg bg-teal-50 px-3 py-2 text-teal-800 ring-1 ring-teal-100 dark:bg-teal-950 dark:text-teal-200">
          تم استلام حجزك وهو الآن ضمن مواعيدك القادمة.
        </p>
      )}
      <button
        type="submit"
        disabled={busy || !branchId || !doctorId || !serviceId}
        className="mt-4 rounded-full px-6 py-2.5 font-bold text-white shadow transition hover:opacity-95 disabled:opacity-60"
        style={{ background: "var(--brand)" }}
      >
        {busy ? "جارٍ الحجز…" : "احجز الموعد"}
      </button>
    </form>
  );
}
