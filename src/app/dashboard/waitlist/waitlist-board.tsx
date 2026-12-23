"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import type { OptionItem } from "../clinic/settings-forms";

export interface WaitlistEntryData {
  id: string;
  patientLabel: string;
  doctorLabel: string;
  serviceLabel: string;
  preferredLabel: string;
  status: string;
  proposedLabel: string | null;
  expiresLabel: string | null;
  doctorId: string | null;
  serviceId: string | null;
  branchId: string;
}

export interface NoShowData {
  id: string;
  patientLabel: string;
  serviceLabel: string;
  dateLabel: string;
  reasonLabel: string;
  taskStatusLabel: string | null;
}

const STATUS_LABELS: Record<string, string> = {
  WAITING: "بانتظار عرض",
  OFFERED: "معروض عليه موعد",
  BOOKED: "تم الحجز",
  DECLINED: "رفض العرض",
  EXPIRED: "انتهى العرض",
  CANCELLED: "ملغي",
};

interface Props {
  entries: WaitlistEntryData[];
  noShows: NoShowData[];
  patients: OptionItem[];
  branches: OptionItem[];
  doctors: OptionItem[];
  services: OptionItem[];
  canManage: boolean;
  defaultDate: string;
}

function EntryCard({
  entry,
  doctors,
  services,
  canManage,
  defaultDate,
}: {
  entry: WaitlistEntryData;
  doctors: OptionItem[];
  services: OptionItem[];
  canManage: boolean;
  defaultDate: string;
}) {
  const router = useRouter();
  const [doctorId, setDoctorId] = useState(entry.doctorId ?? doctors[0]?.id ?? "");
  const [serviceId, setServiceId] = useState(entry.serviceId ?? services[0]?.id ?? "");
  const [date, setDate] = useState(defaultDate);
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
        <span className="text-sm text-[var(--muted)]">{entry.preferredLabel}</span>
      </div>
      {entry.proposedLabel && (
        <p className="mt-2 text-sm text-[var(--ink)]">
          الموعد المعروض: <strong>{entry.proposedLabel}</strong>
          {entry.expiresLabel && <span className="text-[var(--muted)]"> — ينتهي العرض: {entry.expiresLabel}</span>}
        </p>
      )}

      {canManage && entry.status === "WAITING" && (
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
            <span className="mb-1 block font-medium">التاريخ</span>
            <input type="date" value={date} onChange={(e) => setDate(e.target.value)} className={inputClass} />
          </label>
          <label className="text-sm">
            <span className="mb-1 block font-medium">الوقت</span>
            <input type="time" value={time} onChange={(e) => setTime(e.target.value)} className={inputClass} />
          </label>
          <button
            type="button"
            disabled={busy || !doctorId || !serviceId}
            onClick={() => void act(`/api/waitlist/${entry.id}/offer`, { doctorId, serviceId, date, startTime: time })}
            className="rounded-lg bg-teal-700 px-4 py-2 font-medium text-white hover:bg-teal-800 disabled:opacity-60 dark:bg-teal-600"
          >
            عرض هذا الموعد
          </button>
        </div>
      )}

      {canManage && entry.status === "OFFERED" && (
        <div className="mt-4 flex flex-wrap gap-2 border-t border-[var(--line)] pt-4">
          <button
            type="button"
            disabled={busy}
            onClick={() => void act(`/api/waitlist/${entry.id}/accept`)}
            className="rounded-lg bg-teal-700 px-4 py-2 font-bold text-white hover:bg-teal-800 disabled:opacity-60 dark:bg-teal-600"
          >
            تأكيد قبول المريض وحجز الموعد
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => void act(`/api/waitlist/${entry.id}/decline`)}
            className="rounded-lg bg-white px-4 py-2 font-medium text-red-700 ring-1 ring-red-200 hover:bg-red-50 disabled:opacity-60 dark:bg-slate-900"
          >
            رفض العرض وعرض التالي
          </button>
        </div>
      )}

      {canManage && (entry.status === "WAITING" || entry.status === "OFFERED") && (
        <button
          type="button"
          disabled={busy}
          onClick={() => void act(`/api/waitlist/${entry.id}/cancel`)}
          className="mt-2 text-sm text-[var(--muted)] hover:text-red-600"
        >
          إلغاء الطلب من القائمة
        </button>
      )}
      {error && (
        <p role="alert" className="mt-2 text-sm text-red-600">
          {error}
        </p>
      )}
    </article>
  );
}

export default function WaitlistBoard(props: Props) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function onCreate(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    const f = new FormData(e.currentTarget);
    const body: Record<string, unknown> = {
      patientId: String(f.get("patientId")),
      branchId: String(f.get("branchId")),
      doctorId: String(f.get("doctorId") || "") || undefined,
      serviceId: String(f.get("serviceId") || "") || undefined,
      preferredDate: String(f.get("preferredDate") || "") || undefined,
      windowStart: String(f.get("windowStart") || "") || undefined,
      windowEnd: String(f.get("windowEnd") || "") || undefined,
      notes: String(f.get("notes") || "") || undefined,
    };
    const res = await fetch("/api/waitlist", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    const data = (await res.json().catch(() => ({}))) as { error?: string };
    setBusy(false);
    if (!res.ok) setError(data.error ?? "تعذّر إضافة المريض");
    else router.refresh();
  }

  async function followUp(id: string) {
    setBusy(true);
    setError(null);
    const res = await fetch(`/api/appointments/${id}/follow-up`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({}),
    });
    const data = (await res.json().catch(() => ({}))) as { error?: string };
    setBusy(false);
    if (!res.ok) setError(data.error ?? "تعذّر إنشاء المتابعة");
    else router.refresh();
  }

  const inputClass =
    "w-full rounded-lg border border-[var(--line)] bg-[var(--surface)] px-3 py-2 text-[var(--ink)]";
  const labelClass = "mb-1 block text-sm font-medium";

  return (
    <div className="space-y-8">
      {error && (
        <p role="alert" className="rounded-lg bg-red-50 px-4 py-2.5 text-red-700 ring-1 ring-red-100 dark:bg-red-950 dark:text-red-200">
          {error}
        </p>
      )}

      {props.canManage && (
        <form onSubmit={onCreate} className="rounded-2xl bg-[var(--surface)] p-6 ring-1 ring-[var(--line)]">
          <h2 className="font-bold text-[var(--ink)]">إضافة مريض لقائمة الانتظار</h2>
          <div className="mt-3 grid gap-3 sm:grid-cols-2">
            <div>
              <label htmlFor="wl-patient" className={labelClass}>المريض</label>
              <select id="wl-patient" name="patientId" required className={inputClass}>
                {props.patients.map((p) => (
                  <option key={p.id} value={p.id}>{p.label}</option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="wl-branch" className={labelClass}>الفرع</label>
              <select id="wl-branch" name="branchId" required className={inputClass}>
                {props.branches.map((b) => (
                  <option key={b.id} value={b.id}>{b.label}</option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="wl-doctor" className={labelClass}>الطبيب المفضل (اختياري)</label>
              <select id="wl-doctor" name="doctorId" className={inputClass} defaultValue="">
                <option value="">أي طبيب</option>
                {props.doctors.map((d) => (
                  <option key={d.id} value={d.id}>{d.label}</option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="wl-service" className={labelClass}>الخدمة المفضلة (اختياري)</label>
              <select id="wl-service" name="serviceId" className={inputClass} defaultValue="">
                <option value="">أي خدمة</option>
                {props.services.map((s) => (
                  <option key={s.id} value={s.id}>{s.label}</option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="wl-date" className={labelClass}>التاريخ المفضل</label>
              <input id="wl-date" name="preferredDate" type="date" className={inputClass} />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label htmlFor="wl-from" className={labelClass}>من ساعة</label>
                <input id="wl-from" name="windowStart" type="time" className={inputClass} />
              </div>
              <div>
                <label htmlFor="wl-to" className={labelClass}>إلى ساعة</label>
                <input id="wl-to" name="windowEnd" type="time" className={inputClass} />
              </div>
            </div>
          </div>
          <button type="submit" disabled={busy} className="mt-4 rounded-lg bg-teal-700 px-5 py-2 font-bold text-white hover:bg-teal-800 disabled:opacity-60 dark:bg-teal-600">
            إضافة للقائمة
          </button>
        </form>
      )}

      <section aria-label="طلبات قائمة الانتظار" className="space-y-3">
        <h2 className="text-xl font-bold text-[var(--ink)]">طلبات الانتظار</h2>
        {props.entries.length === 0 ? (
          <p className="rounded-2xl bg-[var(--surface)] px-5 py-8 text-[var(--muted)] ring-1 ring-[var(--line)]">
            لا طلبات انتظار حالياً.
          </p>
        ) : (
          props.entries.map((entry) => (
            <EntryCard
              key={entry.id}
              entry={entry}
              doctors={props.doctors}
              services={props.services}
              canManage={props.canManage}
              defaultDate={props.defaultDate}
            />
          ))
        )}
      </section>

      <section aria-label="متابعات الغياب" className="rounded-2xl bg-[var(--surface)] ring-1 ring-[var(--line)]">
        <h2 className="border-b border-[var(--line)] px-5 py-4 font-bold text-[var(--ink)]">
          حالات لم يحضر — إعادة التواصل
        </h2>
        {props.noShows.length === 0 ? (
          <p className="px-5 py-8 text-[var(--muted)]">لا حالات غياب مسجلة.</p>
        ) : (
          <ul className="divide-y divide-[var(--line)]">
            {props.noShows.map((n) => (
              <li key={n.id} className="flex flex-wrap items-center gap-3 px-5 py-3">
                <span className="font-medium text-[var(--ink)]">{n.patientLabel}</span>
                <span className="text-[var(--muted)]">{n.serviceLabel}</span>
                <span className="text-sm text-[var(--muted)]">{n.dateLabel}</span>
                <span className="text-sm text-[var(--muted)]">السبب: {n.reasonLabel}</span>
                {n.taskStatusLabel ? (
                  <span className="ms-auto rounded-full bg-teal-50 px-3 py-1 text-sm font-medium text-teal-800 ring-1 ring-teal-100 dark:bg-teal-950 dark:text-teal-300">
                    متابعة: {n.taskStatusLabel}
                  </span>
                ) : props.canManage ? (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void followUp(n.id)}
                    className="ms-auto rounded-lg bg-teal-700 px-3 py-1.5 text-sm font-medium text-white hover:bg-teal-800 disabled:opacity-60 dark:bg-teal-600"
                  >
                    إنشاء مهمة متابعة
                  </button>
                ) : null}
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
