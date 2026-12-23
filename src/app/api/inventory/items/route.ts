import { randomBytes } from "node:crypto";
import { z } from "zod";
import { getCurrentSession } from "@/lib/auth/session";
import { withTenant } from "@/lib/db";

const BodySchema = z.object({
  branchId: z.string().min(1).optional(),
  sku: z.string().min(2).max(60),
  nameAr: z.string().min(2).max(300),
  nameEn: z.string().max(300).optional(),
  unit: z.string().min(1).max(30).default("pcs"),
  reorderLevel: z.number().int().min(0).default(0),
  openingQuantity: z.number().int().min(0).max(1000000).default(0),
});

const CREATE_ROLES = ["OWNER", "CLINIC_ADMIN", "RECEPTION"];

export async function POST(request: Request) {
  const session = await getCurrentSession();
  if (!session?.tenantId) {
    return Response.json({ error: "يلزم تسجيل الدخول" }, { status: 401 });
  }
  if (!CREATE_ROLES.includes(session.role)) {
    return Response.json({ error: "ليست لديك صلاحية إضافة أصناف للمخزون" }, { status: 403 });
  }
  let body: z.infer<typeof BodySchema>;
  try {
    body = BodySchema.parse(await request.json());
  } catch {
    return Response.json({ error: "بيانات الصنف غير صحيحة" }, { status: 400 });
  }
  const tenantId = session.tenantId;

  try {
    const id = `inv_${randomBytes(9).toString("hex")}`;
    await withTenant(tenantId, async (client) => {
      await client.query(
        `INSERT INTO "inventory_items"
         ("id","tenantId","branchId","sku","nameAr","nameEn","unit","quantityOnHand","reorderLevel","updatedAt")
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9, now())`,
        [
          id, tenantId, body.branchId ?? null, body.sku, body.nameAr,
          body.nameEn ?? null, body.unit, body.openingQuantity, body.reorderLevel,
        ],
      );
      if (body.openingQuantity > 0) {
        await client.query(
          `INSERT INTO "stock_movements" ("id","tenantId","itemId","branchId","kind","quantityDelta","reason","recordedById")
           VALUES ($1,$2,$3,$4,'IN',$5,'رصيد افتتاحي',$6)`,
          [
            `mov_${randomBytes(9).toString("hex")}`, tenantId, id,
            body.branchId ?? null, body.openingQuantity, session.userId,
          ],
        );
      }
    });
    return Response.json({ ok: true, id }, { status: 201 });
  } catch (err) {
    const e = err as Error & { code?: string };
    if (e.code === "23505") {
      return Response.json({ error: "رمز الصنف (SKU) مستخدم مسبقاً" }, { status: 409 });
    }
    console.error("inventory item create failed", err);
    return Response.json({ error: "تعذّر إنشاء الصنف" }, { status: 500 });
  }
}
