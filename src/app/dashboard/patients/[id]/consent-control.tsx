"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

const TYPE_LABELS: Record<string, string> = {
  TREATMENT_COMMS: "رسائل المواعيد والعلاج",
  MARKETING: "الرسائل التسويقية",
  DATA_SHARING: "مشاركة البيانات",
};

interface Props {
  patientId: string;
  canManage: boolean;
  consents: { type: string; status: string }[];
}

export default function ConsentControl({ patientId, canManage, consents }: Props) {
  const router = useRouter();
  const [busyType, setBusyType] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function setStatus(type: string, status: "GRANTED" | "WITHDRAWN") {
    setBusyType(type);
    setError(null);
    const res = await fetch(`/api/patients/${patientId}/consents`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ type, status }),
    });
    const data = (await res.json().catch(() => ({}))) as { error?: string };
    if (!res.ok) setError(data.error ?? "تعذّر حفظ الموافقة");
    else router.refresh();
    setBusyType(null);
  }

  return (
    <div>
      <ul className="divide-y divide-slate-100">
        {consents.map((c) => {
          const granted = c.status === "GRANTED";
          return (
            <li key={c.type} className="flex flex-wrap items-center gap-3 py-3">
              <span className="font-medium text-slate-800">
                {TYPE_LABELS[c.type] ?? c.type}
              </span>
              <span
                className={
                  granted
                    ? "rounded-full bg-teal-50 px-2 py-0.5 text-sm font-medium text-teal-800 ring-1 ring-teal-100"
                    : "rounded-full bg-red-50 px-2 py-0.5 text-sm font-medium text-red-700 ring-1 ring-red-100"
                }
              >
                {granted ? "موافق" : "مسحوبة"}
              </span>
              {canManage && (
                <button
                  type="button"
                  disabled={busyType === c.type}
                  onClick={() => void setStatus(c.type, granted ? "WITHDRAWN" : "GRANTED")}
                  className="ms-auto rounded-md bg-white px-3 py-1 text-sm font-medium text-teal-800 ring-1 ring-teal-200 hover:bg-teal-50 disabled:opacity-60"
                >
                  {busyType === c.type
                    ? "جارٍ الحفظ…"
                    : granted
                      ? "سحب الموافقة"
                      : "منح الموافقة"}
                </button>
              )}
            </li>
          );
        })}
      </ul>
      {error && (
        <p role="alert" className="mt-2 text-sm text-red-600">
          {error}
        </p>
      )}
      <p className="mt-2 text-sm text-slate-400">
        كل تغيير يُحفظ كسجل جديد بتاريخه — لا يُعدَّل التاريخ السابق.
      </p>
    </div>
  );
}
