"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

export default function ProcessButton() {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  async function onClick() {
    setBusy(true);
    setMessage(null);
    const res = await fetch("/api/notifications/process", { method: "POST" });
    const data = (await res.json().catch(() => ({}))) as {
      error?: string;
      processed?: number;
    };
    if (!res.ok) setMessage(data.error ?? "تعذّر التشغيل");
    else {
      setMessage(`تمت معالجة ${data.processed ?? 0} إشعار معلق`);
      router.refresh();
    }
    setBusy(false);
  }

  return (
    <span className="flex items-center gap-3">
      {message && <span className="text-sm text-slate-600">{message}</span>}
      <button
        type="button"
        disabled={busy}
        onClick={() => void onClick()}
        className="rounded-lg bg-teal-700 px-4 py-2 font-medium text-white hover:bg-teal-800 disabled:opacity-60"
      >
        {busy ? "جارٍ التشغيل…" : "تشغيل الإشعارات المعلقة"}
      </button>
    </span>
  );
}
