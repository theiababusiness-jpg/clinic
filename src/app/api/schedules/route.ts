import { randomBytes } from "node:crypto";
import { z } from "zod";
import { actorFromSession } from "@/lib/auth/actor";
import { getCurrentSession } from "@/lib/auth/session";
import { withTenant } from "@/lib/db";
import { assertCan } from "@/modules/access/permissions";

const BodySchema = z
  .object({
    doctorId: z.string().min(1),
    branchId: z.string().min(1),
    weekday: z.number().int().min(0).max(6),
    startMinute: z.number().int().min(0).max(1439),
    endMinute: z.number().int().min(1).max(1440),
  })
  .refine((b) => b.endMinute > b.startMinute, { message: "end>start" });

export async function POST(request: Request) {
  const session = await getCurrentSession();
  if (!session?.tenantId) {
    return Response.json({ error: "يلزم تسجيل الدخول" }, { status: 401 });
  }
  let body: z.infer<typeof BodySchema>;
  try {
    body = BodySchema.parse(await request.json());
  } catch {
    return Response.json({ error: "بيانات الدوام غير صحيحة" }, { status: 400 });
  }
  const tenantId = session.tenantId;
  try {
    assertCan(actorFromSession(session), "schedule:manage", {
      tenantId,
      branchId: body.branchId,
    });
  } catch {
    return Response.json({ error: "ليست لديك صلاحية إدارة الدوام" }, { status: 403 });
  }

  try {
    await withTenant(tenantId, async (client) => {
      let doctorId = body.doctorId;
      if (session.role === "DOCTOR") {
        const own = await client.query<{ id: string }>(
          `SELECT "id" FROM "doctor_profiles" WHERE "userId" = $1`,
          [session.userId],
        );
        if (!own.rows[0] || own.rows[0].id !== body.doctorId) {
          throw Object.assign(new Error("forbidden:not_own_schedule"), { status: 403 });
        }
        doctorId = own.rows[0].id;
      }
      await client.query(
        `INSERT INTO "doctor_schedules" ("id","tenantId","doctorId","branchId","weekday","startMinute","endMinute")
         VALUES ($1,$2,$3,$4,$5,$6,$7)
         ON CONFLICT ("doctorId","branchId","weekday")
         DO UPDATE SET "startMinute" = EXCLUDED."startMinute", "endMinute" = EXCLUDED."endMinute"`,
        [
          `sched_${randomBytes(9).toString("hex")}`,
          tenantId, doctorId, body.branchId, body.weekday, body.startMinute, body.endMinute,
        ],
      );
    });
    return Response.json({ ok: true }, { status: 201 });
  } catch (err) {
    const e = err as Error & { status?: number };
    if (e.message.startsWith("forbidden")) {
      return Response.json({ error: "يمكنك تعديل دوامك الشخصي فقط" }, { status: 403 });
    }
    console.error("schedule upsert failed", err);
    return Response.json({ error: "تعذّر حفظ الدوام" }, { status: 500 });
  }
}
