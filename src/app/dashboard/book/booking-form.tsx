"use client";

import { useMemo, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";

export interface OptionItem {
  id: string;
  label: string;
}

interface Props {
  patients: OptionItem[];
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

export default function BookingForm({
  patients,
  services,
  doctors,
  branches,
  defaultDate,
}: Props) {
  const router = useRouter();
  const times = useMemo(() => timeOptions(), []);
  const [patientId, setPatientId] = useState(patients[0]?.id ?? "");
  const [newName, setNewName] = useState("");
  const [newPhone, setNewPhone] = useState("");
  const [consent, setConsent] = useState(true);
  const [branchId, setBranchId] = useState(branches[0]?.id ?? "");
  const [doctorId, setDoctorId] = useState(doctors[0]?.id ?? "");
  const [serviceId, setServiceId] = useState(services[0]?.id ?? "");
  const [date, setDate] = useState(defaultDate);
  const [startTime, setStartTime] = useState("09:00");
  const [chiefComplaint, setChiefComplaint] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    setError(null);
    setLoading(true);
    const useNewPatient = newName.trim().length >= 2 && newPhone.trim().length >= 8;
    const body = {
      branchId,
      doctorId,
      serviceId,
      date,
      startTime,
      chiefComplaint: chiefComplaint.trim() || undefined,
      ...(useNewPatient
        ? {
            newPatient: {
              fullName: newName.trim(),
              phone: newPhone.trim(),
              consentToTreatmentComms: consent,
            },
          }
        : { patientId }),
    };
    try {
      const res = await fetch("/api/appointments", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        setError(data.error ?? "تعذّر إنشاء الحجز");
        return;
      }
      router.push("/dashboard");
      router.refresh();
    } catch {
      setError("تعذّر الاتصال بالخادم");
    } finally {
      setLoading(false);
    }
  }

  const selectClass =
    "w-full rounded-lg border border-slate-300 px-3 py-2 focus:border-teal-600";
  const labelClass = "mb-1 block font-medium text-slate-800";

  return (
    <form
      onSubmit={onSubmit}
      className="mt-6 space-y-5 rounded-2xl bg-white p-6 ring-1 ring-slate-200"
    >
      <fieldset>
        <legend className="font-bold text-slate-900">المريض</legend>
        <div className="mt-3 grid gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor="patient" className={labelClass}>
              مريض مسجل
            </label>
            <select
              id="patient"
              value={patientId}
              onChange={(e) => setPatientId(e.target.value)}
              className={selectClass}
              disabled={newName.trim().length >= 2}
            >
              {patients.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.label}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="newName" className={labelClass}>
              أو مريض جديد — الاسم
            </label>
            <input
              id="newName"
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              className={selectClass}
              placeholder="الاسم الكامل"
            />
          </div>
          <div>
            <label htmlFor="newPhone" className={labelClass}>
              جوال المريض الجديد
            </label>
            <input
              id="newPhone"
              dir="ltr"
              value={newPhone}
              onChange={(e) => setNewPhone(e.target.value)}
              className={selectClass}
              placeholder="05xxxxxxxx"
            />
          </div>
          <label className="flex items-start gap-2 self-end pb-2 text-slate-700">
            <input
              type="checkbox"
              checked={consent}
              onChange={(e) => setConsent(e.target.checked)}
              className="mt-1 h-4 w-4"
            />
            يوافق على رسائل التواصل بشأن العلاج (قابل للسحب لاحقاً)
          </label>
        </div>
      </fieldset>

      <fieldset>
        <legend className="font-bold text-slate-900">الموعد</legend>
        <div className="mt-3 grid gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor="branch" className={labelClass}>الفرع</label>
            <select id="branch" value={branchId} onChange={(e) => setBranchId(e.target.value)} className={selectClass}>
              {branches.map((b) => (
                <option key={b.id} value={b.id}>{b.label}</option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="doctor" className={labelClass}>الطبيب</label>
            <select id="doctor" value={doctorId} onChange={(e) => setDoctorId(e.target.value)} className={selectClass}>
              {doctors.map((d) => (
                <option key={d.id} value={d.id}>{d.label}</option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="service" className={labelClass}>الخدمة</label>
            <select id="service" value={serviceId} onChange={(e) => setServiceId(e.target.value)} className={selectClass}>
              {services.map((s) => (
                <option key={s.id} value={s.id}>{s.label}</option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="complaint" className={labelClass}>الشكوى الرئيسية (اختياري)</label>
            <input
              id="complaint"
              value={chiefComplaint}
              onChange={(e) => setChiefComplaint(e.target.value)}
              className={selectClass}
              placeholder="تظهر في ملف الزيارة لا في الإشعارات"
            />
          </div>
          <div>
            <label htmlFor="date" className={labelClass}>التاريخ</label>
            <input id="date" type="date" required value={date} onChange={(e) => setDate(e.target.value)} className={selectClass} />
          </div>
          <div>
            <label htmlFor="time" className={labelClass}>وقت البدء</label>
            <select id="time" value={startTime} onChange={(e) => setStartTime(e.target.value)} className={selectClass}>
              {times.map((t) => (
                <option key={t} value={t}>{t}</option>
              ))}
            </select>
          </div>
        </div>
      </fieldset>

      {error && (
        <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-red-700 ring-1 ring-red-100">
          {error}
        </p>
      )}

      <button
        type="submit"
        disabled={loading || !branchId || !doctorId || !serviceId}
        className="rounded-lg bg-teal-700 px-6 py-2.5 font-bold text-white hover:bg-teal-800 disabled:opacity-60"
      >
        {loading ? "جارٍ الحجز…" : "إنشاء الحجز"}
      </button>
    </form>
  );
}
