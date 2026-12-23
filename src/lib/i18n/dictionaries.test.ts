import { describe, expect, it } from "vitest";
import {
  DICTIONARIES,
  dirFor,
  isLocale,
  t,
} from "./dictionaries";

describe("i18n dictionaries", () => {
  it("ar and en have identical keys", () => {
    expect(Object.keys(DICTIONARIES.en).sort()).toEqual(
      Object.keys(DICTIONARIES.ar).sort(),
    );
  });

  it("directions are correct per locale", () => {
    expect(dirFor("ar")).toBe("rtl");
    expect(dirFor("en")).toBe("ltr");
  });

  it("validates locales strictly", () => {
    expect(isLocale("ar")).toBe(true);
    expect(isLocale("en")).toBe(true);
    expect(isLocale("fr")).toBe(false);
    expect(isLocale(undefined)).toBe(false);
  });

  it("translates a nav key in both languages", () => {
    expect(t("ar", "nav.today")).toContain("اليوم");
    expect(t("en", "nav.today")).toContain("schedule");
  });
});
