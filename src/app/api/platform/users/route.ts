import { z } from "zod";
import { hashPassword } from "@/lib/auth/password";
import { queryGlobal } from "@/lib/db";
import { requireEngineer } from "../guard";

const BodySchema = z.object({
  tenantId: z.string().min(1),
  email: z.email(),
  name: z.string().min(2).max(200),
  password: z.string().min(8).max(200),
  role: z.enum(["OWNER", "CLINIC_ADMIN", "RECEPTION", "DOCTOR", "LAB", "PATIENT"]),
  branchIds: z.array(z.string()).default([]),
  patientId: z.string().min(1).optional(),
});

export async function POST(request: Request) {
  const session = await requireEngineer();
  if (!session) {
    return Response.json({ error: "هذه العملية لمهندس المنصة فقط" }, { status: 403 });
  }
  let body: z.infer<typeof BodySchema>;
  try {
    body = BodySchema.parse(await request.json());
  } catch {
    return Response.json({ error: "بيانات المستخدم غير صحيحة" }, { status: 400 });
  }
  try {
    const rows = await queryGlobal<{ result: { userId: string } }>(
      `SELECT platform_create_user($1,$2,$3,$4,$5,$6,$7) AS result`,
      [
        body.tenantId,
        body.email.toLowerCase(),
        body.name,
        hashPassword(body.password),
        body.role,
        body.branchIds,
        body.patientId ?? null,
      ],
    );
    return Response.json({ ok: true, userId: rows[0].result.userId }, { status: 201 });
  } catch (err) {
    const e = err as Error & { message?: string };
    if (e.message?.includes("tenant_not_found") || e.message?.includes("branch_not_in_tenant") || e.message?.includes("patient_not_in_tenant")) {
      return Response.json({ error: "العيادة أو الفرع أو المريض ليس ضمن هذه العيادة" }, { status: 422 });
    }
    console.error("platform create user failed", err);
    return Response.json({ error: "تعذّر إنشاء المستخدم" }, { status: 500 });
  }
}
