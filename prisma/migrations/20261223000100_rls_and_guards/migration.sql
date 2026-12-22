-- Phase 1A guards: tenant isolation (RLS), booking overlap, immutability.
-- IMPORTANT (live-DB step): the application must connect as a NON-OWNER
-- role for RLS to apply. Migrations/seeds run as the owner/superuser.
-- Create such a role (e.g. clinic_app) before first production use.

CREATE EXTENSION IF NOT EXISTS btree_gist;

-- ---------------------------------------------------------------------------
-- Row-Level Security: app.tenant_id is set per transaction by the server
-- (SELECT set_config('app.tenant_id', $1, true)). No unset context = no rows.
-- ---------------------------------------------------------------------------

ALTER TABLE "tenants" ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "tenants"
  USING ("id" = current_setting('app.tenant_id', true))
  WITH CHECK ("id" = current_setting('app.tenant_id', true));

ALTER TABLE "subscriptions" ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "subscriptions"
  USING ("tenantId" = current_setting('app.tenant_id', true))
  WITH CHECK ("tenantId" = current_setting('app.tenant_id', true));

ALTER TABLE "branches" ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "branches"
  USING ("tenantId" = current_setting('app.tenant_id', true))
  WITH CHECK ("tenantId" = current_setting('app.tenant_id', true));

ALTER TABLE "memberships" ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "memberships"
  USING ("tenantId" = current_setting('app.tenant_id', true))
  WITH CHECK ("tenantId" = current_setting('app.tenant_id', true));

ALTER TABLE "patients" ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "patients"
  USING ("tenantId" = current_setting('app.tenant_id', true))
  WITH CHECK ("tenantId" = current_setting('app.tenant_id', true));

ALTER TABLE "patient_branches" ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "patient_branches"
  USING (
    EXISTS (
      SELECT 1 FROM "patients" p
      WHERE p."id" = "patient_branches"."patientId"
        AND p."tenantId" = current_setting('app.tenant_id', true)
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM "patients" p
      WHERE p."id" = "patient_branches"."patientId"
        AND p."tenantId" = current_setting('app.tenant_id', true)
    )
  );

ALTER TABLE "consents" ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "consents"
  USING ("tenantId" = current_setting('app.tenant_id', true))
  WITH CHECK ("tenantId" = current_setting('app.tenant_id', true));

ALTER TABLE "specialties" ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "specialties"
  USING ("tenantId" = current_setting('app.tenant_id', true))
  WITH CHECK ("tenantId" = current_setting('app.tenant_id', true));

ALTER TABLE "services" ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "services"
  USING ("tenantId" = current_setting('app.tenant_id', true))
  WITH CHECK ("tenantId" = current_setting('app.tenant_id', true));

ALTER TABLE "doctor_profiles" ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "doctor_profiles"
  USING ("tenantId" = current_setting('app.tenant_id', true))
  WITH CHECK ("tenantId" = current_setting('app.tenant_id', true));

ALTER TABLE "doctor_schedules" ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "doctor_schedules"
  USING ("tenantId" = current_setting('app.tenant_id', true))
  WITH CHECK ("tenantId" = current_setting('app.tenant_id', true));

ALTER TABLE "schedule_exceptions" ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "schedule_exceptions"
  USING ("tenantId" = current_setting('app.tenant_id', true))
  WITH CHECK ("tenantId" = current_setting('app.tenant_id', true));

ALTER TABLE "appointments" ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "appointments"
  USING ("tenantId" = current_setting('app.tenant_id', true))
  WITH CHECK ("tenantId" = current_setting('app.tenant_id', true));

ALTER TABLE "appointment_transitions" ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "appointment_transitions"
  USING ("tenantId" = current_setting('app.tenant_id', true))
  WITH CHECK ("tenantId" = current_setting('app.tenant_id', true));

ALTER TABLE "encounters" ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "encounters"
  USING ("tenantId" = current_setting('app.tenant_id', true))
  WITH CHECK ("tenantId" = current_setting('app.tenant_id', true));

ALTER TABLE "clinical_records" ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "clinical_records"
  USING ("tenantId" = current_setting('app.tenant_id', true))
  WITH CHECK ("tenantId" = current_setting('app.tenant_id', true));

ALTER TABLE "clinical_documents" ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "clinical_documents"
  USING ("tenantId" = current_setting('app.tenant_id', true))
  WITH CHECK ("tenantId" = current_setting('app.tenant_id', true));

ALTER TABLE "tasks" ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "tasks"
  USING ("tenantId" = current_setting('app.tenant_id', true))
  WITH CHECK ("tenantId" = current_setting('app.tenant_id', true));

ALTER TABLE "notification_templates" ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "notification_templates"
  USING ("tenantId" = current_setting('app.tenant_id', true))
  WITH CHECK ("tenantId" = current_setting('app.tenant_id', true));

ALTER TABLE "notification_deliveries" ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "notification_deliveries"
  USING ("tenantId" = current_setting('app.tenant_id', true))
  WITH CHECK ("tenantId" = current_setting('app.tenant_id', true));

ALTER TABLE "audit_logs" ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "audit_logs"
  USING ("tenantId" IS NULL OR "tenantId" = current_setting('app.tenant_id', true))
  WITH CHECK ("tenantId" IS NULL OR "tenantId" = current_setting('app.tenant_id', true));

ALTER TABLE "custom_field_schemas" ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "custom_field_schemas"
  USING ("tenantId" = current_setting('app.tenant_id', true))
  WITH CHECK ("tenantId" = current_setting('app.tenant_id', true));

-- ---------------------------------------------------------------------------
-- Booking guard: one doctor cannot have overlapping active appointments.
-- Cancelled/no-show slots are excluded so they can be freed and rebooked.
-- ---------------------------------------------------------------------------
ALTER TABLE "appointments"
  ADD CONSTRAINT appointments_doctor_no_overlap
  EXCLUDE USING gist (
    "doctorId" WITH =,
    tsrange("startsAt", "endsAt", '[)') WITH &&
  )
  WHERE ("status" NOT IN ('CANCELLED', 'NO_SHOW'));

-- ---------------------------------------------------------------------------
-- Immutability: signed clinical records cannot be edited or deleted;
-- a correction is a new version. Audit/transition rows are append-only.
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION prevent_clinical_record_mutation()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'clinical record deletion is forbidden';
  END IF;
  IF OLD."signedAt" IS NOT NULL THEN
    RAISE EXCEPTION 'signed clinical record is immutable; create a new version';
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER clinical_records_immutable
  BEFORE UPDATE OR DELETE ON "clinical_records"
  FOR EACH ROW EXECUTE FUNCTION prevent_clinical_record_mutation();

CREATE OR REPLACE FUNCTION prevent_append_only_mutation()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  RAISE EXCEPTION 'table %s is append-only', TG_TABLE_NAME;
END;
$$;

CREATE TRIGGER audit_logs_append_only
  BEFORE UPDATE OR DELETE ON "audit_logs"
  FOR EACH ROW EXECUTE FUNCTION prevent_append_only_mutation();

CREATE TRIGGER appointment_transitions_append_only
  BEFORE UPDATE OR DELETE ON "appointment_transitions"
  FOR EACH ROW EXECUTE FUNCTION prevent_append_only_mutation();
