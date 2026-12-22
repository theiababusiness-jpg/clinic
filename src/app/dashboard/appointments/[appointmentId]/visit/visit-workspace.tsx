"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import type { CustomFieldDef } from "@/modules/custom-fields/schema";

export interface VisitRecordItem {
  id: string;
  type: string;
  sectionKey: string;
  version: number;
  body: string;
  customFields: Record<string, unknown>;
  signed: boolean;
  createdLabel: string;
}

const TYPE_LABELS: Record<string, string> = {
  DIAGNOSIS: "تشخيص",
  PROCEDURE: "إجراء",
  NOTE: "ملاحظة",
  PRESCRIPTION: "وصفة",
  LAB_ORDER: "طلب مختبر",
  LAB_RESULT: "نتيجة مختبر",
  IMAGING: "أشعة/صور",
  TREATMENT_PLAN: "خطة علاج",
};

const SECTION_LABELS: Record<string, string> = {
  diagnosis: "التشخيص",
  procedure: "الإجراء",
  prescription: "الوصفة",
  imaging: "الأشعة",
  assessment: "التقييم",
  session_note: "ملاحظة الجلسة",
  home_exercise: "تمارين منزلية",
  note: "ملاحظة",
  lab: "المختبر",
  plan: "الخطة",
};

interface Props {
  encounterId: string;
  completed: boolean;
  canWrite: boolean;
  canSign: boolean;
  sections: readonly string[];
  fields: readonly CustomFieldDef[];
  records: VisitRecordItem[];
}

type FieldValues = Record<string, string | boolean>;

function initialValues(fields: readonly CustomFieldDef[]): FieldValues {
  const out: FieldValues = {};
  for (const f of fields) out[f.key] = f.type === "boolean" ? false : "";
  return out;
}

export default function VisitWorkspace({
  encounterId,
  completed,
  canWrite,
  canSign,
  sections,
  fields,
  records,
}: Props) {
  const router = useRouter();
  const [type, setType] = useState("DIAGNOSIS");
  const [sectionKey, setSectionKey] = useState(sections[0] ?? "note");
  const [body, setBody] = useState("");
  const [values, setValues] = useState<FieldValues>(() => initialValues(fields));
  const [sign, setSign] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [correctingId, setCorrectingId] = useState<string | null>(null);

  const fieldLabel = (key: string) =>
    fields.find((f) => f.key === key)?.labelAr ?? key;

  function startCorrection(rec: VisitRecordItem) {
    setCorrectingId(rec.id);
    setType(rec.type);
    setSectionKey(rec.sectionKey);
    setBody(rec.body);
    const next = initialValues(fields);
    for (const [k, v] of Object.entries(rec.customFields)) {
      next[k] = typeof v === "boolean" ? v : String(v ?? "");
    }
    setValues(next);
    setSign(false);
    setError(null);
  }

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    setError(null);
    setBusy(true);
    const customFields: Record<string, unknown> = {};
    for (const f of fields) {
      const raw = values[f.key];
      if (raw === "" || raw === undefined) continue;
      customFields[f.key] = f.type === "number" ? Number(raw) : raw;
    }
    try {
      const res = await fetch(`/api/encounters/${encounterId}/records`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ type, sectionKey, body, customFields, sign }),
      });
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        setError(data.error ?? "تعذّر حفظ السجل");
        return;
      }
      setBody("");
      setValues(initialValues(fields));
      setSign(false);
      setCorrectingId(null);
      router.refresh();
    } catch {
      setError("تعذّر الاتصال بالخادم");
    } finally {
      setBusy(false);
    }
  }

  async function signRecord(id: string) {
    setBusy(true);
    setError(null);
    const res = await fetch(`/api/records/${id}/sign`, { method: "POST" });
    const data = (await res.json().catch(() => ({}))) as { error?: string };
    if (!res.ok) setError(data.error ?? "تعذّر الاعتماد");
    else router.refresh();
    setBusy(false);
  }

  async function completeVisit() {
    setBusy(true);
    setError(null);
    const res = await fetch(`/api/encounters/${encounterId}/complete`, { method: "POST" });
    const data = (await res.json().catch(() => ({}))) as { error?: string };
    if (!res.ok) setError(data.error ?? "تعذّر إنهاء الزيارة");
    else router.refresh();
    setBusy(false);
  }

  const selectClass =
    "w-full rounded-lg border border-slate-300 px-3 py-2 focus:border-teal-600";
  const labelClass = "mb-1 block font-medium text-slate-800";

  return (
    <div>
      {canWrite && !completed && (
        <div className="mb-4 flex justify-end">
          <button
            type="button"
            disabled={busy}
            onClick={() => void completeVisit()}
            className="rounded-lg bg-teal-700 px-4 py-2 font-medium text-white hover:bg-teal-800 disabled:opacity-60"
          >
            إنهاء الزيارة وإكمال الموعد
          </button>
        </div>
      )}

      {records.length === 0 ? (
        <p className="rounded-2xl bg-white px-5 py-8 text-slate-500 ring-1 ring-slate-200">
          لا سجلات بعد في هذه الزيارة. أضف أول سجل سريري نموذجي من النموذج
          أدناه.
        </p>
      ) : (
        <ol className="space-y-3">
          {[...records].reverse().map((rec) => (
            <li key={rec.id} className="rounded-2xl bg-white p-5 ring-1 ring-slate-200">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-bold text-slate-900">
                  {TYPE_LABELS[rec.type] ?? rec.type}
                </span>
                <span className="text-slate-500">
                  {SECTION_LABELS[rec.sectionKey] ?? rec.sectionKey}
                </span>
                <span className="text-sm text-slate-400">إصدار v{rec.version}</span>
                {rec.signed ? (
                  <span className="rounded-full bg-teal-50 px-2 py-0.5 text-sm font-medium text-teal-800 ring-1 ring-teal-100">
                    معتمد ومقفل
                  </span>
                ) : (
                  <span className="rounded-full bg-amber-50 px-2 py-0.5 text-sm font-medium text-amber-800 ring-1 ring-amber-100">
                    مسودة
                  </span>
                )}
                <span className="ms-auto text-sm text-slate-400">{rec.createdLabel}</span>
              </div>
              <p className="mt-2 whitespace-pre-wrap leading-relaxed text-slate-700">{rec.body}</p>
              {Object.keys(rec.customFields).length > 0 && (
                <dl className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-sm text-slate-500">
                  {Object.entries(rec.customFields).map(([k, v]) => (
                    <div key={k} className="flex gap-1">
                      <dt className="font-medium">{fieldLabel(k)}:</dt>
                      <dd>{String(v)}</dd>
                    </div>
                  ))}
                </dl>
              )}
              {canWrite && (
                <div className="mt-3 flex gap-2">
                  {!rec.signed && canSign && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void signRecord(rec.id)}
                      className="rounded-md bg-teal-700 px-3 py-1 text-sm font-medium text-white hover:bg-teal-800 disabled:opacity-60"
                    >
                      اعتماد وتوقيع
                    </button>
                  )}
                  {rec.signed && (
                    <button
                      type="button"
                      onClick={() => startCorrection(rec)}
                      className="rounded-md bg-white px-3 py-1 text-sm font-medium text-teal-800 ring-1 ring-teal-200 hover:bg-teal-50"
                    >
                      تصحيح بإصدار جديد
                    </button>
                  )}
                </div>
              )}
            </li>
          ))}
        </ol>
      )}

      {canWrite && !completed && (
        <form
          onSubmit={onSubmit}
          className="mt-6 space-y-4 rounded-2xl bg-white p-6 ring-1 ring-slate-200"
        >
          <h2 className="font-bold text-slate-900">
            {correctingId ? "سجل تصحيحي (إصدار جديد)" : "إضافة سجل سريري"}
          </h2>
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="rec-type" className={labelClass}>نوع السجل</label>
              <select id="rec-type" value={type} onChange={(e) => setType(e.target.value)} className={selectClass}>
                {Object.entries(TYPE_LABELS).map(([v, l]) => (
                  <option key={v} value={v}>{l}</option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="rec-section" className={labelClass}>قسم التخصص</label>
              <select id="rec-section" value={sectionKey} onChange={(e) => setSectionKey(e.target.value)} className={selectClass}>
                {sections.map((s) => (
                  <option key={s} value={s}>{SECTION_LABELS[s] ?? s}</option>
                ))}
              </select>
            </div>
          </div>

          {fields.map((f) => (
            <div key={f.key}>
              <label htmlFor={`cf-${f.key}`} className={labelClass}>
                {f.labelAr}
                {f.required ? " *" : ""}
              </label>
              {f.type === "select" ? (
                <select
                  id={`cf-${f.key}`}
                  value={String(values[f.key] ?? "")}
                  onChange={(e) => setValues((v) => ({ ...v, [f.key]: e.target.value }))}
                  className={selectClass}
                  required={f.required}
                >
                  <option value="">اختر…</option>
                  {(f.options ?? []).map((o) => (
                    <option key={o} value={o}>{o}</option>
                  ))}
                </select>
              ) : f.type === "boolean" ? (
                <input
                  id={`cf-${f.key}`}
                  type="checkbox"
                  checked={Boolean(values[f.key])}
                  onChange={(e) => setValues((v) => ({ ...v, [f.key]: e.target.checked }))}
                  className="h-5 w-5"
                />
              ) : (
                <input
                  id={`cf-${f.key}`}
                  type={f.type === "number" ? "number" : f.type === "date" ? "date" : "text"}
                  value={String(values[f.key] ?? "")}
                  onChange={(e) => setValues((v) => ({ ...v, [f.key]: e.target.value }))}
                  className={selectClass}
                  required={f.required}
                />
              )}
            </div>
          ))}

          <div>
            <label htmlFor="rec-body" className={labelClass}>النص السريري *</label>
            <textarea
              id="rec-body"
              required
              rows={4}
              value={body}
              onChange={(e) => setBody(e.target.value)}
              className={selectClass}
              placeholder="اكتب التشخيص/الإجراء/الملاحظة…"
            />
          </div>

          {canSign && (
            <label className="flex items-center gap-2 text-slate-700">
              <input
                type="checkbox"
                checked={sign}
                onChange={(e) => setSign(e.target.checked)}
                className="h-4 w-4"
              />
              اعتماد وتوقيع هذا السجل فور حفظه (يُقفل ولا يُعدَّل)
            </label>
          )}

          {error && (
            <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-red-700 ring-1 ring-red-100">
              {error}
            </p>
          )}

          <button
            type="submit"
            disabled={busy}
            className="rounded-lg bg-teal-700 px-6 py-2.5 font-bold text-white hover:bg-teal-800 disabled:opacity-60"
          >
            {busy ? "جارٍ الحفظ…" : correctingId ? "حفظ كإصدار جديد" : "حفظ السجل"}
          </button>
          {correctingId && (
            <button
              type="button"
              onClick={() => {
                setCorrectingId(null);
                setBody("");
                setValues(initialValues(fields));
              }}
              className="ms-2 rounded-lg px-3 py-2 text-slate-500 hover:text-slate-800"
            >
              إلغاء التصحيح
            </button>
          )}
        </form>
      )}
    </div>
  );
}
