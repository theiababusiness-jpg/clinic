import { randomBytes } from "node:crypto";
import { z } from "zod";
import { actorFromSession } from "@/lib/auth/actor";
import { getCurrentSession } from "@/lib/auth/session";
import { withTenant } from "@/lib/db";
import { assertCan } from "@/modules/access/permissions";
import { validateCustomFields } from "@/modules/custom-fields/schema";
import { DENTAL_TEMPLATE, PHYSIOTHERAPY_TEMPLATE } from "@/modules/specialties/templates";

const RECORD_TYPES = [
  "DIAGNOSIS",
  "PROCEDURE",
  "NOTE",
  "PRESCRIPTION",
  "LAB_ORDER",
  "LAB_RESULT",
  "IMAGING",
  "TREATMENT_PLAN",
] as const;

const BodySchema = z.object({
  type: z.enum(RECORD_TYPES),
  sectionKey: z.string().min(1).max(100),
  body: z.string().min(1).max(10000),
  customFields: z.record(z.string(), z.unknown()).default({}),
  sign: z.boolean().default(false),
});

export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const session = await getCurrentSession();
  if (!session?.tenantId) {
    return Response.json({ error: "يلزم تسجيل الدخول" }, { status: 401 });
  }
  const { id: encounterId } = await params;
  let body: z.infer<typeof BodySchema>;
  try {
    body = BodySchema.parse(await request.json());
  } catch {
    return Response.json({ error: "بيانات السجل غير صحيحة" }, { status: 400 });
  }

  const tenantId = session.tenantId;
  try {
    const result = await withTenant(tenantId, async (client) => {
      const encRes = await client.query<{
        branch_id: string;
        doctor_user_id: string;
        specialty_code: string;
        completed_at: string | null;
      }>(
        `SELECT a."branchId" AS branch_id, d."userId" AS doctor_user_id,
                sp."code" AS specialty_code, e."completedAt" AS completed_at
         FROM "encounters" e
         JOIN "appointments" a ON a."id" = e."appointmentId"
         JOIN "doctor_profiles" d ON d."id" = e."doctorId"
         JOIN "services" s ON s."id" = a."serviceId"
         JOIN "specialties" sp ON sp."id" = s."specialtyId"
         WHERE e."id" = $1 FOR UPDATE OF e`,
        [encounterId],
      );
      const enc = encRes.rows[0];
      if (!enc) throw Object.assign(new Error("not_found"), { status: 404 });

      assertCan(actorFromSession(session), "clinical:write", {
        tenantId,
        branchId: enc.branch_id,
      });
      if (session.role === "DOCTOR" && enc.doctor_user_id !== session.userId) {
        throw Object.assign(new Error("forbidden:not_own_encounter"), { status: 403 });
      }
      if (body.sign) {
        assertCan(actorFromSession(session), "clinical:sign", {
          tenantId,
          branchId: enc.branch_id,
        });
      }

      const template =
        enc.specialty_code === "PHYSIOTHERAPY"
          ? PHYSIOTHERAPY_TEMPLATE
          : DENTAL_TEMPLATE;
      if (!template.encounterSections.includes(body.sectionKey)) {
        throw Object.assign(new Error("invalid_section"), { status: 422 });
      }
      const valid = validateCustomFields(template.encounterCustomFields, body.customFields);
      if (!valid.ok) {
        throw Object.assign(new Error(`invalid_custom:${valid.errors.join(",")}`), { status: 422 });
      }

      const versionRes = await client.query<{ next_version: number }>(
        `SELECT COALESCE(MAX("version"), 0) + 1 AS next_version
         FROM "clinical_records" WHERE "encounterId" = $1`,
        [encounterId],
      );
      const version = versionRes.rows[0].next_version;
      const recordId = `rec_${randomBytes(9).toString("hex")}`;

      await client.query(
        `INSERT INTO "clinical_records"
         ("id","tenantId","encounterId","type","sectionKey","version","body","customFields","authorId","signedById","signedAt")
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)`,
        [
          recordId,
          tenantId,
          encounterId,
          body.type,
          body.sectionKey,
          version,
          body.body,
          JSON.stringify(body.customFields),
          session.userId,
          body.sign ? session.userId : null,
          body.sign ? new Date().toISOString() : null,
        ],
      );
      return { id: recordId, version };
    });
    return Response.json({ ok: true, ...result }, { status: 201 });
  } catch (err) {
    const e = err as Error & { status?: number };
    if (e.status === 404) return Response.json({ error: "الزيارة غير موجودة" }, { status: 404 });
    if (e.message.startsWith("forbidden")) {
      return Response.json({ error: "ليست لديك صلاحية الكتابة السريرية هنا" }, { status: 403 });
    }
    if (e.status === 422) {
      return Response.json({ error: "حقول السجل لا تطابق مخطط التخصص" }, { status: 422 });
    }
    console.error("record create failed", err);
    return Response.json({ error: "تعذّر حفظ السجل حالياً" }, { status: 500 });
  }
}
