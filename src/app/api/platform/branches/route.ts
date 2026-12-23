import { z } from "zod";
import { queryGlobal } from "@/lib/db";
import { requireEngineer } from "../guard";

const BodySchema = z.object({
  tenantId: z.string().min(1),
  slug: z.string().regex(/^[a-z0-9][a-z0-9-]{1,40}$/),
  nameAr: z.string().min(2).max(200),
  nameEn: z.string().min(2).max(200),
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
    return Response.json({ error: "بيانات الفرع غير صحيحة" }, { status: 400 });
  }
  try {
    const rows = await queryGlobal<{ result: { id: string } }>(
      `SELECT platform_create_branch($1,$2,$3,$4) AS result`,
      [body.tenantId, body.slug, body.nameAr, body.nameEn],
    );
    return Response.json({ ok: true, id: rows[0].result.id }, { status: 201 });
  } catch (err) {
    const e = err as Error & { code?: string; message?: string };
    if (e.code === "23505") {
      return Response.json({ error: "معرّف الفرع مستخدم في هذه العيادة" }, { status: 409 });
    }
    if (e.message?.includes("tenant_not_found")) {
      return Response.json({ error: "العيادة غير موجودة" }, { status: 404 });
    }
    console.error("platform create branch failed", err);
    return Response.json({ error: "تعذّر إنشاء الفرع" }, { status: 500 });
  }
}
