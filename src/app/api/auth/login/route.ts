import { z } from "zod";
import { verifyPassword } from "@/lib/auth/password";
import { createSession, setSessionCookie } from "@/lib/auth/session";
import { queryGlobal } from "@/lib/db";

const BodySchema = z.object({
  email: z.email(),
  password: z.string().min(1),
});

interface UserRow {
  id: string;
  password_hash: string | null;
  is_platform_engineer: boolean;
}

interface MembershipRow {
  tenant_id: string;
}

export async function POST(request: Request) {
  let parsed: z.infer<typeof BodySchema>;
  try {
    parsed = BodySchema.parse(await request.json());
  } catch {
    return Response.json(
      { error: "بيانات الدخول غير صحيحة" },
      { status: 400 },
    );
  }

  try {
    const users = await queryGlobal<UserRow>(
      `SELECT "id", "passwordHash" AS password_hash,
              "isPlatformEngineer" AS is_platform_engineer
       FROM "users" WHERE "email" = $1`,
      [parsed.email.toLowerCase()],
    );
    const user = users[0];
    if (!user?.password_hash || !verifyPassword(parsed.password, user.password_hash)) {
      return Response.json(
        { error: "بيانات الدخول غير صحيحة" },
        { status: 401 },
      );
    }

    let tenantId: string | null = null;
    if (!user.is_platform_engineer) {
      const memberships = await queryGlobal<MembershipRow>(
        `SELECT resolve_first_tenant($1) AS tenant_id`,
        [user.id],
      );
      tenantId = memberships[0]?.tenant_id ?? null;
      if (!tenantId) {
        return Response.json(
          { error: "لا توجد صلاحية دخول لأي عيادة لهذا الحساب" },
          { status: 403 },
        );
      }
    }

    const token = await createSession({ userId: user.id, tenantId });
    await setSessionCookie(token);
    return Response.json({ ok: true, tenantId });
  } catch (err) {
    console.error("login failed", err);
    return Response.json(
      { error: "تعذّر تسجيل الدخول حالياً، حاول لاحقاً" },
      { status: 500 },
    );
  }
}
