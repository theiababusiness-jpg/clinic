"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import LocaleToggle from "@/components/locale-toggle";
import ThemeToggle from "@/components/theme-toggle";
import { t, type Locale } from "@/lib/i18n/dictionaries";

export default function LoginForm({ locale }: { locale: Locale }) {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, password }),
      });
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        setError(data.error ?? "بيانات الدخول غير صحيحة");
        return;
      }
      router.push("/dashboard");
      router.refresh();
    } catch {
      setError("تعذّر الاتصال بالخادم، حاول لاحقاً");
    } finally {
      setLoading(false);
    }
  }

  const inputClass =
    "w-full rounded-xl border border-[var(--line)] bg-[var(--surface)] px-4 py-3 text-[var(--ink)] placeholder:text-[var(--muted)] focus:border-teal-600";

  return (
    <main className="relative flex min-h-screen items-center justify-center overflow-hidden bg-gradient-to-b from-teal-50 via-white to-slate-50 px-4 py-10 text-slate-900 dark:from-slate-950 dark:via-slate-900 dark:to-slate-950 dark:text-slate-100">
      <div aria-hidden="true" className="pointer-events-none absolute inset-0">
        <div className="absolute -top-32 start-[-6rem] h-96 w-96 rounded-full bg-teal-600 opacity-20 blur-3xl" />
        <div className="absolute bottom-[-8rem] end-[-6rem] h-80 w-80 rounded-full bg-teal-400 opacity-15 blur-3xl" />
      </div>

      <div className="absolute end-4 top-4 flex gap-2 sm:end-6 sm:top-6">
        <ThemeToggle />
        <LocaleToggle />
      </div>

      <div className="reveal relative w-full max-w-md">
        <div className="text-center">
          <span
            aria-hidden="true"
            className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-teal-700 text-2xl font-bold text-white shadow-xl"
          >
            ع
          </span>
          <h1 className="mt-5 text-3xl font-bold">{t(locale, "login.title")}</h1>
          <p className="mt-2 text-[var(--muted)]">{t(locale, "login.subtitle")}</p>
        </div>

        <form
          onSubmit={onSubmit}
          className="glass lift-card mt-7 space-y-4 rounded-[1.75rem] p-7"
        >
          <div>
            <label htmlFor="email" className="mb-1.5 block font-medium">
              {t(locale, "login.email")}
            </label>
            <input
              id="email"
              type="email"
              dir="ltr"
              autoComplete="username"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className={`${inputClass} text-left`}
              placeholder="you@clinic.test"
            />
          </div>
          <div>
            <label htmlFor="password" className="mb-1.5 block font-medium">
              {t(locale, "login.password")}
            </label>
            <input
              id="password"
              type="password"
              dir="ltr"
              autoComplete="current-password"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className={`${inputClass} text-left`}
              placeholder="••••••••"
            />
          </div>

          {error && (
            <p role="alert" className="rounded-xl bg-red-50 px-4 py-2.5 text-red-700 ring-1 ring-red-100 dark:bg-red-950 dark:text-red-200 dark:ring-red-900">
              {error}
            </p>
          )}

          <button
            type="submit"
            disabled={loading}
            className="w-full rounded-xl bg-teal-700 py-3 text-lg font-bold text-white shadow-lg transition hover:-translate-y-0.5 hover:bg-teal-800 disabled:translate-y-0 disabled:opacity-60 dark:bg-teal-600 dark:hover:bg-teal-500"
          >
            {loading ? t(locale, "login.loading") : t(locale, "login.submit")}
          </button>
        </form>

        {/* Dev hint only — remove before production. */}
        <p className="mt-4 text-center text-sm text-[var(--muted)]" dir="ltr">
          Demo: owner@noor.test / reception@noor.test / doctor@noor.test
          <br />
          platform@clinic-saas.local — password: Clinic123!
        </p>
      </div>
    </main>
  );
}
