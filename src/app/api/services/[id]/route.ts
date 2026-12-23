import { z } from "zod";
import { actorFromSession } from "@/lib/auth/actor";
import { getCurrentSession } from "@/lib/auth/session";
import { withTenant } from "@/lib/db";
import { assertCan } from "@/modules/access/permissions";

const BodySchema = z
  .object({
    isActive: z.boolean().optional(),
    price: z.number().positive().max(1000000).optional(),
    durationMinutes: z.number().int().min(5).max(480).optional(),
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
  const { id } = await params;
  let body: z.infer<typeof BodySchema>;
  try {
    body = BodySchema.parse(await request.json());
  } catch {
    return Response.json({ error: "طلب غير صحيح" }, { status: 400 });
  }
  const tenantId = session.tenantId;
  try {
    assertCan(actorFromSession(session), "service:manage", { tenantId });
  } catch {
    return Response.json({ error: "ليست لديك صلاحية إدارة الخدمات" }, { status: 403 });
  }
  try {
    const updated = await withTenant(tenantId, async (client) => {
      const res = await client.query<{ id: string }>(
        `UPDATE "services" SET
           "isActive" = COALESCE($1, "isActive"),
           "price" = COALESCE($2, "price"),
           "durationMinutes" = COALESCE($3, "durationMinutes")
         WHERE "id" = $4 RETURNING "id"`,
        [body.isActive ?? null, body.price ?? null, body.durationMinutes ?? null, id],
      );
      return res.rows[0] ?? null;
    });
    if (!updated) return Response.json({ error: "الخدمة غير موجودة" }, { status: 404 });
    return Response.json({ ok: true });
  } catch (err) {
    console.error("service patch failed", err);
    return Response.json({ error: "تعذّر تعديل الخدمة" }, { status: 500 });
  }
}
