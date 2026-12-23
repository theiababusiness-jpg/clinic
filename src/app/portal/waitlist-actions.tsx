"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

export default function WaitlistActions({ entryId }: { entryId: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function act(path: string) {
    setBusy(true);
    setError(null);
    const res = await fetch(path, { method: "POST" });
    const data = (await res.json().catch(() => ({}))) as { error?: string };
    setBusy(false);
    if (!res.ok) setError(data.error ?? "تعذّر تنفيذ العملية");
    else router.refresh();
  }

  return (
    <span className="ms-auto flex flex-wrap items-center gap-2">
      <button
        type="button"
        disabled={busy}
        onClick={() => void act(`/api/waitlist/${entryId}/accept`)}
        className="rounded-lg px-4 py-2 font-bold text-white disabled:opacity-60"
        style={{ background: "var(--brand)" }}
      >
        قبول الموعد
      </button>
      <button
        type="button"
        disabled={busy}
        onClick={() => void act(`/api/waitlist/${entryId}/decline`)}
        className="rounded-lg bg-white px-4 py-2 font-medium text-red-700 ring-1 ring-red-200 hover:bg-red-50 disabled:opacity-60 dark:bg-slate-900"
      >
        رفض العرض
      </button>
      {error && <span role="alert" className="w-full text-sm text-red-600">{error}</span>}
    </span>
  );
}
