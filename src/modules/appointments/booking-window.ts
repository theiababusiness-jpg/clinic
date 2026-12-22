/**
 * Saudi clinic-local (Asia/Riyadh, fixed UTC+3, no DST) wall-time helpers.
 * Appointment TIMESTAMP columns store UTC wall values; these helpers convert
 * a clinic-local date/time to/from that UTC wall representation.
 */

export function riyadhToday(): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Riyadh",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
}

/** "2026-12-24" + "11:00" (Riyadh) -> "2026-12-24T08:00:00" (UTC wall). */
export function riyadhLocalToUtcWall(date: string, hhmm: string): string {
  return new Date(`${date}T${hhmm}:00+03:00`).toISOString().slice(0, 19);
}

export function addMinutesToUtcWall(utcWall: string, minutes: number): string {
  const d = new Date(`${utcWall}Z`);
  d.setUTCMinutes(d.getUTCMinutes() + minutes);
  return d.toISOString().slice(0, 19);
}

/** Weekday (0=Sunday..6=Saturday) of a Riyadh-local calendar date. */
export function weekdayOfRiyadhDate(date: string): number {
  // Noon avoids any timezone-boundary weekday shifts.
  return new Date(`${date}T12:00:00+03:00`).getDay();
}

export function hhmmToMinutes(hhmm: string): number {
  const [h, m] = hhmm.split(":").map(Number);
  return h * 60 + m;
}
