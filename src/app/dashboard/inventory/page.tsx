import Link from "next/link";
import { redirect } from "next/navigation";
import DashboardShell from "@/components/dashboard-shell";
import { getCurrentSession } from "@/lib/auth/session";
import { withTenant } from "@/lib/db";
import InventoryBoard, { type InventoryItemData, type MovementData } from "./inventory-board";

export const instant = false;

export default async function InventoryPage() {
  const session = await getCurrentSession();
  if (!session) redirect("/login");
  if (!session.tenantId) redirect("/dashboard");
  if (session.role === "PATIENT") redirect("/portal");
  const tenantId = session.tenantId;

  const canManage = ["OWNER", "CLINIC_ADMIN", "RECEPTION"].includes(session.role);

  const data = await withTenant(tenantId, async (client) => {
    const itemsRes = await client.query<{
      id: string; name_ar: string; sku: string; unit: string;
      quantity_on_hand: number; reorder_level: number; is_active: boolean;
    }>(
      `SELECT "id", "nameAr" AS name_ar, "sku", "unit",
              "quantityOnHand" AS quantity_on_hand,
              "reorderLevel" AS reorder_level, "isActive" AS is_active
       FROM "inventory_items" ORDER BY "nameAr" ASC LIMIT 200`,
    );
    const movesRes = await client.query<{
      label: string; kind: string; delta: number; reason: string | null;
    }>(
      `SELECT i."nameAr" || ' (' || i."sku" || ')' AS label,
              m."kind", m."quantityDelta" AS delta, m."reason"
       FROM "stock_movements" m
       JOIN "inventory_items" i ON i."id" = m."itemId"
       ORDER BY m."createdAt" DESC LIMIT 30`,
    );
    const branches = await client.query<{ id: string; label: string }>(
      `SELECT "id", "name_ar" AS label FROM "branches" ORDER BY "name_ar" ASC`,
    );
    return { itemsRes, movesRes, branches: branches.rows };
  });

  const items: InventoryItemData[] = data.itemsRes.rows.map((i) => ({
    id: i.id,
    nameAr: i.name_ar,
    sku: i.sku,
    unit: i.unit,
    quantityOnHand: i.quantity_on_hand,
    reorderLevel: i.reorder_level,
    isActive: i.is_active,
    low: i.is_active && i.quantity_on_hand <= i.reorder_level,
  }));
  const movements: MovementData[] = data.movesRes.rows.map((m) => ({
    label: m.label,
    kind: m.kind,
    delta: m.delta,
    reason: m.reason,
  }));

  return (
    <DashboardShell>
      <main className="mx-auto max-w-4xl px-4 py-8">
        <p className="text-sm text-slate-500 dark:text-slate-400">
          <Link href="/dashboard" className="hover:underline">لوحة اليوم</Link>
        </p>
        <h1 className="mt-2 text-2xl font-bold text-slate-900 dark:text-slate-100">المخزون</h1>
        <p className="mt-2 text-slate-600 dark:text-slate-400">
          أرصدة وحركات مدققة لا تُعدَّل ولا تُحذف — أي تصحيح بحركة تسوية جديدة.
        </p>
        <div className="mt-6">
          <InventoryBoard items={items} movements={movements} branches={data.branches} canManage={canManage} />
        </div>
      </main>
    </DashboardShell>
  );
}
