"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const ITEMS = [
  { href: "/dashboard", label: "لوحة اليوم" },
  { href: "/dashboard/book", label: "حجز جديد" },
  { href: "/dashboard/patients", label: "المرضى" },
  { href: "/dashboard/walk-ins", label: "الحضور المباشر" },
  { href: "/dashboard/waitlist", label: "قائمة الانتظار" },
  { href: "/dashboard/clinic", label: "إعدادات العيادة" },
  { href: "/dashboard/tasks", label: "المهام" },
  { href: "/dashboard/lab", label: "المختبر" },
  { href: "/dashboard/reports", label: "التقارير" },
  { href: "/dashboard/inventory", label: "المخزون" },
  { href: "/dashboard/notifications", label: "الإشعارات" },
];

export default function SidebarNav({
  tenantSlug,
  brandColor,
}: {
  tenantSlug: string;
  brandColor: string;
}) {
  const pathname = usePathname();

  function isActive(href: string): boolean {
    if (href === "/dashboard") return pathname === "/dashboard";
    return pathname.startsWith(href);
  }

  return (
    <>
      <nav aria-label="التنقل الرئيسي" className="space-y-1 px-3">
        {ITEMS.map((item) => {
          const active = isActive(item.href);
          return (
            <Link
              key={item.href}
              href={item.href}
              aria-current={active ? "page" : undefined}
              className={
                active
                  ? "block rounded-xl px-4 py-2.5 font-bold text-white shadow"
                  : "block rounded-xl px-4 py-2.5 text-[var(--muted)] hover:bg-[var(--surface-soft)] hover:text-[var(--ink)]"
              }
              style={active ? { background: brandColor } : undefined}
            >
              {item.label}
            </Link>
          );
        })}
        {tenantSlug && (
          <a
            href={`/clinic/${tenantSlug}`}
            target="_blank"
            rel="noreferrer"
            className="block rounded-xl px-4 py-2.5 text-[var(--muted)] hover:bg-[var(--surface-soft)] hover:text-[var(--ink)]"
          >
            موقع العيادة ↗
          </a>
        )}
      </nav>

    </>
  );
}

export function MobileNav() {
  const pathname = usePathname();
  return (
    <nav aria-label="التنقل" className="flex gap-2 overflow-x-auto px-4 pb-3 lg:hidden">
      {ITEMS.slice(1).map((item) => {
        const active = pathname.startsWith(item.href);
        return (
          <Link
            key={item.href}
            href={item.href}
            aria-current={active ? "page" : undefined}
            className={
              active
                ? "shrink-0 rounded-full bg-teal-700 px-4 py-2 text-sm font-bold text-white dark:bg-teal-500 dark:text-slate-950"
                : "shrink-0 rounded-full bg-[var(--surface)] px-4 py-2 text-sm font-medium ring-1 ring-[var(--line)]"
            }
          >
            {item.label}
          </Link>
        );
      })}
    </nav>
  );
}
