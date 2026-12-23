"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";

export interface ServiceItem {
  id: string;
  nameAr: string;
  code: string;
  price: string;
  durationMinutes: number;
  isActive: boolean;
}

export interface OptionItem {
  id: string;
  label: string;
}

const WEEKDAYS = ["الأحد", "الاثنين", "الثلاثاء", "الأربعاء", "الخميس", "الجمعة", "السبت"];

interface Props {
  specialties: OptionItem[];
  doctors: OptionItem[];
  branches: OptionItem[];
  services: ServiceItem[];
  schedules: { id: string; label: string }[];
  exceptions: { id: string; label: string }[];
  canManageServices: boolean;
  canManageSchedules: boolean;
}

function timeToMinutes(t: string): number {
  const [h, m] = t.split(":").map(Number);
  return h * 60 + m;
}

export default function ClinicSettingsForms(props: Props) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function postJson(path: string, body: unknown, method = "POST") {
    setBusy(true);
    setError(null);
    const res = await fetch(path, {
      method,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    const data = (await res.json().catch(() => ({}))) as { error?: string };
    setBusy(false);
    if (!res.ok) {
      setError(data.error ?? "تعذّر الحفظ");
      return false;
    }
    router.refresh();
    return true;
  }

  async function onCreateService(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    await postJson("/api/services", {
      specialtyId: String(f.get("specialtyId")),
      code: String(f.get("code")).trim(),
      nameAr: String(f.get("nameAr")).trim(),
      nameEn: String(f.get("nameEn")).trim(),
      price: Number(f.get("price")),
      durationMinutes: Number(f.get("durationMinutes")),
      preparationRequired: f.get("preparationRequired") === "on",
    });
  }

  async function onSchedule(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    await postJson("/api/schedules", {
      doctorId: String(f.get("doctorId")),
      branchId: String(f.get("branchId")),
      weekday: Number(f.get("weekday")),
      startMinute: timeToMinutes(String(f.get("start"))),
      endMinute: timeToMinutes(String(f.get("end"))),
    });
  }

  async function onException(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    await postJson("/api/schedule-exceptions", {
      doctorId: String(f.get("doctorId")),
      branchId: String(f.get("branchId")),
      date: String(f.get("date")),
      type: String(f.get("type")),
      reason: String(f.get("reason") || "").trim() || undefined,
    });
  }

  const selectClass =
    "w-full rounded-lg border border-slate-300 px-3 py-2 focus:border-teal-600";
  const labelClass = "mb-1 block font-medium text-slate-800";
  const btnClass =
    "rounded-lg bg-teal-700 px-4 py-2 font-medium text-white hover:bg-teal-800 disabled:opacity-60";

  return (
    <div className="space-y-8">
      {error && (
        <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-red-700 ring-1 ring-red-100">
          {error}
        </p>
      )}

      <section aria-label="الخدمات" className="rounded-2xl bg-white p-6 ring-1 ring-slate-200">
        <h2 className="font-bold text-slate-900">الخدمات الطبية</h2>
        <ul className="mt-3 divide-y divide-slate-100">
          {props.services.map((s) => (
            <li key={s.id} className="flex flex-wrap items-center gap-3 py-2">
              <span className="font-medium text-slate-900">{s.nameAr}</span>
              <span dir="ltr" className="text-sm text-slate-400">{s.code}</span>
              <span className="text-slate-600">{s.price} ر.س • {s.durationMinutes} دقيقة</span>
              <span className={s.isActive ? "text-teal-700" : "text-red-600"}>
                {s.isActive ? "مفعلة" : "موقوفة"}
              </span>
              {props.canManageServices && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() =>
                    void postJson(`/api/services/${s.id}`, { isActive: !s.isActive }, "PATCH")
                  }
                  className="ms-auto rounded-md bg-white px-3 py-1 text-sm font-medium text-teal-800 ring-1 ring-teal-200 hover:bg-teal-50 disabled:opacity-60"
                >
                  {s.isActive ? "إيقاف" : "تفعيل"}
                </button>
              )}
            </li>
          ))}
        </ul>

        {props.canManageServices && (
          <form onSubmit={onCreateService} className="mt-5 border-t border-slate-100 pt-5">
            <h3 className="font-bold text-slate-900">خدمة جديدة</h3>
            <div className="mt-3 grid gap-3 sm:grid-cols-2">
              <div>
                <label htmlFor="svc-specialty" className={labelClass}>التخصص</label>
                <select id="svc-specialty" name="specialtyId" required className={selectClass}>
                  {props.specialties.map((s) => (
                    <option key={s.id} value={s.id}>{s.label}</option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="svc-code" className={labelClass}>الرمز</label>
                <input id="svc-code" name="code" required dir="ltr" className={selectClass} placeholder="CONSULT" />
              </div>
              <div>
                <label htmlFor="svc-nameAr" className={labelClass}>الاسم بالعربية</label>
                <input id="svc-nameAr" name="nameAr" required className={selectClass} />
              </div>
              <div>
                <label htmlFor="svc-nameEn" className={labelClass}>English name</label>
                <input id="svc-nameEn" name="nameEn" required dir="ltr" className={selectClass} />
              </div>
              <div>
                <label htmlFor="svc-price" className={labelClass}>السعر (ر.س)</label>
                <input id="svc-price" name="price" type="number" min="1" step="0.01" required className={selectClass} />
              </div>
              <div>
                <label htmlFor="svc-duration" className={labelClass}>المدة (دقيقة)</label>
                <input id="svc-duration" name="durationMinutes" type="number" min="5" max="480" required className={selectClass} />
              </div>
            </div>
            <label className="mt-3 flex items-center gap-2 text-slate-700">
              <input type="checkbox" name="preparationRequired" className="h-4 w-4" />
              تتطلب تحضيراً مسبقاً (يُعرض في صفحة العيادة)
            </label>
            <button type="submit" disabled={busy} className={`${btnClass} mt-4`}>
              إضافة الخدمة
            </button>
          </form>
        )}
      </section>

      <section aria-label="دوام الأطباء" className="rounded-2xl bg-white p-6 ring-1 ring-slate-200">
        <h2 className="font-bold text-slate-900">دوام الأطباء</h2>
        <ul className="mt-3 space-y-1 text-slate-700">
          {props.schedules.map((s) => (
            <li key={s.id}>{s.label}</li>
          ))}
          {props.schedules.length === 0 && <li className="text-slate-500">لا دوام مضبوط بعد.</li>}
        </ul>

        {props.canManageSchedules && (
          <form onSubmit={onSchedule} className="mt-5 border-t border-slate-100 pt-5">
            <h3 className="font-bold text-slate-900">ضبط/تعديل يوم دوام</h3>
            <div className="mt-3 grid gap-3 sm:grid-cols-2">
              <div>
                <label htmlFor="sch-doctor" className={labelClass}>الطبيب</label>
                <select id="sch-doctor" name="doctorId" required className={selectClass}>
                  {props.doctors.map((d) => (
                    <option key={d.id} value={d.id}>{d.label}</option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="sch-branch" className={labelClass}>الفرع</label>
                <select id="sch-branch" name="branchId" required className={selectClass}>
                  {props.branches.map((b) => (
                    <option key={b.id} value={b.id}>{b.label}</option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="sch-weekday" className={labelClass}>اليوم</label>
                <select id="sch-weekday" name="weekday" required className={selectClass} defaultValue={1}>
                  {WEEKDAYS.map((w, i) => (
                    <option key={w} value={i}>{w}</option>
                  ))}
                </select>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label htmlFor="sch-start" className={labelClass}>من</label>
                  <input id="sch-start" name="start" type="time" required defaultValue="09:00" className={selectClass} />
                </div>
                <div>
                  <label htmlFor="sch-end" className={labelClass}>إلى</label>
                  <input id="sch-end" name="end" type="time" required defaultValue="17:00" className={selectClass} />
                </div>
              </div>
            </div>
            <button type="submit" disabled={busy} className={`${btnClass} mt-4`}>
              حفظ الدوام
            </button>
          </form>
        )}

        {props.canManageSchedules && (
          <form onSubmit={onException} className="mt-6 border-t border-slate-100 pt-5">
            <h3 className="font-bold text-slate-900">استثناء (إجازة / يوم عطلة)</h3>
            <div className="mt-3 grid gap-3 sm:grid-cols-2">
              <div>
                <label htmlFor="exc-doctor" className={labelClass}>الطبيب</label>
                <select id="exc-doctor" name="doctorId" required className={selectClass}>
                  {props.doctors.map((d) => (
                    <option key={d.id} value={d.id}>{d.label}</option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="exc-branch" className={labelClass}>الفرع</label>
                <select id="exc-branch" name="branchId" required className={selectClass}>
                  {props.branches.map((b) => (
                    <option key={b.id} value={b.id}>{b.label}</option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="exc-date" className={labelClass}>التاريخ</label>
                <input id="exc-date" name="date" type="date" required className={selectClass} />
              </div>
              <div>
                <label htmlFor="exc-type" className={labelClass}>النوع</label>
                <select id="exc-type" name="type" required className={selectClass}>
                  <option value="LEAVE">إجازة</option>
                  <option value="DAY_OFF">يوم عطلة</option>
                  <option value="EXTRA_HOURS">ساعات إضافية</option>
                </select>
              </div>
              <div className="sm:col-span-2">
                <label htmlFor="exc-reason" className={labelClass}>السبب (اختياري)</label>
                <input id="exc-reason" name="reason" className={selectClass} />
              </div>
            </div>
            <button type="submit" disabled={busy} className={`${btnClass} mt-4`}>
              إضافة الاستثناء
            </button>
          </form>
        )}

        {props.exceptions.length > 0 && (
          <ul className="mt-5 space-y-1 border-t border-slate-100 pt-4 text-slate-600">
            {props.exceptions.map((e) => (
              <li key={e.id}>{e.label}</li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
