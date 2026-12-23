-- Data lifecycle: non-medical retention window per clinic.
-- Medical records are NEVER hard-deleted here; the retention report only
-- lists what becomes eligible for the non-medical purge policy.

ALTER TABLE "tenants" ADD COLUMN IF NOT EXISTS "nonMedicalRetentionDays" INTEGER;

ALTER TABLE "tenants" ADD CONSTRAINT "tenants_nonmedical_retention_nonneg"
  CHECK ("nonMedicalRetentionDays" IS NULL OR "nonMedicalRetentionDays" >= 30);
