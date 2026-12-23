import { randomBytes } from "node:crypto";
import { z } from "zod";
import { actorFromSession } from "@/lib/auth/actor";
import { getCurrentSession } from "@/lib/auth/session";
import { withTenant } from "@/lib/db";
import { assertCan } from "@/modules/access/permissions";

const ItemSchema = z.object({
  serviceId: z.string().min(1).optional(),
  descriptionAr: z.string().min(1).max(300),
  descriptionEn: z.string().max(300).optional(),
  quantity: z.number().int().min(1).max(100),
  unitPrice: z.number().min(0).max(1000000),
  plannedSessions: z.number().int().min(0).max(365).default(0),
  durationMinutes: z.number().int().min(1).max(480).optional(),
});

const BodySchema = z.object({
  titleAr: z.string().min(2).max(300).optional(),
  items: z.array(ItemSchema).min(1).max(20),
});

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

/**
 * Creates a NEW draft plan superseding the source plan. The source stays
 * untouched; sessions and approval must be re-done on the revision.
 */
export async function POST(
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
    return Response.json({ error: "بيانات النسخة المعدلة غير صحيحة" }, { status: 400 });
  }
  const tenantId = session.tenantId;

  try {
    const newPlanId = await withTenant(tenantId, async (client) => {
      const src = await client.query<{
        status: string; branch_id: string; patient_id: string;
        encounter_id: string | null; title_ar: string; currency: string;
      }>(
        `SELECT "status", "branchId" AS branch_id, "patientId" AS patient_id,
                "encounterId" AS encounter_id, "titleAr" AS title_ar, "currency"
         FROM "treatment_plans" WHERE "id" = $1 FOR UPDATE`,
        [id],
      );
      const source = src.rows[0];
      if (!source) throw Object.assign(new Error("not_found"), { status: 404 });
      assertCan(actorFromSession(session), "clinical:write", {
        tenantId,
        branchId: source.branch_id,
      });
      if (source.status !== "APPROVED") {
        throw Object.assign(new Error("not_approved"), { status: 422 });
      }

      const lines: {
        serviceId: string | null; descriptionAr: string; descriptionEn: string | null;
        quantity: number; unitPrice: number; lineTotal: number;
        plannedSessions: number; durationMinutes: number | null;
      }[] = [];
      for (const item of body.items) {
        let unitPrice = item.unitPrice;
        let descriptionAr = item.descriptionAr;
        let descriptionEn = item.descriptionEn ?? null;
        let durationMinutes = item.durationMinutes ?? null;
        if (item.serviceId) {
          const svc = await client.query<{
            price: string; name_ar: string; name_en: string; duration_minutes: number;
          }>(
            `SELECT "price"::text AS price, "name_ar", "name_en", "durationMinutes" AS duration_minutes
             FROM "services" WHERE "id" = $1 AND "isActive"`,
            [item.serviceId],
          );
          if (!svc.rows[0]) throw Object.assign(new Error("service_not_found"), { status: 422 });
          unitPrice = Number(svc.rows[0].price);
          descriptionAr = svc.rows[0].name_ar;
          descriptionEn = svc.rows[0].name_en;
          durationMinutes = svc.rows[0].duration_minutes;
        }
        lines.push({
          serviceId: item.serviceId ?? null,
          descriptionAr,
          descriptionEn,
          quantity: item.quantity,
          unitPrice: round2(unitPrice),
          lineTotal: round2(unitPrice * item.quantity),
          plannedSessions: item.plannedSessions,
          durationMinutes,
        });
      }

      const total = round2(lines.reduce((s, l) => s + l.lineTotal, 0));
      const newId = `plan_${randomBytes(9).toString("hex")}`;
      await client.query(
        `INSERT INTO "treatment_plans"
         ("id","tenantId","patientId","encounterId","branchId","titleAr","status","currency","totalAmount","supersedesPlanId","createdById","updatedAt")
         VALUES ($1,$2,$3,$4,$5,$6,'DRAFT',$7,$8,$9,$10, now())`,
        [
          newId, tenantId, source.patient_id, source.encounter_id, source.branch_id,
          body.titleAr?.trim() || `${source.title_ar} (معدلة)`,
          source.currency, total, id, session.userId,
        ],
      );
      for (const line of lines) {
        await client.query(
          `INSERT INTO "treatment_plan_items"
           ("id","tenantId","planId","serviceId","descriptionAr","descriptionEn","quantity","unitPrice","lineTotal","durationMinutes","plannedSessions","deliveredSessions")
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,0)`,
          [
            `item_${randomBytes(9).toString("hex")}`, tenantId, newId, line.serviceId,
            line.descriptionAr, line.descriptionEn, line.quantity,
            line.unitPrice, line.lineTotal, line.durationMinutes, line.plannedSessions,
          ],
        );
      }
      await client.query(
        `INSERT INTO "audit_logs" ("id","tenantId","userId","action","entityType","entityId","metadata")
         VALUES ($1,$2,$3,'treatment_plan.revise','treatment_plan',$4,$5)`,
        [
          `audit_${randomBytes(9).toString("hex")}`, tenantId, session.userId, newId,
          JSON.stringify({ supersedes: id }),
        ],
      );
      return newId;
    });
    return Response.json({ ok: true, id: newPlanId }, { status: 201 });
  } catch (err) {
    const e = err as Error & { status?: number };
    if (e.status === 404) return Response.json({ error: "الخطة غير موجودة" }, { status: 404 });
    if (e.message.startsWith("forbidden")) {
      return Response.json({ error: "ليست لديك صلاحية تعديل الخطط" }, { status: 403 });
    }
    if (e.status === 422) {
      return Response.json(
        { error: e.message === "not_approved" ? "لا تُعدَّل إلا خطة معتمدة" : "بيانات النسخة لا تطابق سجلات العيادة" },
        { status: 422 },
      );
    }
    console.error("plan revise failed", err);
    return Response.json({ error: "تعذّر إنشاء النسخة المعدلة" }, { status: 500 });
  }
}
