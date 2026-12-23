import { randomBytes } from "node:crypto";
import { z } from "zod";
import { actorFromSession } from "@/lib/auth/actor";
import { getCurrentSession } from "@/lib/auth/session";
import { withTenant } from "@/lib/db";
import { assertCan } from "@/modules/access/permissions";

const BodySchema = z.object({
  specialtyId: z.string().min(1),
  code: z.string().min(2).max(40),
  nameAr: z.string().min(2).max(200),
  nameEn: z.string().min(2).max(200),
  price: z.number().positive().max(1000000),
  durationMinutes: z.number().int().min(5).max(480),
  preparationRequired: z.boolean().default(false),
  preparationNotesAr: z.string().max(1000).optional(),
  preparationNotesEn: z.string().max(1000).optional(),
});

export async function POST(request: Request) {
  const session = await getCurrentSession();
  if (!session?.tenantId) {
    return Response.json({ error: "يلزم تسجيل الدخول" }, { status: 401 });
  }
  let body: z.infer<typeof BodySchema>;
  try {
    body = BodySchema.parse(await request.json());
  } catch {
    return Response.json({ error: "بيانات الخدمة غير صحيحة" }, { status: 400 });
  }
  const tenantId = session.tenantId;
  try {
    assertCan(actorFromSession(session), "service:manage", { tenantId });
  } catch {
    return Response.json({ error: "ليست لديك صلاحية إدارة الخدمات" }, { status: 403 });
  }
  try {
    const id = `svc_${randomBytes(9).toString("hex")}`;
    await withTenant(tenantId, async (client) => {
      await client.query(
        `INSERT INTO "services"
         ("id","tenantId","specialtyId","code","name_ar","name_en","price","durationMinutes","preparationRequired","preparationNotesAr","preparationNotesEn")
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)`,
        [
          id, tenantId, body.specialtyId, body.code, body.nameAr, body.nameEn,
          body.price, body.durationMinutes, body.preparationRequired,
          body.preparationNotesAr ?? null, body.preparationNotesEn ?? null,
        ],
      );
    });
    return Response.json({ ok: true, id }, { status: 201 });
  } catch (err) {
    const e = err as Error & { code?: string };
    if (e.code === "23505") {
      return Response.json({ error: "رمز الخدمة مستخدم مسبقاً في هذه العيادة" }, { status: 409 });
    }
    console.error("service create failed", err);
    return Response.json({ error: "تعذّر إنشاء الخدمة" }, { status: 500 });
  }
}
