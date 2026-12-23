import type { DbClient } from "@/lib/db";
import {
  addMinutesToUtcWall,
  hhmmToMinutes,
  riyadhLocalToUtcWall,
  weekdayOfRiyadhDate,
} from "@/modules/appointments/booking-window";

export interface SlotResult {
  startsAt: string;
  endsAt: string;
  durationMinutes: number;
  price: string;
}

/** Validates doctor schedule + exceptions for a Riyadh-local slot. */
export async function validateSlot(
  client: DbClient,
  input: {
    doctorId: string;
    branchId: string;
    serviceId: string;
    date: string;
    startTime: string;
  },
): Promise<SlotResult> {
  const svc = await client.query<{
    price: string;
    duration_minutes: number;
  }>(
    `SELECT "price"::text AS price, "durationMinutes" AS duration_minutes
     FROM "services" WHERE "id" = $1 AND "isActive"`,
    [input.serviceId],
  );
  if (!svc.rows[0]) throw Object.assign(new Error("service_not_found"), { status: 422 });

  const doctor = await client.query(
    `SELECT "id" FROM "doctor_profiles" WHERE "id" = $1`,
    [input.doctorId],
  );
  if (!doctor.rows[0]) throw Object.assign(new Error("doctor_not_found"), { status: 422 });

  const duration = svc.rows[0].duration_minutes;
  const startMinute = hhmmToMinutes(input.startTime);
  const endMinute = startMinute + duration;
  const weekday = weekdayOfRiyadhDate(input.date);

  const sched = await client.query<{ start_minute: number; end_minute: number }>(
    `SELECT "startMinute" AS start_minute, "endMinute" AS end_minute
     FROM "doctor_schedules"
     WHERE "doctorId" = $1 AND "branchId" = $2 AND "weekday" = $3`,
    [input.doctorId, input.branchId, weekday],
  );
  const exc = await client.query(
    `SELECT "id" FROM "schedule_exceptions"
     WHERE "doctorId" = $1 AND "branchId" = $2 AND "date" = $3
       AND "type" IN ('LEAVE','DAY_OFF')`,
    [input.doctorId, input.branchId, input.date],
  );
  if (
    exc.rows[0] ||
    !sched.rows[0] ||
    startMinute < sched.rows[0].start_minute ||
    endMinute > sched.rows[0].end_minute
  ) {
    throw Object.assign(new Error("outside_schedule"), { status: 422 });
  }

  const startsAt = riyadhLocalToUtcWall(input.date, input.startTime);
  return {
    startsAt,
    endsAt: addMinutesToUtcWall(startsAt, duration),
    durationMinutes: duration,
    price: svc.rows[0].price,
  };
}

/** Derives Riyadh-local date + HH:MM from a UTC-wall timestamp string. */
export function riyadhPartsFromUtcWall(utcWall: string): { date: string; time: string } {
  const instant = new Date(`${utcWall}Z`);
  const date = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Riyadh",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(instant);
  const time = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Riyadh",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).format(instant);
  return { date, time };
}
