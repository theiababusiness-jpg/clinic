"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";

export default function LoginPage() {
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

  return (
    <main className="mx-auto flex min-h-screen max-w-md flex-col justify-center px-4 py-10">
      <h1 className="text-2xl font-bold text-slate-900">تسجيل الدخول</h1>
      <p className="mt-2 text-slate-600">
        دخول طاقم العيادة والمهندس. تُحمى الجلسة في قاعدة البيانات وتُلغى
        فور تسجيل الخروج.
      </p>

      <form
        onSubmit={onSubmit}
        className="mt-6 space-y-4 rounded-2xl bg-white p-6 ring-1 ring-slate-200"
      >
        <div>
          <label htmlFor="email" className="mb-1 block font-medium text-slate-800">
            البريد الإلكتروني
          </label>
          <input
            id="email"
            type="email"
            dir="ltr"
            autoComplete="username"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-left focus:border-teal-600"
          />
        </div>
        <div>
          <label htmlFor="password" className="mb-1 block font-medium text-slate-800">
            كلمة المرور
          </label>
          <input
            id="password"
            type="password"
            dir="ltr"
            autoComplete="current-password"
            required
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-left focus:border-teal-600"
          />
        </div>

        {error && (
          <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-red-700 ring-1 ring-red-100">
            {error}
          </p>
        )}

        <button
          type="submit"
          disabled={loading}
          className="w-full rounded-lg bg-teal-700 px-4 py-2.5 font-bold text-white hover:bg-teal-800 disabled:opacity-60"
        >
          {loading ? "جارٍ الدخول…" : "دخول"}
        </button>
      </form>

      {/* Dev hint only — remove before production. */}
      <p className="mt-4 text-center text-sm text-slate-500" dir="ltr">
        Demo: owner@noor.test / reception@noor.test / doctor@noor.test
        <br />
        platform@clinic-saas.local — password: Clinic123!
      </p>
    </main>
  );
}
