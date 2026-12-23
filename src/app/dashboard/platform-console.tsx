"use client";

import { useMemo, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";

export interface PlatformTenant {
  id: string;
  slug: string;
  nameAr: string;
  nameEn: string;
  brandColor: string;
  branches: { id: string; slug: string; nameAr: string; nameEn: string }[];
}

export interface PlatformSubscription {
  tenantId: string;
  slug: string;
  nameAr: string;
  status: string;
  planCode: string;
  currentPeriodEnd: string | null;
}

export interface PlatformGrant {
  id: string;
  tenantId: string;
  tenantNameAr: string;
  reason: string;
  expiresAt: string;
  revokedAt: string | null;
  active: boolean;
}

const ROLES = ["OWNER", "CLINIC_ADMIN", "RECEPTION", "DOCTOR", "LAB", "PATIENT"];

export default function PlatformConsole({
  tenants,
  subscriptions = [],
  grants = [],
}: {
  tenants: PlatformTenant[];
  subscriptions?: PlatformSubscription[];
  grants?: PlatformGrant[];
}) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [userTenantId, setUserTenantId] = useState(tenants[0]?.id ?? "");
  const [selectedBranches, setSelectedBranches] = useState<string[]>([]);

  const userTenantBranches = useMemo(
    () => tenants.find((t) => t.id === userTenantId)?.branches ?? [],
    [tenants, userTenantId],
  );

  async function postJson(path: string, body: unknown) {
    setBusy(true);
    setError(null);
    const res = await fetch(path, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    const data = (await res.json().catch(() => ({}))) as { error?: string };
    setBusy(false);
    if (!res.ok) {
      setError(data.error ?? "تعذّر تنفيذ العملية");
      return false;
    }
    router.refresh();
    return true;
  }

  async function onCreateClinic(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    await postJson("/api/platform/clinics", {
      slug: String(f.get("slug")).trim(),
      nameAr: String(f.get("nameAr")).trim(),
      nameEn: String(f.get("nameEn")).trim(),
      brandColor: String(f.get("brandColor")),
      branchSlug: String(f.get("branchSlug")).trim(),
      branchNameAr: String(f.get("branchNameAr")).trim(),
      branchNameEn: String(f.get("branchNameEn")).trim(),
      ownerName: String(f.get("ownerName")).trim(),
      ownerEmail: String(f.get("ownerEmail")).trim(),
      ownerPassword: String(f.get("ownerPassword")),
    });
  }

  async function onCreateBranch(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    await postJson("/api/platform/branches", {
      tenantId: String(f.get("tenantId")),
      slug: String(f.get("slug")).trim(),
      nameAr: String(f.get("nameAr")).trim(),
      nameEn: String(f.get("nameEn")).trim(),
    });
  }

  async function onCreateUser(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const role = String(f.get("role"));
    await postJson("/api/platform/users", {
      tenantId: userTenantId,
      email: String(f.get("email")).trim(),
      name: String(f.get("name")).trim(),
      password: String(f.get("password")),
      role,
      branchIds: role === "PATIENT" ? [] : selectedBranches,
      patientId: role === "PATIENT" ? String(f.get("patientId") || "").trim() || undefined : undefined,
    });
  }

  const inputClass =
    "w-full rounded-lg border border-slate-300 px-3 py-2 focus:border-teal-600 dark:border-slate-600 dark:bg-slate-900";
  const labelClass = "mb-1 block text-sm font-medium text-slate-700 dark:text-slate-300";
  const btnClass =
    "rounded-lg bg-teal-700 px-4 py-2 font-medium text-white hover:bg-teal-800 disabled:opacity-60 dark:bg-teal-600";

  async function updateSubscription(
    tenantId: string,
    status: string,
    planCode: string,
    periodEnd: string,
  ) {
    await postJson("/api/platform/subscriptions", {
      tenantId,
      status,
      planCode: planCode || undefined,
      currentPeriodEnd: periodEnd ? new Date(periodEnd).toISOString() : null,
    });
  }

  return (
    <div className="space-y-6">
      {error && (
        <p role="alert" className="rounded-lg bg-red-50 px-4 py-2.5 text-red-700 ring-1 ring-red-100 dark:bg-red-950 dark:text-red-200">
          {error}
        </p>
      )}

      <section className="rounded-2xl bg-white p-6 ring-1 ring-slate-200 dark:bg-slate-900 dark:ring-slate-800">
        <h2 className="font-bold text-slate-900 dark:text-slate-100">إنشاء عيادة جديدة</h2>
        <form onSubmit={onCreateClinic} className="mt-4 grid gap-3 sm:grid-cols-2">
          <div>
            <label htmlFor="c-slug" className={labelClass}>معرّف الموقع (slug)</label>
            <input id="c-slug" name="slug" required dir="ltr" className={inputClass} placeholder="noor-dental" />
          </div>
          <div>
            <label htmlFor="c-brand" className={labelClass}>لون الهوية</label>
            <input id="c-brand" name="brandColor" type="color" defaultValue="#0f766e" className="h-10 w-full cursor-pointer rounded-lg border border-slate-300 bg-transparent dark:border-slate-600" />
          </div>
          <div>
            <label htmlFor="c-nameAr" className={labelClass}>اسم العيادة (عربي)</label>
            <input id="c-nameAr" name="nameAr" required className={inputClass} />
          </div>
          <div>
            <label htmlFor="c-nameEn" className={labelClass}>English name</label>
            <input id="c-nameEn" name="nameEn" required dir="ltr" className={inputClass} />
          </div>
          <div>
            <label htmlFor="c-branchSlug" className={labelClass}>معرّف الفرع الأول</label>
            <input id="c-branchSlug" name="branchSlug" required dir="ltr" defaultValue="main" className={inputClass} />
          </div>
          <div>
            <label htmlFor="c-branchAr" className={labelClass}>اسم الفرع (عربي)</label>
            <input id="c-branchAr" name="branchNameAr" required className={inputClass} />
          </div>
          <div>
            <label htmlFor="c-branchEn" className={labelClass}>Branch name</label>
            <input id="c-branchEn" name="branchNameEn" required dir="ltr" className={inputClass} />
          </div>
          <div>
            <label htmlFor="c-ownerName" className={labelClass}>اسم المالك</label>
            <input id="c-ownerName" name="ownerName" required className={inputClass} />
          </div>
          <div>
            <label htmlFor="c-ownerEmail" className={labelClass}>بريد المالك</label>
            <input id="c-ownerEmail" name="ownerEmail" type="email" required dir="ltr" className={inputClass} />
          </div>
          <div>
            <label htmlFor="c-ownerPw" className={labelClass}>كلمة مرور المالك المؤقتة</label>
            <input id="c-ownerPw" name="ownerPassword" type="password" required minLength={8} dir="ltr" className={inputClass} />
          </div>
          <div className="sm:col-span-2">
            <button type="submit" disabled={busy} className={btnClass}>
              إنشاء العيادة والمالك والفرع الأول
            </button>
          </div>
        </form>
      </section>

      <section className="rounded-2xl bg-white p-6 ring-1 ring-slate-200 dark:bg-slate-900 dark:ring-slate-800">
        <h2 className="font-bold text-slate-900 dark:text-slate-100">إضافة فرع لعيادة قائمة</h2>
        <form onSubmit={onCreateBranch} className="mt-4 grid gap-3 sm:grid-cols-2">
          <div>
            <label htmlFor="b-tenant" className={labelClass}>العيادة</label>
            <select id="b-tenant" name="tenantId" required className={inputClass}>
              {tenants.map((t) => (
                <option key={t.id} value={t.id}>{t.nameAr} ({t.slug})</option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="b-slug" className={labelClass}>معرّف الفرع</label>
            <input id="b-slug" name="slug" required dir="ltr" className={inputClass} placeholder="north" />
          </div>
          <div>
            <label htmlFor="b-nameAr" className={labelClass}>الاسم (عربي)</label>
            <input id="b-nameAr" name="nameAr" required className={inputClass} />
          </div>
          <div>
            <label htmlFor="b-nameEn" className={labelClass}>English name</label>
            <input id="b-nameEn" name="nameEn" required dir="ltr" className={inputClass} />
          </div>
          <div className="sm:col-span-2">
            <button type="submit" disabled={busy} className={btnClass}>إضافة الفرع</button>
          </div>
        </form>
      </section>

      <section className="rounded-2xl bg-white p-6 ring-1 ring-slate-200 dark:bg-slate-900 dark:ring-slate-800">
        <h2 className="font-bold text-slate-900 dark:text-slate-100">إنشاء مستخدم في عيادة</h2>
        <form onSubmit={onCreateUser} className="mt-4 grid gap-3 sm:grid-cols-2">
          <div>
            <label htmlFor="u-tenant" className={labelClass}>العيادة</label>
            <select
              id="u-tenant"
              value={userTenantId}
              onChange={(e) => {
                setUserTenantId(e.target.value);
                setSelectedBranches([]);
              }}
              required
              className={inputClass}
            >
              {tenants.map((t) => (
                <option key={t.id} value={t.id}>{t.nameAr}</option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="u-role" className={labelClass}>الدور</label>
            <select id="u-role" name="role" required className={inputClass} defaultValue="RECEPTION">
              {ROLES.map((r) => (
                <option key={r} value={r}>{r}</option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="u-name" className={labelClass}>الاسم</label>
            <input id="u-name" name="name" required className={inputClass} />
          </div>
          <div>
            <label htmlFor="u-email" className={labelClass}>البريد الإلكتروني</label>
            <input id="u-email" name="email" type="email" required dir="ltr" className={inputClass} />
          </div>
          <div>
            <label htmlFor="u-password" className={labelClass}>كلمة المرور المؤقتة</label>
            <input id="u-password" name="password" type="password" required minLength={8} dir="ltr" className={inputClass} />
          </div>
          <div>
            <label htmlFor="u-patient" className={labelClass}>معرّف المريض (لدور PATIENT فقط)</label>
            <input id="u-patient" name="patientId" dir="ltr" className={inputClass} placeholder="pat_…" />
          </div>
          {userTenantBranches.length > 0 && (
            <fieldset className="sm:col-span-2">
              <legend className={labelClass}>فروع الوصول (اتركها فارغة للمالك = كل الفروع)</legend>
              <div className="flex flex-wrap gap-3">
                {userTenantBranches.map((b) => (
                  <label key={b.id} className="flex items-center gap-2 text-slate-700 dark:text-slate-300">
                    <input
                      type="checkbox"
                      checked={selectedBranches.includes(b.id)}
                      onChange={(e) =>
                        setSelectedBranches((prev) =>
                          e.target.checked ? [...prev, b.id] : prev.filter((x) => x !== b.id),
                        )
                      }
                      className="h-4 w-4"
                    />
                    {b.nameAr}
                  </label>
                ))}
              </div>
            </fieldset>
          )}
          <div className="sm:col-span-2">
            <button type="submit" disabled={busy} className={btnClass}>إنشاء المستخدم</button>
          </div>
        </form>
      </section>

      <section className="rounded-2xl bg-white p-6 ring-1 ring-slate-200 dark:bg-slate-900 dark:ring-slate-800">
        <h2 className="font-bold text-slate-900 dark:text-slate-100">اشتراكات العيادات</h2>
        {subscriptions.length === 0 ? (
          <p className="mt-2 text-slate-500">لا اشتراكات بعد.</p>
        ) : (
          <ul className="mt-3 divide-y divide-slate-100 dark:divide-slate-800">
            {subscriptions.map((s) => (
              <li key={s.tenantId} className="flex flex-wrap items-end gap-3 py-3">
                <span className="min-w-[160px]">
                  <span className="block font-bold text-slate-900 dark:text-slate-100">{s.nameAr}</span>
                  <span dir="ltr" className="text-sm text-slate-400">{s.slug}</span>
                </span>
                <label className="text-sm">
                  <span className="mb-1 block font-medium">الحالة</span>
                  <select
                    defaultValue={s.status}
                    onChange={(e) => void updateSubscription(s.tenantId, e.target.value, s.planCode, s.currentPeriodEnd?.slice(0, 10) ?? "")}
                    className={inputClass}
                  >
                    <option value="TRIAL">تجريبي</option>
                    <option value="ACTIVE">نشط</option>
                    <option value="PAST_DUE">متعثر الدفع</option>
                    <option value="CANCELLED">ملغي</option>
                  </select>
                </label>
                <label className="text-sm">
                  <span className="mb-1 block font-medium">الخطة</span>
                  <input
                    defaultValue={s.planCode}
                    onBlur={(e) => void updateSubscription(s.tenantId, s.status, e.target.value.trim() || s.planCode, s.currentPeriodEnd?.slice(0, 10) ?? "")}
                    dir="ltr"
                    className={inputClass}
                  />
                </label>
                <label className="text-sm">
                  <span className="mb-1 block font-medium">نهاية الفترة</span>
                  <input
                    type="date"
                    defaultValue={s.currentPeriodEnd?.slice(0, 10) ?? ""}
                    onChange={(e) => void updateSubscription(s.tenantId, s.status, s.planCode, e.target.value)}
                    className={inputClass}
                  />
                </label>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="rounded-2xl bg-white p-6 ring-1 ring-slate-200 dark:bg-slate-900 dark:ring-slate-800">
        <h2 className="font-bold text-slate-900 dark:text-slate-100">منح الوصول الطارئ (Break-glass) الممنوحة لي</h2>
        <p className="mt-1 text-sm text-slate-500">
          تظهر المنح النشطة هنا، وتمنحك قراءة بحث المرضى وخطوطهم الزمنية داخل العيادة المانحة فقط حتى الانتهاء.
        </p>
        {grants.length === 0 ? (
          <p className="mt-3 text-slate-500">لا منح بعد.</p>
        ) : (
          <ul className="mt-3 divide-y divide-slate-100 dark:divide-slate-800">
            {grants.map((g) => (
              <li key={g.id} className="flex flex-wrap items-center gap-3 py-2">
                <span className="font-medium text-slate-900 dark:text-slate-100">{g.tenantNameAr}</span>
                <span className="text-sm text-slate-500">{g.reason}</span>
                <span className={g.active ? "rounded-full bg-teal-50 px-2 py-0.5 text-sm font-medium text-teal-800 ring-1 ring-teal-100" : "rounded-full bg-slate-100 px-2 py-0.5 text-sm text-slate-600"}>
                  {g.active ? "نشط" : "منتهٍ"}
                </span>
                <span className="ms-auto text-sm text-slate-400" dir="ltr">{g.expiresAt}</span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
