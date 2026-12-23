import { z } from "zod";
import { getCurrentSession } from "@/lib/auth/session";
import { withTenant } from "@/lib/db";

const BodySchema = z
  .object({
    isActive: z.boolean().optional(),
    reorderLevel: z.number().int().min(0).optional(),
  })
  .refine((b) => Object.keys(b).length > 0, { message: "empty" });

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const session = await getCurrentSession();
  if (!session?.tenantId) {
    return Response.json({ error: "يلزم تسجيل الدخول" }, { status: 401 });
  }
  if (!["OWNER", "CLINIC_ADMIN"].includes(session.role)) {
    return Response.json({ error: "تعديل الأصناف من صلاحيات الإدارة" }, { status: 403 });
  }
  const { id } = await params;
  let body: z.infer<typeof BodySchema>;
  try {
    body = BodySchema.parse(await request.json());
  } catch {
    return Response.json({ error: "طلب غير صحيح" }, { status: 400 });
  }
  const tenantId = session.tenantId;

  const updated = await withTenant(tenantId, async (client) => {
    const res = await client.query<{ id: string }>(
      `UPDATE "inventory_items" SET
         "isActive" = COALESCE($1, "isActive"),
         "reorderLevel" = COALESCE($2, "reorderLevel"),
         "updatedAt" = now()
       WHERE "id" = $3 RETURNING "id"`,
      [body.isActive ?? null, body.reorderLevel ?? null, id],
    );
    return res.rows[0] ?? null;
  });
  if (!updated) return Response.json({ error: "الصنف غير موجود" }, { status: 404 });
  return Response.json({ ok: true });
}
