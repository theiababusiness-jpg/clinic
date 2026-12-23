import { z } from "zod";
import { hashPassword } from "@/lib/auth/password";
import { queryGlobal } from "@/lib/db";
import { requireEngineer } from "../guard";

const BodySchema = z.object({
  slug: z.string().regex(/^[a-z0-9][a-z0-9-]{2,40}$/),
  nameAr: z.string().min(2).max(200),
  nameEn: z.string().min(2).max(200),
  brandColor: z.string().regex(/^#[0-9a-fA-F]{6}$/).default("#0f766e"),
  branchSlug: z.string().regex(/^[a-z0-9][a-z0-9-]{1,40}$/).default("main"),
  branchNameAr: z.string().min(2).max(200),
  branchNameEn: z.string().min(2).max(200),
  ownerName: z.string().min(2).max(200),
  ownerEmail: z.email(),
  ownerPassword: z.string().min(8).max(200),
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
    return Response.json({ error: "بيانات العيادة غير صحيحة" }, { status: 400 });
  }
  try {
    const rows = await queryGlobal<{ result: unknown }>(
      `SELECT platform_create_clinic($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) AS result`,
      [
        body.slug, body.nameAr, body.nameEn, body.brandColor,
        body.branchSlug, body.branchNameAr, body.branchNameEn,
        body.ownerEmail.toLowerCase(), body.ownerName, hashPassword(body.ownerPassword),
      ],
    );
    return Response.json({ ok: true, ...(rows[0].result as object) }, { status: 201 });
  } catch (err) {
    const e = err as Error & { code?: string };
    if (e.code === "23505") {
      return Response.json({ error: "معرّف العيادة (slug) مستخدم مسبقاً" }, { status: 409 });
    }
    console.error("platform create clinic failed", err);
    return Response.json({ error: "تعذّر إنشاء العيادة" }, { status: 500 });
  }
}
