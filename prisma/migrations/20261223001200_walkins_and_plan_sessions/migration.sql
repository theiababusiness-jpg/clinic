-- Walk-in queue, plan revisions, and session tracking on plan items.

CREATE TYPE "WalkInStatus" AS ENUM ('WAITING', 'CALLED', 'IN_CONSULTATION', 'DONE', 'CANCELLED');

CREATE TABLE "walk_ins" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "patientId" TEXT NOT NULL,
    "branchId" TEXT NOT NULL,
    "doctorId" TEXT,
    "serviceId" TEXT,
    "status" "WalkInStatus" NOT NULL DEFAULT 'WAITING',
    "checkedInAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "calledAt" TIMESTAMP(3),
    "appointmentId" TEXT,
    "createdById" TEXT NOT NULL,
    "notes" TEXT,
    CONSTRAINT "walk_ins_pkey" PRIMARY KEY ("id")
);

ALTER TABLE "walk_ins" ADD CONSTRAINT "walk_ins_tenantId_fkey"
  FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "walk_ins" ADD CONSTRAINT "walk_ins_patientId_fkey"
  FOREIGN KEY ("patientId") REFERENCES "patients"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "walk_ins" ADD CONSTRAINT "walk_ins_branchId_fkey"
  FOREIGN KEY ("branchId") REFERENCES "branches"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "walk_ins" ADD CONSTRAINT "walk_ins_doctorId_fkey"
  FOREIGN KEY ("doctorId") REFERENCES "doctor_profiles"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "walk_ins" ADD CONSTRAINT "walk_ins_serviceId_fkey"
  FOREIGN KEY ("serviceId") REFERENCES "services"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "walk_ins" ADD CONSTRAINT "walk_ins_appointmentId_fkey"
  FOREIGN KEY ("appointmentId") REFERENCES "appointments"("id") ON DELETE SET NULL ON UPDATE CASCADE;

CREATE UNIQUE INDEX "walk_ins_appointmentId_key" ON "walk_ins"("appointmentId");
CREATE INDEX "walk_ins_tenantId_branchId_status_checkedInAt_idx"
  ON "walk_ins"("tenantId", "branchId", "status", "checkedInAt");

ALTER TABLE "walk_ins" ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "walk_ins"
  USING ("tenantId" = current_setting('app.tenant_id', true))
  WITH CHECK ("tenantId" = current_setting('app.tenant_id', true));

ALTER TABLE "treatment_plans" ADD COLUMN IF NOT EXISTS "supersedesPlanId" TEXT;
ALTER TABLE "treatment_plans" ADD CONSTRAINT "treatment_plans_supersedesPlanId_fkey"
  FOREIGN KEY ("supersedesPlanId") REFERENCES "treatment_plans"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "treatment_plan_items" ADD COLUMN IF NOT EXISTS "plannedSessions" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "treatment_plan_items" ADD COLUMN IF NOT EXISTS "deliveredSessions" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "treatment_plan_items" ADD CONSTRAINT "treatment_plan_items_sessions_nonneg"
  CHECK ("plannedSessions" >= 0 AND "deliveredSessions" >= 0 AND "deliveredSessions" <= GREATEST("plannedSessions", "deliveredSessions"));
