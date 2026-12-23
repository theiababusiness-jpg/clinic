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
  patientId: z.string().min(1),
  encounterId: z.string().min(1).optional(),
  branchId: z.string().min(1),
  titleAr: z.string().min(2).max(300),
  titleEn: z.string().max(300).optional(),
  items: z.array(ItemSchema).min(1).max(20),
});

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

export async function POST(request: Request) {
  const session = await getCurrentSession();
  if (!session?.tenantId) {
    return Response.json({ error: "يلزم تسجيل الدخول" }, { status: 401 });
  }
  let body: z.infer<typeof BodySchema>;
  try {
    body = BodySchema.parse(await request.json());
  } catch {
    return Response.json({ error: "بيانات خطة العلاج غير صحيحة" }, { status: 400 });
  }
  const tenantId = session.tenantId;
  try {
    assertCan(actorFromSession(session), "clinical:write", {
      tenantId,
      branchId: body.branchId,
    });
  } catch {
    return Response.json({ error: "ليست لديك صلاحية إعداد خطط العلاج" }, { status: 403 });
  }

  try {
    const planId = await withTenant(tenantId, async (client) => {
      const pat = await client.query(
        `SELECT "id" FROM "patients" WHERE "id" = $1`,
        [body.patientId],
      );
      if (!pat.rows[0]) throw Object.assign(new Error("patient_not_found"), { status: 422 });

      if (body.encounterId) {
        const enc = await client.query(
          `SELECT "id" FROM "encounters" WHERE "id" = $1 AND "patientId" = $2`,
          [body.encounterId, body.patientId],
        );
        if (!enc.rows[0]) throw Object.assign(new Error("encounter_not_found"), { status: 422 });
      }

      // Resolve line snapshots server-side (service price/description win).
      const lines: {
        serviceId: string | null;
        descriptionAr: string;
        descriptionEn: string | null;
        quantity: number;
        unitPrice: number;
        lineTotal: number;
        durationMinutes: number | null;
        plannedSessions: number;
      }[] = [];
      for (const item of body.items) {
        let unitPrice = item.unitPrice;
        let descriptionAr = item.descriptionAr;
        let descriptionEn = item.descriptionEn ?? null;
        let durationMinutes = item.durationMinutes ?? null;
        if (item.serviceId) {
          const svc = await client.query<{
            price: string;
            name_ar: string;
            name_en: string;
            duration_minutes: number;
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
          durationMinutes,
          plannedSessions: item.plannedSessions,
        });
      }

      const total = round2(lines.reduce((sum, l) => sum + l.lineTotal, 0));
      const id = `plan_${randomBytes(9).toString("hex")}`;
      await client.query(
        `INSERT INTO "treatment_plans"
         ("id","tenantId","patientId","encounterId","branchId","titleAr","titleEn","status","totalAmount","createdById","updatedAt")
         VALUES ($1,$2,$3,$4,$5,$6,$7,'DRAFT',$8,$9, now())`,
        [
          id, tenantId, body.patientId, body.encounterId ?? null, body.branchId,
          body.titleAr, body.titleEn ?? null, total, session.userId,
        ],
      );
      for (const line of lines) {
        await client.query(
          `INSERT INTO "treatment_plan_items"
           ("id","tenantId","planId","serviceId","descriptionAr","descriptionEn","quantity","unitPrice","lineTotal","durationMinutes","plannedSessions","deliveredSessions")
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,0)`,
          [
            `item_${randomBytes(9).toString("hex")}`, tenantId, id, line.serviceId,
            line.descriptionAr, line.descriptionEn, line.quantity,
            line.unitPrice, line.lineTotal, line.durationMinutes, line.plannedSessions,
          ],
        );
      }
      return id;
    });
    return Response.json({ ok: true, id: planId }, { status: 201 });
  } catch (err) {
    const e = err as Error & { status?: number };
    if (e.status === 422) {
      return Response.json({ error: "بيانات الخطة لا تطابق سجلات العيادة" }, { status: 422 });
    }
    console.error("plan create failed", err);
    return Response.json({ error: "تعذّر إنشاء الخطة" }, { status: 500 });
  }
}
