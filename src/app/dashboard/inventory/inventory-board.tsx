"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import type { OptionItem } from "../clinic/settings-forms";

export interface InventoryItemData {
  id: string;
  nameAr: string;
  sku: string;
  unit: string;
  quantityOnHand: number;
  reorderLevel: number;
  isActive: boolean;
  low: boolean;
}

export interface MovementData {
  label: string;
  kind: string;
  delta: number;
  reason: string | null;
}

interface Props {
  items: InventoryItemData[];
  movements: MovementData[];
  branches: OptionItem[];
  canManage: boolean;
}

export default function InventoryBoard({ items, movements, branches, canManage }: Props) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function postJson(path: string, body: unknown, method = "POST") {
    setBusy(true);
    setError(null);
    const res = await fetch(path, {
      method,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    const data = (await res.json().catch(() => ({}))) as { error?: string };
    setBusy(false);
    if (!res.ok) setError(data.error ?? "تعذّر تنفيذ العملية");
    else router.refresh();
    return res.ok;
  }

  async function onCreateItem(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const ok = await postJson("/api/inventory/items", {
      branchId: String(f.get("branchId") || "") || undefined,
      sku: String(f.get("sku")).trim(),
      nameAr: String(f.get("nameAr")).trim(),
      nameEn: String(f.get("nameEn") || "").trim() || undefined,
      unit: String(f.get("unit") || "pcs"),
      reorderLevel: Number(f.get("reorderLevel") || 0),
      openingQuantity: Number(f.get("openingQuantity") || 0),
    });
    if (ok) e.currentTarget.reset();
  }

  async function onMovement(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    await postJson("/api/inventory/movements", {
      itemId: String(f.get("itemId")),
      branchId: String(f.get("branchId") || "") || undefined,
      kind: String(f.get("kind")),
      quantity: Number(f.get("quantity")),
      reason: String(f.get("reason") || "").trim() || undefined,
      reference: String(f.get("reference") || "").trim() || undefined,
    });
  }

  const inputClass =
    "w-full rounded-lg border border-[var(--line)] bg-[var(--surface)] px-3 py-2 text-[var(--ink)]";
  const labelClass = "mb-1 block text-sm font-medium";

  return (
    <div className="space-y-8">
      {error && (
        <p role="alert" className="rounded-lg bg-red-50 px-4 py-2.5 text-red-700 ring-1 ring-red-100 dark:bg-red-950 dark:text-red-200">
          {error}
        </p>
      )}

      <section aria-label="أصناف المخزون" className="rounded-2xl bg-[var(--surface)] ring-1 ring-[var(--line)]">
        {items.length === 0 ? (
          <p className="px-5 py-8 text-[var(--muted)]">لا أصناف بعد.</p>
        ) : (
          <ul className="divide-y divide-[var(--line)]">
            {items.map((item) => (
              <li key={item.id} className="flex flex-wrap items-center gap-3 px-5 py-3">
                <span className="font-medium text-[var(--ink)]">{item.nameAr}</span>
                <span dir="ltr" className="text-sm text-[var(--muted)]">{item.sku}</span>
                <span className="text-[var(--muted)]">
                  الرصيد: <strong className="text-[var(--ink)]">{item.quantityOnHand}</strong> {item.unit}
                </span>
                {item.low && (
                  <span className="rounded-full bg-amber-50 px-3 py-1 text-sm font-medium text-amber-700 ring-1 ring-amber-200 dark:bg-amber-950 dark:text-amber-300">
                    منخفض — حد إعادة الطلب {item.reorderLevel}
                  </span>
                )}
                {!item.isActive && (
                  <span className="rounded-full bg-red-50 px-3 py-1 text-sm font-medium text-red-700 ring-1 ring-red-100 dark:bg-red-950 dark:text-red-300">
                    موقوف
                  </span>
                )}
                {canManage && (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() =>
                      void postJson(`/api/inventory/items/${item.id}`, { isActive: !item.isActive }, "PATCH")
                    }
                    className="ms-auto rounded-md bg-white px-3 py-1 text-sm font-medium text-teal-800 ring-1 ring-teal-200 hover:bg-teal-50 disabled:opacity-60 dark:bg-slate-900"
                  >
                    {item.isActive ? "إيقاف الصنف" : "تفعيل الصنف"}
                  </button>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>

      {canManage && (
        <>
          <form onSubmit={onCreateItem} className="rounded-2xl bg-[var(--surface)] p-6 ring-1 ring-[var(--line)]">
            <h2 className="font-bold text-[var(--ink)]">صنف جديد</h2>
            <div className="mt-3 grid gap-3 sm:grid-cols-2">
              <div>
                <label htmlFor="inv-name" className={labelClass}>الاسم *</label>
                <input id="inv-name" name="nameAr" required className={inputClass} />
              </div>
              <div>
                <label htmlFor="inv-sku" className={labelClass}>رمز الصنف SKU *</label>
                <input id="inv-sku" name="sku" required dir="ltr" className={inputClass} />
              </div>
              <div>
                <label htmlFor="inv-branch" className={labelClass}>الفرع (اختياري)</label>
                <select id="inv-branch" name="branchId" className={inputClass} defaultValue="">
                  <option value="">عام للعيادة</option>
                  {branches.map((b) => (
                    <option key={b.id} value={b.id}>{b.label}</option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="inv-unit" className={labelClass}>الوحدة</label>
                <input id="inv-unit" name="unit" defaultValue="pcs" dir="ltr" className={inputClass} />
              </div>
              <div>
                <label htmlFor="inv-opening" className={labelClass}>رصيد افتتاحي</label>
                <input id="inv-opening" name="openingQuantity" type="number" min={0} defaultValue={0} className={inputClass} />
              </div>
              <div>
                <label htmlFor="inv-reorder" className={labelClass}>حد إعادة الطلب</label>
                <input id="inv-reorder" name="reorderLevel" type="number" min={0} defaultValue={0} className={inputClass} />
              </div>
            </div>
            <button type="submit" disabled={busy} className="mt-4 rounded-lg bg-teal-700 px-5 py-2 font-bold text-white hover:bg-teal-800 disabled:opacity-60 dark:bg-teal-600">
              إضافة الصنف
            </button>
          </form>

          <form onSubmit={onMovement} className="rounded-2xl bg-[var(--surface)] p-6 ring-1 ring-[var(--line)]">
            <h2 className="font-bold text-[var(--ink)]">حركة مخزون</h2>
            <div className="mt-3 grid gap-3 sm:grid-cols-2">
              <div>
                <label htmlFor="mov-item" className={labelClass}>الصنف</label>
                <select id="mov-item" name="itemId" required className={inputClass}>
                  {items.filter((i) => i.isActive).map((i) => (
                    <option key={i.id} value={i.id}>{i.nameAr} ({i.sku})</option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="mov-kind" className={labelClass}>النوع</label>
                <select id="mov-kind" name="kind" className={inputClass} defaultValue="IN">
                  <option value="IN">إدخال (+)</option>
                  <option value="OUT">صرف (−)</option>
                  <option value="ADJUSTMENT">تسوية جرد (± برقم موقع)</option>
                </select>
              </div>
              <div>
                <label htmlFor="mov-qty" className={labelClass}>الكمية</label>
                <input id="mov-qty" name="quantity" type="number" step={1} required className={inputClass} />
              </div>
              <div>
                <label htmlFor="mov-ref" className={labelClass}>مرجع (اختياري)</label>
                <input id="mov-ref" name="reference" dir="ltr" className={inputClass} />
              </div>
              <div className="sm:col-span-2">
                <label htmlFor="mov-reason" className={labelClass}>السبب</label>
                <input id="mov-reason" name="reason" className={inputClass} placeholder="مثال: استهلاك عيادة — فاتورة شراء رقم…" />
              </div>
            </div>
            <button type="submit" disabled={busy} className="mt-4 rounded-lg bg-teal-700 px-5 py-2 font-bold text-white hover:bg-teal-800 disabled:opacity-60 dark:bg-teal-600">
              تسجيل الحركة
            </button>
          </form>
        </>
      )}

      <section aria-label="أحدث الحركات" className="rounded-2xl bg-[var(--surface)] ring-1 ring-[var(--line)]">
        <h2 className="border-b border-[var(--line)] px-5 py-4 font-bold text-[var(--ink)]">أحدث الحركات</h2>
        {movements.length === 0 ? (
          <p className="px-5 py-6 text-[var(--muted)]">لا حركات بعد.</p>
        ) : (
          <ul className="divide-y divide-[var(--line)]">
            {movements.map((m, i) => (
              <li key={i} className="flex flex-wrap items-center gap-3 px-5 py-3 text-sm">
                <span className="font-medium text-[var(--ink)]">{m.label}</span>
                <span className={m.delta >= 0 ? "font-bold text-teal-700" : "font-bold text-red-600"} dir="ltr">
                  {m.delta >= 0 ? `+${m.delta}` : m.delta}
                </span>
                <span className="text-[var(--muted)]">{m.kind}</span>
                {m.reason && <span className="text-[var(--muted)]">{m.reason}</span>}
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
