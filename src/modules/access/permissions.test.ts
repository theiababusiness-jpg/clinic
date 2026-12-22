import { describe, expect, it } from "vitest";
import { can, type Actor } from "./permissions";

const tenantA = "tenant-a";
const tenantB = "tenant-b";

function actor(partial: Partial<Actor>): Actor {
  return {
    userId: "u1",
    tenantId: tenantA,
    role: "RECEPTION",
    branchIds: ["branch-1"],
    ...partial,
  };
}

describe("permission matrix: role x branch x tenant", () => {
  it("denies every cross-tenant access, even for owners", () => {
    const owner = actor({ role: "OWNER", branchIds: [] });
    expect(can(owner, "patient:read", { tenantId: tenantB })).toBe(false);
    expect(can(owner, "patient:read", { tenantId: tenantA })).toBe(true);
  });

  it("scopes doctors to their branches", () => {
    const doctor = actor({ role: "DOCTOR" });
    expect(
      can(doctor, "clinical:read", { tenantId: tenantA, branchId: "branch-1" }),
    ).toBe(true);
    expect(
      can(doctor, "clinical:read", { tenantId: tenantA, branchId: "branch-2" }),
    ).toBe(false);
  });

  it("lab can write results but cannot read the full clinical record", () => {
    const lab = actor({ role: "LAB" });
    expect(can(lab, "lab:result:write", { tenantId: tenantA, branchId: "branch-1" })).toBe(true);
    expect(can(lab, "clinical:read", { tenantId: tenantA, branchId: "branch-1" })).toBe(false);
  });

  it("reception cannot sign clinical records", () => {
    const reception = actor({ role: "RECEPTION" });
    expect(can(reception, "clinical:sign", { tenantId: tenantA, branchId: "branch-1" })).toBe(false);
    expect(can(reception, "appointment:create", { tenantId: tenantA, branchId: "branch-1" })).toBe(true);
  });

  it("patient sees only their own record", () => {
    const patient = actor({ role: "PATIENT", branchIds: [], patientRecordId: "p1" });
    expect(can(patient, "patient:read", { tenantId: tenantA, patientId: "p1" })).toBe(true);
    expect(can(patient, "patient:read", { tenantId: tenantA, patientId: "p2" })).toBe(false);
    expect(can(patient, "clinical:write", { tenantId: tenantA, patientId: "p1" })).toBe(false);
  });

  it("engineer has no patient-data access without an active break-glass grant", () => {
    const engineer = actor({ role: "PLATFORM_ENGINEER", tenantId: null, branchIds: [] });
    const now = new Date("2026-12-23T10:00:00Z");
    expect(can(engineer, "clinical:read", { tenantId: tenantA }, now)).toBe(false);

    const granted = actor({
      role: "PLATFORM_ENGINEER",
      tenantId: null,
      branchIds: [],
      breakGlass: { tenantId: tenantA, expiresAt: new Date("2026-12-23T11:00:00Z") },
    });
    expect(can(granted, "clinical:read", { tenantId: tenantA }, now)).toBe(true);
    expect(can(granted, "clinical:read", { tenantId: tenantB }, now)).toBe(false);

    const expired = actor({
      ...granted,
      breakGlass: { tenantId: tenantA, expiresAt: new Date("2026-12-23T09:00:00Z") },
    });
    expect(can(expired, "clinical:read", { tenantId: tenantA }, now)).toBe(false);
  });
});
