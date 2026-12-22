import { AsyncLocalStorage } from "node:async_hooks";
import type { Role } from "@/modules/access/permissions";

export interface TenantContext {
  tenantId: string;
  userId: string;
  role: Role;
}

/**
 * Server-only request context. Every DB query in tenant tables must run
 * inside runWithTenant so RLS (app.tenant_id) and audit data stay consistent.
 * Never trust a tenant id sent by the client without checking membership.
 */
const storage = new AsyncLocalStorage<TenantContext>();

export function runWithTenant<T>(ctx: TenantContext, fn: () => Promise<T>): Promise<T> {
  return storage.run(ctx, fn);
}

export function getTenantContext(): TenantContext {
  const ctx = storage.getStore();
  if (!ctx) throw new Error("tenant_context_missing");
  return ctx;
}
