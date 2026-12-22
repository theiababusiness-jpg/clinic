export const APPOINTMENT_STATUSES = [
  "BOOKED",
  "CONFIRMED",
  "ARRIVED",
  "WAITING",
  "IN_CONSULTATION",
  "COMPLETED",
  "CANCELLED",
  "NO_SHOW",
] as const;

export type AppointmentStatus = (typeof APPOINTMENT_STATUSES)[number];

export const STATUS_LABELS_AR: Record<AppointmentStatus, string> = {
  BOOKED: "محجوز",
  CONFIRMED: "مؤكد",
  ARRIVED: "حضر",
  WAITING: "في الانتظار",
  IN_CONSULTATION: "داخل الكشف",
  COMPLETED: "مكتمل",
  CANCELLED: "ملغي",
  NO_SHOW: "لم يحضر",
};

export const TERMINAL_STATUSES: readonly AppointmentStatus[] = [
  "COMPLETED",
  "CANCELLED",
  "NO_SHOW",
];

/** Allowed transitions. The server is the only place allowed to use this. */
export const TRANSITIONS: Record<AppointmentStatus, readonly AppointmentStatus[]> = {
  BOOKED: ["CONFIRMED", "ARRIVED", "CANCELLED", "NO_SHOW"],
  CONFIRMED: ["ARRIVED", "CANCELLED", "NO_SHOW"],
  ARRIVED: ["WAITING", "CANCELLED"],
  WAITING: ["IN_CONSULTATION", "CANCELLED"],
  IN_CONSULTATION: ["COMPLETED"],
  COMPLETED: [],
  CANCELLED: [],
  NO_SHOW: [],
};

export const REASON_REQUIRED_STATUSES: readonly AppointmentStatus[] = [
  "CANCELLED",
  "NO_SHOW",
];

export interface TransitionInput {
  from: AppointmentStatus;
  to: AppointmentStatus;
  reason?: string | null;
}

export type TransitionResult =
  | { ok: true }
  | { ok: false; error: string };

export function validateTransition(input: TransitionInput): TransitionResult {
  if (input.from === input.to) {
    return { ok: false, error: `self_transition:${input.to}` };
  }
  if (!TRANSITIONS[input.from].includes(input.to)) {
    return { ok: false, error: `invalid_transition:${input.from}->${input.to}` };
  }
  if (
    REASON_REQUIRED_STATUSES.includes(input.to) &&
    !input.reason?.trim()
  ) {
    return { ok: false, error: `reason_required:${input.to}` };
  }
  return { ok: true };
}

export function assertTransition(input: TransitionInput): void {
  const result = validateTransition(input);
  if (!result.ok) throw new Error(result.error);
}

export function isTerminal(status: AppointmentStatus): boolean {
  return TERMINAL_STATUSES.includes(status);
}
