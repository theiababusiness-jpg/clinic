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

const ROLES = ["OWNER", "CLINIC_ADMIN", "RECEPTION", "DOCTOR", "LAB", "PATIENT"];

export default function PlatformConsole({ tenants }: { tenants: PlatformTenant[] }) {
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
    </div>
  );
}
