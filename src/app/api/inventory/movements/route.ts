import { randomBytes } from "node:crypto";
import { z } from "zod";
import { actorFromSession } from "@/lib/auth/actor";
import { getCurrentSession } from "@/lib/auth/session";
import { withTenant } from "@/lib/db";
import { assertCan } from "@/modules/access/permissions";

const BodySchema = z.object({
  itemId: z.string().min(1),
  branchId: z.string().min(1).optional(),
  kind: z.enum(["IN", "OUT", "ADJUSTMENT"]),
  // Positive magnitude for IN/OUT; signed delta for ADJUSTMENT.
  quantity: z.number().int().refine((v) => v !== 0, { message: "nonzero" }),
  reason: z.string().max(500).optional(),
  reference: z.string().max(200).optional(),
});

const ROLES = ["OWNER", "CLINIC_ADMIN", "RECEPTION"];

export async function POST(request: Request) {
  const session = await getCurrentSession();
  if (!session?.tenantId) {
    return Response.json({ error: "يلزم تسجيل الدخول" }, { status: 401 });
  }
  if (!ROLES.includes(session.role)) {
    return Response.json({ error: "ليست لديك صلاحية حركات المخزون" }, { status: 403 });
  }
  let body: z.infer<typeof BodySchema>;
  try {
    body = BodySchema.parse(await request.json());
  } catch {
    return Response.json({ error: "بيانات الحركة غير صحيحة" }, { status: 400 });
  }
  if (body.kind !== "ADJUSTMENT" && body.quantity < 0) {
    return Response.json({ error: "كمية الدخول/الخروج يجب أن تكون موجبة" }, { status: 400 });
  }
  const tenantId = session.tenantId;
  if (body.branchId) {
    try {
      assertCan(actorFromSession(session), "appointment:read", {
        tenantId,
        branchId: body.branchId,
      });
    } catch {
      return Response.json({ error: "الفرع خارج نطاق صلاحيتك" }, { status: 403 });
    }
  }

  try {
    const result = await withTenant(tenantId, async (client) => {
      const itemRes = await client.query<{
        quantity_on_hand: number; is_active: boolean; branch_id: string | null;
      }>(
        `SELECT "quantityOnHand" AS quantity_on_hand, "isActive" AS is_active,
                "branchId" AS branch_id
         FROM "inventory_items" WHERE "id" = $1 FOR UPDATE`,
        [body.itemId],
      );
      const item = itemRes.rows[0];
      if (!item) throw Object.assign(new Error("not_found"), { status: 404 });
      if (!item.is_active) throw Object.assign(new Error("item_inactive"), { status: 422 });

      const delta =
        body.kind === "OUT" ? -Math.abs(body.quantity) : body.quantity;
      const newQty = item.quantity_on_hand + delta;
      if (newQty < 0) throw Object.assign(new Error("insufficient_stock"), { status: 422 });

      await client.query(
        `UPDATE "inventory_items" SET "quantityOnHand" = $2, "updatedAt" = now() WHERE "id" = $1`,
        [body.itemId, newQty],
      );
      const id = `mov_${randomBytes(9).toString("hex")}`;
      await client.query(
        `INSERT INTO "stock_movements"
         ("id","tenantId","itemId","branchId","kind","quantityDelta","reason","reference","recordedById")
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)`,
        [
          id, tenantId, body.itemId, body.branchId ?? item.branch_id,
          body.kind, delta, body.reason?.trim() || null,
          body.reference?.trim() || null, session.userId,
        ],
      );
      return { id, quantityOnHand: newQty };
    });
    return Response.json({ ok: true, ...result }, { status: 201 });
  } catch (err) {
    const e = err as Error & { status?: number };
    if (e.status === 404) return Response.json({ error: "الصنف غير موجود" }, { status: 404 });
    if (e.message === "insufficient_stock") {
      return Response.json({ error: "الكمية المطلوبة تتجاوز الرصيد الحالي" }, { status: 422 });
    }
    if (e.status === 422) {
      return Response.json({ error: "الصنف موقوف ولا تُسجل له حركات" }, { status: 422 });
    }
    console.error("stock movement failed", err);
    return Response.json({ error: "تعذّر تسجيل الحركة" }, { status: 500 });
  }
}
