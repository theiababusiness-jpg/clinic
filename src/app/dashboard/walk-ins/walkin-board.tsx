"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import type { OptionItem } from "../clinic/settings-forms";

export interface WalkInData {
  id: string;
  patientLabel: string;
  doctorLabel: string;
  serviceLabel: string;
  status: string;
  checkedInLabel: string;
  hasAppointment: boolean;
}

const STATUS_LABELS: Record<string, string> = {
  WAITING: "بانتظار",
  CALLED: "تم الاستدعاء",
  IN_CONSULTATION: "داخل الكشف",
  DONE: "منتهٍ",
  CANCELLED: "ملغي",
};

interface Props {
  entries: WalkInData[];
  patients: OptionItem[];
  branches: OptionItem[];
  doctors: OptionItem[];
  services: OptionItem[];
  canManage: boolean;
}

function EntryCard({ entry, doctors, services, canManage }: {
  entry: WalkInData;
  doctors: OptionItem[];
  services: OptionItem[];
  canManage: boolean;
}) {
  const router = useRouter();
  const [doctorId, setDoctorId] = useState(doctors[0]?.id ?? "");
  const [serviceId, setServiceId] = useState(services[0]?.id ?? "");
  const [time, setTime] = useState("10:00");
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

  const inputClass =
    "rounded-lg border border-[var(--line)] bg-[var(--surface)] px-3 py-2 text-[var(--ink)]";

  return (
    <article className="rounded-2xl bg-[var(--surface)] p-5 ring-1 ring-[var(--line)]">
      <div className="flex flex-wrap items-center gap-3">
        <span className="font-bold text-[var(--ink)]">{entry.patientLabel}</span>
        <span className="rounded-full bg-teal-50 px-3 py-1 text-sm font-medium text-teal-800 ring-1 ring-teal-100 dark:bg-teal-950 dark:text-teal-300">
          {STATUS_LABELS[entry.status] ?? entry.status}
        </span>
        <span className="text-sm text-[var(--muted)]">حضر في {entry.checkedInLabel}</span>
        <span className="text-sm text-[var(--muted)]">{entry.doctorLabel} • {entry.serviceLabel}</span>
      </div>

      {canManage && entry.status === "WAITING" && (
        <button
          type="button"
          disabled={busy}
          onClick={() => void act(`/api/walk-ins/${entry.id}/call`)}
          className="mt-3 rounded-lg bg-teal-700 px-4 py-2 font-medium text-white hover:bg-teal-800 disabled:opacity-60 dark:bg-teal-600"
        >
          استدعاء المريض
        </button>
      )}

      {canManage && (entry.status === "WAITING" || entry.status === "CALLED") && (
        <div className="mt-4 flex flex-wrap items-end gap-2 border-t border-[var(--line)] pt-4">
          <label className="text-sm">
            <span className="mb-1 block font-medium">الطبيب</span>
            <select value={doctorId} onChange={(e) => setDoctorId(e.target.value)} className={inputClass}>
              {doctors.map((d) => (
                <option key={d.id} value={d.id}>{d.label}</option>
              ))}
            </select>
          </label>
          <label className="text-sm">
            <span className="mb-1 block font-medium">الخدمة</span>
            <select value={serviceId} onChange={(e) => setServiceId(e.target.value)} className={inputClass}>
              {services.map((s) => (
                <option key={s.id} value={s.id}>{s.label}</option>
              ))}
            </select>
          </label>
          <label className="text-sm">
            <span className="mb-1 block font-medium">وقت الكشف</span>
            <input type="time" value={time} onChange={(e) => setTime(e.target.value)} className={inputClass} />
          </label>
          <button
            type="button"
            disabled={busy || !doctorId || !serviceId}
            onClick={() => void act(`/api/walk-ins/${entry.id}/convert`, { doctorId, serviceId, startTime: time })}
            className="rounded-lg bg-teal-700 px-4 py-2 font-bold text-white hover:bg-teal-800 disabled:opacity-60 dark:bg-teal-600"
          >
            تحويل لكشف الآن
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => void act(`/api/walk-ins/${entry.id}/cancel`)}
            className="rounded-lg bg-white px-3 py-2 text-sm text-red-700 ring-1 ring-red-200 hover:bg-red-50 disabled:opacity-60 dark:bg-slate-900"
          >
            إلغاء الحضور
          </button>
        </div>
      )}

      {entry.hasAppointment && (
        <p className="mt-3 text-sm text-[var(--muted)]">
          هذا الحضور أصبح موعداً فعلياً — تابع حالته من لوحة اليوم.
        </p>
      )}
      {error && (
        <p role="alert" className="mt-2 text-sm text-red-600">
          {error}
        </p>
      )}
    </article>
  );
}

export default function WalkInBoard(props: Props) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function onCreate(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    const f = new FormData(e.currentTarget);
    const newName = String(f.get("newName") || "").trim();
    const newPhone = String(f.get("newPhone") || "").trim();
    const body = {
      branchId: String(f.get("branchId")),
      doctorId: String(f.get("doctorId") || "") || undefined,
      serviceId: String(f.get("serviceId") || "") || undefined,
      notes: String(f.get("notes") || "").trim() || undefined,
      ...(newName && newPhone.length >= 8
        ? {
            newPatient: {
              fullName: newName,
              phone: newPhone,
              consentToTreatmentComms: f.get("consent") === "on",
            },
          }
        : { patientId: String(f.get("patientId")) }),
    };
    const res = await fetch("/api/walk-ins", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    const data = (await res.json().catch(() => ({}))) as { error?: string };
    setBusy(false);
    if (!res.ok) setError(data.error ?? "تعذّر تسجيل الحضور");
    else router.refresh();
  }

  const inputClass =
    "w-full rounded-lg border border-[var(--line)] bg-[var(--surface)] px-3 py-2 text-[var(--ink)]";
  const labelClass = "mb-1 block text-sm font-medium";

  return (
    <div className="space-y-6">
      {error && (
        <p role="alert" className="rounded-lg bg-red-50 px-4 py-2.5 text-red-700 ring-1 ring-red-100 dark:bg-red-950 dark:text-red-200">
          {error}
        </p>
      )}

      {props.canManage && (
        <form onSubmit={onCreate} className="rounded-2xl bg-[var(--surface)] p-6 ring-1 ring-[var(--line)]">
          <h2 className="font-bold text-[var(--ink)]">تسجيل حضور مباشر</h2>
          <div className="mt-3 grid gap-3 sm:grid-cols-2">
            <div>
              <label htmlFor="wi-patient" className={labelClass}>مريض مسجل</label>
              <select id="wi-patient" name="patientId" className={inputClass}>
                {props.patients.map((p) => (
                  <option key={p.id} value={p.id}>{p.label}</option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="wi-branch" className={labelClass}>الفرع</label>
              <select id="wi-branch" name="branchId" required className={inputClass}>
                {props.branches.map((b) => (
                  <option key={b.id} value={b.id}>{b.label}</option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="wi-newname" className={labelClass}>أو مريض جديد — الاسم</label>
              <input id="wi-newname" name="newName" className={inputClass} placeholder="الاسم الكامل" />
            </div>
            <div>
              <label htmlFor="wi-newphone" className={labelClass}>جوال المريض الجديد</label>
              <input id="wi-newphone" name="newPhone" dir="ltr" className={inputClass} placeholder="05xxxxxxxx" />
            </div>
            <div>
              <label htmlFor="wi-doctor" className={labelClass}>الطبيب المفضل (اختياري)</label>
              <select id="wi-doctor" name="doctorId" className={inputClass} defaultValue="">
                <option value="">أي طبيب متاح</option>
                {props.doctors.map((d) => (
                  <option key={d.id} value={d.id}>{d.label}</option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="wi-service" className={labelClass}>الخدمة (اختياري)</label>
              <select id="wi-service" name="serviceId" className={inputClass} defaultValue="">
                <option value="">يُحدد عند الاستدعاء</option>
                {props.services.map((s) => (
                  <option key={s.id} value={s.id}>{s.label}</option>
                ))}
              </select>
            </div>
          </div>
          <label className="mt-3 flex items-center gap-2 text-[var(--ink)]">
            <input type="checkbox" name="consent" defaultChecked className="h-4 w-4" />
            يوافق على رسائل التواصل بشأن العلاج (للمريض الجديد)
          </label>
          <button type="submit" disabled={busy} className="mt-4 rounded-lg bg-teal-700 px-5 py-2 font-bold text-white hover:bg-teal-800 disabled:opacity-60 dark:bg-teal-600">
            تسجيل الحضور في القائمة
          </button>
        </form>
      )}

      <section aria-label="قائمة الحضور المباشر" className="space-y-3">
        <h2 className="text-xl font-bold text-[var(--ink)]">قائمة الحضور ({props.entries.length})</h2>
        {props.entries.length === 0 ? (
          <p className="rounded-2xl bg-[var(--surface)] px-5 py-8 text-[var(--muted)] ring-1 ring-[var(--line)]">
            لا حضور مباشر اليوم.
          </p>
        ) : (
          props.entries.map((entry) => (
            <EntryCard
              key={entry.id}
              entry={entry}
              doctors={props.doctors}
              services={props.services}
              canManage={props.canManage}
            />
          ))
        )}
      </section>
    </div>
  );
}
