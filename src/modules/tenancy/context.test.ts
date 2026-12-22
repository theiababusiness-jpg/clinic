import { describe, expect, it } from "vitest";
import { getTenantContext, runWithTenant } from "./context";

describe("tenant context", () => {
  it("exposes the context inside the run and throws outside it", async () => {
    expect(() => getTenantContext()).toThrow("tenant_context_missing");
    const inside = await runWithTenant(
      { tenantId: "t1", userId: "u1", role: "RECEPTION" },
      async () => getTenantContext().tenantId,
    );
    expect(inside).toBe("t1");
  });
});
