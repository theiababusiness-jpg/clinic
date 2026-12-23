-- Session counters are progress counters, not plan content: allow updates
-- that change ONLY deliveredSessions (and nothing else) after submission.
-- Price/quantity/description changes remain frozen by the trigger.

CREATE OR REPLACE FUNCTION prevent_plan_item_mutation_after_submit()
RETURNS trigger
LANGUAGE plpgsql
AS $$
DECLARE v_status "TreatmentPlanStatus";
BEGIN
  SELECT "status" INTO v_status FROM "treatment_plans" WHERE "id" = OLD."planId";
  IF v_status IS NULL OR v_status <> 'DRAFT' THEN
    IF TG_OP = 'UPDATE'
       AND NEW."id" = OLD."id"
       AND NEW."tenantId" = OLD."tenantId"
       AND NEW."planId" = OLD."planId"
       AND NEW."serviceId" IS NOT DISTINCT FROM OLD."serviceId"
       AND NEW."descriptionAr" = OLD."descriptionAr"
       AND NEW."descriptionEn" IS NOT DISTINCT FROM OLD."descriptionEn"
       AND NEW."quantity" = OLD."quantity"
       AND NEW."unitPrice" = OLD."unitPrice"
       AND NEW."lineTotal" = OLD."lineTotal"
       AND NEW."durationMinutes" IS NOT DISTINCT FROM OLD."durationMinutes"
       AND NEW."plannedSessions" = OLD."plannedSessions" THEN
      RETURN NEW;
    END IF;
    RAISE EXCEPTION 'plan items are frozen after submission';
  END IF;
  IF TG_OP = 'DELETE' THEN
    RETURN OLD;
  END IF;
  RETURN NEW;
END;
$$;
