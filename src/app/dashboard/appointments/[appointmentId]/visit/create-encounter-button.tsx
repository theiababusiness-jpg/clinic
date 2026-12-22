"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

export default function CreateEncounterButton({ appointmentId }: { appointmentId: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function onClick() {
    setBusy(true);
    setError(null);
    const res = await fetch("/api/encounters", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ appointmentId }),
    });
    const data = (await res.json().catch(() => ({}))) as { error?: string };
    if (!res.ok) setError(data.error ?? "تعذّر فتح الزيارة");
    else router.refresh();
    setBusy(false);
  }

  return (
    <div>
      <button
        type="button"
        disabled={busy}
        onClick={() => void onClick()}
        className="rounded-lg bg-teal-700 px-6 py-2.5 font-bold text-white hover:bg-teal-800 disabled:opacity-60"
      >
        {busy ? "جارٍ الفتح…" : "فتح الزيارة وبدء السجل السريري"}
      </button>
      {error && (
        <p role="alert" className="mt-2 text-red-600">
          {error}
        </p>
      )}
    </div>
  );
}
