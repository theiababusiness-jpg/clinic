import { randomBytes } from "node:crypto";
import { z } from "zod";
import { getCurrentSession } from "@/lib/auth/session";
import { queryGlobal, withTenant } from "@/lib/db";

const BodySchema = z.object({
  engineerUserId: z.string().min(1),
  reason: z.string().min(5).max(500),
  hours: z.number().int().min(1).max(72),
});

export async function POST(request: Request) {
  const session = await getCurrentSession();
  if (!session?.tenantId || session.role === "PATIENT" || session.role === "PLATFORM_ENGINEER") {
    return Response.json({ error: "يلزم دخول طاقم العيادة لمنح الوصول" }, { status: 401 });
  }
  if (session.role !== "OWNER" && session.role !== "CLINIC_ADMIN") {
    return Response.json({ error: "المنح من صلاحيات مالك العيادة أو مديرها فقط" }, { status: 403 });
  }
  let body: z.infer<typeof BodySchema>;
  try {
    body = BodySchema.parse(await request.json());
  } catch {
    return Response.json({ error: "سبب المنح والمدة مطلوبان" }, { status: 400 });
  }

  const tenantId = session.tenantId;
  try {
    const engineer = await queryGlobal<{ id: string; is_platform_engineer: boolean }>(
      `SELECT "id", "isPlatformEngineer" AS is_platform_engineer FROM "users" WHERE "id" = $1`,
      [body.engineerUserId],
    );
    if (!engineer[0]?.is_platform_engineer) {
      return Response.json({ error: "المستخدم المحدد ليس مهندس منصة" }, { status: 422 });
    }

    const expiresAt = new Date(Date.now() + body.hours * 3600 * 1000);
    const id = `bg_${randomBytes(9).toString("hex")}`;
    await withTenant(tenantId, async (client) => {
      await client.query(
        `INSERT INTO "break_glass_grants"
         ("id","tenantId","engineerUserId","grantedById","reason","expiresAt")
         VALUES ($1,$2,$3,$4,$5,$6)`,
        [id, tenantId, body.engineerUserId, session.userId, body.reason, expiresAt.toISOString()],
      );
      await client.query(
        `INSERT INTO "audit_logs" ("id","tenantId","userId","action","entityType","entityId","metadata")
         VALUES ($1,$2,$3,'break_glass.grant','break_glass_grant',$4,$5)`,
        [
          `audit_${randomBytes(9).toString("hex")}`, tenantId, session.userId, id,
          JSON.stringify({ engineerUserId: body.engineerUserId, hours: body.hours }),
        ],
      );
    });
    return Response.json({ ok: true, id, expiresAt: expiresAt.toISOString() }, { status: 201 });
  } catch (err) {
    console.error("break-glass grant failed", err);
    return Response.json({ error: "تعذّر إنشاء المنح" }, { status: 500 });
  }
}
