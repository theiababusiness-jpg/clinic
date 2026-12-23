"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";

export interface PatientSummary {
  id: string;
  fullName: string;
  phone: string;
  isMinor: boolean;
  href: string;
}

export default function PatientsSearch({
  initialQuery,
  patients,
}: {
  initialQuery: string;
  patients: PatientSummary[];
}) {
  const router = useRouter();
  const [query, setQuery] = useState(initialQuery);

  function onSubmit(e: FormEvent) {
    e.preventDefault();
    const target = query.trim()
      ? `/dashboard/patients?q=${encodeURIComponent(query.trim())}`
      : "/dashboard/patients";
    router.push(target);
  }

  return (
    <div>
      <form onSubmit={onSubmit} className="flex flex-wrap gap-2">
        <label htmlFor="patient-q" className="sr-only">
          بحث المرضى
        </label>
        <input
          id="patient-q"
          type="search"
          dir="auto"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="ابحث بالاسم أو الجوال…"
          className="min-w-[220px] flex-1 rounded-full border border-[var(--line)] bg-[var(--surface)] px-5 py-2.5 text-[var(--ink)] placeholder:text-[var(--muted)] focus:border-teal-600"
        />
        <button
          type="submit"
          className="rounded-full bg-teal-700 px-6 py-2.5 font-bold text-white hover:bg-teal-800 dark:bg-teal-600"
        >
          بحث
        </button>
      </form>

      {patients.length === 0 ? (
        <p className="mt-4 rounded-2xl bg-[var(--surface)] px-5 py-8 text-center text-[var(--muted)] ring-1 ring-[var(--line)]">
          لا نتائج مطابقة.
        </p>
      ) : (
        <ul className="mt-4 divide-y divide-[var(--line)] rounded-2xl bg-[var(--surface)] ring-1 ring-[var(--line)]">
          {patients.map((p) => (
            <li key={p.id}>
              <Link
                href={p.href}
                className="flex flex-wrap items-center gap-3 px-5 py-3 hover:bg-[var(--surface-soft)]"
              >
                <span className="font-bold text-[var(--ink)]">{p.fullName}</span>
                {p.isMinor && (
                  <span className="rounded-full bg-amber-50 px-2 py-0.5 text-xs font-medium text-amber-700 ring-1 ring-amber-200 dark:bg-amber-950 dark:text-amber-300">
                    قاصر
                  </span>
                )}
                <span dir="ltr" className="text-[var(--muted)]">{p.phone}</span>
                <span className="ms-auto text-sm text-teal-700 hover:underline dark:text-teal-300">
                  فتح الملف
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
