import { describe, expect, it } from "vitest";
import {
  addMinutesToUtcWall,
  hhmmToMinutes,
  riyadhLocalToUtcWall,
  weekdayOfRiyadhDate,
} from "./booking-window";

describe("Riyadh booking window helpers", () => {
  it("converts local wall time to UTC wall (UTC+3)", () => {
    expect(riyadhLocalToUtcWall("2026-12-24", "11:00")).toBe("2026-12-24T08:00:00");
    expect(riyadhLocalToUtcWall("2026-12-24", "09:30")).toBe("2026-12-24T06:30:00");
  });

  it("adds duration across the hour", () => {
    expect(addMinutesToUtcWall("2026-12-24T08:00:00", 45)).toBe("2026-12-24T08:45:00");
  });

  it("computes weekday for a Riyadh date (2026-12-24 is Thursday)", () => {
    expect(weekdayOfRiyadhDate("2026-12-24")).toBe(4);
  });

  it("parses HH:MM to minutes", () => {
    expect(hhmmToMinutes("09:30")).toBe(570);
  });
});
