-- Per-clinic public branding + refreshed public clinic payload.

ALTER TABLE "tenants" ADD COLUMN IF NOT EXISTS "brand_color" TEXT NOT NULL DEFAULT '#0f766e';
ALTER TABLE "tenants" ADD COLUMN IF NOT EXISTS "taglineAr" TEXT;
ALTER TABLE "tenants" ADD COLUMN IF NOT EXISTS "taglineEn" TEXT;
ALTER TABLE "tenants" ADD COLUMN IF NOT EXISTS "aboutAr" TEXT;
ALTER TABLE "tenants" ADD COLUMN IF NOT EXISTS "aboutEn" TEXT;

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
    'brandColor', t."brand_color",
    'taglineAr', t."taglineAr",
    'taglineEn', t."taglineEn",
    'aboutAr', t."aboutAr",
    'aboutEn', t."aboutEn",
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
