import { randomBytes } from "node:crypto";
import { z } from "zod";
import { actorFromSession } from "@/lib/auth/actor";
import { getCurrentSession } from "@/lib/auth/session";
import { withTenant } from "@/lib/db";
import { assertCan } from "@/modules/access/permissions";

const BodySchema = z.object({
  encounterId: z.string().min(1),
  testNameAr: z.string().min(2).max(300),
  testNameEn: z.string().max(300).optional(),
  priority: z.enum(["ROUTINE", "URGENT"]).default("ROUTINE"),
  notes: z.string().max(1000).optional(),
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
    return Response.json({ error: "بيانات طلب المختبر غير صحيحة" }, { status: 400 });
  }
  const tenantId = session.tenantId;

  try {
    const orderId = await withTenant(tenantId, async (client) => {
      const encRes = await client.query<{
        branch_id: string; doctor_user_id: string; doctor_id: string; patient_id: string;
      }>(
        `SELECT a."branchId" AS branch_id, d."userId" AS doctor_user_id,
                e."doctorId" AS doctor_id, e."patientId" AS patient_id
         FROM "encounters" e
         JOIN "appointments" a ON a."id" = e."appointmentId"
         JOIN "doctor_profiles" d ON d."id" = e."doctorId"
         WHERE e."id" = $1 FOR UPDATE OF e`,
        [body.encounterId],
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

      const versionRes = await client.query<{ next_version: number }>(
        `SELECT COALESCE(MAX("version"), 0) + 1 AS next_version
         FROM "clinical_records" WHERE "encounterId" = $1`,
        [body.encounterId],
      );
      const orderId = `lab_${randomBytes(9).toString("hex")}`;
      await client.query(
        `INSERT INTO "clinical_records"
         ("id","tenantId","encounterId","type","sectionKey","version","body","authorId")
         VALUES ($1,$2,$3,'LAB_ORDER','lab',$4,$5,$6)`,
        [
          `rec_${randomBytes(9).toString("hex")}`, tenantId, body.encounterId,
          versionRes.rows[0].next_version,
          `طلب مختبر: ${body.testNameAr}${body.notes ? ` — ${body.notes}` : ""}`,
          session.userId,
        ],
      );
      await client.query(
        `INSERT INTO "lab_orders"
         ("id","tenantId","patientId","encounterId","doctorId","testNameAr","testNameEn","priority","notes","status","orderedById","updatedAt")
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,'ORDERED',$10, now())`,
        [
          orderId, tenantId, enc.patient_id, body.encounterId, enc.doctor_id,
          body.testNameAr, body.testNameEn ?? null, body.priority,
          body.notes?.trim() || null, session.userId,
        ],
      );
      return orderId;
    });
    return Response.json({ ok: true, id: orderId }, { status: 201 });
  } catch (err) {
    const e = err as Error & { status?: number };
    if (e.status === 404) return Response.json({ error: "الزيارة غير موجودة" }, { status: 404 });
    if (e.message.startsWith("forbidden")) {
      return Response.json({ error: "ليست لديك صلاحية طلب مختبر لهذه الزيارة" }, { status: 403 });
    }
    console.error("lab order create failed", err);
    return Response.json({ error: "تعذّر إنشاء طلب المختبر" }, { status: 500 });
  }
}
