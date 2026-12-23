import path from "node:path";
import { getCurrentSession } from "@/lib/auth/session";
import { withTenant } from "@/lib/db";
import { readDocumentAuto } from "@/lib/storage/s3";

const DOWNLOAD_ROLES = ["OWNER", "CLINIC_ADMIN", "RECEPTION", "DOCTOR"];

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const session = await getCurrentSession();
  if (!session?.tenantId) {
    return Response.json({ error: "يلزم تسجيل الدخول" }, { status: 401 });
  }
  const { id } = await params;
  const tenantId = session.tenantId;

  try {
    const doc = await withTenant(tenantId, async (client) => {
      const res = await client.query<{
        patient_id: string;
        storage_key: string;
        mime_type: string;
      }>(
        `SELECT "patientId" AS patient_id, "storageKey" AS storage_key, "mimeType" AS mime_type
         FROM "clinical_documents" WHERE "id" = $1`,
        [id],
      );
      const row = res.rows[0];
      if (!row) return null;

      const isOwnPatient =
        session.role === "PATIENT" && session.patientRecordId === row.patient_id;
      let authorized = isOwnPatient;
      if (!authorized && DOWNLOAD_ROLES.includes(session.role)) {
        if (session.role === "OWNER" || session.role === "CLINIC_ADMIN") {
          authorized = true;
        } else {
          const branches = await client.query<{ branch_id: string }>(
            `SELECT "branchId" AS branch_id FROM "patient_branches" WHERE "patientId" = $1`,
            [row.patient_id],
          );
          authorized = branches.rows.some((b) =>
            session.branchIds.includes(b.branch_id),
          );
        }
      }
      if (!authorized) {
        throw Object.assign(new Error("forbidden"), { status: 403 });
      }
      return row;
    });

    if (!doc) return Response.json({ error: "المستند غير موجود" }, { status: 404 });

    const buffer = await readDocumentAuto(doc.storage_key);
    const filename = path.basename(doc.storage_key);
    return new Response(new Uint8Array(buffer), {
      headers: {
        "Content-Type": doc.mime_type,
        "Content-Disposition": `attachment; filename="${filename}"`,
        "Cache-Control": "private, no-store",
      },
    });
  } catch (err) {
    const e = err as Error & { status?: number; code?: string };
    if (e.message === "forbidden") {
      return Response.json({ error: "ليست لديك صلاحية تنزيل هذا المستند" }, { status: 403 });
    }
    if (e.code === "ENOENT") {
      return Response.json({ error: "ملف المستند غير موجود في التخزين" }, { status: 404 });
    }
    console.error("document download failed", err);
    return Response.json({ error: "تعذّر تنزيل المستند" }, { status: 500 });
  }
}
