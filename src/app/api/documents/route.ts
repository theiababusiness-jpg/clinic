import { randomBytes } from "node:crypto";
import { getCurrentSession } from "@/lib/auth/session";
import { withTenant } from "@/lib/db";
import { storeDocumentAuto } from "@/lib/storage/s3";

const ALLOWED_MIME = new Set([
  "application/pdf",
  "image/png",
  "image/jpeg",
  "image/webp",
]);
const MAX_BYTES = 10 * 1024 * 1024;
const UPLOAD_ROLES = ["OWNER", "CLINIC_ADMIN", "RECEPTION", "DOCTOR"];

export async function POST(request: Request) {
  const session = await getCurrentSession();
  if (!session?.tenantId) {
    return Response.json({ error: "يلزم تسجيل الدخول" }, { status: 401 });
  }
  if (!UPLOAD_ROLES.includes(session.role)) {
    return Response.json({ error: "ليست لديك صلاحية رفع المستندات" }, { status: 403 });
  }

  const form = await request.formData().catch(() => null);
  const file = form?.get("file");
  const patientId = String(form?.get("patientId") ?? "");
  const encounterId = String(form?.get("encounterId") ?? "") || null;
  const kind = String(form?.get("kind") ?? "document").slice(0, 60) || "document";

  if (!(file instanceof File) || !patientId) {
    return Response.json({ error: "الملف والمريض مطلوبان" }, { status: 400 });
  }
  if (!ALLOWED_MIME.has(file.type)) {
    return Response.json({ error: "نوع الملف غير مسموح (PDF أو صورة)" }, { status: 422 });
  }
  if (file.size > MAX_BYTES) {
    return Response.json({ error: "حجم الملف يتجاوز 10MB" }, { status: 422 });
  }

  const tenantId = session.tenantId;
  try {
    const buffer = Buffer.from(await file.arrayBuffer());
    const key = await storeDocumentAuto({
      tenantId,
      patientId,
      buffer,
      originalName: file.name,
    });

    const id = `doc_${randomBytes(9).toString("hex")}`;
    await withTenant(tenantId, async (client) => {
      const pat = await client.query<{ id: string }>(
        `SELECT "id" FROM "patients" WHERE "id" = $1`,
        [patientId],
      );
      if (!pat.rows[0]) throw Object.assign(new Error("patient_not_found"), { status: 422 });

      if (session.role !== "OWNER" && session.role !== "CLINIC_ADMIN") {
        const branches = await client.query<{ branch_id: string }>(
          `SELECT "branchId" AS branch_id FROM "patient_branches" WHERE "patientId" = $1`,
          [patientId],
        );
        const allowed =
          branches.rows.some((b) => session.branchIds.includes(b.branch_id));
        if (!allowed) throw Object.assign(new Error("forbidden:branch"), { status: 403 });
      }

      if (encounterId) {
        const enc = await client.query(
          `SELECT "id" FROM "encounters" WHERE "id" = $1 AND "patientId" = $2`,
          [encounterId, patientId],
        );
        if (!enc.rows[0]) throw Object.assign(new Error("encounter_not_found"), { status: 422 });
      }

      await client.query(
        `INSERT INTO "clinical_documents"
         ("id","tenantId","patientId","encounterId","kind","storageKey","mimeType","uploadedById")
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`,
        [id, tenantId, patientId, encounterId, kind, key, file.type, session.userId],
      );
    });
    return Response.json({ ok: true, id }, { status: 201 });
  } catch (err) {
    const e = err as Error & { status?: number };
    if (e.message.startsWith("forbidden")) {
      return Response.json({ error: "المريض خارج نطاق فرعك" }, { status: 403 });
    }
    if (e.status === 422) {
      return Response.json({ error: "بيانات المستند لا تطابق سجلات العيادة" }, { status: 422 });
    }
    console.error("document upload failed", err);
    return Response.json({ error: "تعذّر رفع المستند" }, { status: 500 });
  }
}
