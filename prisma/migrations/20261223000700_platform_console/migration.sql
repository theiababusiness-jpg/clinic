-- Platform (engineer) operations. SECURITY DEFINER because the tenants
-- table itself is RLS-protected per-tenant; these functions are the only
-- sanctioned cross-tenant paths and are called only after the server has
-- verified a platform-engineer session.

CREATE OR REPLACE FUNCTION platform_list_tenants()
RETURNS jsonb
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT COALESCE(jsonb_agg(
    jsonb_build_object(
      'id', t."id", 'slug', t."slug",
      'nameAr', t."name_ar", 'nameEn', t."name_en",
      'brandColor', t."brand_color",
      'branches', (
        SELECT COALESCE(jsonb_agg(jsonb_build_object(
          'id', b."id", 'slug', b."slug",
          'nameAr', b."name_ar", 'nameEn', b."name_en"
        ) ORDER BY b."name_ar"), '[]'::jsonb)
        FROM "branches" b WHERE b."tenantId" = t."id"
      )
    ) ORDER BY t."createdAt" DESC
  ), '[]'::jsonb)
  FROM "tenants" t;
$$;

CREATE OR REPLACE FUNCTION platform_create_clinic(
  p_slug text, p_name_ar text, p_name_en text, p_brand_color text,
  p_branch_slug text, p_branch_name_ar text, p_branch_name_en text,
  p_owner_email text, p_owner_name text, p_owner_password_hash text
) RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_tenant_id text := 'tenant_' || substr(md5(random()::text || clock_timestamp()::text), 1, 12);
  v_branch_id text := 'branch_' || substr(md5(random()::text || clock_timestamp()::text), 1, 12);
  v_user_id text;
BEGIN
  INSERT INTO "tenants" ("id","slug","name_ar","name_en","brand_color","updatedAt")
  VALUES (v_tenant_id, p_slug, p_name_ar, p_name_en, p_brand_color, now());

  INSERT INTO "subscriptions" ("id","tenantId","status","planCode","updatedAt")
  VALUES ('sub_' || substr(md5(random()::text), 1, 12), v_tenant_id, 'TRIAL', 'phase1', now());

  INSERT INTO "branches" ("id","tenantId","slug","name_ar","name_en")
  VALUES (v_branch_id, v_tenant_id, p_branch_slug, p_branch_name_ar, p_branch_name_en);

  INSERT INTO "users" ("id","email","name","passwordHash")
  VALUES ('user_' || substr(md5(random()::text || clock_timestamp()::text), 1, 12),
          lower(p_owner_email), p_owner_name, p_owner_password_hash)
  ON CONFLICT ("email") DO UPDATE SET "passwordHash" = EXCLUDED."passwordHash", "name" = EXCLUDED."name"
  RETURNING "id" INTO v_user_id;

  INSERT INTO "memberships" ("id","userId","tenantId","role","branchIds","patientId")
  VALUES ('mem_' || substr(md5(random()::text), 1, 12), v_user_id, v_tenant_id,
          'OWNER'::"Role", ARRAY[]::text[], NULL)
  ON CONFLICT ("userId","tenantId")
  DO UPDATE SET "role" = 'OWNER'::"Role", "branchIds" = ARRAY[]::text[], "patientId" = NULL;

  RETURN jsonb_build_object(
    'tenantId', v_tenant_id, 'branchId', v_branch_id, 'ownerUserId', v_user_id
  );
END;
$$;

CREATE OR REPLACE FUNCTION platform_create_branch(
  p_tenant_id text, p_slug text, p_name_ar text, p_name_en text
) RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE v_branch_id text := 'branch_' || substr(md5(random()::text || clock_timestamp()::text), 1, 12);
BEGIN
  IF NOT EXISTS (SELECT 1 FROM "tenants" WHERE "id" = p_tenant_id) THEN
    RAISE EXCEPTION 'tenant_not_found' USING ERRCODE = 'P0002';
  END IF;
  INSERT INTO "branches" ("id","tenantId","slug","name_ar","name_en")
  VALUES (v_branch_id, p_tenant_id, p_slug, p_name_ar, p_name_en);
  RETURN jsonb_build_object('id', v_branch_id);
END;
$$;

CREATE OR REPLACE FUNCTION platform_create_user(
  p_tenant_id text, p_email text, p_name text, p_password_hash text,
  p_role text, p_branch_ids text[], p_patient_id text
) RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_user_id text;
  v_branch text;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM "tenants" WHERE "id" = p_tenant_id) THEN
    RAISE EXCEPTION 'tenant_not_found' USING ERRCODE = 'P0002';
  END IF;
  FOREACH v_branch IN ARRAY COALESCE(p_branch_ids, ARRAY[]::text[]) LOOP
    IF NOT EXISTS (
      SELECT 1 FROM "branches" WHERE "id" = v_branch AND "tenantId" = p_tenant_id
    ) THEN
      RAISE EXCEPTION 'branch_not_in_tenant:%', v_branch USING ERRCODE = 'P0002';
    END IF;
  END LOOP;
  IF p_patient_id IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM "patients" WHERE "id" = p_patient_id AND "tenantId" = p_tenant_id
  ) THEN
    RAISE EXCEPTION 'patient_not_in_tenant' USING ERRCODE = 'P0002';
  END IF;

  INSERT INTO "users" ("id","email","name","passwordHash")
  VALUES ('user_' || substr(md5(random()::text || clock_timestamp()::text), 1, 12),
          lower(p_email), p_name, p_password_hash)
  ON CONFLICT ("email") DO UPDATE SET "passwordHash" = EXCLUDED."passwordHash", "name" = EXCLUDED."name"
  RETURNING "id" INTO v_user_id;

  INSERT INTO "memberships" ("id","userId","tenantId","role","branchIds","patientId")
  VALUES ('mem_' || substr(md5(random()::text), 1, 12), v_user_id, p_tenant_id,
          p_role::"Role", COALESCE(p_branch_ids, ARRAY[]::text[]), p_patient_id)
  ON CONFLICT ("userId","tenantId")
  DO UPDATE SET "role" = EXCLUDED."role", "branchIds" = EXCLUDED."branchIds", "patientId" = EXCLUDED."patientId";

  RETURN jsonb_build_object('userId', v_user_id);
END;
$$;
