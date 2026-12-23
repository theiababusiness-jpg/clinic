-- Break-glass grants: time-boxed, clinic-approved engineer read access.
-- Engineers have NO default access to clinic patient data; a grant row
-- created by the clinic (OWNER/CLINIC_ADMIN) is the only path, and it is
-- read-only (clinical:read / patient:read) until expiry or revocation.

CREATE TABLE "break_glass_grants" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "engineerUserId" TEXT NOT NULL,
    "grantedById" TEXT NOT NULL,
    "reason" TEXT NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "revokedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "break_glass_grants_pkey" PRIMARY KEY ("id")
);

ALTER TABLE "break_glass_grants" ADD CONSTRAINT "break_glass_grants_tenantId_fkey"
  FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "break_glass_grants" ADD CONSTRAINT "break_glass_grants_engineerUserId_fkey"
  FOREIGN KEY ("engineerUserId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE INDEX "break_glass_grants_tenantId_createdAt_idx"
  ON "break_glass_grants"("tenantId", "createdAt");
CREATE INDEX "break_glass_grants_engineerUserId_expiresAt_idx"
  ON "break_glass_grants"("engineerUserId", "expiresAt");

ALTER TABLE "break_glass_grants" ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "break_glass_grants"
  USING ("tenantId" = current_setting('app.tenant_id', true))
  WITH CHECK ("tenantId" = current_setting('app.tenant_id', true));

-- Engineer-side lookups run without a tenant context, so they go through
-- narrow SECURITY DEFINER functions keyed by the authenticated user id.
CREATE OR REPLACE FUNCTION active_break_glass_for_user(p_user_id text)
RETURNS jsonb
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT COALESCE(jsonb_build_object(
    'tenantId', g."tenantId",
    'expiresAt', to_char(g."expiresAt" AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS')
  ), 'null'::jsonb)
  FROM "break_glass_grants" g
  WHERE g."engineerUserId" = p_user_id
    AND g."revokedAt" IS NULL
    AND g."expiresAt" > (now() AT TIME ZONE 'UTC')
  ORDER BY g."expiresAt" DESC
  LIMIT 1;
$$;

CREATE OR REPLACE FUNCTION platform_list_break_glass(p_engineer_user_id text)
RETURNS jsonb
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT COALESCE(jsonb_agg(
    jsonb_build_object(
      'id', g."id",
      'tenantId', g."tenantId",
      'tenantNameAr', t."name_ar",
      'reason', g."reason",
      'expiresAt', g."expiresAt",
      'revokedAt', g."revokedAt",
      'active', (g."revokedAt" IS NULL AND g."expiresAt" > (now() AT TIME ZONE 'UTC')),
      'createdAt', g."createdAt"
    ) ORDER BY g."createdAt" DESC
  ), '[]'::jsonb)
  FROM "break_glass_grants" g
  JOIN "tenants" t ON t."id" = g."tenantId"
  WHERE g."engineerUserId" = p_engineer_user_id;
$$;

CREATE OR REPLACE FUNCTION platform_list_subscriptions()
RETURNS jsonb
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT COALESCE(jsonb_agg(
    jsonb_build_object(
      'tenantId', s."tenantId",
      'slug', t."slug",
      'nameAr', t."name_ar",
      'status', s."status",
      'planCode', s."planCode",
      'currentPeriodEnd', s."currentPeriodEnd"
    ) ORDER BY t."createdAt" DESC
  ), '[]'::jsonb)
  FROM "subscriptions" s
  JOIN "tenants" t ON t."id" = s."tenantId";
$$;

CREATE OR REPLACE FUNCTION platform_update_subscription(
  p_tenant_id text, p_status text, p_plan_code text, p_period_end timestamp
) RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE v_row "subscriptions"%ROWTYPE;
BEGIN
  UPDATE "subscriptions" SET
    "status" = p_status::"SubscriptionStatus",
    "planCode" = COALESCE(p_plan_code, "planCode"),
    "currentPeriodEnd" = COALESCE(p_period_end, "currentPeriodEnd"),
    "updatedAt" = now()
  WHERE "tenantId" = p_tenant_id
  RETURNING * INTO v_row;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'subscription_not_found:%', p_tenant_id USING ERRCODE = 'P0002';
  END IF;
  RETURN jsonb_build_object(
    'tenantId', v_row."tenantId",
    'status', v_row."status",
    'planCode', v_row."planCode",
    'currentPeriodEnd', v_row."currentPeriodEnd"
  );
END;
$$;
