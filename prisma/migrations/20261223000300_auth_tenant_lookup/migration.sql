-- Pre-auth tenant resolution: login must find the caller's tenant before
-- app.tenant_id exists, but memberships is RLS-protected. This narrow
-- SECURITY DEFINER function returns only that one tenant id for a user id
-- the server has already authenticated by password.

CREATE OR REPLACE FUNCTION resolve_first_tenant(p_user_id text)
RETURNS text
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT "tenantId" FROM "memberships"
  WHERE "userId" = p_user_id
  ORDER BY "id"
  LIMIT 1;
$$;
