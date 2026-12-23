export const ROLES = [
  "OWNER",
  "CLINIC_ADMIN",
  "RECEPTION",
  "DOCTOR",
  "LAB",
  "PATIENT",
  "PLATFORM_ENGINEER",
] as const;

export type Role = (typeof ROLES)[number];

export const ACTIONS = [
  "appointment:create",
  "appointment:read",
  "appointment:transition",
  "patient:create",
  "patient:read",
  "clinical:read",
  "clinical:write",
  "clinical:sign",
  "lab:result:write",
  "service:manage",
  "schedule:manage",
  "consent:manage",
  "export:data",
  "platform:manage-tenants",
] as const;

export type Action = (typeof ACTIONS)[number];

export interface Actor {
  userId: string;
  tenantId: string | null;
  role: Role;
  /** Empty array for OWNER/CLINIC_ADMIN means all branches of the tenant. */
  branchIds: readonly string[];
  /** Set only for PATIENT actors linked to a patient record. */
  patientRecordId?: string | null;
  /** Temporary engineer access granted by the clinic, with an expiry. */
  breakGlass?: { tenantId: string; expiresAt: Date } | null;
}

export interface Resource {
  tenantId: string;
  branchId?: string | null;
  patientId?: string | null;
}

const MATRIX: Record<Role, ReadonlySet<Action>> = {
  OWNER: new Set(ACTIONS.filter((a) => a !== "platform:manage-tenants")),
  CLINIC_ADMIN: new Set(
    ACTIONS.filter(
      (a) => a !== "platform:manage-tenants" && a !== "clinical:sign",
    ),
  ),
  RECEPTION: new Set([
    "appointment:create",
    "appointment:read",
    "appointment:transition",
    "patient:create",
    "patient:read",
    "consent:manage",
  ]),
  DOCTOR: new Set([
    "appointment:read",
    "appointment:transition",
    "patient:read",
    "clinical:read",
    "clinical:write",
    "clinical:sign",
    "lab:result:write",
    "schedule:manage",
  ]),
  LAB: new Set(["lab:result:write", "appointment:read"]),
  PATIENT: new Set(["patient:read", "appointment:read"]),
  PLATFORM_ENGINEER: new Set(["platform:manage-tenants"]),
};

function tenantAllows(actor: Actor, action: Action, resource: Resource, now: Date): boolean {
  if (action === "platform:manage-tenants") {
    return actor.role === "PLATFORM_ENGINEER";
  }
  if (actor.tenantId !== resource.tenantId) {
    // Engineer break-glass: read-only (patient directory + clinical
    // timeline), only for the granted tenant, only until expiry.
    if (
      actor.role === "PLATFORM_ENGINEER" &&
      (action === "clinical:read" || action === "patient:read") &&
      actor.breakGlass?.tenantId === resource.tenantId &&
      actor.breakGlass.expiresAt > now
    ) {
      return true;
    }
    return false;
  }
  return true;
}

function branchAllows(actor: Actor, resource: Resource): boolean {
  if (!resource.branchId) return true;
  if (actor.role === "OWNER" || actor.role === "CLINIC_ADMIN") return true;
  return actor.branchIds.includes(resource.branchId);
}

export function can(
  actor: Actor,
  action: Action,
  resource: Resource,
  now: Date = new Date(),
): boolean {
  if (!tenantAllows(actor, action, resource, now)) return false;
  // Active break-glass is the only way an engineer may read patient data.
  if (
    actor.role === "PLATFORM_ENGINEER" &&
    (action === "clinical:read" || action === "patient:read") &&
    actor.breakGlass?.tenantId === resource.tenantId &&
    actor.breakGlass.expiresAt > now
  ) {
    return true;
  }
  if (!MATRIX[actor.role].has(action)) return false;
  if (actor.role === "PATIENT") {
    return (
      !!actor.patientRecordId &&
      resource.patientId === actor.patientRecordId
    );
  }
  return branchAllows(actor, resource);
}

export function assertCan(
  actor: Actor,
  action: Action,
  resource: Resource,
  now: Date = new Date(),
): void {
  if (!can(actor, action, resource, now)) {
    throw new Error(`forbidden:${actor.role}:${action}`);
  }
}
