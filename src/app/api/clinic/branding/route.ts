import { z } from "zod";
import { getCurrentSession } from "@/lib/auth/session";
import { withTenant } from "@/lib/db";
import { brandMeetsAa, isValidHexColor, normalizeBrandColor } from "@/lib/theme/presets";

const BodySchema = z.object({
  brandColor: z.string().min(1),
});

export async function PATCH(request: Request) {
  const session = await getCurrentSession();
  if (!session?.tenantId) {
    return Response.json({ error: "يلزم تسجيل الدخول" }, { status: 401 });
  }
  if (session.role !== "OWNER" && session.role !== "CLINIC_ADMIN") {
    return Response.json({ error: "تغيير هوية العيادة للمالك/المدير فقط" }, { status: 403 });
  }
  let body: z.infer<typeof BodySchema>;
  try {
    body = BodySchema.parse(await request.json());
  } catch {
    return Response.json({ error: "لون غير صالح" }, { status: 400 });
  }
  if (!isValidHexColor(body.brandColor)) {
    return Response.json({ error: "يجب أن يكون اللون بصيغة #RRGGBB" }, { status: 422 });
  }
  const color = normalizeBrandColor(body.brandColor);
  if (!brandMeetsAa(color)) {
    return Response.json(
      { error: "هذا اللون لا يحقق تبايناً كافياً مع النص الأبيض (WCAG AA ‏4.5:1) — اختر درجة أعمق" },
      { status: 422 },
    );
  }

  const tenantId = session.tenantId;
  await withTenant(tenantId, async (client) => {
    await client.query(
      `UPDATE "tenants" SET "brand_color" = $2 WHERE "id" = $1`,
      [tenantId, color],
    );
  });
  return Response.json({ ok: true, brandColor: color });
}
