"use client";

export default function DashboardError({
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <main className="mx-auto max-w-6xl px-4 py-10 sm:px-6">
      <section
        role="alert"
        className="rounded-lg border border-[var(--line)] bg-[var(--surface)] px-5 py-8"
      >
        <p className="text-base font-semibold text-[var(--ink)]">تعذّر تحميل لوحة اليوم</p>
        <p className="mt-1 text-sm leading-relaxed text-[var(--muted)]">
          لم نتمكن من جلب مواعيد العيادة حالياً. حاول مرة أخرى.
        </p>
        <button
          type="button"
          onClick={reset}
          className="btn-primary mt-4 rounded-md px-4 py-2 text-sm font-semibold"
        >
          إعادة المحاولة
        </button>
      </section>
    </main>
  );
}
