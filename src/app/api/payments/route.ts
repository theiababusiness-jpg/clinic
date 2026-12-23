import { randomBytes } from "node:crypto";
import { z } from "zod";
import { actorFromSession } from "@/lib/auth/actor";
import { getCurrentSession } from "@/lib/auth/session";
import { withTenant } from "@/lib/db";
import { assertCan } from "@/modules/access/permissions";

const BodySchema = z.object({
  patientId: z.string().min(1),
  planId: z.string().min(1).optional(),
  invoiceId: z.string().min(1).optional(),
  branchId: z.string().min(1).optional(),
  amount: z.number().positive().max(1000000),
  kind: z.enum(["PAYMENT", "REFUND"]),
  method: z.enum(["CASH", "CARD", "TRANSFER", "OTHER"]),
  reference: z.string().max(200).optional(),
  notes: z.string().max(500).optional(),
});

const CASHIER_ROLES = ["OWNER", "CLINIC_ADMIN", "RECEPTION"];

export async function POST(request: Request) {
  const session = await getCurrentSession();
  if (!session?.tenantId) {
    return Response.json({ error: "يلزم تسجيل الدخول" }, { status: 401 });
  }
  if (!CASHIER_ROLES.includes(session.role)) {
    return Response.json({ error: "تسجيل المدفوعات من صلاحيات الاستقبال والإدارة" }, { status: 403 });
  }
  let body: z.infer<typeof BodySchema>;
  try {
    body = BodySchema.parse(await request.json());
  } catch {
    return Response.json({ error: "بيانات الدفعة غير صحيحة" }, { status: 400 });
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
      const pat = await client.query(
        `SELECT "id" FROM "patients" WHERE "id" = $1`,
        [body.patientId],
      );
      if (!pat.rows[0]) throw Object.assign(new Error("patient_not_found"), { status: 422 });

      if (body.planId) {
        const plan = await client.query(
          `SELECT "id" FROM "treatment_plans" WHERE "id" = $1 AND "patientId" = $2`,
          [body.planId, body.patientId],
        );
        if (!plan.rows[0]) throw Object.assign(new Error("plan_not_found"), { status: 422 });
      }
      if (body.invoiceId) {
        const inv = await client.query<{ total_amount: string }>(
          `SELECT "totalAmount"::text AS total_amount FROM "invoices"
           WHERE "id" = $1 AND "patientId" = $2`,
          [body.invoiceId, body.patientId],
        );
        if (!inv.rows[0]) throw Object.assign(new Error("invoice_not_found"), { status: 422 });
      }

      const signedAmount = body.kind === "PAYMENT" ? body.amount : -body.amount;
      const id = `pay_${randomBytes(9).toString("hex")}`;
      await client.query(
        `INSERT INTO "payments"
         ("id","tenantId","patientId","planId","invoiceId","branchId","amount","kind","method","reference","notes","receivedById")
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)`,
        [
          id, tenantId, body.patientId, body.planId ?? null, body.invoiceId ?? null,
          body.branchId ?? null, signedAmount, body.kind, body.method,
          body.reference?.trim() || null, body.notes?.trim() || null, session.userId,
        ],
      );

      if (body.invoiceId && body.kind === "PAYMENT") {
        const sumRes = await client.query<{ total: string }>(
          `SELECT COALESCE(SUM("amount"),0)::text AS total FROM "payments" WHERE "invoiceId" = $1`,
          [body.invoiceId],
        );
        const invRes = await client.query<{ total_amount: string }>(
          `SELECT "totalAmount"::text AS total_amount FROM "invoices" WHERE "id" = $1 FOR UPDATE`,
          [body.invoiceId],
        );
        if (
          invRes.rows[0] &&
          Number(sumRes.rows[0].total) >= Number(invRes.rows[0].total_amount)
        ) {
          await client.query(
            `UPDATE "invoices" SET "status"='PAID' WHERE "id"=$1 AND "status"='ISSUED'`,
            [body.invoiceId],
          );
        }
      }

      const balanceRes = await client.query<{ total: string }>(
        `SELECT COALESCE(SUM("amount"),0)::text AS total FROM "payments" WHERE "patientId" = $1`,
        [body.patientId],
      );
      return { id, patientBalance: balanceRes.rows[0].total };
    });
    return Response.json({ ok: true, ...result }, { status: 201 });
  } catch (err) {
    const e = err as Error & { status?: number };
    if (e.status === 422) {
      return Response.json({ error: "المريض أو الخطة أو الفاتورة لا تطابق سجلات العيادة" }, { status: 422 });
    }
    console.error("payment failed", err);
    return Response.json({ error: "تعذّر تسجيل الدفعة" }, { status: 500 });
  }
}
