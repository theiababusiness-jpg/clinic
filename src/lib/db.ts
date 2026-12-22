import { Pool, type PoolClient } from "pg";

/**
 * Runtime DB access through the NON-OWNER app role so Postgres RLS applies.
 * Prisma remains the schema/migration source of truth; application queries
 * run here inside withTenant() transactions that set app.tenant_id.
 * Server-only: never import from client components.
 */

const connectionString =
  process.env.DATABASE_URL_APP ??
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

/** Queries on global tables (users, sessions, memberships) — no tenant RLS. */
export async function queryGlobal<T>(
  sql: string,
  params: unknown[] = [],
): Promise<T[]> {
  const res = await pool.query(sql, params);
  return res.rows as unknown as T[];
}
