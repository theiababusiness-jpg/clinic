import { randomBytes } from "node:crypto";
import { z } from "zod";
import { getCurrentSession } from "@/lib/auth/session";
import { withTenant } from "@/lib/db";
import { queueAppointmentNotification } from "@/lib/notifications/outbox";
import { assertCan, type Actor } from "@/modules/access/permissions";
import {
  APPOINTMENT_STATUSES,
  validateTransition,
  type AppointmentStatus,
} from "@/modules/appointments/state-machine";

const BodySchema = z.object({
  to: z.enum(APPOINTMENT_STATUSES),
  reason: z.string().max(500).optional(),
});

function newId(prefix: string): string {
  return `${prefix}_${randomBytes(9).toString("hex")}`;
}

export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const session = await getCurrentSession();
  if (!session?.tenantId) {
    return Response.json({ error: "يلزم تسجيل الدخول" }, { status: 401 });
  }
  const { id } = await params;

  let body: z.infer<typeof BodySchema>;
  try {
    body = BodySchema.parse(await request.json());
  } catch {
    return Response.json({ error: "طلب غير صحيح" }, { status: 400 });
  }

  const tenantId = session.tenantId;

  try {
    const newStatus = await withTenant(tenantId, async (client) => {
      const res = await client.query<{
        status: AppointmentStatus;
        branch_id: string;
        patient_id: string;
      }>(
        `SELECT "status", "branchId" AS branch_id, "patientId" AS patient_id
         FROM "appointments"
         WHERE "id" = $1 FOR UPDATE`,
        [id],
      );
      const appt = res.rows[0];
      if (!appt) throw Object.assign(new Error("not_found"), { status: 404 });

      const actor: Actor = {
        userId: session.userId,
        tenantId,
        role: session.role,
        branchIds: session.branchIds,
      };
      assertCan(actor, "appointment:transition", {
        tenantId,
        branchId: appt.branch_id,
      });

      const check = validateTransition({
        from: appt.status,
        to: body.to,
        reason: body.reason,
      });
      if (!check.ok) {
        throw Object.assign(new Error(check.error), { status: 422 });
      }

      await client.query(
        `UPDATE "appointments" SET "status" = $1, "updatedAt" = now() WHERE "id" = $2`,
        [body.to, id],
      );
      await client.query(
        `INSERT INTO "appointment_transitions" ("id","tenantId","appointmentId","fromStatus","toStatus","reason","actorId")
         VALUES ($1,$2,$3,$4,$5,$6,$7)`,
        [newId("tr"), tenantId, id, appt.status, body.to, body.reason ?? null, session.userId],
      );
      await client.query(
        `INSERT INTO "audit_logs" ("id","tenantId","userId","action","entityType","entityId","metadata")
         VALUES ($1,$2,$3,'appointment.transition','appointment',$4,$5)`,
        [
          newId("audit"),
          tenantId,
          session.userId,
          id,
          JSON.stringify({ from: appt.status, to: body.to }),
        ],
      );
      if (body.to === "CANCELLED" || body.to === "NO_SHOW") {
        await queueAppointmentNotification(client, {
          tenantId,
          patientId: appt.patient_id,
          appointmentId: id,
          code: "appointment_cancelled",
          scheduledAtUtcWall: new Date().toISOString().slice(0, 19),
        });
      }
      return body.to;
    });
    return Response.json({ ok: true, status: newStatus });
  } catch (err) {
    const e = err as Error & { status?: number };
    if (e.status === 404) {
      return Response.json({ error: "الموعد غير موجود" }, { status: 404 });
    }
    if (e.message.startsWith("forbidden") || e.message.startsWith("invalid_transition") || e.message.startsWith("reason_required") || e.message.startsWith("self_transition")) {
      const status = e.message.startsWith("forbidden") ? 403 : 422;
      const arabic =
        status === 403
          ? "ليست لديك صلاحية تغيير حالة الموعد"
          : e.message.startsWith("reason_required")
            ? "سبب الإلغاء/عدم الحضور إلزامي"
            : "هذا الانتقال غير مسموح من الحالة الحالية";
      return Response.json({ error: arabic }, { status });
    }
    console.error("transition failed", err);
    return Response.json({ error: "تعذّر تغيير الحالة حالياً" }, { status: 500 });
  }
}
