-- Waitlist entries + no-show follow-up task link on appointments.

CREATE TYPE "WaitlistStatus" AS ENUM ('WAITING', 'OFFERED', 'BOOKED', 'DECLINED', 'EXPIRED', 'CANCELLED');

CREATE TABLE "waitlist_entries" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "patientId" TEXT NOT NULL,
    "branchId" TEXT NOT NULL,
    "doctorId" TEXT,
    "serviceId" TEXT,
    "preferredDate" DATE,
    "windowStartMinute" INTEGER,
    "windowEndMinute" INTEGER,
    "notes" TEXT,
    "status" "WaitlistStatus" NOT NULL DEFAULT 'WAITING',
    "proposedStartsAt" TIMESTAMP(3),
    "proposedDoctorId" TEXT,
    "proposedServiceId" TEXT,
    "proposedAppointmentId" TEXT,
    "bookedAppointmentId" TEXT,
    "offerExpiresAt" TIMESTAMP(3),
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "waitlist_entries_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "waitlist_entries_window_valid" CHECK (
      ("windowStartMinute" IS NULL AND "windowEndMinute" IS NULL)
      OR ("windowStartMinute" IS NOT NULL AND "windowEndMinute" IS NOT NULL
          AND "windowEndMinute" > "windowStartMinute")
    )
);

ALTER TABLE "waitlist_entries" ADD CONSTRAINT "waitlist_entries_tenantId_fkey"
  FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "waitlist_entries" ADD CONSTRAINT "waitlist_entries_patientId_fkey"
  FOREIGN KEY ("patientId") REFERENCES "patients"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "waitlist_entries" ADD CONSTRAINT "waitlist_entries_branchId_fkey"
  FOREIGN KEY ("branchId") REFERENCES "branches"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "waitlist_entries" ADD CONSTRAINT "waitlist_entries_doctorId_fkey"
  FOREIGN KEY ("doctorId") REFERENCES "doctor_profiles"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "waitlist_entries" ADD CONSTRAINT "waitlist_entries_serviceId_fkey"
  FOREIGN KEY ("serviceId") REFERENCES "services"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "waitlist_entries" ADD CONSTRAINT "waitlist_entries_proposedDoctorId_fkey"
  FOREIGN KEY ("proposedDoctorId") REFERENCES "doctor_profiles"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "waitlist_entries" ADD CONSTRAINT "waitlist_entries_proposedServiceId_fkey"
  FOREIGN KEY ("proposedServiceId") REFERENCES "services"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "waitlist_entries" ADD CONSTRAINT "waitlist_entries_bookedAppointmentId_fkey"
  FOREIGN KEY ("bookedAppointmentId") REFERENCES "appointments"("id") ON DELETE SET NULL ON UPDATE CASCADE;

CREATE INDEX "waitlist_entries_tenantId_status_preferredDate_idx"
  ON "waitlist_entries"("tenantId", "status", "preferredDate");
CREATE INDEX "waitlist_entries_tenantId_branchId_doctorId_status_idx"
  ON "waitlist_entries"("tenantId", "branchId", "doctorId", "status");

ALTER TABLE "waitlist_entries" ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "waitlist_entries"
  USING ("tenantId" = current_setting('app.tenant_id', true))
  WITH CHECK ("tenantId" = current_setting('app.tenant_id', true));

ALTER TABLE "appointments" ADD COLUMN IF NOT EXISTS "followUpTaskId" TEXT;
ALTER TABLE "appointments" ADD CONSTRAINT "appointments_followUpTaskId_fkey"
  FOREIGN KEY ("followUpTaskId") REFERENCES "tasks"("id") ON DELETE SET NULL ON UPDATE CASCADE;
