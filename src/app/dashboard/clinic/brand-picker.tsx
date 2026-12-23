"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import {
  BRAND_PRESETS,
  brandMeetsAa,
  isValidHexColor,
} from "@/lib/theme/presets";

interface Props {
  initialColor: string;
  canManage: boolean;
}

export default function BrandPicker({ initialColor, canManage }: Props) {
  const router = useRouter();
  const [color, setColor] = useState(initialColor);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  // Live preview: update --brand on the document as the admin picks.
  useEffect(() => {
    if (isValidHexColor(color)) {
      document.documentElement.style.setProperty("--brand", color);
    }
  }, [color]);

  async function save(nextColor?: string) {
    const target = nextColor ?? color;
    if (!isValidHexColor(target)) {
      setError("يجب أن يكون اللون بصيغة #RRGGBB");
      return;
    }
    if (!brandMeetsAa(target)) {
      setError("هذا اللون أفتح من اللازم مع النص الأبيض — جرّب درجة أعمق");
      return;
    }
    setBusy(true);
    setError(null);
    const res = await fetch("/api/clinic/branding", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ brandColor: target }),
    });
    const data = (await res.json().catch(() => ({}))) as { error?: string };
    setBusy(false);
    if (!res.ok) setError(data.error ?? "تعذّر حفظ اللون");
    else router.refresh();
  }

  const selectedId =
    BRAND_PRESETS.find((p) => p.color.toLowerCase() === color.toLowerCase())?.id;

  return (
    <section aria-label="هوية العيادة" className="rounded-lg border border-[var(--line)] bg-[var(--surface)] p-5">
      <h2 className="text-base font-semibold">هوية العيادة — الألوان</h2>
      <p className="mt-1 text-sm text-[var(--muted)]">
        اختر لوناً من القوالب أو خصّص لونك — يُطبَّق فوراً على كل الشاشات والموقع العام، ويُحفظ للعيادة.
        يُشترط تباين AA مع النص الأبيض.
      </p>

      <div className="mt-4 flex flex-wrap gap-2" role="group" aria-label="قوالب الألوان">
        {BRAND_PRESETS.map((preset) => {
          const active = selectedId === preset.id;
          return (
            <button
              key={preset.id}
              type="button"
              disabled={!canManage || busy}
              aria-pressed={active}
              onClick={() => {
                setColor(preset.color);
                void save(preset.color);
              }}
              className="flex items-center gap-2 rounded-md border px-3 py-2 text-sm font-medium transition hover:opacity-90 disabled:opacity-60"
              style={{
                borderColor: active ? preset.color : "var(--line)",
                background: active ? preset.color : "var(--surface)",
                color: active ? "#fff" : "var(--ink)",
              }}
            >
              <span
                aria-hidden="true"
                className="h-4 w-4 rounded-full ring-1 ring-black/10"
                style={{ background: preset.color }}
              />
              {preset.nameAr}
            </button>
          );
        })}
      </div>

      <div className="mt-4 flex flex-wrap items-end gap-3">
        <label className="text-sm">
          <span className="mb-1 block font-medium">لون مخصص</span>
          <input
            type="color"
            value={isValidHexColor(color) ? color : "#0f766e"}
            disabled={!canManage}
            onChange={(e) => setColor(e.target.value)}
            className="h-10 w-20 cursor-pointer rounded-md border border-[var(--line)] bg-transparent"
            aria-label="اختيار لون مخصص"
          />
        </label>
        <label className="text-sm">
          <span className="mb-1 block font-medium">الكود</span>
          <input
            value={color}
            disabled={!canManage}
            dir="ltr"
            onChange={(e) => setColor(e.target.value.trim())}
            className="rounded-md border border-[var(--line)] bg-[var(--surface)] px-3 py-2 text-left"
            placeholder="#0f766e"
          />
        </label>
        <button
          type="button"
          disabled={!canManage || busy || !isValidHexColor(color)}
          onClick={() => void save()}
          className="btn-primary rounded-md px-4 py-2 text-sm font-semibold disabled:opacity-60"
        >
          {busy ? "جارٍ الحفظ…" : "تطبيق اللون المخصص"}
        </button>
        <span aria-live="polite" className="text-sm text-[var(--muted)]">
          {isValidHexColor(color)
            ? brandMeetsAa(color)
              ? "تباين AA: مقبول"
              : "تباين AA: غير كافٍ مع الأبيض"
            : "أدخل لوناً بصيغة #RRGGBB"}
        </span>
      </div>

      {error && (
        <p role="alert" className="mt-3 rounded-md bg-rose-50 px-3 py-2 text-sm text-rose-800 ring-1 ring-rose-200 dark:bg-rose-950 dark:text-rose-200">
          {error}
        </p>
      )}

      {!canManage && (
        <p className="mt-3 text-sm text-[var(--muted)]">
          تغيير الهوية من صلاحيات مالك العيادة ومديرها.
        </p>
      )}
    </section>
  );
}
