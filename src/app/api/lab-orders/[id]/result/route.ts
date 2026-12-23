import { randomBytes } from "node:crypto";
import { z } from "zod";
import { getCurrentSession } from "@/lib/auth/session";
import { withTenant } from "@/lib/db";

const BodySchema = z.object({
  resultBody: z.string().min(1).max(10000),
  documentId: z.string().min(1).optional(),
});

const RESULT_ROLES = ["LAB", "OWNER", "CLINIC_ADMIN"];

export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const session = await getCurrentSession();
  if (!session?.tenantId) {
    return Response.json({ error: "يلزم تسجيل الدخول" }, { status: 401 });
  }
  if (!RESULT_ROLES.includes(session.role)) {
    return Response.json({ error: "إدخال نتائج المختبر من صلاحيات المختبر والإدارة" }, { status: 403 });
  }
  const { id } = await params;
  let body: z.infer<typeof BodySchema>;
  try {
    body = BodySchema.parse(await request.json());
  } catch {
    return Response.json({ error: "نص النتيجة مطلوب" }, { status: 400 });
  }
  const tenantId = session.tenantId;

  try {
    const recordId = await withTenant(tenantId, async (client) => {
      const res = await client.query<{
        status: string; encounter_id: string; branch_id: string; patient_id: string;
      }>(
        `SELECT lo."status", lo."encounterId" AS encounter_id,
                a."branchId" AS branch_id, lo."patientId" AS patient_id
         FROM "lab_orders" lo
         JOIN "encounters" e ON e."id" = lo."encounterId"
         JOIN "appointments" a ON a."id" = e."appointmentId"
         WHERE lo."id" = $1 FOR UPDATE OF lo`,
        [id],
      );
      const order = res.rows[0];
      if (!order) throw Object.assign(new Error("not_found"), { status: 404 });
      if (order.status !== "ORDERED" && order.status !== "REJECTED") {
        throw Object.assign(new Error("invalid_status"), { status: 422 });
      }
      if (
        session.role === "LAB" &&
        session.branchIds.length > 0 &&
        !session.branchIds.includes(order.branch_id)
      ) {
        throw Object.assign(new Error("forbidden:branch"), { status: 403 });
      }
      if (body.documentId) {
        const doc = await client.query(
          `SELECT "id" FROM "clinical_documents" WHERE "id" = $1 AND "patientId" = $2`,
          [body.documentId, order.patient_id],
        );
        if (!doc.rows[0]) throw Object.assign(new Error("document_not_found"), { status: 422 });
      }

      const versionRes = await client.query<{ next_version: number }>(
        `SELECT COALESCE(MAX("version"), 0) + 1 AS next_version
         FROM "clinical_records" WHERE "encounterId" = $1`,
        [order.encounter_id],
      );
      const recordId = `rec_${randomBytes(9).toString("hex")}`;
      await client.query(
        `INSERT INTO "clinical_records"
         ("id","tenantId","encounterId","type","sectionKey","version","body","authorId")
         VALUES ($1,$2,$3,'LAB_RESULT','lab',$4,$5,$6)`,
        [
          recordId, tenantId, order.encounter_id,
          versionRes.rows[0].next_version, body.resultBody, session.userId,
        ],
      );
      await client.query(
        `UPDATE "lab_orders" SET
           "status"='RESULT_ENTERED', "resultBody"=$2, "resultDocumentId"=$3,
           "resultRecordId"=$4, "resultEnteredById"=$5, "resultEnteredAt"=now(),
           "approvedById"=NULL, "approvedAt"=NULL, "rejectionReason"=NULL, "updatedAt"=now()
         WHERE "id"=$1`,
        [id, body.resultBody, body.documentId ?? null, recordId, session.userId],
      );
      return recordId;
    });
    return Response.json({ ok: true, recordId });
  } catch (err) {
    const e = err as Error & { status?: number };
    if (e.status === 404) return Response.json({ error: "طلب المختبر غير موجود" }, { status: 404 });
    if (e.message.startsWith("forbidden")) {
      return Response.json({ error: "خارج نطاق فرعك" }, { status: 403 });
    }
    if (e.status === 422) {
      return Response.json(
        { error: e.message === "document_not_found" ? "المستند المرفق غير موجود لهذا المريض" : "حالة الطلب لا تسمح بإدخال نتيجة" },
        { status: 422 },
      );
    }
    console.error("lab result failed", err);
    return Response.json({ error: "تعذّر حفظ النتيجة" }, { status: 500 });
  }
}
