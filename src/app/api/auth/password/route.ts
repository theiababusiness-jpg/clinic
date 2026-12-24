import { z } from "zod";
import { getCurrentSession } from "@/lib/auth/session";
import { hashPassword, verifyPassword } from "@/lib/auth/password";
import { queryGlobal } from "@/lib/db";

const BodySchema = z.object({
  currentPassword: z.string().min(1).max(200),
  newPassword: z.string().min(8).max(200),
});

interface PasswordRow {
  password_hash: string | null;
  email: string;
}

export async function POST(request: Request) {
  const session = await getCurrentSession();
  if (!session) {
    return Response.json({ error: "يجب تسجيل الدخول أولاً" }, { status: 401 });
  }

  let body: z.infer<typeof BodySchema>;
  try {
    body = BodySchema.parse(await request.json());
  } catch {
    return Response.json(
      { error: "كلمة المرور الحالية مطلوبة وكلمة المرور الجديدة من 8 أحرف على الأقل" },
      { status: 400 },
    );
  }

  if (body.currentPassword === body.newPassword) {
    return Response.json(
      { error: "كلمة المرور الجديدة يجب أن تختلف عن الحالية" },
      { status: 400 },
    );
  }

  try {
    const rows = await queryGlobal<PasswordRow>(
      `SELECT "passwordHash" AS password_hash, "email"
       FROM "users"
       WHERE "id" = $1`,
      [session.userId],
    );
    const user = rows[0];
    if (!user) {
      console.warn("password change: authenticated user not found");
      return Response.json({ error: "تعذّر العثور على الحساب" }, { status: 404 });
    }
    if (!user.password_hash || !verifyPassword(body.currentPassword, user.password_hash)) {
      console.warn("password change: current password comparison failed");
      return Response.json({ error: "كلمة المرور الحالية غير صحيحة" }, { status: 401 });
    }

    await queryGlobal(
      `UPDATE "users"
       SET "passwordHash" = $1
       WHERE "id" = $2`,
      [hashPassword(body.newPassword), session.userId],
    );
    console.info("password change: current password replaced for authenticated user");
    return Response.json({ ok: true });
  } catch (error) {
    console.error("password change failed", error);
    return Response.json({ error: "تعذّر تغيير كلمة المرور حالياً" }, { status: 500 });
  }
}
