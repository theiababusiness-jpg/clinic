import { createHash, randomBytes } from "node:crypto";
import { cookies } from "next/headers";
import { queryGlobal, withTenant } from "@/lib/db";
import type { Role } from "@/modules/access/permissions";

export const SESSION_COOKIE = "clinic_session";
const SESSION_DAYS = 7;

export interface BreakGlassInfo {
  tenantId: string;
  expiresAt: Date;
}

export interface CurrentSession {
  userId: string;
  email: string;
  name: string;
  tenantId: string | null;
  tenantNameAr: string | null;
  role: Role;
  branchIds: string[];
  patientRecordId: string | null;
  /** Active, unexpired break-glass grant (engineers only). */
  breakGlass: BreakGlassInfo | null;
}

interface SessionRow {
  user_id: string;
  email: string;
  name: string;
  is_platform_engineer: boolean;
  tenant_id: string | null;
  tenant_name_ar: string | null;
  role: Role | null;
  branch_ids: string[] | null;
  patient_id: string | null;
}

export function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

export async function createSession(input: {
  userId: string;
  tenantId: string | null;
}): Promise<string> {
  const token = randomBytes(32).toString("hex");
  const expiresAt = new Date(Date.now() + SESSION_DAYS * 24 * 3600 * 1000);
  await queryGlobal(
    `INSERT INTO "sessions" ("id","tokenHash","userId","tenantId","expiresAt")
     VALUES ($1,$2,$3,$4,$5)`,
    [
      `ses_${randomBytes(9).toString("hex")}`,
      hashToken(token),
      input.userId,
      input.tenantId,
      expiresAt.toISOString(),
    ],
  );
  return token;
}

export async function setSessionCookie(token: string): Promise<void> {
  const jar = await cookies();
  jar.set(SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    secure: process.env.NODE_ENV === "production",
    maxAge: SESSION_DAYS * 24 * 3600,
  });
}

export async function clearSessionCookie(): Promise<void> {
  const jar = await cookies();
  jar.delete(SESSION_COOKIE);
}

export async function revokeCurrentSession(): Promise<void> {
  const jar = await cookies();
  const token = jar.get(SESSION_COOKIE)?.value;
  if (token) {
    await queryGlobal(
      `UPDATE "sessions" SET "revokedAt" = now() WHERE "tokenHash" = $1 AND "revokedAt" IS NULL`,
      [hashToken(token)],
    );
  }
  jar.delete(SESSION_COOKIE);
}

/** Resolves the DB session + membership role. Returns null when signed out. */
export async function getCurrentSession(): Promise<CurrentSession | null> {
  const jar = await cookies();
  const token = jar.get(SESSION_COOKIE)?.value;
  if (!token) return null;

  // Step 1 (global tables only): validate token -> user + tenant id.
  const rows = await queryGlobal<SessionRow>(
    `SELECT u."id" AS user_id, u."email", u."name",
            u."isPlatformEngineer" AS is_platform_engineer,
            s."tenantId" AS tenant_id, NULL AS tenant_name_ar,
            NULL AS role, NULL AS branch_ids, NULL AS patient_id
     FROM "sessions" s
     JOIN "users" u ON u."id" = s."userId"
     WHERE s."tokenHash" = $1
       AND s."revokedAt" IS NULL
       AND s."expiresAt" > now()::timestamp`,
    [hashToken(token)],
  );
  const row = rows[0];
  if (!row) return null;

  if (row.is_platform_engineer) {
    // Resolve the active break-glass grant (if any) for this engineer.
    let breakGlass: BreakGlassInfo | null = null;
    try {
      const grantRows = await queryGlobal<{
        grant: { tenantId: string; expiresAt: string } | null;
      }>(`SELECT active_break_glass_for_user($1) AS grant`, [row.user_id]);
      const grant = grantRows[0]?.grant;
      if (grant?.tenantId && grant.expiresAt) {
        const expiresAt = new Date(`${grant.expiresAt}Z`);
        if (expiresAt.getTime() > Date.now()) {
          breakGlass = { tenantId: grant.tenantId, expiresAt };
        }
      }
    } catch {
      breakGlass = null;
    }
    return {
      userId: row.user_id,
      email: row.email,
      name: row.name,
      tenantId: breakGlass?.tenantId ?? null,
      tenantNameAr: null,
      role: "PLATFORM_ENGINEER",
      branchIds: [],
      patientRecordId: null,
      breakGlass,
    };
  }

  if (!row.tenant_id) return null;

  // Step 2 (inside tenant RLS context): membership role + tenant name.
  const tenantId = row.tenant_id;
  const userId = row.user_id;
  const { role, branchIds, tenantNameAr, patientRecordId } = await withTenant(
    tenantId,
    async (client) => {
      const membership = await client.query<{
        role: Role;
        branch_ids: string[] | null;
        patient_id: string | null;
      }>(
        `SELECT "role", "branchIds" AS branch_ids, "patientId" AS patient_id
         FROM "memberships"
         WHERE "userId" = $1 AND "tenantId" = $2`,
        [userId, tenantId],
      );
      const tenant = await client.query<{ name_ar: string }>(
        `SELECT "name_ar" FROM "tenants" WHERE "id" = $1`,
        [tenantId],
      );
      return {
        role: membership.rows[0]?.role ?? "PATIENT",
        branchIds: membership.rows[0]?.branch_ids ?? [],
        tenantNameAr: tenant.rows[0]?.name_ar ?? null,
        patientRecordId: membership.rows[0]?.patient_id ?? null,
      };
    },
  );

  return {
    userId: row.user_id,
    email: row.email,
    name: row.name,
    tenantId,
    tenantNameAr,
    role,
    branchIds,
    patientRecordId,
    breakGlass: null,
  };
}
