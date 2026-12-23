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
    date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    type: z.enum(["LEAVE", "DAY_OFF", "EXTRA_HOURS"]),
    startMinute: z.number().int().min(0).max(1439).optional(),
    endMinute: z.number().int().min(1).max(1440).optional(),
    reason: z.string().max(500).optional(),
  })
  .refine((b) => (b.startMinute === undefined) === (b.endMinute === undefined), {
    message: "start/end both or neither",
  })
  .refine(
    (b) =>
      b.startMinute === undefined ||
      b.endMinute === undefined ||
      b.endMinute > b.startMinute,
    { message: "end>start" },
  );

export async function POST(request: Request) {
  const session = await getCurrentSession();
  if (!session?.tenantId) {
    return Response.json({ error: "يلزم تسجيل الدخول" }, { status: 401 });
  }
  let body: z.infer<typeof BodySchema>;
  try {
    body = BodySchema.parse(await request.json());
  } catch {
    return Response.json({ error: "بيانات الاستثناء غير صحيحة" }, { status: 400 });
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
      const dup = await client.query(
        `SELECT "id" FROM "schedule_exceptions"
         WHERE "doctorId" = $1 AND "branchId" = $2 AND "date" = $3 AND "type" = $4`,
        [doctorId, body.branchId, body.date, body.type],
      );
      if (dup.rows[0]) throw Object.assign(new Error("duplicate"), { status: 409 });
      await client.query(
        `INSERT INTO "schedule_exceptions"
         ("id","tenantId","doctorId","branchId","date","type","startMinute","endMinute","reason")
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)`,
        [
          `exc_${randomBytes(9).toString("hex")}`,
          tenantId, doctorId, body.branchId, body.date, body.type,
          body.startMinute ?? null, body.endMinute ?? null, body.reason ?? null,
        ],
      );
    });
    return Response.json({ ok: true }, { status: 201 });
  } catch (err) {
    const e = err as Error & { status?: number };
    if (e.message.startsWith("forbidden")) {
      return Response.json({ error: "يمكنك تعديل دوامك الشخصي فقط" }, { status: 403 });
    }
    if (e.message === "duplicate") {
      return Response.json({ error: "يوجد استثناء مماثل في هذا اليوم" }, { status: 409 });
    }
    console.error("schedule exception failed", err);
    return Response.json({ error: "تعذّر حفظ الاستثناء" }, { status: 500 });
  }
}
