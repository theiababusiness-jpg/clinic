import { describe, expect, it } from "vitest";
import { validateTransition } from "./state-machine";

describe("appointment state machine (server-side rules)", () => {
  it("allows the normal visit chain", () => {
    expect(validateTransition({ from: "BOOKED", to: "CONFIRMED" }).ok).toBe(true);
    expect(validateTransition({ from: "CONFIRMED", to: "ARRIVED" }).ok).toBe(true);
    expect(validateTransition({ from: "ARRIVED", to: "WAITING" }).ok).toBe(true);
    expect(validateTransition({ from: "WAITING", to: "IN_CONSULTATION" }).ok).toBe(true);
    expect(validateTransition({ from: "IN_CONSULTATION", to: "COMPLETED" }).ok).toBe(true);
  });

  it("rejects skipping steps", () => {
    expect(validateTransition({ from: "BOOKED", to: "COMPLETED" }).ok).toBe(false);
    expect(validateTransition({ from: "BOOKED", to: "IN_CONSULTATION" }).ok).toBe(false);
  });

  it("requires a reason for cancellation and no-show", () => {
    expect(validateTransition({ from: "CONFIRMED", to: "CANCELLED" }).ok).toBe(false);
    expect(
      validateTransition({ from: "CONFIRMED", to: "CANCELLED", reason: "patient_request" }).ok,
    ).toBe(true);
    expect(validateTransition({ from: "CONFIRMED", to: "NO_SHOW", reason: "  " }).ok).toBe(false);
  });

  it("terminal states have no outgoing transitions", () => {
    for (const from of ["COMPLETED", "CANCELLED", "NO_SHOW"] as const) {
      expect(validateTransition({ from, to: "CONFIRMED" }).ok).toBe(false);
    }
  });

  it("rejects self transitions", () => {
    expect(validateTransition({ from: "WAITING", to: "WAITING" }).ok).toBe(false);
  });
});
