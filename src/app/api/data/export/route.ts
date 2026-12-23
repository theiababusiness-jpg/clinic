import { z } from "zod";
import { actorFromSession } from "@/lib/auth/actor";
import { getCurrentSession } from "@/lib/auth/session";
import { withTenant } from "@/lib/db";
import { toCsv } from "@/lib/data-transfer/csv";
import { assertCan } from "@/modules/access/permissions";

const QuerySchema = z.object({
  kind: z.enum(["patients", "appointments", "payments", "plans"]),
});

type Kind = z.infer<typeof QuerySchema>["kind"];

const HEADERS: Record<Kind, string[]> = {
  patients: ["id", "fullName", "phone", "email", "nationalId", "birthDate", "gender", "isMinor", "guardianName", "guardianPhone", "createdAt"],
  appointments: ["id", "patientId", "doctorId", "serviceId", "branchId", "startsAt", "endsAt", "status", "priceSnapshot", "currency"],
  payments: ["id", "patientId", "planId", "invoiceId", "amount", "kind", "method", "reference", "receivedAt"],
  plans: ["id", "patientId", "titleAr", "status", "totalAmount", "currency", "createdAt"],
};

export async function GET(request: Request) {
  const session = await getCurrentSession();
  if (!session?.tenantId) {
    return Response.json({ error: "يلزم تسجيل الدخول" }, { status: 401 });
  }
  const parsed = QuerySchema.safeParse({ kind: new URL(request.url).searchParams.get("kind") });
  if (!parsed.success) {
    return Response.json({ error: "نوع التصدير غير صحيح" }, { status: 400 });
  }
  const kind = parsed.data.kind;
  const tenantId = session.tenantId;

  try {
    assertCan(actorFromSession(session), "export:data", { tenantId });
  } catch {
    return Response.json({ error: "التصدير من صلاحيات المالك/المدير فقط" }, { status: 403 });
  }
  if (session.role !== "OWNER" && session.role !== "CLINIC_ADMIN") {
    return Response.json({ error: "التصدير من صلاحيات المالك/المدير فقط" }, { status: 403 });
  }

  const rows = await withTenant(tenantId, async (client) => {
    if (kind === "patients") {
      const res = await client.query(
        `SELECT "id", "fullName", "phone", "email", "nationalId", "birthDate"::text AS "birthDate",
                "gender", "isMinor", "guardianName", "guardianPhone", "createdAt"::text AS "createdAt"
         FROM "patients" ORDER BY "createdAt" ASC LIMIT 10000`,
      );
      return res.rows;
    }
    if (kind === "appointments") {
      const res = await client.query(
        `SELECT "id", "patientId", "doctorId", "serviceId", "branchId",
                "startsAt"::text AS "startsAt", "endsAt"::text AS "endsAt", "status",
                "priceSnapshot"::text AS "priceSnapshot", "currency"
         FROM "appointments" ORDER BY "startsAt" ASC LIMIT 10000`,
      );
      return res.rows;
    }
    if (kind === "payments") {
      const res = await client.query(
        `SELECT "id", "patientId", "planId", "invoiceId", "amount"::text AS "amount",
                "kind", "method", "reference", "receivedAt"::text AS "receivedAt"
         FROM "payments" ORDER BY "receivedAt" ASC LIMIT 10000`,
      );
      return res.rows;
    }
    const res = await client.query(
      `SELECT "id", "patientId", "titleAr", "status", "totalAmount"::text AS "totalAmount",
              "currency", "createdAt"::text AS "createdAt"
       FROM "treatment_plans" ORDER BY "createdAt" ASC LIMIT 10000`,
    );
    return res.rows;
  });

  const csv = `\uFEFF${toCsv(HEADERS[kind], rows as Record<string, unknown>[])}`;
  return new Response(csv, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="clinic-${kind}-export.csv"`,
      "Cache-Control": "private, no-store",
    },
  });
}
