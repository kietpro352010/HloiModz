-- =============================================================================
-- HLoi Mods — v10.0 Product Specifications & Preview Video Media
-- Migration: 202612020015_v10_0_product_specs_and_ux.sql
-- =============================================================================

-- ---------------------------------------------------------------------------
-- 1. Add public-safe product_specs JSONB metadata on public.products
-- ---------------------------------------------------------------------------

ALTER TABLE public.products
  ADD COLUMN IF NOT EXISTS product_specs jsonb NOT NULL DEFAULT '{}'::jsonb
    CHECK (jsonb_typeof(product_specs) = 'object');

-- ---------------------------------------------------------------------------
-- 2. Refresh public.products_public (preserve columns 1..45 order, append 46)
-- ---------------------------------------------------------------------------

CREATE OR REPLACE VIEW public.products_public
WITH (security_invoker = true)
AS
SELECT
  p.id,
  p.category_id,
  p.name,
  p.slug,
  p.short_description,
  p.description,
  p.price,
  p.original_price,
  p.thumbnail_url,
  p.gallery_urls,
  p.badge_text,
  p.is_featured,
  p.is_visible,
  p.is_on_sale,
  p.is_demo,
  p.sort_order,
  p.sold_count,
  stock.available_keys,
  (
    CASE
      WHEN p.operational_status = 'maintenance' THEN false
      WHEN p.product_mode = 'paid_auto' THEN (
        p.is_on_sale AND (stock.available_keys >= 1 OR p.allow_preorder = true)
      )
      ELSE p.is_on_sale
    END
  ) AS in_stock,
  p.created_at,
  p.updated_at,
  COALESCE(rev.avg_rating, 0::double precision) AS avg_rating,
  COALESCE(rev.review_count, 0)::integer AS review_count,
  p.product_mode,
  p.bypass_url,
  p.free_instruction,
  public.get_public_direct_code(p.id) AS free_direct_code,
  p.operational_status,
  p.version_label,
  p.download_visibility,
  public.get_public_download_url(p.id) AS public_download_url,
  p.warranty_label,
  p.pre_purchase_note,
  p.variant_group,
  p.variant_label,
  p.variant_sort_order,
  p.hide_from_store_grid,
  p.service_fields,
  p.sla_hours,
  p.sla_label,
  p.volume_tiers,
  p.allow_preorder,
  p.flash_sale_price,
  p.flash_sale_ends_at,
  p.low_stock_threshold,
  p.product_specs
FROM public.products p
CROSS JOIN LATERAL (
  SELECT public.count_available_keys(p.id) AS available_keys
) stock
CROSS JOIN LATERAL public.get_product_rating_summary(p.id) rev;

GRANT SELECT ON public.products_public TO anon, authenticated, service_role;

-- ---------------------------------------------------------------------------
-- 3. Column-level privacy: expose product_specs while hiding private columns
-- ---------------------------------------------------------------------------

REVOKE SELECT ON public.products FROM anon, authenticated;
GRANT SELECT (
  id,
  category_id,
  name,
  slug,
  short_description,
  description,
  price,
  original_price,
  thumbnail_url,
  gallery_urls,
  badge_text,
  is_featured,
  is_visible,
  is_on_sale,
  is_demo,
  sort_order,
  sold_count,
  created_at,
  updated_at,
  product_mode,
  bypass_url,
  free_instruction,
  operational_status,
  version_label,
  download_visibility,
  warranty_label,
  pre_purchase_note,
  variant_group,
  variant_label,
  variant_sort_order,
  hide_from_store_grid,
  service_fields,
  sla_hours,
  sla_label,
  volume_tiers,
  allow_preorder,
  flash_sale_price,
  flash_sale_ends_at,
  low_stock_threshold,
  product_specs
) ON public.products TO anon, authenticated;
