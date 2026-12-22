-- Public clinic page data: only published fields (name, branches, active
-- services with public prices). SECURITY DEFINER because the public page
-- has no tenant session; it must never expose patients or clinical data.

CREATE OR REPLACE FUNCTION public_clinic_by_slug(p_slug text)
RETURNS jsonb
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT jsonb_build_object(
    'id', t."id",
    'slug', t."slug",
    'nameAr', t."name_ar",
    'nameEn', t."name_en",
    'currency', t."currency",
    'timezone', t."timezone",
    'branches', COALESCE((
      SELECT jsonb_agg(jsonb_build_object(
        'id', b."id", 'slug', b."slug",
        'nameAr', b."name_ar", 'nameEn', b."name_en"
      ) ORDER BY b."name_ar")
      FROM "branches" b
      WHERE b."tenantId" = t."id" AND b."isActive"
    ), '[]'::jsonb),
    'services', COALESCE((
      SELECT jsonb_agg(jsonb_build_object(
        'id', s."id", 'code', s."code",
        'nameAr', s."name_ar", 'nameEn', s."name_en",
        'price', s."price", 'currency', s."currency",
        'durationMinutes', s."durationMinutes",
        'preparationRequired', s."preparationRequired"
      ) ORDER BY s."price")
      FROM "services" s
      WHERE s."tenantId" = t."id" AND s."isActive"
    ), '[]'::jsonb)
  )
  FROM "tenants" t
  WHERE t."slug" = p_slug;
$$;
