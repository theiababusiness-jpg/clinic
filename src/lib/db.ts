import { Pool, type PoolClient } from "pg";

/**
 * Runtime DB access through the NON-OWNER app role so Postgres RLS applies.
 * Prisma remains the schema/migration source of truth; application queries
 * run here inside withTenant() transactions that set app.tenant_id.
 * Server-only: never import from client components.
 */

function deriveAppConnectionString(): string | undefined {
  const owner = process.env.DATABASE_URL;
  const appPassword = process.env.CLINIC_APP_PASSWORD;
  if (!owner || !appPassword) return undefined;
  try {
    const u = new URL(owner);
    const user = decodeURIComponent(u.username);
    // Supabase pooler user is `postgres.<project-ref>`; the matching
    // non-owner role created by setup-app-role.mjs is `clinic_app.<ref>`.
    // For plain local URLs (user `clinic`/`postgres`) just use clinic_app.
    if (user.startsWith("postgres.")) {
      u.username = user.replace(/^postgres\./, "clinic_app.");
    } else {
      u.username = "clinic_app";
    }
    u.password = appPassword;
    // Supabase's transaction pooler (port 6543) breaks session-level
    // SET LOCAL used by withTenant(); prefer the session pooler port.
    if (u.port === "6543") u.port = "5432";
    return u.toString();
  } catch {
    return undefined;
  }
}

const connectionString =
  process.env.DATABASE_URL_APP ??
  deriveAppConnectionString() ??
  "postgresql://clinic_app:clinic_app123@127.0.0.1:55433/clinic_saas";

const globalForPool = globalThis as unknown as { __clinicPool?: Pool };

export const pool =
  globalForPool.__clinicPool ??
  new Pool({ connectionString, max: 10, application_name: "clinic-saas-web" });

globalForPool.__clinicPool = pool;

export type DbClient = PoolClient;

export async function withTenant<T>(
  tenantId: string,
  fn: (client: DbClient) => Promise<T>,
): Promise<T> {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    await client.query("SELECT set_config('app.tenant_id', $1, true)", [
      tenantId,
    ]);
    const result = await fn(client);
    await client.query("COMMIT");
    return result;
  } catch (err) {
    await client.query("ROLLBACK").catch(() => undefined);
    throw err;
  } finally {
    client.release();
  }
}

/**
 * Tenant-scoped read for an engineer holding an active break-glass grant.
 * The caller MUST have verified the grant (tenant + expiry) beforehand;
 * this only sets the RLS context. Server-only.
 */
export async function withTenantAsEngineer<T>(
  tenantId: string,
  fn: (client: DbClient) => Promise<T>,
): Promise<T> {
  return withTenant(tenantId, fn);
}

/** Queries on global tables (users, sessions, memberships) — no tenant RLS. */
export async function queryGlobal<T>(
  sql: string,
  params: unknown[] = [],
): Promise<T[]> {
  const res = await pool.query(sql, params);
  return res.rows as unknown as T[];
}
