import { randomBytes } from "node:crypto";
import { z } from "zod";
import { actorFromSession } from "@/lib/auth/actor";
import { getCurrentSession } from "@/lib/auth/session";
import { withTenant } from "@/lib/db";
import { assertCan } from "@/modules/access/permissions";

const BodySchema = z
  .object({
    approverName: z.string().max(200).optional(),
    guardianName: z.string().max(200).optional(),
    guardianPhone: z.string().max(30).optional(),
    notes: z.string().max(500).optional(),
  })
  .default({});

export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const session = await getCurrentSession();
  if (!session?.tenantId) {
    return Response.json({ error: "يلزم تسجيل الدخول" }, { status: 401 });
  }
  const { id } = await params;
  const body = BodySchema.parse(await request.json().catch(() => ({})));
  const tenantId = session.tenantId;

  try {
    const result = await withTenant(tenantId, async (client) => {
      const res = await client.query<{
        status: string;
        branch_id: string;
        patient_id: string;
        is_minor: boolean;
        total_amount: string;
      }>(
        `SELECT tp."status", tp."branchId" AS branch_id, tp."patientId" AS patient_id,
                p."isMinor" AS is_minor, tp."totalAmount"::text AS total_amount
         FROM "treatment_plans" tp JOIN "patients" p ON p."id" = tp."patientId"
         WHERE tp."id" = $1 FOR UPDATE OF tp`,
        [id],
      );
      const plan = res.rows[0];
      if (!plan) throw Object.assign(new Error("not_found"), { status: 404 });
      if (plan.status !== "PENDING_APPROVAL") {
        throw Object.assign(new Error("invalid_status"), { status: 422 });
      }

      let actorRole: string;
      let actorName: string;
      let method: string;
      if (session.role === "PATIENT") {
        if (session.patientRecordId !== plan.patient_id) {
          throw Object.assign(new Error("forbidden:not_own_plan"), { status: 403 });
        }
        actorRole = "PATIENT";
        actorName = session.name;
        method = "PORTAL";
      } else {
        assertCan(actorFromSession(session), "clinical:write", {
          tenantId,
          branchId: plan.branch_id,
        });
        if (!body.approverName?.trim()) {
          throw Object.assign(new Error("approver_required"), { status: 422 });
        }
        if (plan.is_minor && (!body.guardianName?.trim() || !body.guardianPhone?.trim())) {
          throw Object.assign(new Error("guardian_required"), { status: 422 });
        }
        actorRole = plan.is_minor ? "GUARDIAN" : "PATIENT";
        actorName = body.approverName.trim();
        method = "IN_CLINIC";
      }

      await client.query(
        `UPDATE "treatment_plans" SET "status"='APPROVED', "updatedAt"=now() WHERE "id"=$1`,
        [id],
      );
      await client.query(
        `INSERT INTO "plan_approvals"
         ("id","tenantId","planId","action","actorRole","actorName","method","guardianName","guardianPhone","notes")
         VALUES ($1,$2,$3,'APPROVED',$4,$5,$6,$7,$8,$9)`,
        [
          `appr_${randomBytes(9).toString("hex")}`, tenantId, id, actorRole, actorName, method,
          body.guardianName?.trim() || null, body.guardianPhone?.trim() || null,
          body.notes?.trim() || null,
        ],
      );

      // Invoice snapshot at approval time (full ZATCA issuance is Phase 3).
      const existingInvoice = await client.query<{ id: string; number: string }>(
        `SELECT "id", "number" FROM "invoices" WHERE "planId" = $1 LIMIT 1`,
        [id],
      );
      let invoice = existingInvoice.rows[0] ?? null;
      if (!invoice) {
        const countRes = await client.query<{ c: number }>(
          `SELECT count(*)::int AS c FROM "invoices" WHERE "tenantId" = $1`,
          [tenantId],
        );
        const number = `INV-${String(countRes.rows[0].c + 1).padStart(6, "0")}`;
        const invoiceId = `inv_${randomBytes(9).toString("hex")}`;
        await client.query(
          `INSERT INTO "invoices" ("id","tenantId","patientId","planId","number","status","totalAmount","createdById")
           VALUES ($1,$2,$3,$4,$5,'ISSUED',$6,$7)`,
          [invoiceId, tenantId, plan.patient_id, id, number, plan.total_amount, session.userId],
        );
        const items = await client.query<{
          description_ar: string; description_en: string | null;
          quantity: number; unit_price: string; line_total: string;
        }>(
          `SELECT "descriptionAr" AS description_ar, "descriptionEn" AS description_en,
                  "quantity", "unitPrice"::text AS unit_price, "lineTotal"::text AS line_total
           FROM "treatment_plan_items" WHERE "planId" = $1 ORDER BY "id" ASC`,
          [id],
        );
        for (const item of items.rows) {
          await client.query(
            `INSERT INTO "invoice_items" ("id","tenantId","invoiceId","descriptionAr","descriptionEn","quantity","unitPrice","lineTotal")
             VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`,
            [
              `invitem_${randomBytes(9).toString("hex")}`, tenantId, invoiceId,
              item.description_ar, item.description_en, item.quantity,
              item.unit_price, item.line_total,
            ],
          );
        }
        invoice = { id: invoiceId, number };
      }
      return { invoiceId: invoice.id, invoiceNumber: invoice.number };
    });
    return Response.json({ ok: true, ...result });
  } catch (err) {
    const e = err as Error & { status?: number };
    if (e.status === 404) return Response.json({ error: "الخطة غير موجودة" }, { status: 404 });
    if (e.message.startsWith("forbidden")) {
      return Response.json({ error: "ليست لديك صلاحية اعتماد هذه الخطة" }, { status: 403 });
    }
    if (e.status === 422) {
      const arabic =
        e.message === "guardian_required"
          ? "موافقة ولي الأمر وبياناته إلزامية للقاصر"
          : e.message === "approver_required"
            ? "اسم المعتمِد إلزامي عند التسجيل في العيادة"
            : "لا يمكن اعتماد خطة بهذه الحالة";
      return Response.json({ error: arabic }, { status: 422 });
    }
    console.error("plan approve failed", err);
    return Response.json({ error: "تعذّر اعتماد الخطة" }, { status: 500 });
  }
}
