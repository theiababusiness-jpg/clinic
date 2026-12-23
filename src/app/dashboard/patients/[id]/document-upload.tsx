"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";

export default function DocumentUpload({ patientId }: { patientId: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    const fd = new FormData(e.currentTarget);
    fd.set("patientId", patientId);
    const res = await fetch("/api/documents", { method: "POST", body: fd });
    const data = (await res.json().catch(() => ({}))) as { error?: string };
    setBusy(false);
    if (!res.ok) setError(data.error ?? "تعذّر رفع المستند");
    else {
      e.currentTarget.reset();
      router.refresh();
    }
  }

  return (
    <form onSubmit={onSubmit} className="mt-4 border-t border-[var(--line)] pt-4">
      <div className="flex flex-wrap items-end gap-3">
        <div>
          <label htmlFor="doc-file" className="mb-1 block font-medium">
            ملف جديد (PDF أو صورة، حتى 10MB)
          </label>
          <input
            id="doc-file"
            name="file"
            type="file"
            required
            accept="application/pdf,image/png,image/jpeg,image/webp"
            className="block text-sm"
          />
        </div>
        <div>
          <label htmlFor="doc-kind" className="mb-1 block font-medium">
            نوع المستند
          </label>
          <input
            id="doc-kind"
            name="kind"
            defaultValue="document"
            className="rounded-lg border border-[var(--line)] bg-[var(--surface)] px-3 py-2"
          />
        </div>
        <button
          type="submit"
          disabled={busy}
          className="rounded-lg bg-teal-700 px-4 py-2 font-medium text-white hover:bg-teal-800 disabled:opacity-60 dark:bg-teal-600"
        >
          {busy ? "جارٍ الرفع…" : "رفع"}
        </button>
      </div>
      {error && (
        <p role="alert" className="mt-2 text-sm text-red-600">
          {error}
        </p>
      )}
    </form>
  );
}
