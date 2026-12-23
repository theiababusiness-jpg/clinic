import { z } from "zod";
import { actorFromSession } from "@/lib/auth/actor";
import { getCurrentSession } from "@/lib/auth/session";
import { withTenant } from "@/lib/db";
import { previewPatientsCsv, importPatients } from "@/lib/data-transfer/transfer";
import { assertCan } from "@/modules/access/permissions";

const BodySchema = z.object({
  branchId: z.string().min(1),
});

export async function POST(request: Request) {
  const session = await getCurrentSession();
  if (!session?.tenantId) {
    return Response.json({ error: "يلزم تسجيل الدخول" }, { status: 401 });
  }
  const tenantId = session.tenantId;
  try {
    assertCan(actorFromSession(session), "patient:create", { tenantId });
  } catch {
    return Response.json({ error: "ليست لديك صلاحية استيراد المرضى" }, { status: 403 });
  }

  const form = await request.formData().catch(() => null);
  const file = form?.get("file");
  const branchParse = BodySchema.safeParse({ branchId: String(form?.get("branchId") ?? "") });
  if (!(file instanceof File) || !branchParse.success) {
    return Response.json({ error: "الملف والفرع مطلوبان" }, { status: 400 });
  }
  const { branchId } = branchParse.data;

  try {
    assertCan(actorFromSession(session), "appointment:create", {
      tenantId,
      branchId,
    });
  } catch {
    return Response.json({ error: "الفرع خارج نطاق صلاحيتك" }, { status: 403 });
  }

  try {
    const text = await file.text();
    const preview = previewPatientsCsv(text);
    const result = await withTenant(tenantId, async (client) => {
      const branch = await client.query(
        `SELECT "id" FROM "branches" WHERE "id" = $1 AND "isActive"`,
        [branchId],
      );
      if (!branch.rows[0]) throw Object.assign(new Error("branch_not_found"), { status: 422 });
      return importPatients(client, {
        tenantId,
        branchId,
        actorId: session.userId,
        rows: preview.rows,
      });
    });
    return Response.json(
      { ok: true, created: result.created, skippedExisting: result.skippedExisting },
      { status: 201 },
    );
  } catch (err) {
    const e = err as Error & { status?: number };
    if (e.message.startsWith("csv_") || e.status === 422) {
      return Response.json({ error: "ملف الاستيراد أو الفرع غير صالح" }, { status: 422 });
    }
    console.error("import commit failed", err);
    return Response.json({ error: "تعذّر تنفيذ الاستيراد" }, { status: 500 });
  }
}
