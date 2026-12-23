-- Patient portal linkage: a PATIENT membership points at one patient record.

ALTER TABLE "memberships" ADD COLUMN IF NOT EXISTS "patientId" TEXT;
