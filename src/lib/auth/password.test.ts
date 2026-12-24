import { describe, expect, it } from "vitest";
import { hashPassword, verifyPassword } from "./password";

describe("password hashing", () => {
  it("accepts the matching password and rejects an old password", () => {
    const stored = hashPassword("Clinic123!");
    expect(verifyPassword("Clinic123!", stored)).toBe(true);
    expect(verifyPassword("OldPassword123!", stored)).toBe(false);
  });

  it("does not return the same hash for the same password", () => {
    expect(hashPassword("Clinic123!")).not.toBe(hashPassword("Clinic123!"));
  });
});
