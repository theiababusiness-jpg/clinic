import { randomBytes } from "node:crypto";
import { z } from "zod";
import { actorFromSession } from "@/lib/auth/actor";
import { getCurrentSession } from "@/lib/auth/session";
import { withTenant } from "@/lib/db";
import { assertCan } from "@/modules/access/permissions";

const BodySchema = z.object({
  patientId: z.string().min(1).optional(),
  newPatient: z
    .object({
      fullName: z.string().min(2).max(200),
      phone: z.string().min(8).max(20),
      consentToTreatmentComms: z.boolean(),
    })
    .optional(),
  branchId: z.string().min(1),
  doctorId: z.string().min(1).optional(),
  serviceId: z.string().min(1).optional(),
  notes: z.string().max(500).optional(),
}).refine((b) => !!b.patientId !== !!b.newPatient, { message: "xor" });

const ROLES = ["OWNER", "CLINIC_ADMIN", "RECEPTION", "DOCTOR"];

export async function POST(request: Request) {
  const session = await getCurrentSession();
  if (!session?.tenantId) {
    return Response.json({ error: "يلزم تسجيل الدخول" }, { status: 401 });
  }
  if (!ROLES.includes(session.role)) {
    return Response.json({ error: "ليست لديك صلاحية تسجيل الحضور المباشر" }, { status: 403 });
  }
  let body: z.infer<typeof BodySchema>;
  try {
    body = BodySchema.parse(await request.json());
  } catch {
    return Response.json({ error: "بيانات الحضور غير صحيحة" }, { status: 400 });
  }
  const tenantId = session.tenantId;
  try {
    assertCan(actorFromSession(session), "appointment:create", {
      tenantId,
      branchId: body.branchId,
    });
  } catch {
    return Response.json({ error: "الفرع خارج نطاق صلاحيتك" }, { status: 403 });
  }

  try {
    const id = await withTenant(tenantId, async (client) => {
      if (body.doctorId) {
        const doc = await client.query(
          `SELECT "id" FROM "doctor_profiles" WHERE "id" = $1`,
          [body.doctorId],
        );
        if (!doc.rows[0]) throw Object.assign(new Error("doctor_not_found"), { status: 422 });
        if (session.role === "DOCTOR") {
          const own = await client.query<{ id: string }>(
            `SELECT "id" FROM "doctor_profiles" WHERE "userId" = $1`,
            [session.userId],
          );
          if (own.rows[0]?.id !== body.doctorId) {
            throw Object.assign(new Error("forbidden:not_own"), { status: 403 });
          }
        }
      }
      if (body.serviceId) {
        const svc = await client.query(
          `SELECT "id" FROM "services" WHERE "id" = $1 AND "isActive"`,
          [body.serviceId],
        );
        if (!svc.rows[0]) throw Object.assign(new Error("service_not_found"), { status: 422 });
      }

      let patientId = body.patientId;
      if (body.newPatient) {
        patientId = `pat_${randomBytes(9).toString("hex")}`;
        await client.query(
          `INSERT INTO "patients" ("id","tenantId","fullName","phone","updatedAt")
           VALUES ($1,$2,$3,$4, now())`,
          [patientId, tenantId, body.newPatient.fullName, body.newPatient.phone],
        );
        await client.query(
          `INSERT INTO "patient_branches" ("patientId","branchId") VALUES ($1,$2) ON CONFLICT DO NOTHING`,
          [patientId, body.branchId],
        );
        await client.query(
          `INSERT INTO "consents" ("id","tenantId","patientId","type","status","source","capturedById","withdrawnAt")
           VALUES ($1,$2,$3,'TREATMENT_COMMS',$4,'walk_in',$5,$6)`,
          [
            `consent_${randomBytes(9).toString("hex")}`, tenantId, patientId,
            body.newPatient.consentToTreatmentComms ? "GRANTED" : "WITHDRAWN",
            session.userId,
            body.newPatient.consentToTreatmentComms ? null : new Date(),
          ],
        );
      } else {
        const pat = await client.query(`SELECT "id" FROM "patients" WHERE "id" = $1`, [patientId]);
        if (!pat.rows[0]) throw Object.assign(new Error("patient_not_found"), { status: 422 });
      }

      const id = `walk_${randomBytes(9).toString("hex")}`;
      await client.query(
        `INSERT INTO "walk_ins"
         ("id","tenantId","patientId","branchId","doctorId","serviceId","status","createdById","notes")
         VALUES ($1,$2,$3,$4,$5,$6,'WAITING',$7,$8)`,
        [
          id, tenantId, patientId, body.branchId,
          body.doctorId ?? null, body.serviceId ?? null,
          session.userId, body.notes?.trim() || null,
        ],
      );
      return id;
    });
    return Response.json({ ok: true, id }, { status: 201 });
  } catch (err) {
    const e = err as Error & { status?: number };
    if (e.message.startsWith("forbidden")) {
      return Response.json({ error: "لا يمكنك التسجيل لطبيب آخر" }, { status: 403 });
    }
    if (e.status === 422) {
      return Response.json({ error: "بيانات الحضور لا تطابق سجلات العيادة" }, { status: 422 });
    }
    console.error("walk-in create failed", err);
    return Response.json({ error: "تعذّر تسجيل الحضور" }, { status: 500 });
  }
}
