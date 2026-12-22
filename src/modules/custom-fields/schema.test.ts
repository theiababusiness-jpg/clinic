import { describe, expect, it } from "vitest";
import { validateCustomFields } from "./schema";
import {
  DENTAL_TEMPLATE,
  PHYSIOTHERAPY_TEMPLATE,
} from "@/modules/specialties/templates";

describe("specialty custom fields over one core", () => {
  it("accepts a valid dental encounter shape", () => {
    const result = validateCustomFields(DENTAL_TEMPLATE.encounterCustomFields, {
      toothNumber: 16,
      painScale: "moderate",
    });
    expect(result.ok).toBe(true);
  });

  it("rejects missing required fields", () => {
    const result = validateCustomFields(DENTAL_TEMPLATE.encounterCustomFields, {
      toothNumber: 16,
    });
    expect(result.ok).toBe(false);
    expect(result.errors).toContain("required:painScale");
  });

  it("rejects a physiotherapy field leaking into a dental schema", () => {
    const result = validateCustomFields(DENTAL_TEMPLATE.encounterCustomFields, {
      toothNumber: 16,
      painScale: "mild",
      sessionNumber: 3,
    });
    expect(result.ok).toBe(false);
    expect(result.errors).toContain("unknown_field:sessionNumber");
  });

  it("accepts a valid physiotherapy shape on the same core validation", () => {
    const result = validateCustomFields(
      PHYSIOTHERAPY_TEMPLATE.encounterCustomFields,
      { sessionNumber: 3, rangeOfMotion: "0-90" },
    );
    expect(result.ok).toBe(true);
  });

  it("rejects wrong types and invalid select options", () => {
    expect(
      validateCustomFields(DENTAL_TEMPLATE.encounterCustomFields, {
        toothNumber: "sixteen",
        painScale: "mild",
      }).ok,
    ).toBe(false);
    expect(
      validateCustomFields(DENTAL_TEMPLATE.encounterCustomFields, {
        toothNumber: 16,
        painScale: "extreme",
      }).errors,
    ).toContain("invalid_value:painScale");
  });
});
