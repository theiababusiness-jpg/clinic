import { describe, expect, it } from "vitest";
import {
  BRAND_PRESETS,
  brandMeetsAa,
  contrastRatio,
  isValidHexColor,
} from "./presets";

describe("brand presets", () => {
  it("all presets pass WCAG AA with white text", () => {
    for (const preset of BRAND_PRESETS) {
      expect(brandMeetsAa(preset.color), preset.id).toBe(true);
    }
  });

  it("validates hex format strictly", () => {
    expect(isValidHexColor("#0f766e")).toBe(true);
    expect(isValidHexColor("0f766e")).toBe(false);
    expect(isValidHexColor("#fff")).toBe(false);
    expect(isValidHexColor("#gggggg")).toBe(false);
  });

  it("contrast ratio is symmetric and bounded", () => {
    expect(contrastRatio("#000000", "#ffffff")).toBeCloseTo(21, 1);
    expect(contrastRatio("#ffffff", "#000000")).toBeCloseTo(21, 1);
  });
});
