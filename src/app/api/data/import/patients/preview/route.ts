import { actorFromSession } from "@/lib/auth/actor";
import { getCurrentSession } from "@/lib/auth/session";
import { withTenant } from "@/lib/db";
import { previewPatientsCsv } from "@/lib/data-transfer/transfer";
import { assertCan } from "@/modules/access/permissions";

export async function POST(request: Request) {
  const session = await getCurrentSession();
  if (!session?.tenantId) {
    return Response.json({ error: "يلزم تسجيل الدخول" }, { status: 401 });
  }
  const form = await request.formData().catch(() => null);
  const file = form?.get("file");
  if (!(file instanceof File)) {
    return Response.json({ error: "ملف CSV مطلوب" }, { status: 400 });
  }
  if (file.size > 5 * 1024 * 1024) {
    return Response.json({ error: "الملف يتجاوز 5MB" }, { status: 422 });
  }
  const tenantId = session.tenantId;
  try {
    assertCan(actorFromSession(session), "patient:create", { tenantId });
  } catch {
    return Response.json({ error: "ليست لديك صلاحية استيراد المرضى" }, { status: 403 });
  }

  try {
    const text = await file.text();
    const preview = previewPatientsCsv(text);

    // Dedupe against existing clinic phones.
    const phones = preview.rows.map((r) => r.phone);
    let existingPhones = new Set<string>();
    if (phones.length > 0) {
      const res = await withTenant(tenantId, async (client) =>
        client.query<{ phone: string }>(
          `SELECT "phone" FROM "patients" WHERE "phone" = ANY($1::text[])`,
          [phones],
        ),
      );
      existingPhones = new Set(res.rows.map((r) => r.phone));
    }
    const freshRows = preview.rows.filter((r) => !existingPhones.has(r.phone));
    const already = preview.rows.length - freshRows.length;

    return Response.json({
      total: preview.total,
      valid: freshRows.length,
      alreadyExisting: already,
      invalid: preview.invalid,
      errors: preview.errors,
      rows: freshRows,
    });
  } catch (err) {
    const e = err as Error;
    if (e.message.startsWith("csv_")) {
      return Response.json({ error: "ملف CSV غير صالح: عناوين الأعمدة يجب أن تحتوي fullName و phone" }, { status: 422 });
    }
    console.error("import preview failed", err);
    return Response.json({ error: "تعذّرت معاينة الملف" }, { status: 500 });
  }
}
