import { randomBytes } from "node:crypto";
import { z } from "zod";
import { actorFromSession } from "@/lib/auth/actor";
import { getCurrentSession } from "@/lib/auth/session";
import { withTenant } from "@/lib/db";
import { assertCan } from "@/modules/access/permissions";

const BodySchema = z.object({
  type: z.enum(["TREATMENT_COMMS", "MARKETING", "DATA_SHARING"]),
  status: z.enum(["GRANTED", "WITHDRAWN"]),
});

export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const session = await getCurrentSession();
  if (!session?.tenantId) {
    return Response.json({ error: "يلزم تسجيل الدخول" }, { status: 401 });
  }
  const { id: patientId } = await params;
  let body: z.infer<typeof BodySchema>;
  try {
    body = BodySchema.parse(await request.json());
  } catch {
    return Response.json({ error: "طلب غير صحيح" }, { status: 400 });
  }

  const tenantId = session.tenantId;
  try {
    if (session.role === "PATIENT") {
      // Portal self-service: patients may only change their OWN consents.
      if (session.patientRecordId !== patientId) {
        return Response.json({ error: "لا يمكنك تعديل موافقات مريض آخر" }, { status: 403 });
      }
    } else {
      assertCan(actorFromSession(session), "consent:manage", { tenantId, patientId });
    }
  } catch {
    return Response.json({ error: "ليست لديك صلاحية إدارة الموافقات" }, { status: 403 });
  }

  try {
    const consentId = await withTenant(tenantId, async (client) => {
      const pat = await client.query(`SELECT "id" FROM "patients" WHERE "id" = $1`, [patientId]);
      if (!pat.rows[0]) throw Object.assign(new Error("not_found"), { status: 404 });
      const id = `consent_${randomBytes(9).toString("hex")}`;
      // Append-only history: a new row supersedes the previous state.
      await client.query(
        `INSERT INTO "consents" ("id","tenantId","patientId","type","status","source","capturedById","withdrawnAt")
         VALUES ($1,$2,$3,$4,$5,'clinic_portal',$6,$7)`,
        [
          id,
          tenantId,
          patientId,
          body.type,
          body.status,
          session.userId,
          body.status === "WITHDRAWN" ? new Date().toISOString() : null,
        ],
      );
      return id;
    });
    return Response.json({ ok: true, id: consentId }, { status: 201 });
  } catch (err) {
    const e = err as Error & { status?: number };
    if (e.status === 404) return Response.json({ error: "المريض غير موجود" }, { status: 404 });
    console.error("consent failed", err);
    return Response.json({ error: "تعذّر حفظ الموافقة حالياً" }, { status: 500 });
  }
}
