import { TodaySkeleton } from "./today-list";

export default function DashboardLoading() {
  return (
    <main className="mx-auto max-w-6xl px-4 py-6 sm:px-6" aria-busy="true" aria-label="جاري تحميل لوحة اليوم">
      <div className="flex items-start justify-between gap-4">
        <div className="space-y-2">
          <div className="skeleton h-7 w-36" />
          <div className="skeleton h-4 w-64 max-w-[70vw]" />
        </div>
        <div className="skeleton h-10 w-28" />
      </div>

      <section className="mt-6 grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-5" aria-label="ملخص اليوم">
        {[0, 1, 2, 3, 4].map((i) => (
          <div key={i} className="rounded-lg border border-[var(--line)] bg-[var(--surface)] p-4">
            <div className="skeleton h-3 w-20" />
            <div className="skeleton mt-2 h-7 w-10" />
          </div>
        ))}
      </section>

      <TodaySkeleton />
    </main>
  );
}
