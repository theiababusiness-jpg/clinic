import { randomBytes } from "node:crypto";
import type { DbClient } from "@/lib/db";
import { parseCsv } from "./csv";

export interface PatientImportRow {
  rowNumber: number;
  fullName: string;
  phone: string;
  email?: string;
  nationalId?: string;
  birthDate?: string;
  gender?: string;
}

export interface ImportPreview {
  total: number;
  valid: number;
  invalid: number;
  duplicates: number;
  errors: { rowNumber: number; message: string }[];
  rows: PatientImportRow[];
}

const PHONE_RE = /^[+0-9][0-9\s-]{7,19}$/;

export function previewPatientsCsv(text: string): ImportPreview {
  const { headers, rows } = parseCsv(text);
  const required = ["fullName", "phone"];
  const missing = required.filter((h) => !headers.includes(h));
  if (missing.length > 0) throw new Error(`csv_missing_columns:${missing.join(",")}`);

  const errors: { rowNumber: number; message: string }[] = [];
  const validRows: PatientImportRow[] = [];
  const seenPhones = new Set<string>();
  let duplicates = 0;

  rows.forEach((r, idx) => {
    const rowNumber = idx + 2; // header is row 1
    const fullName = (r.fullName ?? "").trim();
    const phone = (r.phone ?? "").trim().replace(/\s/g, "");
    if (!fullName) {
      errors.push({ rowNumber, message: "الاسم الكامل مطلوب" });
      return;
    }
    if (!PHONE_RE.test(phone)) {
      errors.push({ rowNumber, message: "رقم الجوال غير صحيح" });
      return;
    }
    if (seenPhones.has(phone)) {
      duplicates++;
      errors.push({ rowNumber, message: "مكرر داخل الملف" });
      return;
    }
    seenPhones.add(phone);
    validRows.push({
      rowNumber,
      fullName,
      phone,
      email: r.email?.trim() || undefined,
      nationalId: r.nationalId?.trim() || undefined,
      birthDate: r.birthDate?.trim() || undefined,
      gender: r.gender?.trim() || undefined,
    });
  });

  return {
    total: rows.length,
    valid: validRows.length,
    invalid: errors.length,
    duplicates,
    errors,
    rows: validRows,
  };
}

export async function importPatients(
  client: DbClient,
  input: {
    tenantId: string;
    branchId: string;
    actorId: string;
    rows: PatientImportRow[];
  },
): Promise<{ created: number; skippedExisting: number; patientIds: string[] }> {
  let created = 0;
  let skippedExisting = 0;
  const patientIds: string[] = [];

  for (const row of input.rows) {
    const existing = await client.query<{ id: string }>(
      `SELECT "id" FROM "patients" WHERE "phone" = $1`,
      [row.phone],
    );
    if (existing.rows[0]) {
      skippedExisting++;
      patientIds.push(existing.rows[0].id);
      continue;
    }
    const id = `pat_${randomBytes(9).toString("hex")}`;
    await client.query(
      `INSERT INTO "patients"
       ("id","tenantId","fullName","phone","email","nationalId","birthDate","gender","updatedAt")
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8, now())`,
      [
        id, input.tenantId, row.fullName, row.phone,
        row.email ?? null, row.nationalId ?? null,
        row.birthDate && /^\d{4}-\d{2}-\d{2}$/.test(row.birthDate) ? row.birthDate : null,
        row.gender ?? null,
      ],
    );
    await client.query(
      `INSERT INTO "patient_branches" ("patientId","branchId") VALUES ($1,$2) ON CONFLICT DO NOTHING`,
      [id, input.branchId],
    );
    created++;
    patientIds.push(id);
  }

  await client.query(
    `INSERT INTO "audit_logs" ("id","tenantId","userId","action","entityType","entityId","metadata")
     VALUES ($1,$2,$3,'patients.import','tenant',$2,$4)`,
    [
      `audit_${randomBytes(9).toString("hex")}`,
      input.tenantId,
      input.actorId,
      JSON.stringify({ created, skippedExisting, branchId: input.branchId }),
    ],
  );

  return { created, skippedExisting, patientIds };
}
