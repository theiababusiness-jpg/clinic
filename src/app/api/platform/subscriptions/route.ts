import { z } from "zod";
import { queryGlobal } from "@/lib/db";
import { requireEngineer } from "../guard";

const BodySchema = z.object({
  tenantId: z.string().min(1),
  status: z.enum(["TRIAL", "ACTIVE", "PAST_DUE", "CANCELLED"]),
  planCode: z.string().min(1).max(60).optional(),
  // ISO date string for period end; null clears it.
  currentPeriodEnd: z.string().datetime().nullable().optional(),
});

export async function PATCH(request: Request) {
  const session = await requireEngineer();
  if (!session) {
    return Response.json({ error: "هذه العملية لمهندس المنصة فقط" }, { status: 403 });
  }
  let body: z.infer<typeof BodySchema>;
  try {
    body = BodySchema.parse(await request.json());
  } catch {
    return Response.json({ error: "بيانات الاشتراك غير صحيحة" }, { status: 400 });
  }
  try {
    const rows = await queryGlobal<{ result: unknown }>(
      `SELECT platform_update_subscription($1,$2,$3,$4) AS result`,
      [
        body.tenantId,
        body.status,
        body.planCode ?? null,
        body.currentPeriodEnd ?? null,
      ],
    );
    return Response.json({ ok: true, ...(rows[0].result as object) });
  } catch (err) {
    const e = err as Error & { message?: string };
    if (e.message?.includes("subscription_not_found")) {
      return Response.json({ error: "لا اشتراك لهذه العيادة" }, { status: 404 });
    }
    console.error("subscription update failed", err);
    return Response.json({ error: "تعذّر تحديث الاشتراك" }, { status: 500 });
  }
}
