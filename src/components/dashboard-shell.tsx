import type { CSSProperties, ReactNode } from "react";
import { getCurrentSession } from "@/lib/auth/session";
import { withTenant } from "@/lib/db";
import LocaleToggle from "./locale-toggle";
import SidebarNav, { MobileNav } from "./sidebar-nav";
import ThemeToggle from "./theme-toggle";
import LogoutButton from "@/app/dashboard/logout-button";

const ROLE_LABELS: Record<string, string> = {
  OWNER: "مالك العيادة",
  CLINIC_ADMIN: "مدير العيادة",
  RECEPTION: "الاستقبال",
  DOCTOR: "طبيب",
  LAB: "مختبر",
  PATIENT: "مريض",
  PLATFORM_ENGINEER: "مهندس المنصة",
};

/**
 * Shared staff workspace shell: sidebar on desktop, top bar + chips on
 * mobile, per-clinic brand color, light/dark via the root `dark` class.
 */
export default async function DashboardShell({ children }: { children: ReactNode }) {
  const session = await getCurrentSession();
  if (!session?.tenantId) {
    return <>{children}</>;
  }
  const tenantId = session.tenantId;

  const tenant = await withTenant(tenantId, async (client) => {
    const res = await client.query<{ slug: string; brand_color: string; name_ar: string }>(
      `SELECT "slug", "brand_color", "name_ar" FROM "tenants" WHERE "id" = $1`,
      [tenantId],
    );
    return res.rows[0] ?? null;
  });

  const brand = tenant?.brand_color ?? "#0f766e";
  const clinicName = tenant?.name_ar ?? session.tenantNameAr ?? "لوحة العيادة";
  const rootStyle = { "--brand": brand } as CSSProperties;

  return (
    <div style={rootStyle} className="min-h-screen bg-[var(--surface-soft)] text-[var(--ink)]">
      <div className="flex">
        <aside className="sticky top-0 hidden h-screen w-64 shrink-0 flex-col border-e border-[var(--line)] bg-[var(--surface)] lg:flex">
          <div className="flex items-center gap-3 border-b border-[var(--line)] px-4 py-4">
            <span
              aria-hidden="true"
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md text-base font-semibold text-white"
              style={{ background: "var(--brand)" }}
            >
              {clinicName.replace(/^عيادة\s*/, "").charAt(0)}
            </span>
            <div className="min-w-0">
              <p className="truncate text-sm font-semibold">{clinicName}</p>
              <p className="truncate text-xs text-[var(--muted)]">مساحة عمل العيادة</p>
            </div>
          </div>

          <SidebarNav tenantSlug={tenant?.slug ?? ""} brandColor={brand} />

          <div className="mt-auto border-t border-[var(--line)] p-4">
            <p className="text-sm font-medium">{session.name}</p>
            <p className="truncate text-xs text-[var(--muted)]">
              {ROLE_LABELS[session.role] ?? session.role} • <span dir="ltr">{session.email}</span>
            </p>
            <div className="mt-3 flex items-center gap-2">
              <ThemeToggle />
              <LocaleToggle />
              <LogoutButton />
            </div>
          </div>
        </aside>

        <div className="min-w-0 flex-1">
          <header className="sticky top-0 z-10 flex items-center justify-between gap-3 border-b border-[var(--line)] bg-[var(--surface)] px-4 py-3 lg:hidden">
            <p className="truncate text-sm font-semibold">{clinicName}</p>
            <div className="flex shrink-0 items-center gap-2">
              <ThemeToggle />
              <LocaleToggle />
              <LogoutButton />
            </div>
          </header>
          <div className="pt-3 lg:hidden">
            <MobileNav />
          </div>
          {children}
        </div>
      </div>
    </div>
  );
}
