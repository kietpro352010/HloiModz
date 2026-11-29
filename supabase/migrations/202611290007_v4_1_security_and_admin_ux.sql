-- HLoi Mods — Migration 0007: Column-Level Security for free_public_code & Admin Quick UX Helpers
-- Prevents direct PostgREST SELECT on public.products.free_public_code from bypassing free_link shorteners.

-- ---------------------------------------------------------------------------
-- 1. SECURITY DEFINER readers for free_direct (public) & free_public_code (admin)
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.get_public_direct_code(p_product_id uuid)
RETURNS text
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT p.free_public_code
  FROM public.products p
  WHERE p.id = p_product_id
    AND p.product_mode = 'free_direct'
    AND p.is_visible = true
  LIMIT 1;
$$;

REVOKE ALL ON FUNCTION public.get_public_direct_code(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_public_direct_code(uuid) TO anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION public.admin_get_product_free_code(p_product_id uuid)
RETURNS text
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_code text;
BEGIN
  IF NOT public.has_permission('manage_products') THEN
    RAISE EXCEPTION 'FORBIDDEN' USING ERRCODE = '42501';
  END IF;

  SELECT p.free_public_code
  INTO v_code
  FROM public.products p
  WHERE p.id = p_product_id;

  RETURN v_code;
END;
$$;

REVOKE ALL ON FUNCTION public.admin_get_product_free_code(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.admin_get_product_free_code(uuid) TO authenticated, service_role;

-- ---------------------------------------------------------------------------
-- 2. Refresh products_public view (keep exact 24-column contract, read direct code via RPC)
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
      WHEN p.product_mode = 'paid_auto' THEN (p.is_on_sale AND stock.available_keys >= 1)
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
  public.get_public_direct_code(p.id) AS free_direct_code
FROM public.products p
CROSS JOIN LATERAL (
  SELECT public.count_available_keys(p.id) AS available_keys
) stock
CROSS JOIN LATERAL public.get_product_rating_summary(p.id) rev;

GRANT SELECT ON public.products_public TO anon, authenticated, service_role;

-- ---------------------------------------------------------------------------
-- 3. Revoke broad SELECT on public.products; grant all columns EXCEPT free_public_code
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
  free_instruction
) ON public.products TO anon, authenticated;
