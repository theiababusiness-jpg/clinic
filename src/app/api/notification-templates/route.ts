import { randomBytes } from "node:crypto";
import { z } from "zod";
import { getCurrentSession } from "@/lib/auth/session";
import { withTenant } from "@/lib/db";

const BodySchema = z.object({
  code: z.enum([
    "appointment_created",
    "appointment_reminder",
    "appointment_cancelled",
    "waitlist_offer",
    "no_show_followup",
    "lab_result_ready",
  ]),
  channel: z.enum(["IN_APP", "WHATSAPP", "SMS", "EMAIL"]).default("IN_APP"),
  language: z.enum(["ar", "en"]).default("ar"),
  subject: z.string().max(200).optional(),
  body: z.string().min(5).max(2000),
});

const ADMIN_ROLES = ["OWNER", "CLINIC_ADMIN"];

export async function POST(request: Request) {
  const session = await getCurrentSession();
  if (!session?.tenantId) {
    return Response.json({ error: "يلزم تسجيل الدخول" }, { status: 401 });
  }
  if (!ADMIN_ROLES.includes(session.role)) {
    return Response.json({ error: "إدارة قوالب الإشعارات للمالك/المدير فقط" }, { status: 403 });
  }
  let body: z.infer<typeof BodySchema>;
  try {
    body = BodySchema.parse(await request.json());
  } catch {
    return Response.json({ error: "بيانات القالب غير صحيحة" }, { status: 400 });
  }
  const tenantId = session.tenantId;

  const result = await withTenant(tenantId, async (client) => {
    const versionRes = await client.query<{ next_version: number }>(
      `SELECT COALESCE(MAX("version"), 0) + 1 AS next_version
       FROM "notification_templates"
       WHERE "code" = $1 AND "channel" = $2 AND "language" = $3`,
      [body.code, body.channel, body.language],
    );
    const version = versionRes.rows[0].next_version;
    const id = `ntpl_${randomBytes(9).toString("hex")}`;
    await client.query(
      `UPDATE "notification_templates" SET "isActive" = false
       WHERE "code" = $1 AND "channel" = $2 AND "language" = $3 AND "isActive"`,
      [body.code, body.channel, body.language],
    );
    await client.query(
      `INSERT INTO "notification_templates"
       ("id","tenantId","code","channel","language","version","subject","body","isActive")
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,true)`,
      [
        id, tenantId, body.code, body.channel, body.language, version,
        body.subject?.trim() || null, body.body,
      ],
    );
    return { id, version };
  });

  return Response.json({ ok: true, ...result }, { status: 201 });
}
