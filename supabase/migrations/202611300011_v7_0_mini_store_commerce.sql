-- =============================================================================
-- HLoi Mods — v7.0 Mini-Store Upgrade:
-- 1. Service Mode ('service') + Custom Service Fields + SLA Commitment & Self-Cancel
-- 2. Volume Pricing Tiers, Flash Sale Countdown, Pre-order Mode, Private Cost Price & Low-Stock Threshold
-- 3. Multi-Item Shopping Cart Atomic Checkout (batch_code)
-- 4. Gamikey-Style Transparent Bank Underpay / Overpay Auto-Credit
-- 5. Member Wallet Withdrawals (Hold & Safe Refund)
-- 6. In-App Notification Bell, Anonymized Sales Social Proof & Private Bot Alert Settings
-- 7. Upgraded Admin Dashboard Metrics (Net Profit, Cost, Low-Stock, Pending Withdrawals)
-- Migration: 202611300011_v7_0_mini_store_commerce.sql
-- =============================================================================

-- ---------------------------------------------------------------------------
-- 1. Extend public.products (Service mode, Tiers, Flash Sale, Preorder, Cost & Stock Alerts)
-- ---------------------------------------------------------------------------

DO $$
DECLARE
  v_constraint_name text;
BEGIN
  FOR v_constraint_name IN
    SELECT c.conname
    FROM pg_constraint c
    WHERE c.conrelid = 'public.products'::regclass
      AND c.contype = 'c'
      AND pg_get_constraintdef(c.oid) LIKE '%product_mode%'
  LOOP
    EXECUTE format('ALTER TABLE public.products DROP CONSTRAINT %I', v_constraint_name);
  END LOOP;
END $$;

ALTER TABLE public.products
  ADD CONSTRAINT chk_products_mode_v7
    CHECK (product_mode IN ('paid_manual', 'paid_auto', 'service', 'free_link', 'free_direct'));

ALTER TABLE public.products
  ADD COLUMN IF NOT EXISTS service_fields jsonb NOT NULL DEFAULT '[]'::jsonb
    CHECK (jsonb_typeof(service_fields) = 'array'),
  ADD COLUMN IF NOT EXISTS sla_hours integer
    CHECK (sla_hours IS NULL OR (sla_hours BETWEEN 1 AND 720)),
  ADD COLUMN IF NOT EXISTS sla_label text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS volume_tiers jsonb NOT NULL DEFAULT '[]'::jsonb
    CHECK (jsonb_typeof(volume_tiers) = 'array'),
  ADD COLUMN IF NOT EXISTS allow_preorder boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS flash_sale_price bigint
    CHECK (flash_sale_price IS NULL OR flash_sale_price >= 0),
  ADD COLUMN IF NOT EXISTS flash_sale_ends_at timestamptz,
  ADD COLUMN IF NOT EXISTS low_stock_threshold integer NOT NULL DEFAULT 3
    CHECK (low_stock_threshold BETWEEN 0 AND 1000),
  ADD COLUMN IF NOT EXISTS cost_price bigint NOT NULL DEFAULT 0
    CHECK (cost_price >= 0);

CREATE INDEX IF NOT EXISTS idx_products_flash_sale
  ON public.products (flash_sale_ends_at)
  WHERE flash_sale_price IS NOT NULL;

-- ---------------------------------------------------------------------------
-- 2. Private Admin Field Reader & Column-Level Grants (Hide cost_price too!)
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.admin_get_product_private_fields(p_product_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_row record;
BEGIN
  IF auth.uid() IS NULL OR (
    NOT public.has_permission('manage_products')
    AND NOT public.has_permission('manage_keys')
  ) THEN
    RAISE EXCEPTION 'FORBIDDEN' USING ERRCODE = '42501';
  END IF;

  SELECT p.free_public_code, p.download_url, COALESCE(p.cost_price, 0) AS cost_price
  INTO v_row
  FROM public.products p
  WHERE p.id = p_product_id;

  IF NOT FOUND THEN
    RETURN jsonb_build_object(
      'free_public_code', NULL,
      'download_url', NULL,
      'cost_price', 0
    );
  END IF;

  RETURN jsonb_build_object(
    'free_public_code', v_row.free_public_code,
    'download_url', v_row.download_url,
    'cost_price', v_row.cost_price
  );
END;
$$;

REVOKE ALL ON FUNCTION public.admin_get_product_private_fields(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_get_product_private_fields(uuid)
  TO authenticated, service_role;

-- Update products_public view (preserve exact columns 1..37 order, append 38..45 at end)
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
  p.low_stock_threshold
FROM public.products p
CROSS JOIN LATERAL (
  SELECT public.count_available_keys(p.id) AS available_keys
) stock
CROSS JOIN LATERAL public.get_product_rating_summary(p.id) rev;

GRANT SELECT ON public.products_public TO anon, authenticated, service_role;

-- Column-level privacy: STRICTLY OMIT free_public_code, download_url, AND cost_price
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
  low_stock_threshold
) ON public.products TO anon, authenticated;

-- ---------------------------------------------------------------------------
-- 3. Pricing & Service Field Helpers (Flash Sale + Volume Tiers + Service Form)
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.resolve_effective_unit_price(
  p_base_price bigint,
  p_flash_sale_price bigint,
  p_flash_sale_ends_at timestamptz,
  p_volume_tiers jsonb,
  p_quantity integer,
  p_now timestamptz DEFAULT now()
)
RETURNS bigint
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_qty integer := GREATEST(1, COALESCE(p_quantity, 1));
  v_now timestamptz := COALESCE(p_now, now());
  v_effective bigint := GREATEST(0::bigint, COALESCE(p_base_price, 0));
  v_tier_price bigint;
BEGIN
  IF p_flash_sale_price IS NOT NULL
     AND p_flash_sale_price >= 0
     AND p_flash_sale_price < v_effective
     AND (p_flash_sale_ends_at IS NULL OR p_flash_sale_ends_at > v_now) THEN
    v_effective := p_flash_sale_price;
  END IF;

  IF p_volume_tiers IS NOT NULL AND jsonb_typeof(p_volume_tiers) = 'array' THEN
    SELECT MIN((elem ->> 'unit_price')::bigint)
    INTO v_tier_price
    FROM jsonb_array_elements(p_volume_tiers) AS elem
    WHERE jsonb_typeof(elem) = 'object'
      AND COALESCE(elem ->> 'min_qty', '') ~ '^[0-9]+$'
      AND COALESCE(elem ->> 'unit_price', '') ~ '^[0-9]+$'
      AND (elem ->> 'min_qty')::integer >= 2
      AND (elem ->> 'min_qty')::integer <= v_qty
      AND (elem ->> 'unit_price')::bigint >= 0;

    IF v_tier_price IS NOT NULL AND v_tier_price < v_effective THEN
      v_effective := v_tier_price;
    END IF;
  END IF;

  RETURN v_effective;
END;
$$;

REVOKE ALL ON FUNCTION public.resolve_effective_unit_price(bigint, bigint, timestamptz, jsonb, integer, timestamptz) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.resolve_effective_unit_price(bigint, bigint, timestamptz, jsonb, integer, timestamptz)
  TO anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION public.validate_and_normalize_service_inputs(
  p_product_mode text,
  p_service_fields jsonb,
  p_raw_inputs jsonb
)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_inputs jsonb := CASE
    WHEN p_raw_inputs IS NOT NULL AND jsonb_typeof(p_raw_inputs) = 'object' THEN p_raw_inputs
    ELSE '{}'::jsonb
  END;
  v_result jsonb := '{}'::jsonb;
  v_field jsonb;
  v_idx integer := 0;
  v_field_id text;
  v_field_label text;
  v_display_key text;
  v_required boolean;
  v_raw_val text;
  v_clean_val text;
BEGIN
  IF p_product_mode <> 'service' THEN
    RETURN '{}'::jsonb;
  END IF;

  IF p_service_fields IS NULL OR jsonb_typeof(p_service_fields) <> 'array' THEN
    RETURN '{}'::jsonb;
  END IF;

  FOR v_field IN
    SELECT elem
    FROM jsonb_array_elements(p_service_fields) AS elem
    WHERE jsonb_typeof(elem) = 'object'
  LOOP
    v_idx := v_idx + 1;
    EXIT WHEN v_idx > 6;

    v_field_id := btrim(COALESCE(v_field ->> 'id', 'field_' || v_idx));
    v_field_label := btrim(COALESCE(v_field ->> 'label', v_field_id));
    v_display_key := COALESCE(NULLIF(v_field_label, ''), NULLIF(v_field_id, ''), 'field_' || v_idx);
    v_required := COALESCE((v_field ->> 'required')::boolean, false);

    v_raw_val := COALESCE(
      NULLIF(v_inputs ->> v_field_id, ''),
      NULLIF(v_inputs ->> v_field_label, ''),
      ''
    );
    v_clean_val := left(btrim(COALESCE(v_raw_val, '')), 500);

    IF v_required AND v_clean_val = '' THEN
      RAISE EXCEPTION 'MISSING_SERVICE_INPUT' USING ERRCODE = 'P0001';
    END IF;

    IF v_clean_val <> '' THEN
      v_result := jsonb_set(v_result, ARRAY[v_display_key], to_jsonb(v_clean_val), true);
    END IF;
  END LOOP;

  RETURN v_result;
END;
$$;

REVOKE ALL ON FUNCTION public.validate_and_normalize_service_inputs(text, jsonb, jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.validate_and_normalize_service_inputs(text, jsonb, jsonb)
  TO authenticated, service_role;

-- Update validate_coupon_preview to use effective Flash Sale / Volume Tier price
CREATE OR REPLACE FUNCTION public.validate_coupon_preview(
  p_coupon_code text,
  p_product_id uuid,
  p_quantity integer
)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_user_id uuid := auth.uid();
  v_now timestamptz := now();
  v_clean_code text := upper(btrim(COALESCE(p_coupon_code, '')));
  v_product public.products%ROWTYPE;
  v_coupon public.coupons%ROWTYPE;
  v_unit_price bigint;
  v_subtotal bigint;
  v_raw_discount bigint;
  v_discount_amount bigint := 0;
  v_user_uses integer := 0;
BEGIN
  IF p_quantity IS NULL OR p_quantity < 1 OR p_quantity > 10 THEN
    RAISE EXCEPTION 'INVALID_QUANTITY' USING ERRCODE = 'P0001';
  END IF;

  IF v_clean_code = '' THEN
    RAISE EXCEPTION 'COUPON_INVALID' USING ERRCODE = 'P0001';
  END IF;

  SELECT *
  INTO v_product
  FROM public.products
  WHERE id = p_product_id;

  IF NOT FOUND OR NOT v_product.is_visible OR NOT v_product.is_on_sale THEN
    RAISE EXCEPTION 'PRODUCT_UNAVAILABLE' USING ERRCODE = 'P0001';
  END IF;

  IF v_product.operational_status = 'maintenance' THEN
    RAISE EXCEPTION 'PRODUCT_MAINTENANCE' USING ERRCODE = 'P0001';
  END IF;

  IF v_product.product_mode IN ('free_link', 'free_direct') THEN
    RAISE EXCEPTION 'FREE_PRODUCT_NO_ORDER' USING ERRCODE = 'P0001';
  END IF;

  v_unit_price := public.resolve_effective_unit_price(
    v_product.price,
    v_product.flash_sale_price,
    v_product.flash_sale_ends_at,
    v_product.volume_tiers,
    p_quantity,
    v_now
  );
  v_subtotal := v_unit_price * p_quantity::bigint;

  SELECT *
  INTO v_coupon
  FROM public.coupons c
  WHERE upper(btrim(c.code)) = v_clean_code;

  IF NOT FOUND OR NOT v_coupon.is_active THEN
    RAISE EXCEPTION 'COUPON_INVALID' USING ERRCODE = 'P0001';
  END IF;

  IF v_coupon.starts_at IS NOT NULL AND v_now < v_coupon.starts_at THEN
    RAISE EXCEPTION 'COUPON_NOT_STARTED' USING ERRCODE = 'P0001';
  END IF;

  IF v_coupon.expires_at IS NOT NULL AND v_now > v_coupon.expires_at THEN
    RAISE EXCEPTION 'COUPON_EXPIRED' USING ERRCODE = 'P0001';
  END IF;

  IF v_coupon.product_id IS NOT NULL AND v_coupon.product_id <> v_product.id THEN
    RAISE EXCEPTION 'COUPON_WRONG_PRODUCT' USING ERRCODE = 'P0001';
  END IF;

  IF v_subtotal < v_coupon.min_order_amount THEN
    RAISE EXCEPTION 'COUPON_MIN_ORDER_NOT_MET' USING ERRCODE = 'P0001';
  END IF;

  IF v_coupon.max_uses IS NOT NULL AND v_coupon.used_count >= v_coupon.max_uses THEN
    RAISE EXCEPTION 'COUPON_USAGE_LIMIT_REACHED' USING ERRCODE = 'P0001';
  END IF;

  IF v_user_id IS NOT NULL THEN
    SELECT COUNT(*)::integer
    INTO v_user_uses
    FROM public.orders o
    WHERE o.user_id = v_user_id
      AND o.coupon_id = v_coupon.id
      AND o.status <> 'refunded';

    IF v_user_uses >= v_coupon.max_uses_per_user THEN
      RAISE EXCEPTION 'COUPON_USER_LIMIT_REACHED' USING ERRCODE = 'P0001';
    END IF;
  END IF;

  IF v_coupon.discount_type = 'percent' THEN
    v_raw_discount := (v_subtotal * v_coupon.discount_value) / 100;
    IF v_coupon.max_discount_amount IS NOT NULL
       AND v_raw_discount > v_coupon.max_discount_amount THEN
      v_raw_discount := v_coupon.max_discount_amount;
    END IF;
  ELSE
    v_raw_discount := v_coupon.discount_value;
  END IF;

  v_discount_amount := LEAST(v_subtotal, GREATEST(0::bigint, v_raw_discount));

  RETURN jsonb_build_object(
    'valid', true,
    'coupon_id', v_coupon.id,
    'code', upper(btrim(v_coupon.code)),
    'title', v_coupon.title,
    'discount_type', v_coupon.discount_type,
    'discount_value', v_coupon.discount_value,
    'max_discount_amount', v_coupon.max_discount_amount,
    'unit_price', v_unit_price,
    'subtotal_amount', v_subtotal,
    'discount_amount', v_discount_amount,
    'final_amount', GREATEST(0::bigint, v_subtotal - v_discount_amount)
  );
END;
$$;

REVOKE ALL ON FUNCTION public.validate_coupon_preview(text, uuid, integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.validate_coupon_preview(text, uuid, integer)
  TO anon, authenticated, service_role;

-- ---------------------------------------------------------------------------
-- 4. Extend public.orders, Private order_costs & user_notifications
-- ---------------------------------------------------------------------------

DO $$
DECLARE
  v_constraint_name text;
BEGIN
  FOR v_constraint_name IN
    SELECT c.conname
    FROM pg_constraint c
    WHERE c.conrelid = 'public.orders'::regclass
      AND c.contype = 'c'
      AND pg_get_constraintdef(c.oid) LIKE '%status%'
  LOOP
    EXECUTE format('ALTER TABLE public.orders DROP CONSTRAINT %I', v_constraint_name);
  END LOOP;
END $$;

ALTER TABLE public.orders
  ADD CONSTRAINT chk_orders_status_v7
    CHECK (status IN ('pending_approval', 'in_progress', 'completed', 'refunded'));

ALTER TABLE public.orders
  ADD COLUMN IF NOT EXISTS batch_code text,
  ADD COLUMN IF NOT EXISTS service_inputs jsonb NOT NULL DEFAULT '{}'::jsonb
    CHECK (jsonb_typeof(service_inputs) = 'object'),
  ADD COLUMN IF NOT EXISTS sla_deadline_at timestamptz,
  ADD COLUMN IF NOT EXISTS started_at timestamptz,
  ADD COLUMN IF NOT EXISTS started_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS is_preorder boolean NOT NULL DEFAULT false;

CREATE INDEX IF NOT EXISTS idx_orders_batch_code
  ON public.orders (batch_code)
  WHERE batch_code IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_orders_sla_pending
  ON public.orders (status, sla_deadline_at)
  WHERE status = 'pending_approval' AND sla_deadline_at IS NOT NULL;

CREATE TABLE IF NOT EXISTS public.order_costs (
  order_id uuid PRIMARY KEY REFERENCES public.orders(id) ON DELETE CASCADE,
  unit_cost bigint NOT NULL DEFAULT 0 CHECK (unit_cost >= 0),
  total_cost bigint NOT NULL DEFAULT 0 CHECK (total_cost >= 0),
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.order_costs ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.order_costs FROM PUBLIC, anon;
REVOKE INSERT, UPDATE, DELETE ON public.order_costs FROM authenticated;
GRANT SELECT ON public.order_costs TO authenticated, service_role;

DROP POLICY IF EXISTS "order_costs_select_staff" ON public.order_costs;
CREATE POLICY "order_costs_select_staff"
  ON public.order_costs FOR SELECT
  TO authenticated
  USING (
    public.has_permission('manage_orders')
    OR public.is_staff_or_admin()
  );

CREATE TABLE IF NOT EXISTS public.user_notifications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  kind text NOT NULL CHECK (kind IN ('order', 'service', 'deposit', 'withdrawal', 'ticket', 'system')),
  title text NOT NULL CHECK (char_length(btrim(title)) BETWEEN 1 AND 200),
  body text NOT NULL DEFAULT '',
  href text NOT NULL DEFAULT '/orders',
  is_read boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_user_notifications_user_unread
  ON public.user_notifications (user_id, is_read, created_at DESC);

ALTER TABLE public.user_notifications ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.user_notifications FROM PUBLIC, anon;
REVOKE INSERT, UPDATE, DELETE ON public.user_notifications FROM authenticated;
GRANT SELECT ON public.user_notifications TO authenticated, service_role;

DROP POLICY IF EXISTS "user_notifications_select_own" ON public.user_notifications;
CREATE POLICY "user_notifications_select_own"
  ON public.user_notifications FOR SELECT
  TO authenticated
  USING ((SELECT auth.uid()) = user_id);

CREATE OR REPLACE FUNCTION public.mark_notifications_read(
  p_notification_ids uuid[] DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_user_id uuid := auth.uid();
  v_count integer := 0;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'UNAUTHORIZED' USING ERRCODE = 'P0001';
  END IF;

  IF p_notification_ids IS NULL OR COALESCE(array_length(p_notification_ids, 1), 0) = 0 THEN
    UPDATE public.user_notifications
    SET is_read = true
    WHERE user_id = v_user_id
      AND is_read = false;
  ELSE
    UPDATE public.user_notifications
    SET is_read = true
    WHERE user_id = v_user_id
      AND is_read = false
      AND id = ANY(p_notification_ids);
  END IF;

  GET DIAGNOSTICS v_count = ROW_COUNT;

  RETURN jsonb_build_object('marked_count', v_count);
END;
$$;

REVOKE ALL ON FUNCTION public.mark_notifications_read(uuid[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.mark_notifications_read(uuid[]) TO authenticated;

-- ---------------------------------------------------------------------------
-- 5. Upgrade purchase_product (6-arg + 5/4/3-arg wrappers without DEFAULT overlap)
-- Global Lock Order: profiles -> coupons -> product_keys -> orders
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.purchase_product(
  p_product_id uuid,
  p_quantity integer,
  p_idempotency_key text,
  p_customer_note text,
  p_coupon_code text,
  p_service_inputs jsonb
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_user_id uuid;
  v_profile public.profiles%ROWTYPE;
  v_existing_order public.orders%ROWTYPE;
  v_product public.products%ROWTYPE;
  v_coupon public.coupons%ROWTYPE;
  v_coupon_id uuid := NULL;
  v_applied_coupon_code text := NULL;
  v_clean_coupon_code text := upper(btrim(COALESCE(p_coupon_code, '')));
  v_user_coupon_uses integer := 0;
  v_unit_price bigint;
  v_subtotal bigint;
  v_raw_discount bigint := 0;
  v_discount_amount bigint := 0;
  v_total_amount bigint;
  v_key_ids uuid[];
  v_now timestamptz := now();
  v_today_vn text;
  v_order_code text;
  v_order_id uuid;
  v_attempt integer := 0;
  v_balance_before bigint;
  v_balance_after bigint;
  v_snapshot jsonb;
  v_clean_note text := left(btrim(COALESCE(p_customer_note, '')), 500);
  v_clean_service_inputs jsonb := '{}'::jsonb;
  v_order_status text;
  v_fulfillment_mode text;
  v_is_preorder boolean := false;
  v_sla_deadline_at timestamptz := NULL;
  v_unit_cost bigint := 0;
BEGIN
  v_user_id := auth.uid();
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'UNAUTHORIZED' USING ERRCODE = 'P0001';
  END IF;

  IF p_quantity IS NULL OR p_quantity < 1 OR p_quantity > 10 THEN
    RAISE EXCEPTION 'INVALID_QUANTITY' USING ERRCODE = 'P0001';
  END IF;

  IF p_idempotency_key IS NULL OR char_length(btrim(p_idempotency_key)) < 8 THEN
    RAISE EXCEPTION 'INVALID_IDEMPOTENCY_KEY' USING ERRCODE = 'P0001';
  END IF;

  -- Lock 1: profiles
  SELECT *
  INTO v_profile
  FROM public.profiles
  WHERE id = v_user_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'UNAUTHORIZED' USING ERRCODE = 'P0001';
  END IF;

  IF v_profile.is_banned THEN
    RAISE EXCEPTION 'ACCOUNT_BANNED' USING ERRCODE = 'P0001';
  END IF;

  -- Idempotency check
  SELECT *
  INTO v_existing_order
  FROM public.orders
  WHERE idempotency_key = p_idempotency_key;

  IF FOUND THEN
    IF v_existing_order.user_id <> v_user_id THEN
      RAISE EXCEPTION 'INVALID_IDEMPOTENCY_KEY' USING ERRCODE = 'P0001';
    END IF;

    RETURN jsonb_build_object(
      'order_id', v_existing_order.id,
      'order_code', v_existing_order.order_code,
      'status', v_existing_order.status,
      'quantity', v_existing_order.quantity,
      'unit_price', v_existing_order.unit_price,
      'subtotal_amount', v_existing_order.subtotal_amount,
      'discount_amount', v_existing_order.discount_amount,
      'coupon_code', v_existing_order.coupon_code,
      'total_amount', v_existing_order.total_amount,
      'balance_after', v_profile.balance,
      'is_preorder', v_existing_order.is_preorder,
      'sla_deadline_at', v_existing_order.sla_deadline_at,
      'idempotent', true
    );
  END IF;

  SELECT *
  INTO v_product
  FROM public.products
  WHERE id = p_product_id
  FOR SHARE;

  IF NOT FOUND OR NOT v_product.is_visible OR NOT v_product.is_on_sale THEN
    RAISE EXCEPTION 'PRODUCT_UNAVAILABLE' USING ERRCODE = 'P0001';
  END IF;

  IF v_product.operational_status = 'maintenance' THEN
    RAISE EXCEPTION 'PRODUCT_MAINTENANCE' USING ERRCODE = 'P0001';
  END IF;

  IF v_product.product_mode IN ('free_link', 'free_direct') THEN
    RAISE EXCEPTION 'FREE_PRODUCT_NO_ORDER' USING ERRCODE = 'P0001';
  END IF;

  v_clean_service_inputs := public.validate_and_normalize_service_inputs(
    v_product.product_mode,
    v_product.service_fields,
    p_service_inputs
  );

  v_unit_price := public.resolve_effective_unit_price(
    v_product.price,
    v_product.flash_sale_price,
    v_product.flash_sale_ends_at,
    v_product.volume_tiers,
    p_quantity,
    v_now
  );
  v_subtotal := v_unit_price * p_quantity::bigint;

  -- Lock 2 (optional): coupons
  IF v_clean_coupon_code <> '' THEN
    SELECT *
    INTO v_coupon
    FROM public.coupons c
    WHERE upper(btrim(c.code)) = v_clean_coupon_code
    FOR UPDATE;

    IF NOT FOUND OR NOT v_coupon.is_active THEN
      RAISE EXCEPTION 'COUPON_INVALID' USING ERRCODE = 'P0001';
    END IF;

    IF v_coupon.starts_at IS NOT NULL AND v_now < v_coupon.starts_at THEN
      RAISE EXCEPTION 'COUPON_NOT_STARTED' USING ERRCODE = 'P0001';
    END IF;

    IF v_coupon.expires_at IS NOT NULL AND v_now > v_coupon.expires_at THEN
      RAISE EXCEPTION 'COUPON_EXPIRED' USING ERRCODE = 'P0001';
    END IF;

    IF v_coupon.product_id IS NOT NULL AND v_coupon.product_id <> v_product.id THEN
      RAISE EXCEPTION 'COUPON_WRONG_PRODUCT' USING ERRCODE = 'P0001';
    END IF;

    IF v_subtotal < v_coupon.min_order_amount THEN
      RAISE EXCEPTION 'COUPON_MIN_ORDER_NOT_MET' USING ERRCODE = 'P0001';
    END IF;

    IF v_coupon.max_uses IS NOT NULL AND v_coupon.used_count >= v_coupon.max_uses THEN
      RAISE EXCEPTION 'COUPON_USAGE_LIMIT_REACHED' USING ERRCODE = 'P0001';
    END IF;

    SELECT COUNT(*)::integer
    INTO v_user_coupon_uses
    FROM public.orders o
    WHERE o.user_id = v_user_id
      AND o.coupon_id = v_coupon.id
      AND o.status <> 'refunded';

    IF v_user_coupon_uses >= v_coupon.max_uses_per_user THEN
      RAISE EXCEPTION 'COUPON_USER_LIMIT_REACHED' USING ERRCODE = 'P0001';
    END IF;

    IF v_coupon.discount_type = 'percent' THEN
      v_raw_discount := (v_subtotal * v_coupon.discount_value) / 100;
      IF v_coupon.max_discount_amount IS NOT NULL
         AND v_raw_discount > v_coupon.max_discount_amount THEN
        v_raw_discount := v_coupon.max_discount_amount;
      END IF;
    ELSE
      v_raw_discount := v_coupon.discount_value;
    END IF;

    v_discount_amount := LEAST(v_subtotal, GREATEST(0::bigint, v_raw_discount));
    v_coupon_id := v_coupon.id;
    v_applied_coupon_code := upper(btrim(v_coupon.code));
  END IF;

  v_total_amount := GREATEST(0::bigint, v_subtotal - v_discount_amount);

  IF v_profile.balance < v_total_amount THEN
    RAISE EXCEPTION 'INSUFFICIENT_BALANCE' USING ERRCODE = 'P0001';
  END IF;

  IF v_product.product_mode = 'paid_auto' THEN
    -- Lock 3: product_keys (FOR UPDATE SKIP LOCKED)
    SELECT array_agg(k.id)
    INTO v_key_ids
    FROM (
      SELECT pk.id
      FROM public.product_keys pk
      WHERE pk.product_id = p_product_id
        AND pk.status = 'available'
      ORDER BY pk.created_at ASC, pk.id ASC
      LIMIT p_quantity
      FOR UPDATE SKIP LOCKED
    ) k;

    IF v_key_ids IS NOT NULL AND COALESCE(array_length(v_key_ids, 1), 0) = p_quantity THEN
      v_order_status := 'completed';
      v_fulfillment_mode := 'auto';
      v_is_preorder := false;
    ELSIF v_product.allow_preorder = true THEN
      v_key_ids := NULL;
      v_order_status := 'pending_approval';
      v_fulfillment_mode := 'manual';
      v_is_preorder := true;
    ELSE
      RAISE EXCEPTION 'OUT_OF_STOCK' USING ERRCODE = 'P0001';
    END IF;
  ELSE
    v_order_status := 'pending_approval';
    v_fulfillment_mode := 'manual';
    v_is_preorder := false;
  END IF;

  IF v_order_status = 'pending_approval'
     AND v_product.sla_hours IS NOT NULL
     AND v_product.sla_hours > 0 THEN
    v_sla_deadline_at := v_now + make_interval(hours => v_product.sla_hours);
  END IF;

  -- Lock 4: orders
  v_today_vn := to_char(v_now AT TIME ZONE 'Asia/Ho_Chi_Minh', 'YYYYMMDD');
  v_snapshot := jsonb_build_object(
    'id', v_product.id,
    'name', v_product.name,
    'slug', v_product.slug,
    'price', v_unit_price,
    'base_price', v_product.price,
    'thumbnail_url', v_product.thumbnail_url,
    'product_mode', v_product.product_mode,
    'variant_label', NULLIF(btrim(v_product.variant_label), ''),
    'warranty_label', NULLIF(btrim(v_product.warranty_label), ''),
    'version_label', NULLIF(btrim(v_product.version_label), ''),
    'download_url', CASE
      WHEN v_order_status = 'completed' THEN NULLIF(btrim(v_product.download_url), '')
      ELSE NULL
    END,
    'sla_hours', v_product.sla_hours,
    'sla_label', NULLIF(btrim(v_product.sla_label), ''),
    'is_preorder', v_is_preorder,
    'service_inputs', v_clean_service_inputs,
    'subtotal_amount', v_subtotal,
    'discount_amount', v_discount_amount,
    'coupon_code', v_applied_coupon_code
  );

  LOOP
    v_attempt := v_attempt + 1;
    v_order_code := 'HLOI-' || v_today_vn || '-' ||
      upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 6));

    BEGIN
      INSERT INTO public.orders (
        order_code,
        user_id,
        product_id,
        quantity,
        unit_price,
        subtotal_amount,
        discount_amount,
        coupon_id,
        coupon_code,
        total_amount,
        status,
        fulfillment_mode,
        customer_note,
        service_inputs,
        sla_deadline_at,
        is_preorder,
        idempotency_key,
        product_snapshot
      )
      VALUES (
        v_order_code,
        v_user_id,
        p_product_id,
        p_quantity,
        v_unit_price,
        v_subtotal,
        v_discount_amount,
        v_coupon_id,
        v_applied_coupon_code,
        v_total_amount,
        v_order_status,
        v_fulfillment_mode,
        v_clean_note,
        v_clean_service_inputs,
        v_sla_deadline_at,
        v_is_preorder,
        p_idempotency_key,
        v_snapshot
      )
      RETURNING id INTO v_order_id;

      EXIT;
    EXCEPTION
      WHEN unique_violation THEN
        IF v_attempt >= 5 THEN
          RAISE;
        END IF;
    END;
  END LOOP;

  v_unit_cost := COALESCE(v_product.cost_price, 0);
  INSERT INTO public.order_costs (order_id, unit_cost, total_cost)
  VALUES (v_order_id, v_unit_cost, v_unit_cost * p_quantity::bigint);

  IF v_coupon_id IS NOT NULL THEN
    UPDATE public.coupons
    SET used_count = used_count + 1
    WHERE id = v_coupon_id;
  END IF;

  IF v_order_status = 'completed' AND v_key_ids IS NOT NULL THEN
    UPDATE public.product_keys
    SET status = 'sold',
        order_id = v_order_id,
        sold_to = v_user_id,
        sold_at = v_now
    WHERE id = ANY(v_key_ids);

    UPDATE public.products
    SET sold_count = sold_count + p_quantity
    WHERE id = p_product_id;
  END IF;

  v_balance_before := v_profile.balance;
  v_balance_after := v_balance_before - v_total_amount;

  UPDATE public.profiles
  SET balance = v_balance_after
  WHERE id = v_user_id;

  INSERT INTO public.wallet_transactions (
    user_id,
    type,
    amount,
    balance_before,
    balance_after,
    reference_id,
    note,
    actor_id
  )
  VALUES (
    v_user_id,
    'purchase',
    -v_total_amount,
    v_balance_before,
    v_balance_after,
    v_order_id,
    CASE
      WHEN v_is_preorder
        THEN 'Đặt trước ' || v_product.name || ' (x' || p_quantity || ') - ' || v_order_code
      WHEN v_product.product_mode = 'service'
        THEN 'Đặt dịch vụ ' || v_product.name || ' (x' || p_quantity || ') - ' || v_order_code
      WHEN v_fulfillment_mode = 'manual'
        THEN 'Đặt mua (chờ duyệt) ' || v_product.name || ' (x' || p_quantity || ') - ' || v_order_code
      ELSE 'Mua ' || v_product.name || ' (x' || p_quantity || ') - ' || v_order_code
    END || COALESCE(' [Mã: ' || v_applied_coupon_code || ']', ''),
    v_user_id
  );

  INSERT INTO public.user_notifications (user_id, kind, title, body, href)
  VALUES (
    v_user_id,
    CASE WHEN v_product.product_mode = 'service' THEN 'service' ELSE 'order' END,
    CASE
      WHEN v_order_status = 'completed' THEN 'Đơn hàng ' || v_order_code || ' đã giao tự động'
      WHEN v_is_preorder THEN 'Đã ghi nhận Đặt trước ' || v_order_code
      ELSE 'Đã tiếp nhận đơn ' || v_order_code
    END,
    v_product.name || ' (x' || p_quantity || ')',
    '/orders/' || v_order_id::text
  );

  RETURN jsonb_build_object(
    'order_id', v_order_id,
    'order_code', v_order_code,
    'status', v_order_status,
    'quantity', p_quantity,
    'unit_price', v_unit_price,
    'subtotal_amount', v_subtotal,
    'discount_amount', v_discount_amount,
    'coupon_code', v_applied_coupon_code,
    'total_amount', v_total_amount,
    'balance_after', v_balance_after,
    'is_preorder', v_is_preorder,
    'sla_deadline_at', v_sla_deadline_at,
    'idempotent', false
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.purchase_product(
  p_product_id uuid,
  p_quantity integer,
  p_idempotency_key text,
  p_customer_note text,
  p_coupon_code text
)
RETURNS jsonb
LANGUAGE sql
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT public.purchase_product(
    p_product_id,
    p_quantity,
    p_idempotency_key,
    p_customer_note,
    p_coupon_code,
    '{}'::jsonb
  );
$$;

CREATE OR REPLACE FUNCTION public.purchase_product(
  p_product_id uuid,
  p_quantity integer,
  p_idempotency_key text,
  p_customer_note text
)
RETURNS jsonb
LANGUAGE sql
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT public.purchase_product(
    p_product_id,
    p_quantity,
    p_idempotency_key,
    p_customer_note,
    NULL::text,
    '{}'::jsonb
  );
$$;

CREATE OR REPLACE FUNCTION public.purchase_product(
  p_product_id uuid,
  p_quantity integer,
  p_idempotency_key text
)
RETURNS jsonb
LANGUAGE sql
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT public.purchase_product(
    p_product_id,
    p_quantity,
    p_idempotency_key,
    ''::text,
    NULL::text,
    '{}'::jsonb
  );
$$;

REVOKE ALL ON FUNCTION public.purchase_product(uuid, integer, text, text, text, jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.purchase_product(uuid, integer, text, text, text, jsonb) TO authenticated;
REVOKE ALL ON FUNCTION public.purchase_product(uuid, integer, text, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.purchase_product(uuid, integer, text, text, text) TO authenticated;
REVOKE ALL ON FUNCTION public.purchase_product(uuid, integer, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.purchase_product(uuid, integer, text, text) TO authenticated;
REVOKE ALL ON FUNCTION public.purchase_product(uuid, integer, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.purchase_product(uuid, integer, text) TO authenticated;

-- ---------------------------------------------------------------------------
-- 6. Atomic Multi-Item Cart Checkout RPC: checkout_cart
-- Creates independent orders sharing batch_code = 'CART-YYYYMMDD-XXXXXX'
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.checkout_cart(
  p_items jsonb,
  p_idempotency_key text,
  p_coupon_code text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_user_id uuid := auth.uid();
  v_profile public.profiles%ROWTYPE;
  v_first_existing public.orders%ROWTYPE;
  v_existing_orders_json jsonb;
  v_clean_coupon_code text := upper(btrim(COALESCE(p_coupon_code, '')));
  v_coupon public.coupons%ROWTYPE;
  v_coupon_id uuid := NULL;
  v_applied_coupon_code text := NULL;
  v_user_coupon_uses integer := 0;
  v_now timestamptz := now();
  v_today_vn text;
  v_batch_code text;
  v_item_count integer;
  v_cart_subtotal bigint := 0;
  v_eligible_subtotal bigint := 0;
  v_raw_discount bigint := 0;
  v_cart_discount bigint := 0;
  v_cart_total bigint := 0;
  v_qualifying_count integer := 0;
  v_qualifying_seen integer := 0;
  v_discount_allocated bigint := 0;
  v_running_balance bigint;
  v_balance_before bigint;
  v_claimed_all_key_ids uuid[] := ARRAY[]::uuid[];
  v_orders_out jsonb := '[]'::jsonb;
  v_first_order_id uuid := NULL;
  v_rec record;
  v_product public.products%ROWTYPE;
  v_clean_service_inputs jsonb;
  v_clean_note text;
  v_unit_price bigint;
  v_item_subtotal bigint;
  v_item_discount bigint;
  v_item_total bigint;
  v_key_ids uuid[];
  v_order_status text;
  v_fulfillment_mode text;
  v_is_preorder boolean;
  v_sla_deadline_at timestamptz;
  v_order_code text;
  v_order_id uuid;
  v_attempt integer;
  v_snapshot jsonb;
  v_unit_cost bigint;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'UNAUTHORIZED' USING ERRCODE = 'P0001';
  END IF;

  IF p_idempotency_key IS NULL OR char_length(btrim(p_idempotency_key)) < 8 THEN
    RAISE EXCEPTION 'INVALID_IDEMPOTENCY_KEY' USING ERRCODE = 'P0001';
  END IF;

  IF p_items IS NULL OR jsonb_typeof(p_items) <> 'array' THEN
    RAISE EXCEPTION 'INVALID_QUANTITY' USING ERRCODE = 'P0001';
  END IF;

  v_item_count := jsonb_array_length(p_items);
  IF v_item_count < 1 OR v_item_count > 10 THEN
    RAISE EXCEPTION 'INVALID_QUANTITY' USING ERRCODE = 'P0001';
  END IF;

  -- Lock 1: profiles
  SELECT *
  INTO v_profile
  FROM public.profiles
  WHERE id = v_user_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'UNAUTHORIZED' USING ERRCODE = 'P0001';
  END IF;

  IF v_profile.is_banned THEN
    RAISE EXCEPTION 'ACCOUNT_BANNED' USING ERRCODE = 'P0001';
  END IF;

  -- Idempotency check via slot :1
  SELECT *
  INTO v_first_existing
  FROM public.orders
  WHERE idempotency_key = p_idempotency_key || ':1';

  IF FOUND THEN
    IF v_first_existing.user_id <> v_user_id THEN
      RAISE EXCEPTION 'INVALID_IDEMPOTENCY_KEY' USING ERRCODE = 'P0001';
    END IF;

    SELECT
      COALESCE(jsonb_agg(
        jsonb_build_object(
          'order_id', o.id,
          'order_code', o.order_code,
          'product_id', o.product_id,
          'status', o.status,
          'quantity', o.quantity,
          'unit_price', o.unit_price,
          'subtotal_amount', o.subtotal_amount,
          'discount_amount', o.discount_amount,
          'total_amount', o.total_amount,
          'is_preorder', o.is_preorder,
          'sla_deadline_at', o.sla_deadline_at
        )
        ORDER BY o.created_at ASC, o.id ASC
      ), '[]'::jsonb),
      COALESCE(SUM(o.subtotal_amount), 0)::bigint,
      COALESCE(SUM(o.discount_amount), 0)::bigint,
      COALESCE(SUM(o.total_amount), 0)::bigint
    INTO
      v_existing_orders_json,
      v_cart_subtotal,
      v_cart_discount,
      v_cart_total
    FROM public.orders o
    WHERE o.user_id = v_user_id
      AND o.batch_code = v_first_existing.batch_code;

    RETURN jsonb_build_object(
      'batch_code', v_first_existing.batch_code,
      'coupon_code', v_first_existing.coupon_code,
      'orders', v_existing_orders_json,
      'subtotal_amount', v_cart_subtotal,
      'discount_amount', v_cart_discount,
      'total_amount', v_cart_total,
      'balance_after', v_profile.balance,
      'idempotent', true
    );
  END IF;

  CREATE TEMP TABLE IF NOT EXISTS _tmp_cart_items (
    orig_idx integer NOT NULL,
    product_id uuid NOT NULL,
    quantity integer NOT NULL,
    customer_note text NOT NULL,
    raw_service_inputs jsonb NOT NULL,
    clean_service_inputs jsonb NOT NULL,
    unit_price bigint NOT NULL,
    subtotal_amount bigint NOT NULL,
    discount_amount bigint NOT NULL,
    order_status text NOT NULL,
    fulfillment_mode text NOT NULL,
    is_preorder boolean NOT NULL,
    sla_deadline_at timestamptz,
    key_ids uuid[]
  ) ON COMMIT DROP;
  TRUNCATE TABLE _tmp_cart_items;

  FOR v_rec IN
    SELECT
      elem.ordinality::integer AS orig_idx,
      NULLIF(btrim(COALESCE(elem.val ->> 'product_id', '')), '') AS raw_pid,
      COALESCE(elem.val ->> 'quantity', '') AS raw_qty,
      left(btrim(COALESCE(elem.val ->> 'customer_note', '')), 500) AS clean_note,
      COALESCE(elem.val -> 'service_inputs', '{}'::jsonb) AS raw_service_inputs
    FROM jsonb_array_elements(p_items) WITH ORDINALITY AS elem(val, ordinality)
    ORDER BY NULLIF(btrim(COALESCE(elem.val ->> 'product_id', '')), '') ASC, elem.ordinality ASC
  LOOP
    IF v_rec.raw_pid IS NULL
       OR v_rec.raw_pid !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN
      RAISE EXCEPTION 'INVALID_PRODUCT' USING ERRCODE = 'P0001';
    END IF;

    IF v_rec.raw_qty !~ '^[0-9]+$' THEN
      RAISE EXCEPTION 'INVALID_QUANTITY' USING ERRCODE = 'P0001';
    END IF;

    IF v_rec.raw_qty::integer < 1 OR v_rec.raw_qty::integer > 10 THEN
      RAISE EXCEPTION 'INVALID_QUANTITY' USING ERRCODE = 'P0001';
    END IF;

    SELECT *
    INTO v_product
    FROM public.products
    WHERE id = v_rec.raw_pid::uuid
    FOR SHARE;

    IF NOT FOUND OR NOT v_product.is_visible OR NOT v_product.is_on_sale THEN
      RAISE EXCEPTION 'PRODUCT_UNAVAILABLE' USING ERRCODE = 'P0001';
    END IF;

    IF v_product.operational_status = 'maintenance' THEN
      RAISE EXCEPTION 'PRODUCT_MAINTENANCE' USING ERRCODE = 'P0001';
    END IF;

    IF v_product.product_mode IN ('free_link', 'free_direct') THEN
      RAISE EXCEPTION 'FREE_PRODUCT_NO_ORDER' USING ERRCODE = 'P0001';
    END IF;

    v_clean_service_inputs := public.validate_and_normalize_service_inputs(
      v_product.product_mode,
      v_product.service_fields,
      v_rec.raw_service_inputs
    );

    v_unit_price := public.resolve_effective_unit_price(
      v_product.price,
      v_product.flash_sale_price,
      v_product.flash_sale_ends_at,
      v_product.volume_tiers,
      v_rec.raw_qty::integer,
      v_now
    );
    v_item_subtotal := v_unit_price * v_rec.raw_qty::bigint;
    v_cart_subtotal := v_cart_subtotal + v_item_subtotal;

    INSERT INTO _tmp_cart_items (
      orig_idx,
      product_id,
      quantity,
      customer_note,
      raw_service_inputs,
      clean_service_inputs,
      unit_price,
      subtotal_amount,
      discount_amount,
      order_status,
      fulfillment_mode,
      is_preorder,
      sla_deadline_at,
      key_ids
    )
    VALUES (
      v_rec.orig_idx,
      v_product.id,
      v_rec.raw_qty::integer,
      v_rec.clean_note,
      v_rec.raw_service_inputs,
      v_clean_service_inputs,
      v_unit_price,
      v_item_subtotal,
      0,
      'pending_approval',
      'manual',
      false,
      NULL,
      NULL
    );
  END LOOP;

  -- Lock 2 (optional): coupons
  IF v_clean_coupon_code <> '' THEN
    SELECT *
    INTO v_coupon
    FROM public.coupons c
    WHERE upper(btrim(c.code)) = v_clean_coupon_code
    FOR UPDATE;

    IF NOT FOUND OR NOT v_coupon.is_active THEN
      RAISE EXCEPTION 'COUPON_INVALID' USING ERRCODE = 'P0001';
    END IF;

    IF v_coupon.starts_at IS NOT NULL AND v_now < v_coupon.starts_at THEN
      RAISE EXCEPTION 'COUPON_NOT_STARTED' USING ERRCODE = 'P0001';
    END IF;

    IF v_coupon.expires_at IS NOT NULL AND v_now > v_coupon.expires_at THEN
      RAISE EXCEPTION 'COUPON_EXPIRED' USING ERRCODE = 'P0001';
    END IF;

    SELECT
      COALESCE(SUM(t.subtotal_amount), 0)::bigint,
      COUNT(*)::integer
    INTO v_eligible_subtotal, v_qualifying_count
    FROM _tmp_cart_items t
    WHERE v_coupon.product_id IS NULL OR t.product_id = v_coupon.product_id;

    IF v_coupon.product_id IS NOT NULL AND v_qualifying_count = 0 THEN
      RAISE EXCEPTION 'COUPON_WRONG_PRODUCT' USING ERRCODE = 'P0001';
    END IF;

    IF v_eligible_subtotal < v_coupon.min_order_amount THEN
      RAISE EXCEPTION 'COUPON_MIN_ORDER_NOT_MET' USING ERRCODE = 'P0001';
    END IF;

    IF v_coupon.max_uses IS NOT NULL AND v_coupon.used_count >= v_coupon.max_uses THEN
      RAISE EXCEPTION 'COUPON_USAGE_LIMIT_REACHED' USING ERRCODE = 'P0001';
    END IF;

    SELECT COUNT(*)::integer
    INTO v_user_coupon_uses
    FROM public.orders o
    WHERE o.user_id = v_user_id
      AND o.coupon_id = v_coupon.id
      AND o.status <> 'refunded';

    IF v_user_coupon_uses >= v_coupon.max_uses_per_user THEN
      RAISE EXCEPTION 'COUPON_USER_LIMIT_REACHED' USING ERRCODE = 'P0001';
    END IF;

    IF v_coupon.discount_type = 'percent' THEN
      v_raw_discount := (v_eligible_subtotal * v_coupon.discount_value) / 100;
      IF v_coupon.max_discount_amount IS NOT NULL
         AND v_raw_discount > v_coupon.max_discount_amount THEN
        v_raw_discount := v_coupon.max_discount_amount;
      END IF;
    ELSE
      v_raw_discount := v_coupon.discount_value;
    END IF;

    v_cart_discount := LEAST(v_eligible_subtotal, GREATEST(0::bigint, v_raw_discount));
    v_coupon_id := v_coupon.id;
    v_applied_coupon_code := upper(btrim(v_coupon.code));

    IF v_cart_discount > 0 AND v_eligible_subtotal > 0 THEN
      FOR v_rec IN
        SELECT orig_idx, subtotal_amount
        FROM _tmp_cart_items
        WHERE v_coupon.product_id IS NULL OR product_id = v_coupon.product_id
        ORDER BY orig_idx ASC
      LOOP
        v_qualifying_seen := v_qualifying_seen + 1;
        IF v_qualifying_seen = v_qualifying_count THEN
          v_item_discount := GREATEST(0::bigint, v_cart_discount - v_discount_allocated);
        ELSE
          v_item_discount := LEAST(
            v_rec.subtotal_amount,
            (v_rec.subtotal_amount * v_cart_discount) / v_eligible_subtotal
          );
          v_discount_allocated := v_discount_allocated + v_item_discount;
        END IF;

        UPDATE _tmp_cart_items
        SET discount_amount = v_item_discount
        WHERE orig_idx = v_rec.orig_idx;
      END LOOP;
    END IF;
  END IF;

  v_cart_total := GREATEST(0::bigint, v_cart_subtotal - v_cart_discount);

  IF v_profile.balance < v_cart_total THEN
    RAISE EXCEPTION 'INSUFFICIENT_BALANCE' USING ERRCODE = 'P0001';
  END IF;

  -- Lock 3: product_keys in product_id ASC order
  FOR v_rec IN
    SELECT t.*, p.product_mode, p.allow_preorder, p.sla_hours
    FROM _tmp_cart_items t
    JOIN public.products p ON p.id = t.product_id
    ORDER BY t.product_id ASC, t.orig_idx ASC
  LOOP
    v_key_ids := NULL;
    v_is_preorder := false;
    v_sla_deadline_at := NULL;

    IF v_rec.product_mode = 'paid_auto' THEN
      SELECT array_agg(k.id)
      INTO v_key_ids
      FROM (
        SELECT pk.id
        FROM public.product_keys pk
        WHERE pk.product_id = v_rec.product_id
          AND pk.status = 'available'
          AND NOT (pk.id = ANY(v_claimed_all_key_ids))
        ORDER BY pk.created_at ASC, pk.id ASC
        LIMIT v_rec.quantity
        FOR UPDATE SKIP LOCKED
      ) k;

      IF v_key_ids IS NOT NULL AND COALESCE(array_length(v_key_ids, 1), 0) = v_rec.quantity THEN
        v_order_status := 'completed';
        v_fulfillment_mode := 'auto';
        v_claimed_all_key_ids := array_cat(v_claimed_all_key_ids, v_key_ids);
      ELSIF v_rec.allow_preorder = true THEN
        v_key_ids := NULL;
        v_order_status := 'pending_approval';
        v_fulfillment_mode := 'manual';
        v_is_preorder := true;
      ELSE
        RAISE EXCEPTION 'OUT_OF_STOCK' USING ERRCODE = 'P0001';
      END IF;
    ELSE
      v_order_status := 'pending_approval';
      v_fulfillment_mode := 'manual';
    END IF;

    IF v_order_status = 'pending_approval'
       AND v_rec.sla_hours IS NOT NULL
       AND v_rec.sla_hours > 0 THEN
      v_sla_deadline_at := v_now + make_interval(hours => v_rec.sla_hours);
    END IF;

    UPDATE _tmp_cart_items
    SET order_status = v_order_status,
        fulfillment_mode = v_fulfillment_mode,
        is_preorder = v_is_preorder,
        sla_deadline_at = v_sla_deadline_at,
        key_ids = v_key_ids
    WHERE orig_idx = v_rec.orig_idx;
  END LOOP;

  -- Lock 4: create batch orders + ledger entries
  v_today_vn := to_char(v_now AT TIME ZONE 'Asia/Ho_Chi_Minh', 'YYYYMMDD');
  v_batch_code := 'CART-' || v_today_vn || '-' ||
    upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 6));
  v_running_balance := v_profile.balance;

  FOR v_rec IN
    SELECT t.*
    FROM _tmp_cart_items t
    ORDER BY t.orig_idx ASC
  LOOP
    SELECT *
    INTO v_product
    FROM public.products
    WHERE id = v_rec.product_id;

    v_item_total := GREATEST(0::bigint, v_rec.subtotal_amount - v_rec.discount_amount);

    v_snapshot := jsonb_build_object(
      'id', v_product.id,
      'name', v_product.name,
      'slug', v_product.slug,
      'price', v_rec.unit_price,
      'base_price', v_product.price,
      'thumbnail_url', v_product.thumbnail_url,
      'product_mode', v_product.product_mode,
      'variant_label', NULLIF(btrim(v_product.variant_label), ''),
      'warranty_label', NULLIF(btrim(v_product.warranty_label), ''),
      'version_label', NULLIF(btrim(v_product.version_label), ''),
      'download_url', CASE
        WHEN v_rec.order_status = 'completed' THEN NULLIF(btrim(v_product.download_url), '')
        ELSE NULL
      END,
      'sla_hours', v_product.sla_hours,
      'sla_label', NULLIF(btrim(v_product.sla_label), ''),
      'is_preorder', v_rec.is_preorder,
      'batch_code', v_batch_code,
      'service_inputs', v_rec.clean_service_inputs,
      'subtotal_amount', v_rec.subtotal_amount,
      'discount_amount', v_rec.discount_amount,
      'coupon_code', v_applied_coupon_code
    );

    v_attempt := 0;
    LOOP
      v_attempt := v_attempt + 1;
      v_order_code := 'HLOI-' || v_today_vn || '-' ||
        upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 6));

      BEGIN
        INSERT INTO public.orders (
          order_code,
          batch_code,
          user_id,
          product_id,
          quantity,
          unit_price,
          subtotal_amount,
          discount_amount,
          coupon_id,
          coupon_code,
          total_amount,
          status,
          fulfillment_mode,
          customer_note,
          service_inputs,
          sla_deadline_at,
          is_preorder,
          idempotency_key,
          product_snapshot
        )
        VALUES (
          v_order_code,
          v_batch_code,
          v_user_id,
          v_product.id,
          v_rec.quantity,
          v_rec.unit_price,
          v_rec.subtotal_amount,
          v_rec.discount_amount,
          v_coupon_id,
          v_applied_coupon_code,
          v_item_total,
          v_rec.order_status,
          v_rec.fulfillment_mode,
          v_rec.customer_note,
          v_rec.clean_service_inputs,
          v_rec.sla_deadline_at,
          v_rec.is_preorder,
          p_idempotency_key || ':' || v_rec.orig_idx::text,
          v_snapshot
        )
        RETURNING id INTO v_order_id;

        EXIT;
      EXCEPTION
        WHEN unique_violation THEN
          IF v_attempt >= 5 THEN
            RAISE;
          END IF;
      END;
    END LOOP;

    IF v_first_order_id IS NULL THEN
      v_first_order_id := v_order_id;
    END IF;

    v_unit_cost := COALESCE(v_product.cost_price, 0);
    INSERT INTO public.order_costs (order_id, unit_cost, total_cost)
    VALUES (v_order_id, v_unit_cost, v_unit_cost * v_rec.quantity::bigint);

    IF v_rec.order_status = 'completed' AND v_rec.key_ids IS NOT NULL THEN
      UPDATE public.product_keys
      SET status = 'sold',
          order_id = v_order_id,
          sold_to = v_user_id,
          sold_at = v_now
      WHERE id = ANY(v_rec.key_ids);

      UPDATE public.products
      SET sold_count = sold_count + v_rec.quantity
      WHERE id = v_product.id;
    END IF;

    v_balance_before := v_running_balance;
    v_running_balance := v_balance_before - v_item_total;

    INSERT INTO public.wallet_transactions (
      user_id,
      type,
      amount,
      balance_before,
      balance_after,
      reference_id,
      note,
      actor_id
    )
    VALUES (
      v_user_id,
      'purchase',
      -v_item_total,
      v_balance_before,
      v_running_balance,
      v_order_id,
      '[' || v_batch_code || '] ' ||
        CASE
          WHEN v_rec.is_preorder THEN 'Đặt trước '
          WHEN v_product.product_mode = 'service' THEN 'Đặt dịch vụ '
          ELSE 'Mua '
        END ||
        v_product.name || ' (x' || v_rec.quantity || ') - ' || v_order_code ||
        COALESCE(' [Mã: ' || v_applied_coupon_code || ']', ''),
      v_user_id
    );

    v_orders_out := v_orders_out || jsonb_build_array(
      jsonb_build_object(
        'order_id', v_order_id,
        'order_code', v_order_code,
        'product_id', v_product.id,
        'product_name', v_product.name,
        'status', v_rec.order_status,
        'quantity', v_rec.quantity,
        'unit_price', v_rec.unit_price,
        'subtotal_amount', v_rec.subtotal_amount,
        'discount_amount', v_rec.discount_amount,
        'total_amount', v_item_total,
        'is_preorder', v_rec.is_preorder,
        'sla_deadline_at', v_rec.sla_deadline_at
      )
    );
  END LOOP;

  UPDATE public.profiles
  SET balance = v_running_balance
  WHERE id = v_user_id;

  IF v_coupon_id IS NOT NULL THEN
    UPDATE public.coupons
    SET used_count = used_count + 1
    WHERE id = v_coupon_id;
  END IF;

  INSERT INTO public.user_notifications (user_id, kind, title, body, href)
  VALUES (
    v_user_id,
    'order',
    'Thanh toán giỏ hàng ' || v_batch_code || ' (' || v_item_count || ' sản phẩm)',
    'Tổng thanh toán: ' || v_cart_total::text || ' ₫',
    CASE WHEN v_item_count = 1 AND v_first_order_id IS NOT NULL THEN '/orders/' || v_first_order_id::text ELSE '/orders' END
  );

  RETURN jsonb_build_object(
    'batch_code', v_batch_code,
    'coupon_code', v_applied_coupon_code,
    'orders', v_orders_out,
    'subtotal_amount', v_cart_subtotal,
    'discount_amount', v_cart_discount,
    'total_amount', v_cart_total,
    'balance_after', v_running_balance,
    'idempotent', false
  );
END;
$$;

REVOKE ALL ON FUNCTION public.checkout_cart(jsonb, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.checkout_cart(jsonb, text, text) TO authenticated;

-- ---------------------------------------------------------------------------
-- 7. Service Progression (in_progress), SLA Overdue Self-Cancel, Approvals, Refunds & Ticket Alerts
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.admin_start_order_processing(
  p_order_id uuid
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_actor_id uuid := auth.uid();
  v_order public.orders%ROWTYPE;
  v_now timestamptz := now();
BEGIN
  IF v_actor_id IS NULL OR NOT public.has_permission('manage_orders') THEN
    RAISE EXCEPTION 'FORBIDDEN' USING ERRCODE = '42501';
  END IF;

  SELECT *
  INTO v_order
  FROM public.orders
  WHERE id = p_order_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'ORDER_NOT_FOUND' USING ERRCODE = 'P0001';
  END IF;

  IF v_order.status <> 'pending_approval' THEN
    RAISE EXCEPTION 'ORDER_NOT_PENDING' USING ERRCODE = 'P0001';
  END IF;

  UPDATE public.orders
  SET status = 'in_progress',
      started_at = v_now,
      started_by = v_actor_id
  WHERE id = v_order.id;

  INSERT INTO public.admin_audit_logs (
    actor_id,
    action,
    target_type,
    target_id,
    old_data,
    new_data,
    reason
  )
  VALUES (
    v_actor_id,
    'admin_start_order_processing',
    'order',
    v_order.id::text,
    jsonb_build_object('status', v_order.status),
    jsonb_build_object('status', 'in_progress', 'started_at', v_now),
    'Bắt đầu xử lý đơn hàng ' || v_order.order_code || ' (khóa tự hủy SLA)'
  );

  INSERT INTO public.user_notifications (user_id, kind, title, body, href)
  VALUES (
    v_order.user_id,
    'service',
    'Đơn hàng ' || v_order.order_code || ' đang được thực hiện',
    'Quản trị viên đã tiếp nhận và bắt đầu xử lý đơn hàng của bạn.',
    '/orders/' || v_order.id::text
  );

  RETURN jsonb_build_object(
    'order_id', v_order.id,
    'order_code', v_order.order_code,
    'status', 'in_progress',
    'started_at', v_now
  );
END;
$$;

REVOKE ALL ON FUNCTION public.admin_start_order_processing(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_start_order_processing(uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.cancel_overdue_service_order(
  p_order_id uuid
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_user_id uuid := auth.uid();
  v_profile public.profiles%ROWTYPE;
  v_order public.orders%ROWTYPE;
  v_balance_before bigint;
  v_balance_after bigint;
  v_now timestamptz := now();
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'UNAUTHORIZED' USING ERRCODE = 'P0001';
  END IF;

  -- Lock 1: profiles -> Lock 2: orders
  SELECT *
  INTO v_profile
  FROM public.profiles
  WHERE id = v_user_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'UNAUTHORIZED' USING ERRCODE = 'P0001';
  END IF;

  IF v_profile.is_banned THEN
    RAISE EXCEPTION 'ACCOUNT_BANNED' USING ERRCODE = 'P0001';
  END IF;

  SELECT *
  INTO v_order
  FROM public.orders
  WHERE id = p_order_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'ORDER_NOT_FOUND' USING ERRCODE = 'P0001';
  END IF;

  IF v_order.user_id <> v_user_id THEN
    RAISE EXCEPTION 'FORBIDDEN' USING ERRCODE = '42501';
  END IF;

  IF v_order.status = 'in_progress' THEN
    RAISE EXCEPTION 'ORDER_ALREADY_IN_PROGRESS' USING ERRCODE = 'P0001';
  END IF;

  IF v_order.status <> 'pending_approval' THEN
    RAISE EXCEPTION 'ORDER_NOT_CANCELLABLE' USING ERRCODE = 'P0001';
  END IF;

  IF v_order.sla_deadline_at IS NULL OR v_now <= v_order.sla_deadline_at THEN
    RAISE EXCEPTION 'SLA_NOT_EXPIRED' USING ERRCODE = 'P0001';
  END IF;

  v_balance_before := v_profile.balance;
  v_balance_after := v_balance_before + v_order.total_amount;

  UPDATE public.profiles
  SET balance = v_balance_after
  WHERE id = v_user_id;

  UPDATE public.orders
  SET status = 'refunded',
      refund_reason = 'Khách tự hủy đơn quá hạn cam kết SLA (hoàn ví 100%)',
      refunded_at = v_now,
      refunded_by = v_user_id
  WHERE id = v_order.id;

  INSERT INTO public.wallet_transactions (
    user_id,
    type,
    amount,
    balance_before,
    balance_after,
    reference_id,
    note,
    actor_id
  )
  VALUES (
    v_user_id,
    'refund',
    v_order.total_amount,
    v_balance_before,
    v_balance_after,
    v_order.id,
    'Hoàn ví 100% do quá hạn SLA đơn ' || v_order.order_code,
    v_user_id
  );

  INSERT INTO public.admin_audit_logs (
    actor_id,
    action,
    target_type,
    target_id,
    old_data,
    new_data,
    reason
  )
  VALUES (
    v_user_id,
    'member_cancel_overdue_sla_order',
    'order',
    v_order.id::text,
    jsonb_build_object('status', v_order.status, 'balance', v_balance_before),
    jsonb_build_object('status', 'refunded', 'balance', v_balance_after),
    'Khách tự hủy đơn quá hạn cam kết SLA: ' || v_order.order_code
  );

  INSERT INTO public.user_notifications (user_id, kind, title, body, href)
  VALUES (
    v_user_id,
    'service',
    'Đã hủy đơn quá hạn SLA ' || v_order.order_code,
    'Hệ thống đã hoàn 100% (' || v_order.total_amount::text || ' ₫) về Ví.',
    '/orders/' || v_order.id::text
  );

  RETURN jsonb_build_object(
    'order_id', v_order.id,
    'order_code', v_order.order_code,
    'status', 'refunded',
    'refunded_amount', v_order.total_amount,
    'balance_after', v_balance_after
  );
END;
$$;

REVOKE ALL ON FUNCTION public.cancel_overdue_service_order(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.cancel_overdue_service_order(uuid) TO authenticated;

-- Update admin_approve_manual_order: accept both 'pending_approval' and 'in_progress' + notify buyer
CREATE OR REPLACE FUNCTION public.admin_approve_manual_order(
  p_order_id uuid,
  p_delivered_keys text[],
  p_delivery_note text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_actor_id uuid;
  v_order public.orders%ROWTYPE;
  v_clean_note text := left(btrim(COALESCE(p_delivery_note, '')), 1000);
  v_raw_key text;
  v_trimmed_key text;
  v_clean_keys text[] := ARRAY[]::text[];
  v_existing_key_id uuid;
  v_pulled_ids uuid[];
  v_delivered_count integer := 0;
  v_product_download_url text;
  v_now timestamptz := now();
BEGIN
  v_actor_id := auth.uid();
  IF v_actor_id IS NULL OR NOT public.has_permission('manage_orders') THEN
    RAISE EXCEPTION 'FORBIDDEN' USING ERRCODE = '42501';
  END IF;

  IF p_delivered_keys IS NOT NULL THEN
    FOREACH v_raw_key IN ARRAY p_delivered_keys
    LOOP
      v_trimmed_key := btrim(COALESCE(v_raw_key, ''));
      IF v_trimmed_key <> '' AND NOT (v_trimmed_key = ANY(v_clean_keys)) THEN
        v_clean_keys := array_append(v_clean_keys, v_trimmed_key);
      END IF;
    END LOOP;
  END IF;

  SELECT *
  INTO v_order
  FROM public.orders
  WHERE id = p_order_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'ORDER_NOT_FOUND' USING ERRCODE = 'P0001';
  END IF;

  IF v_order.status NOT IN ('pending_approval', 'in_progress') THEN
    RAISE EXCEPTION 'ORDER_NOT_PENDING' USING ERRCODE = 'P0001';
  END IF;

  IF COALESCE(array_length(v_clean_keys, 1), 0) > 0 THEN
    FOREACH v_trimmed_key IN ARRAY v_clean_keys
    LOOP
      UPDATE public.product_keys
      SET status = 'sold',
          order_id = v_order.id,
          sold_to = v_order.user_id,
          sold_at = v_now
      WHERE product_id = v_order.product_id
        AND key_value = v_trimmed_key
        AND status = 'available'
      RETURNING id INTO v_existing_key_id;

      IF NOT FOUND THEN
        BEGIN
          INSERT INTO public.product_keys (
            product_id,
            key_value,
            status,
            order_id,
            sold_to,
            sold_at,
            created_by
          )
          VALUES (
            v_order.product_id,
            v_trimmed_key,
            'sold',
            v_order.id,
            v_order.user_id,
            v_now,
            v_actor_id
          );
        EXCEPTION
          WHEN unique_violation THEN
            RAISE EXCEPTION 'DUPLICATE_KEY_ALREADY_USED' USING ERRCODE = 'P0001';
        END;
      END IF;

      v_delivered_count := v_delivered_count + 1;
    END LOOP;
  ELSE
    SELECT array_agg(k.id)
    INTO v_pulled_ids
    FROM (
      SELECT pk.id
      FROM public.product_keys pk
      WHERE pk.product_id = v_order.product_id
        AND pk.status = 'available'
      ORDER BY pk.created_at ASC, pk.id ASC
      LIMIT v_order.quantity
      FOR UPDATE SKIP LOCKED
    ) k;

    IF v_pulled_ids IS NOT NULL AND COALESCE(array_length(v_pulled_ids, 1), 0) > 0 THEN
      UPDATE public.product_keys
      SET status = 'sold',
          order_id = v_order.id,
          sold_to = v_order.user_id,
          sold_at = v_now
      WHERE id = ANY(v_pulled_ids);

      v_delivered_count := array_length(v_pulled_ids, 1);
    ELSIF v_clean_note = '' THEN
      RAISE EXCEPTION 'EMPTY_DELIVERY_CONTENT' USING ERRCODE = 'P0001';
    END IF;
  END IF;

  SELECT NULLIF(btrim(p.download_url), '')
  INTO v_product_download_url
  FROM public.products p
  WHERE p.id = v_order.product_id;

  UPDATE public.orders
  SET status = 'completed',
      admin_delivery_note = NULLIF(v_clean_note, ''),
      approved_at = v_now,
      approved_by = v_actor_id,
      product_snapshot = COALESCE(v_order.product_snapshot, '{}'::jsonb) || CASE
        WHEN v_product_download_url IS NOT NULL
          THEN jsonb_build_object('download_url', v_product_download_url)
        ELSE '{}'::jsonb
      END
  WHERE id = v_order.id;

  UPDATE public.products
  SET sold_count = sold_count + v_order.quantity
  WHERE id = v_order.product_id;

  INSERT INTO public.admin_audit_logs (
    actor_id,
    action,
    target_type,
    target_id,
    old_data,
    new_data,
    reason
  )
  VALUES (
    v_actor_id,
    'admin_approve_manual_order',
    'order',
    v_order.id::text,
    jsonb_build_object('status', v_order.status),
    jsonb_build_object(
      'status', 'completed',
      'delivered_keys_count', v_delivered_count,
      'has_delivery_note', v_clean_note <> ''
    ),
    COALESCE(NULLIF(v_clean_note, ''), 'Admin duyệt và giao đơn hàng thủ công')
  );

  INSERT INTO public.user_notifications (user_id, kind, title, body, href)
  VALUES (
    v_order.user_id,
    'order',
    'Đơn hàng ' || v_order.order_code || ' đã hoàn tất',
    COALESCE(NULLIF(v_clean_note, ''), 'Kết quả / Key của bạn đã sẵn sàng trong hóa đơn.'),
    '/orders/' || v_order.id::text
  );

  RETURN jsonb_build_object(
    'order_id', v_order.id,
    'order_code', v_order.order_code,
    'status', 'completed',
    'delivered_keys_count', v_delivered_count
  );
END;
$$;

REVOKE ALL ON FUNCTION public.admin_approve_manual_order(uuid, text[], text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_approve_manual_order(uuid, text[], text) TO authenticated;

-- Update admin_refund_order to also notify buyer
CREATE OR REPLACE FUNCTION public.admin_refund_order(
  p_order_id uuid,
  p_reason text,
  p_revoke_keys boolean DEFAULT true
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_actor_id uuid;
  v_order_user_id uuid;
  v_profile public.profiles%ROWTYPE;
  v_order public.orders%ROWTYPE;
  v_balance_before bigint;
  v_balance_after bigint;
  v_clean_reason text;
  v_should_revoke boolean := COALESCE(p_revoke_keys, true);
  v_revoked_count integer := 0;
  v_now timestamptz := now();
BEGIN
  v_actor_id := auth.uid();
  IF v_actor_id IS NULL OR NOT public.has_permission('manage_orders') THEN
    RAISE EXCEPTION 'FORBIDDEN' USING ERRCODE = '42501';
  END IF;

  v_clean_reason := btrim(COALESCE(p_reason, ''));
  IF char_length(v_clean_reason) < 5 THEN
    RAISE EXCEPTION 'EMPTY_REASON' USING ERRCODE = 'P0001';
  END IF;

  SELECT o.user_id
  INTO v_order_user_id
  FROM public.orders o
  WHERE o.id = p_order_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'ORDER_NOT_FOUND' USING ERRCODE = 'P0001';
  END IF;

  SELECT *
  INTO v_profile
  FROM public.profiles
  WHERE id = v_order_user_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'USER_NOT_FOUND' USING ERRCODE = 'P0001';
  END IF;

  PERFORM pk.id
  FROM public.product_keys pk
  WHERE pk.order_id = p_order_id
  ORDER BY pk.id ASC
  FOR UPDATE;

  SELECT *
  INTO v_order
  FROM public.orders
  WHERE id = p_order_id
  FOR UPDATE;

  IF v_order.status = 'refunded' THEN
    RAISE EXCEPTION 'ALREADY_REFUNDED' USING ERRCODE = 'P0001';
  END IF;

  v_balance_before := v_profile.balance;
  v_balance_after := v_balance_before + v_order.total_amount;

  UPDATE public.profiles
  SET balance = v_balance_after
  WHERE id = v_profile.id;

  IF v_should_revoke THEN
    UPDATE public.product_keys
    SET status = 'revoked',
        revoked_at = v_now
    WHERE order_id = p_order_id
      AND status = 'sold';
    GET DIAGNOSTICS v_revoked_count = ROW_COUNT;
  END IF;

  UPDATE public.orders
  SET status = 'refunded',
      refund_reason = v_clean_reason,
      refunded_at = v_now,
      refunded_by = v_actor_id
  WHERE id = p_order_id;

  IF v_order.status = 'completed' THEN
    UPDATE public.products
    SET sold_count = GREATEST(0, sold_count - v_order.quantity)
    WHERE id = v_order.product_id;
  END IF;

  INSERT INTO public.wallet_transactions (
    user_id,
    type,
    amount,
    balance_before,
    balance_after,
    reference_id,
    note,
    actor_id
  )
  VALUES (
    v_profile.id,
    'refund',
    v_order.total_amount,
    v_balance_before,
    v_balance_after,
    p_order_id,
    'Hoàn tiền đơn ' || v_order.order_code || ': ' || v_clean_reason,
    v_actor_id
  );

  INSERT INTO public.admin_audit_logs (
    actor_id,
    action,
    target_type,
    target_id,
    old_data,
    new_data,
    reason
  )
  VALUES (
    v_actor_id,
    'admin_refund_order',
    'order',
    p_order_id::text,
    jsonb_build_object('status', v_order.status, 'balance', v_balance_before),
    jsonb_build_object(
      'status', 'refunded',
      'balance', v_balance_after,
      'revoke_keys', v_should_revoke,
      'revoked_keys', v_revoked_count
    ),
    v_clean_reason
  );

  INSERT INTO public.user_notifications (user_id, kind, title, body, href)
  VALUES (
    v_profile.id,
    'order',
    'Đơn hàng ' || v_order.order_code || ' đã được hoàn tiền',
    'Đã hoàn ' || v_order.total_amount::text || ' ₫ về Ví: ' || left(v_clean_reason, 120),
    '/orders/' || p_order_id::text
  );

  RETURN jsonb_build_object(
    'order_id', p_order_id,
    'order_code', v_order.order_code,
    'status', 'refunded',
    'refunded_amount', v_order.total_amount,
    'balance_after', v_balance_after,
    'revoked_keys', v_revoked_count
  );
END;
$$;

REVOKE ALL ON FUNCTION public.admin_refund_order(uuid, text, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_refund_order(uuid, text, boolean) TO authenticated, service_role;

-- Update reply_support_ticket so staff replies notify the ticket owner
CREATE OR REPLACE FUNCTION public.reply_support_ticket(
  p_ticket_id uuid,
  p_message text,
  p_attachment_url text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_caller_id uuid := auth.uid();
  v_caller public.profiles%ROWTYPE;
  v_ticket public.support_tickets%ROWTYPE;
  v_is_staff boolean := false;
  v_sender_role text := 'member';
  v_next_status text := 'member_replied';
  v_clean_message text := left(btrim(COALESCE(p_message, '')), 4000);
  v_clean_attachment text := NULLIF(btrim(COALESCE(p_attachment_url, '')), '');
  v_message_id uuid;
  v_now timestamptz := now();
BEGIN
  IF v_caller_id IS NULL THEN
    RAISE EXCEPTION 'UNAUTHORIZED' USING ERRCODE = 'P0001';
  END IF;

  SELECT *
  INTO v_caller
  FROM public.profiles
  WHERE id = v_caller_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'UNAUTHORIZED' USING ERRCODE = 'P0001';
  END IF;

  IF v_caller.is_banned THEN
    RAISE EXCEPTION 'ACCOUNT_BANNED' USING ERRCODE = 'P0001';
  END IF;

  v_is_staff := public.has_permission('manage_orders');

  SELECT *
  INTO v_ticket
  FROM public.support_tickets
  WHERE id = p_ticket_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'TICKET_NOT_FOUND' USING ERRCODE = 'P0001';
  END IF;

  IF v_ticket.user_id <> v_caller_id AND NOT v_is_staff THEN
    RAISE EXCEPTION 'FORBIDDEN' USING ERRCODE = '42501';
  END IF;

  IF v_ticket.status = 'closed' THEN
    RAISE EXCEPTION 'TICKET_CLOSED' USING ERRCODE = 'P0001';
  END IF;

  IF char_length(v_clean_message) < 1 THEN
    RAISE EXCEPTION 'INVALID_TICKET_MESSAGE' USING ERRCODE = 'P0001';
  END IF;

  IF v_clean_attachment IS NOT NULL THEN
    IF char_length(v_clean_attachment) > 500
       OR left(lower(v_clean_attachment), 8) <> 'https://' THEN
      RAISE EXCEPTION 'INVALID_ATTACHMENT_URL' USING ERRCODE = 'P0001';
    END IF;
  END IF;

  IF v_is_staff AND v_ticket.user_id <> v_caller_id THEN
    v_sender_role := CASE WHEN v_caller.role = 'admin' THEN 'admin' ELSE 'staff' END;
    v_next_status := 'staff_replied';
  ELSE
    v_sender_role := 'member';
    v_next_status := 'member_replied';
  END IF;

  INSERT INTO public.support_ticket_messages (
    ticket_id,
    sender_id,
    sender_role,
    body,
    attachment_url,
    created_at
  )
  VALUES (
    v_ticket.id,
    v_caller_id,
    v_sender_role,
    v_clean_message,
    v_clean_attachment,
    v_now
  )
  RETURNING id INTO v_message_id;

  UPDATE public.support_tickets
  SET status = v_next_status,
      last_message_at = v_now,
      resolved_at = NULL,
      resolved_by = NULL
  WHERE id = v_ticket.id;

  IF v_sender_role IN ('admin', 'staff') AND v_ticket.user_id <> v_caller_id THEN
    INSERT INTO public.user_notifications (user_id, kind, title, body, href)
    VALUES (
      v_ticket.user_id,
      'ticket',
      'Phản hồi mới cho Ticket ' || v_ticket.ticket_code,
      left(v_clean_message, 140),
      '/tickets/' || v_ticket.id::text
    );
  END IF;

  RETURN jsonb_build_object(
    'message_id', v_message_id,
    'ticket_id', v_ticket.id,
    'status', v_next_status,
    'sender_role', v_sender_role
  );
END;
$$;

REVOKE ALL ON FUNCTION public.reply_support_ticket(uuid, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.reply_support_ticket(uuid, text, text) TO authenticated;

-- ---------------------------------------------------------------------------
-- 8. Transparent Bank Underpay / Overpay (deposits.requested_amount + Webhook RPC)
-- ---------------------------------------------------------------------------

ALTER TABLE public.deposits
  ADD COLUMN IF NOT EXISTS requested_amount bigint;

UPDATE public.deposits
SET requested_amount = amount
WHERE requested_amount IS NULL;

CREATE OR REPLACE FUNCTION public.create_manual_deposit_request(
  p_amount bigint,
  p_user_note text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_user_id uuid;
  v_profile public.profiles%ROWTYPE;
  v_pending_count integer;
  v_settings_data jsonb;
  v_min_amount bigint := 10000;
  v_max_amount bigint := 10000000;
  v_min_text text;
  v_max_text text;
  v_now timestamptz := now();
  v_today_vn text;
  v_app_trans_id text;
  v_transfer_note text;
  v_clean_user_note text := left(btrim(COALESCE(p_user_note, '')), 300);
  v_inserted public.deposits%ROWTYPE;
BEGIN
  v_user_id := auth.uid();
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'UNAUTHORIZED' USING ERRCODE = '42501';
  END IF;

  SELECT *
  INTO v_profile
  FROM public.profiles
  WHERE id = v_user_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'UNAUTHORIZED' USING ERRCODE = '42501';
  END IF;

  IF v_profile.is_banned THEN
    RAISE EXCEPTION 'ACCOUNT_BANNED' USING ERRCODE = 'P0001';
  END IF;

  SELECT s.data
  INTO v_settings_data
  FROM public.site_settings s
  WHERE s.id = 1;

  IF v_settings_data IS NOT NULL THEN
    v_min_text := v_settings_data ->> 'deposit_min_vnd';
    v_max_text := v_settings_data ->> 'deposit_max_vnd';
    IF v_min_text ~ '^[0-9]+$' THEN
      v_min_amount := GREATEST(1000, v_min_text::bigint);
    END IF;
    IF v_max_text ~ '^[0-9]+$' THEN
      v_max_amount := GREATEST(v_min_amount, v_max_text::bigint);
    END IF;
  END IF;

  IF p_amount IS NULL OR p_amount < v_min_amount OR p_amount > v_max_amount THEN
    RAISE EXCEPTION 'INVALID_AMOUNT' USING ERRCODE = 'P0001';
  END IF;

  SELECT COUNT(*)::integer
  INTO v_pending_count
  FROM public.deposits d
  WHERE d.user_id = v_user_id
    AND d.status = 'pending';

  IF v_pending_count >= 3 THEN
    RAISE EXCEPTION 'TOO_MANY_PENDING_DEPOSITS' USING ERRCODE = 'P0001';
  END IF;

  v_today_vn := to_char(v_now AT TIME ZONE 'Asia/Ho_Chi_Minh', 'YYMMDD');
  v_app_trans_id := 'MANUAL_' || v_today_vn || '_' ||
    upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 8));
  v_transfer_note := 'HLOI ' ||
    upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 6));

  INSERT INTO public.deposits (
    user_id,
    provider,
    amount,
    requested_amount,
    status,
    app_trans_id,
    transfer_note,
    user_note,
    expires_at
  )
  VALUES (
    v_user_id,
    'manual_bank',
    p_amount,
    p_amount,
    'pending',
    v_app_trans_id,
    v_transfer_note,
    NULLIF(v_clean_user_note, ''),
    v_now + interval '24 hours'
  )
  RETURNING *
  INTO v_inserted;

  RETURN to_jsonb(v_inserted);
END;
$$;

REVOKE ALL ON FUNCTION public.create_manual_deposit_request(bigint, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.create_manual_deposit_request(bigint, text) TO authenticated;

CREATE OR REPLACE FUNCTION public.credit_wallet_from_bank_webhook(
  p_app_trans_id text,
  p_bank_ref text,
  p_amount bigint,
  p_raw_webhook jsonb
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_deposit_user_id uuid;
  v_profile public.profiles%ROWTYPE;
  v_deposit public.deposits%ROWTYPE;
  v_balance_before bigint;
  v_balance_after bigint;
  v_clean_ref text := left(btrim(COALESCE(p_bank_ref, '')), 120);
  v_requested_amount bigint;
  v_diff bigint := 0;
  v_diff_note text := NULL;
  v_now timestamptz := now();
BEGIN
  IF current_user IN ('authenticated', 'anon') THEN
    RAISE EXCEPTION 'FORBIDDEN' USING ERRCODE = '42501';
  END IF;

  SELECT d.user_id
  INTO v_deposit_user_id
  FROM public.deposits d
  WHERE d.app_trans_id = p_app_trans_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'DEPOSIT_NOT_FOUND' USING ERRCODE = 'P0001';
  END IF;

  -- Lock 1: profiles -> Lock 2: deposits
  SELECT *
  INTO v_profile
  FROM public.profiles
  WHERE id = v_deposit_user_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'USER_NOT_FOUND' USING ERRCODE = 'P0001';
  END IF;

  SELECT *
  INTO v_deposit
  FROM public.deposits
  WHERE app_trans_id = p_app_trans_id
  FOR UPDATE;

  IF v_deposit.status = 'paid' THEN
    RETURN jsonb_build_object(
      'already_paid', true,
      'deposit_id', v_deposit.id,
      'user_id', v_profile.id,
      'amount', v_deposit.amount,
      'requested_amount', COALESCE(v_deposit.requested_amount, v_deposit.amount),
      'amount_diff', v_deposit.amount - COALESCE(v_deposit.requested_amount, v_deposit.amount),
      'balance_after', v_profile.balance
    );
  END IF;

  IF v_deposit.status <> 'pending' THEN
    RAISE EXCEPTION 'DEPOSIT_NOT_PAYABLE' USING ERRCODE = 'P0001';
  END IF;

  IF NULLIF(v_clean_ref, '') IS NOT NULL AND EXISTS (
    SELECT 1
    FROM public.deposits existing
    WHERE existing.provider = 'manual_bank'
      AND existing.status = 'paid'
      AND existing.zp_trans_id = v_clean_ref
      AND existing.id <> v_deposit.id
  ) THEN
    RAISE EXCEPTION 'DUPLICATE_BANK_REF' USING ERRCODE = 'P0001';
  END IF;

  IF p_amount IS NULL OR p_amount < 1000 OR p_amount > 500000000 THEN
    RAISE EXCEPTION 'AMOUNT_MISMATCH' USING ERRCODE = 'P0001';
  END IF;

  v_requested_amount := COALESCE(v_deposit.requested_amount, v_deposit.amount);
  v_diff := p_amount - v_requested_amount;

  IF v_diff > 0 THEN
    v_diff_note := 'Chuyển dư +' || v_diff::text || ' ₫ so với yêu cầu (' ||
      v_requested_amount::text || ' ₫) — đã cộng đủ ' || p_amount::text || ' ₫ vào Ví';
  ELSIF v_diff < 0 THEN
    v_diff_note := 'Chuyển thiếu ' || abs(v_diff)::text || ' ₫ so với yêu cầu (' ||
      v_requested_amount::text || ' ₫) — đã cộng đúng ' || p_amount::text || ' ₫ thực nhận vào Ví';
  END IF;

  v_balance_before := v_profile.balance;
  v_balance_after := v_balance_before + p_amount;

  UPDATE public.profiles
  SET balance = v_balance_after
  WHERE id = v_profile.id;

  UPDATE public.deposits
  SET status = 'paid',
      requested_amount = v_requested_amount,
      amount = p_amount,
      zp_trans_id = COALESCE(NULLIF(v_clean_ref, ''), zp_trans_id),
      raw_callback = COALESCE(p_raw_webhook, raw_callback),
      paid_at = COALESCE(paid_at, v_now),
      error_note = v_diff_note
  WHERE id = v_deposit.id;

  INSERT INTO public.wallet_transactions (
    user_id,
    type,
    amount,
    balance_before,
    balance_after,
    reference_id,
    note,
    actor_id
  )
  VALUES (
    v_profile.id,
    'deposit',
    p_amount,
    v_balance_before,
    v_balance_after,
    v_deposit.id,
    'Nạp ví Ngân hàng tự động (' ||
      COALESCE(NULLIF(v_deposit.transfer_note, ''), p_app_trans_id) || ')' ||
      CASE
        WHEN v_diff > 0 THEN ' [Dư +' || v_diff::text || ' ₫]'
        WHEN v_diff < 0 THEN ' [Thiếu ' || abs(v_diff)::text || ' ₫]'
        ELSE ''
      END,
    v_profile.id
  );

  INSERT INTO public.admin_audit_logs (
    actor_id,
    action,
    target_type,
    target_id,
    old_data,
    new_data,
    reason
  )
  VALUES (
    NULL,
    'system_auto_approve_bank_deposit',
    'deposit',
    v_deposit.id::text,
    jsonb_build_object('status', v_deposit.status, 'requested_amount', v_requested_amount, 'balance', v_balance_before),
    jsonb_build_object(
      'status', 'paid',
      'requested_amount', v_requested_amount,
      'amount', p_amount,
      'amount_diff', v_diff,
      'balance', v_balance_after,
      'bank_ref', NULLIF(v_clean_ref, '')
    ),
    COALESCE(
      v_diff_note,
      'Tự động xác nhận biến động số dư ngân hàng qua Webhook (' ||
        COALESCE(NULLIF(v_clean_ref, ''), p_app_trans_id) || ')'
    )
  );

  INSERT INTO public.user_notifications (user_id, kind, title, body, href)
  VALUES (
    v_profile.id,
    'deposit',
    'Đã cộng +' || p_amount::text || ' ₫ vào Ví',
    COALESCE(v_diff_note, 'Giao dịch ' || COALESCE(NULLIF(v_deposit.transfer_note, ''), p_app_trans_id) || ' đã hoàn tất.'),
    '/deposit'
  );

  RETURN jsonb_build_object(
    'already_paid', false,
    'deposit_id', v_deposit.id,
    'user_id', v_profile.id,
    'amount', p_amount,
    'requested_amount', v_requested_amount,
    'amount_diff', v_diff,
    'balance_after', v_balance_after
  );
END;
$$;

REVOKE ALL ON FUNCTION public.credit_wallet_from_bank_webhook(text, text, bigint, jsonb)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.credit_wallet_from_bank_webhook(text, text, bigint, jsonb)
  TO service_role;

-- Update admin_approve_manual_deposit to also send user_notifications
CREATE OR REPLACE FUNCTION public.admin_approve_manual_deposit(
  p_deposit_id uuid,
  p_note text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_actor_id uuid;
  v_deposit_user_id uuid;
  v_profile public.profiles%ROWTYPE;
  v_deposit public.deposits%ROWTYPE;
  v_balance_before bigint;
  v_balance_after bigint;
  v_clean_note text := left(btrim(COALESCE(p_note, '')), 500);
  v_now timestamptz := now();
BEGIN
  v_actor_id := auth.uid();
  IF v_actor_id IS NULL OR NOT public.has_permission('manage_deposits') THEN
    RAISE EXCEPTION 'FORBIDDEN' USING ERRCODE = '42501';
  END IF;

  SELECT d.user_id
  INTO v_deposit_user_id
  FROM public.deposits d
  WHERE d.id = p_deposit_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'DEPOSIT_NOT_FOUND' USING ERRCODE = 'P0001';
  END IF;

  SELECT *
  INTO v_profile
  FROM public.profiles
  WHERE id = v_deposit_user_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'USER_NOT_FOUND' USING ERRCODE = 'P0001';
  END IF;

  SELECT *
  INTO v_deposit
  FROM public.deposits
  WHERE id = p_deposit_id
  FOR UPDATE;

  IF v_deposit.status = 'paid' THEN
    RETURN jsonb_build_object(
      'already_paid', true,
      'deposit_id', v_deposit.id,
      'user_id', v_profile.id,
      'amount', v_deposit.amount,
      'balance_after', v_profile.balance
    );
  END IF;

  IF v_deposit.status <> 'pending' THEN
    RAISE EXCEPTION 'DEPOSIT_NOT_PAYABLE' USING ERRCODE = 'P0001';
  END IF;

  v_balance_before := v_profile.balance;
  v_balance_after := v_balance_before + v_deposit.amount;

  UPDATE public.profiles
  SET balance = v_balance_after
  WHERE id = v_profile.id;

  UPDATE public.deposits
  SET status = 'paid',
      paid_at = v_now,
      reviewed_by = v_actor_id,
      reviewed_at = v_now,
      error_note = NULL
  WHERE id = v_deposit.id;

  INSERT INTO public.wallet_transactions (
    user_id,
    type,
    amount,
    balance_before,
    balance_after,
    reference_id,
    note,
    actor_id
  )
  VALUES (
    v_profile.id,
    'deposit',
    v_deposit.amount,
    v_balance_before,
    v_balance_after,
    v_deposit.id,
    'Duyệt nạp tiền (' || COALESCE(NULLIF(v_deposit.transfer_note, ''), v_deposit.app_trans_id) || ')' ||
      CASE WHEN v_clean_note <> '' THEN ' - ' || v_clean_note ELSE '' END,
    v_actor_id
  );

  INSERT INTO public.admin_audit_logs (
    actor_id,
    action,
    target_type,
    target_id,
    old_data,
    new_data,
    reason
  )
  VALUES (
    v_actor_id,
    'admin_approve_manual_deposit',
    'deposit',
    v_deposit.id::text,
    jsonb_build_object('status', v_deposit.status, 'balance', v_balance_before),
    jsonb_build_object('status', 'paid', 'amount', v_deposit.amount, 'balance', v_balance_after),
    COALESCE(NULLIF(v_clean_note, ''), 'Admin xác nhận đã nhận chuyển khoản và cộng ví')
  );

  INSERT INTO public.user_notifications (user_id, kind, title, body, href)
  VALUES (
    v_profile.id,
    'deposit',
    'Đã duyệt nạp +' || v_deposit.amount::text || ' ₫ vào Ví',
    COALESCE(NULLIF(v_clean_note, ''), 'Yêu cầu ' || COALESCE(NULLIF(v_deposit.transfer_note, ''), v_deposit.app_trans_id) || ' đã được duyệt.'),
    '/deposit'
  );

  RETURN jsonb_build_object(
    'already_paid', false,
    'deposit_id', v_deposit.id,
    'user_id', v_profile.id,
    'amount', v_deposit.amount,
    'balance_after', v_balance_after
  );
END;
$$;

REVOKE ALL ON FUNCTION public.admin_approve_manual_deposit(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_approve_manual_deposit(uuid, text) TO authenticated;

-- ---------------------------------------------------------------------------
-- 9. Wallet Withdrawals (wallet_transactions constraints + withdrawal_requests + 3 RPCs)
-- ---------------------------------------------------------------------------

DO $$
DECLARE
  v_constraint_name text;
BEGIN
  FOR v_constraint_name IN
    SELECT c.conname
    FROM pg_constraint c
    WHERE c.conrelid = 'public.wallet_transactions'::regclass
      AND c.contype = 'c'
      AND (
        pg_get_constraintdef(c.oid) LIKE '%admin_credit%'
        OR pg_get_constraintdef(c.oid) LIKE '%admin_debit%'
      )
  LOOP
    EXECUTE format('ALTER TABLE public.wallet_transactions DROP CONSTRAINT %I', v_constraint_name);
  END LOOP;
END $$;

ALTER TABLE public.wallet_transactions
  ADD CONSTRAINT chk_wallet_tx_type_v7
    CHECK (type IN ('deposit', 'purchase', 'refund', 'admin_credit', 'admin_debit', 'withdrawal', 'withdrawal_refund')),
  ADD CONSTRAINT chk_wallet_tx_sign_v7
    CHECK (
      (type IN ('deposit', 'admin_credit', 'withdrawal_refund') AND amount > 0)
      OR (type = 'refund' AND amount >= 0)
      OR (type = 'purchase' AND amount <= 0)
      OR (type IN ('admin_debit', 'withdrawal') AND amount < 0)
    );

CREATE UNIQUE INDEX IF NOT EXISTS uq_wallet_tx_withdrawal
  ON public.wallet_transactions (type, reference_id)
  WHERE type IN ('withdrawal', 'withdrawal_refund') AND reference_id IS NOT NULL;

CREATE TABLE IF NOT EXISTS public.withdrawal_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  request_code text NOT NULL UNIQUE,
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  amount bigint NOT NULL CHECK (amount BETWEEN 10000 AND 100000000),
  bank_name text NOT NULL CHECK (char_length(btrim(bank_name)) BETWEEN 2 AND 80),
  account_number text NOT NULL CHECK (char_length(btrim(account_number)) BETWEEN 4 AND 40),
  account_holder text NOT NULL CHECK (char_length(btrim(account_holder)) BETWEEN 2 AND 100),
  user_note text NOT NULL DEFAULT '',
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'completed', 'rejected', 'cancelled')),
  admin_note text,
  reviewed_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  reviewed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_withdrawal_requests_user_created
  ON public.withdrawal_requests (user_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_withdrawal_requests_status_created
  ON public.withdrawal_requests (status, created_at DESC);

DROP TRIGGER IF EXISTS trg_withdrawal_requests_updated_at ON public.withdrawal_requests;
CREATE TRIGGER trg_withdrawal_requests_updated_at
  BEFORE UPDATE ON public.withdrawal_requests
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

ALTER TABLE public.withdrawal_requests ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.withdrawal_requests FROM PUBLIC, anon;
REVOKE INSERT, UPDATE, DELETE ON public.withdrawal_requests FROM authenticated;
GRANT SELECT ON public.withdrawal_requests TO authenticated, service_role;

DROP POLICY IF EXISTS "withdrawal_requests_select_own" ON public.withdrawal_requests;
CREATE POLICY "withdrawal_requests_select_own"
  ON public.withdrawal_requests FOR SELECT
  TO authenticated
  USING ((SELECT auth.uid()) = user_id);

DROP POLICY IF EXISTS "withdrawal_requests_select_staff" ON public.withdrawal_requests;
CREATE POLICY "withdrawal_requests_select_staff"
  ON public.withdrawal_requests FOR SELECT
  TO authenticated
  USING (public.has_permission('manage_deposits'));

CREATE OR REPLACE FUNCTION public.create_withdrawal_request(
  p_amount bigint,
  p_bank_name text,
  p_account_number text,
  p_account_holder text,
  p_user_note text DEFAULT ''
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_user_id uuid := auth.uid();
  v_profile public.profiles%ROWTYPE;
  v_pending_count integer := 0;
  v_clean_bank text := left(btrim(COALESCE(p_bank_name, '')), 80);
  v_clean_acc text := left(btrim(COALESCE(p_account_number, '')), 40);
  v_clean_holder text := upper(left(btrim(COALESCE(p_account_holder, '')), 100));
  v_clean_note text := left(btrim(COALESCE(p_user_note, '')), 300);
  v_now timestamptz := now();
  v_today_vn text;
  v_request_code text;
  v_req public.withdrawal_requests%ROWTYPE;
  v_balance_before bigint;
  v_balance_after bigint;
  v_attempt integer := 0;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'UNAUTHORIZED' USING ERRCODE = 'P0001';
  END IF;

  IF p_amount IS NULL OR p_amount < 10000 OR p_amount > 100000000 THEN
    RAISE EXCEPTION 'INVALID_AMOUNT' USING ERRCODE = 'P0001';
  END IF;

  IF char_length(v_clean_bank) < 2 OR char_length(v_clean_acc) < 4 OR char_length(v_clean_holder) < 2 THEN
    RAISE EXCEPTION 'INVALID_AMOUNT' USING ERRCODE = 'P0001';
  END IF;

  -- Lock 1: profiles
  SELECT *
  INTO v_profile
  FROM public.profiles
  WHERE id = v_user_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'UNAUTHORIZED' USING ERRCODE = 'P0001';
  END IF;

  IF v_profile.is_banned THEN
    RAISE EXCEPTION 'ACCOUNT_BANNED' USING ERRCODE = 'P0001';
  END IF;

  SELECT COUNT(*)::integer
  INTO v_pending_count
  FROM public.withdrawal_requests wr
  WHERE wr.user_id = v_user_id
    AND wr.status = 'pending';

  IF v_pending_count >= 2 THEN
    RAISE EXCEPTION 'TOO_MANY_PENDING_WITHDRAWALS' USING ERRCODE = 'P0001';
  END IF;

  IF v_profile.balance < p_amount THEN
    RAISE EXCEPTION 'INSUFFICIENT_BALANCE' USING ERRCODE = 'P0001';
  END IF;

  v_today_vn := to_char(v_now AT TIME ZONE 'Asia/Ho_Chi_Minh', 'YYYYMMDD');

  LOOP
    v_attempt := v_attempt + 1;
    v_request_code := 'WDR-' || v_today_vn || '-' ||
      upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 6));

    BEGIN
      INSERT INTO public.withdrawal_requests (
        request_code,
        user_id,
        amount,
        bank_name,
        account_number,
        account_holder,
        user_note,
        status
      )
      VALUES (
        v_request_code,
        v_user_id,
        p_amount,
        v_clean_bank,
        v_clean_acc,
        v_clean_holder,
        v_clean_note,
        'pending'
      )
      RETURNING * INTO v_req;

      EXIT;
    EXCEPTION
      WHEN unique_violation THEN
        IF v_attempt >= 5 THEN
          RAISE;
        END IF;
    END;
  END LOOP;

  v_balance_before := v_profile.balance;
  v_balance_after := v_balance_before - p_amount;

  UPDATE public.profiles
  SET balance = v_balance_after
  WHERE id = v_user_id;

  INSERT INTO public.wallet_transactions (
    user_id,
    type,
    amount,
    balance_before,
    balance_after,
    reference_id,
    note,
    actor_id
  )
  VALUES (
    v_user_id,
    'withdrawal',
    -p_amount,
    v_balance_before,
    v_balance_after,
    v_req.id,
    'Tạm giữ yêu cầu rút tiền ' || v_req.request_code || ' (' || v_clean_bank || ' - ' || v_clean_acc || ')',
    v_user_id
  );

  RETURN jsonb_build_object(
    'withdrawal_id', v_req.id,
    'request_code', v_req.request_code,
    'amount', v_req.amount,
    'status', v_req.status,
    'balance_after', v_balance_after
  );
END;
$$;

REVOKE ALL ON FUNCTION public.create_withdrawal_request(bigint, text, text, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.create_withdrawal_request(bigint, text, text, text, text) TO authenticated;

CREATE OR REPLACE FUNCTION public.cancel_my_withdrawal_request(
  p_request_id uuid
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_user_id uuid := auth.uid();
  v_profile public.profiles%ROWTYPE;
  v_req public.withdrawal_requests%ROWTYPE;
  v_balance_before bigint;
  v_balance_after bigint;
  v_now timestamptz := now();
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'UNAUTHORIZED' USING ERRCODE = 'P0001';
  END IF;

  -- Lock 1: profiles -> Lock 2: withdrawal_requests
  SELECT *
  INTO v_profile
  FROM public.profiles
  WHERE id = v_user_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'UNAUTHORIZED' USING ERRCODE = 'P0001';
  END IF;

  IF v_profile.is_banned THEN
    RAISE EXCEPTION 'ACCOUNT_BANNED' USING ERRCODE = 'P0001';
  END IF;

  SELECT *
  INTO v_req
  FROM public.withdrawal_requests
  WHERE id = p_request_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'DEPOSIT_NOT_FOUND' USING ERRCODE = 'P0001';
  END IF;

  IF v_req.user_id <> v_user_id THEN
    RAISE EXCEPTION 'FORBIDDEN' USING ERRCODE = '42501';
  END IF;

  IF v_req.status <> 'pending' THEN
    RAISE EXCEPTION 'WITHDRAWAL_NOT_PENDING' USING ERRCODE = 'P0001';
  END IF;

  v_balance_before := v_profile.balance;
  v_balance_after := v_balance_before + v_req.amount;

  UPDATE public.withdrawal_requests
  SET status = 'cancelled',
      admin_note = 'Thành viên tự hủy yêu cầu rút tiền',
      reviewed_at = v_now
  WHERE id = v_req.id;

  UPDATE public.profiles
  SET balance = v_balance_after
  WHERE id = v_user_id;

  INSERT INTO public.wallet_transactions (
    user_id,
    type,
    amount,
    balance_before,
    balance_after,
    reference_id,
    note,
    actor_id
  )
  VALUES (
    v_user_id,
    'withdrawal_refund',
    v_req.amount,
    v_balance_before,
    v_balance_after,
    v_req.id,
    'Hoàn ví do hủy yêu cầu rút tiền ' || v_req.request_code,
    v_user_id
  );

  RETURN jsonb_build_object(
    'withdrawal_id', v_req.id,
    'request_code', v_req.request_code,
    'status', 'cancelled',
    'balance_after', v_balance_after
  );
END;
$$;

REVOKE ALL ON FUNCTION public.cancel_my_withdrawal_request(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.cancel_my_withdrawal_request(uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.admin_review_withdrawal_request(
  p_request_id uuid,
  p_action text,
  p_admin_note text DEFAULT ''
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_actor_id uuid := auth.uid();
  v_req_user_id uuid;
  v_profile public.profiles%ROWTYPE;
  v_req public.withdrawal_requests%ROWTYPE;
  v_clean_action text := lower(btrim(COALESCE(p_action, '')));
  v_clean_note text := left(btrim(COALESCE(p_admin_note, '')), 500);
  v_balance_before bigint;
  v_balance_after bigint;
  v_now timestamptz := now();
BEGIN
  IF v_actor_id IS NULL OR NOT public.has_permission('manage_deposits') THEN
    RAISE EXCEPTION 'FORBIDDEN' USING ERRCODE = '42501';
  END IF;

  IF v_clean_action NOT IN ('approve', 'reject') THEN
    RAISE EXCEPTION 'INVALID_AMOUNT' USING ERRCODE = 'P0001';
  END IF;

  IF v_clean_action = 'reject' AND char_length(v_clean_note) < 5 THEN
    RAISE EXCEPTION 'EMPTY_REASON' USING ERRCODE = 'P0001';
  END IF;

  SELECT wr.user_id
  INTO v_req_user_id
  FROM public.withdrawal_requests wr
  WHERE wr.id = p_request_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'DEPOSIT_NOT_FOUND' USING ERRCODE = 'P0001';
  END IF;

  -- Lock 1: profiles -> Lock 2: withdrawal_requests
  SELECT *
  INTO v_profile
  FROM public.profiles
  WHERE id = v_req_user_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'USER_NOT_FOUND' USING ERRCODE = 'P0001';
  END IF;

  SELECT *
  INTO v_req
  FROM public.withdrawal_requests
  WHERE id = p_request_id
  FOR UPDATE;

  IF v_req.status <> 'pending' THEN
    RAISE EXCEPTION 'WITHDRAWAL_NOT_PENDING' USING ERRCODE = 'P0001';
  END IF;

  v_balance_before := v_profile.balance;
  v_balance_after := v_balance_before;

  IF v_clean_action = 'approve' THEN
    UPDATE public.withdrawal_requests
    SET status = 'completed',
        admin_note = COALESCE(NULLIF(v_clean_note, ''), 'Đã chuyển khoản thành công'),
        reviewed_by = v_actor_id,
        reviewed_at = v_now
    WHERE id = v_req.id;

    INSERT INTO public.admin_audit_logs (
      actor_id,
      action,
      target_type,
      target_id,
      old_data,
      new_data,
      reason
    )
    VALUES (
      v_actor_id,
      'admin_approve_withdrawal',
      'withdrawal_request',
      v_req.id::text,
      jsonb_build_object('status', v_req.status, 'amount', v_req.amount),
      jsonb_build_object('status', 'completed', 'amount', v_req.amount),
      COALESCE(NULLIF(v_clean_note, ''), 'Admin xác nhận đã chuyển tiền rút ví ' || v_req.request_code)
    );

    INSERT INTO public.user_notifications (user_id, kind, title, body, href)
    VALUES (
      v_profile.id,
      'withdrawal',
      'Yêu cầu rút tiền ' || v_req.request_code || ' đã hoàn tất',
      'Đã chuyển ' || v_req.amount::text || ' ₫ về ' || v_req.bank_name || ' (' || v_req.account_number || ').',
      '/deposit'
    );

    RETURN jsonb_build_object(
      'withdrawal_id', v_req.id,
      'request_code', v_req.request_code,
      'status', 'completed',
      'balance_after', v_balance_after
    );
  ELSE
    v_balance_after := v_balance_before + v_req.amount;

    UPDATE public.withdrawal_requests
    SET status = 'rejected',
        admin_note = v_clean_note,
        reviewed_by = v_actor_id,
        reviewed_at = v_now
    WHERE id = v_req.id;

    UPDATE public.profiles
    SET balance = v_balance_after
    WHERE id = v_profile.id;

    INSERT INTO public.wallet_transactions (
      user_id,
      type,
      amount,
      balance_before,
      balance_after,
      reference_id,
      note,
      actor_id
    )
    VALUES (
      v_profile.id,
      'withdrawal_refund',
      v_req.amount,
      v_balance_before,
      v_balance_after,
      v_req.id,
      'Hoàn ví do từ chối yêu cầu rút ' || v_req.request_code || ': ' || v_clean_note,
      v_actor_id
    );

    INSERT INTO public.admin_audit_logs (
      actor_id,
      action,
      target_type,
      target_id,
      old_data,
      new_data,
      reason
    )
    VALUES (
      v_actor_id,
      'admin_reject_withdrawal',
      'withdrawal_request',
      v_req.id::text,
      jsonb_build_object('status', v_req.status, 'balance', v_balance_before),
      jsonb_build_object('status', 'rejected', 'balance', v_balance_after),
      v_clean_note
    );

    INSERT INTO public.user_notifications (user_id, kind, title, body, href)
    VALUES (
      v_profile.id,
      'withdrawal',
      'Yêu cầu rút tiền ' || v_req.request_code || ' bị từ chối — đã hoàn ví',
      v_clean_note,
      '/deposit'
    );

    RETURN jsonb_build_object(
      'withdrawal_id', v_req.id,
      'request_code', v_req.request_code,
      'status', 'rejected',
      'balance_after', v_balance_after
    );
  END IF;
END;
$$;

REVOKE ALL ON FUNCTION public.admin_review_withdrawal_request(uuid, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_review_withdrawal_request(uuid, text, text) TO authenticated;

-- ---------------------------------------------------------------------------
-- 10. Anonymized Recent Sales, Private Bot Settings & Upgraded Admin Dashboard Metrics
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.get_recent_anonymized_sales(
  p_limit integer DEFAULT 8
)
RETURNS TABLE (
  order_id uuid,
  masked_buyer text,
  product_name text,
  product_slug text,
  quantity integer,
  created_at timestamptz
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT
    o.id AS order_id,
    CASE
      WHEN char_length(COALESCE(NULLIF(pr.username, ''), split_part(pr.email, '@', 1))) <= 2
        THEN '@' || left(COALESCE(NULLIF(pr.username, ''), split_part(pr.email, '@', 1), 'u'), 1) || '***'
      ELSE '@' || left(COALESCE(NULLIF(pr.username, ''), split_part(pr.email, '@', 1)), 2) ||
           '***' || right(COALESCE(NULLIF(pr.username, ''), split_part(pr.email, '@', 1)), 1)
    END AS masked_buyer,
    COALESCE(o.product_snapshot ->> 'name', p.name, 'License Key') AS product_name,
    COALESCE(o.product_snapshot ->> 'slug', p.slug, '') AS product_slug,
    o.quantity,
    o.created_at
  FROM public.orders o
  JOIN public.profiles pr ON pr.id = o.user_id
  LEFT JOIN public.products p ON p.id = o.product_id
  WHERE o.status = 'completed'
  ORDER BY o.created_at DESC
  LIMIT LEAST(20, GREATEST(1, COALESCE(p_limit, 8)));
$$;

REVOKE ALL ON FUNCTION public.get_recent_anonymized_sales(integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_recent_anonymized_sales(integer)
  TO anon, authenticated, service_role;

CREATE TABLE IF NOT EXISTS public.admin_private_settings (
  id integer PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  telegram_enabled boolean NOT NULL DEFAULT false,
  telegram_bot_token text NOT NULL DEFAULT '',
  telegram_chat_id text NOT NULL DEFAULT '',
  discord_enabled boolean NOT NULL DEFAULT false,
  discord_webhook_url text NOT NULL DEFAULT '',
  notify_on_order boolean NOT NULL DEFAULT true,
  notify_on_deposit boolean NOT NULL DEFAULT true,
  notify_on_withdrawal boolean NOT NULL DEFAULT true,
  notify_on_ticket boolean NOT NULL DEFAULT true,
  notify_on_low_stock boolean NOT NULL DEFAULT true,
  updated_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);

DROP TRIGGER IF EXISTS trg_admin_private_settings_updated_at ON public.admin_private_settings;
CREATE TRIGGER trg_admin_private_settings_updated_at
  BEFORE UPDATE ON public.admin_private_settings
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

INSERT INTO public.admin_private_settings (id)
VALUES (1)
ON CONFLICT (id) DO NOTHING;

ALTER TABLE public.admin_private_settings ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.admin_private_settings FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.admin_private_settings TO service_role;

CREATE OR REPLACE FUNCTION public.admin_get_private_alert_settings()
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_row public.admin_private_settings%ROWTYPE;
BEGIN
  IF COALESCE(auth.jwt() ->> 'role', '') <> 'service_role'
     AND (auth.uid() IS NULL OR NOT public.has_permission('manage_settings')) THEN
    RAISE EXCEPTION 'FORBIDDEN' USING ERRCODE = '42501';
  END IF;

  SELECT *
  INTO v_row
  FROM public.admin_private_settings
  WHERE id = 1;

  IF NOT FOUND THEN
    RETURN jsonb_build_object(
      'telegram_enabled', false,
      'telegram_bot_token', '',
      'telegram_chat_id', '',
      'discord_enabled', false,
      'discord_webhook_url', '',
      'notify_on_order', true,
      'notify_on_deposit', true,
      'notify_on_withdrawal', true,
      'notify_on_ticket', true,
      'notify_on_low_stock', true
    );
  END IF;

  RETURN jsonb_build_object(
    'telegram_enabled', v_row.telegram_enabled,
    'telegram_bot_token', v_row.telegram_bot_token,
    'telegram_chat_id', v_row.telegram_chat_id,
    'discord_enabled', v_row.discord_enabled,
    'discord_webhook_url', v_row.discord_webhook_url,
    'notify_on_order', v_row.notify_on_order,
    'notify_on_deposit', v_row.notify_on_deposit,
    'notify_on_withdrawal', v_row.notify_on_withdrawal,
    'notify_on_ticket', v_row.notify_on_ticket,
    'notify_on_low_stock', v_row.notify_on_low_stock
  );
END;
$$;

REVOKE ALL ON FUNCTION public.admin_get_private_alert_settings() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_get_private_alert_settings()
  TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.admin_save_private_alert_settings(
  p_payload jsonb
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_actor_id uuid := auth.uid();
  v_telegram_enabled boolean := COALESCE((p_payload ->> 'telegram_enabled')::boolean, false);
  v_telegram_bot_token text := left(btrim(COALESCE(p_payload ->> 'telegram_bot_token', '')), 200);
  v_telegram_chat_id text := left(btrim(COALESCE(p_payload ->> 'telegram_chat_id', '')), 80);
  v_discord_enabled boolean := COALESCE((p_payload ->> 'discord_enabled')::boolean, false);
  v_discord_webhook_url text := left(btrim(COALESCE(p_payload ->> 'discord_webhook_url', '')), 500);
  v_notify_on_order boolean := COALESCE((p_payload ->> 'notify_on_order')::boolean, true);
  v_notify_on_deposit boolean := COALESCE((p_payload ->> 'notify_on_deposit')::boolean, true);
  v_notify_on_withdrawal boolean := COALESCE((p_payload ->> 'notify_on_withdrawal')::boolean, true);
  v_notify_on_ticket boolean := COALESCE((p_payload ->> 'notify_on_ticket')::boolean, true);
  v_notify_on_low_stock boolean := COALESCE((p_payload ->> 'notify_on_low_stock')::boolean, true);
BEGIN
  IF v_actor_id IS NULL OR NOT public.has_permission('manage_settings') THEN
    RAISE EXCEPTION 'FORBIDDEN' USING ERRCODE = '42501';
  END IF;

  INSERT INTO public.admin_private_settings (
    id,
    telegram_enabled,
    telegram_bot_token,
    telegram_chat_id,
    discord_enabled,
    discord_webhook_url,
    notify_on_order,
    notify_on_deposit,
    notify_on_withdrawal,
    notify_on_ticket,
    notify_on_low_stock,
    updated_by
  )
  VALUES (
    1,
    v_telegram_enabled,
    v_telegram_bot_token,
    v_telegram_chat_id,
    v_discord_enabled,
    v_discord_webhook_url,
    v_notify_on_order,
    v_notify_on_deposit,
    v_notify_on_withdrawal,
    v_notify_on_ticket,
    v_notify_on_low_stock,
    v_actor_id
  )
  ON CONFLICT (id) DO UPDATE
  SET telegram_enabled = EXCLUDED.telegram_enabled,
      telegram_bot_token = EXCLUDED.telegram_bot_token,
      telegram_chat_id = EXCLUDED.telegram_chat_id,
      discord_enabled = EXCLUDED.discord_enabled,
      discord_webhook_url = EXCLUDED.discord_webhook_url,
      notify_on_order = EXCLUDED.notify_on_order,
      notify_on_deposit = EXCLUDED.notify_on_deposit,
      notify_on_withdrawal = EXCLUDED.notify_on_withdrawal,
      notify_on_ticket = EXCLUDED.notify_on_ticket,
      notify_on_low_stock = EXCLUDED.notify_on_low_stock,
      updated_by = v_actor_id;

  INSERT INTO public.admin_audit_logs (
    actor_id,
    action,
    target_type,
    target_id,
    new_data,
    reason
  )
  VALUES (
    v_actor_id,
    'admin_save_private_alert_settings',
    'admin_private_settings',
    '1',
    jsonb_build_object(
      'telegram_enabled', v_telegram_enabled,
      'telegram_configured', v_telegram_bot_token <> '' AND v_telegram_chat_id <> '',
      'discord_enabled', v_discord_enabled,
      'discord_configured', v_discord_webhook_url <> '',
      'notify_on_order', v_notify_on_order,
      'notify_on_deposit', v_notify_on_deposit,
      'notify_on_withdrawal', v_notify_on_withdrawal,
      'notify_on_ticket', v_notify_on_ticket,
      'notify_on_low_stock', v_notify_on_low_stock
    ),
    'Cập nhật cấu hình cảnh báo Telegram Bot / Discord Webhook'
  );

  RETURN jsonb_build_object('saved', true);
END;
$$;

REVOKE ALL ON FUNCTION public.admin_save_private_alert_settings(jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_save_private_alert_settings(jsonb)
  TO authenticated, service_role;

-- Upgrade get_admin_dashboard_metrics with total_cost, net_profit, low_stock_products_count, pending_withdrawals_count, in_progress_orders_count
CREATE OR REPLACE FUNCTION public.get_admin_dashboard_metrics()
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_total_revenue bigint := 0;
  v_total_cost bigint := 0;
  v_net_profit bigint := 0;
  v_completed_orders_count bigint := 0;
  v_pending_approval_orders_count bigint := 0;
  v_in_progress_orders_count bigint := 0;
  v_refunded_orders_count bigint := 0;
  v_total_deposits_paid bigint := 0;
  v_pending_deposits_count bigint := 0;
  v_failed_deposits_count bigint := 0;
  v_pending_withdrawals_count bigint := 0;
  v_active_products_count bigint := 0;
  v_out_of_stock_products_count bigint := 0;
  v_low_stock_products_count bigint := 0;
  v_registered_users_count bigint := 0;
  v_banned_users_count bigint := 0;
  v_daily_series jsonb := '[]'::jsonb;
BEGIN
  IF COALESCE(auth.jwt() ->> 'role', '') <> 'service_role'
     AND (
       auth.uid() IS NOT NULL
       OR COALESCE(auth.jwt() ->> 'role', '') IN ('anon', 'authenticated')
     )
     AND NOT public.is_staff_or_admin() THEN
    RAISE EXCEPTION 'FORBIDDEN' USING ERRCODE = '42501';
  END IF;

  SELECT
    COALESCE(SUM(CASE WHEN status IN ('completed', 'pending_approval', 'in_progress') THEN total_amount ELSE 0 END), 0)::bigint,
    COUNT(*) FILTER (WHERE status = 'completed')::bigint,
    COUNT(*) FILTER (WHERE status = 'pending_approval')::bigint,
    COUNT(*) FILTER (WHERE status = 'in_progress')::bigint,
    COUNT(*) FILTER (WHERE status = 'refunded')::bigint
  INTO
    v_total_revenue,
    v_completed_orders_count,
    v_pending_approval_orders_count,
    v_in_progress_orders_count,
    v_refunded_orders_count
  FROM public.orders;

  SELECT COALESCE(SUM(oc.total_cost), 0)::bigint
  INTO v_total_cost
  FROM public.order_costs oc
  JOIN public.orders o ON o.id = oc.order_id
  WHERE o.status IN ('completed', 'pending_approval', 'in_progress');

  v_net_profit := v_total_revenue - v_total_cost;

  SELECT
    COALESCE(SUM(CASE WHEN status = 'paid' THEN amount ELSE 0 END), 0)::bigint,
    COUNT(*) FILTER (WHERE status = 'pending')::bigint,
    COUNT(*) FILTER (WHERE status = 'failed')::bigint
  INTO
    v_total_deposits_paid,
    v_pending_deposits_count,
    v_failed_deposits_count
  FROM public.deposits;

  SELECT COUNT(*)::bigint
  INTO v_pending_withdrawals_count
  FROM public.withdrawal_requests
  WHERE status = 'pending';

  SELECT
    COUNT(*) FILTER (WHERE p.is_visible AND p.is_on_sale)::bigint,
    COUNT(*) FILTER (
      WHERE p.is_visible
        AND p.is_on_sale
        AND p.product_mode = 'paid_auto'
        AND public.count_available_keys(p.id) = 0
    )::bigint,
    COUNT(*) FILTER (
      WHERE p.is_visible
        AND p.is_on_sale
        AND p.product_mode = 'paid_auto'
        AND p.low_stock_threshold > 0
        AND public.count_available_keys(p.id) <= p.low_stock_threshold
    )::bigint
  INTO
    v_active_products_count,
    v_out_of_stock_products_count,
    v_low_stock_products_count
  FROM public.products p;

  SELECT
    COUNT(*)::bigint,
    COUNT(*) FILTER (WHERE is_banned)::bigint
  INTO
    v_registered_users_count,
    v_banned_users_count
  FROM public.profiles;

  WITH days AS (
    SELECT gs::date AS day_vn
    FROM generate_series(
      (now() AT TIME ZONE 'Asia/Ho_Chi_Minh')::date - 13,
      (now() AT TIME ZONE 'Asia/Ho_Chi_Minh')::date,
      interval '1 day'
    ) AS gs
  ),
  daily_orders AS (
    SELECT
      (o.created_at AT TIME ZONE 'Asia/Ho_Chi_Minh')::date AS day_vn,
      COALESCE(SUM(o.total_amount), 0)::bigint AS revenue
    FROM public.orders o
    WHERE o.status IN ('completed', 'pending_approval', 'in_progress')
      AND (o.created_at AT TIME ZONE 'Asia/Ho_Chi_Minh')::date >= ((now() AT TIME ZONE 'Asia/Ho_Chi_Minh')::date - 13)
    GROUP BY 1
  ),
  daily_deposits AS (
    SELECT
      (d.created_at AT TIME ZONE 'Asia/Ho_Chi_Minh')::date AS day_vn,
      COALESCE(SUM(d.amount), 0)::bigint AS deposits
    FROM public.deposits d
    WHERE d.status = 'paid'
      AND (d.created_at AT TIME ZONE 'Asia/Ho_Chi_Minh')::date >= ((now() AT TIME ZONE 'Asia/Ho_Chi_Minh')::date - 13)
    GROUP BY 1
  )
  SELECT COALESCE(
    jsonb_agg(
      jsonb_build_object(
        'dateKey', to_char(days.day_vn, 'YYYY-MM-DD'),
        'label', to_char(days.day_vn, 'DD/MM'),
        'revenue', COALESCE(do_day.revenue, 0),
        'deposits', COALESCE(dd_day.deposits, 0)
      )
      ORDER BY days.day_vn ASC
    ),
    '[]'::jsonb
  )
  INTO v_daily_series
  FROM days
  LEFT JOIN daily_orders do_day ON do_day.day_vn = days.day_vn
  LEFT JOIN daily_deposits dd_day ON dd_day.day_vn = days.day_vn;

  RETURN jsonb_build_object(
    'total_revenue', v_total_revenue,
    'total_cost', v_total_cost,
    'net_profit', v_net_profit,
    'completed_orders_count', v_completed_orders_count,
    'pending_approval_orders_count', v_pending_approval_orders_count,
    'in_progress_orders_count', v_in_progress_orders_count,
    'refunded_orders_count', v_refunded_orders_count,
    'total_deposits_paid', v_total_deposits_paid,
    'pending_deposits_count', v_pending_deposits_count,
    'failed_deposits_count', v_failed_deposits_count,
    'pending_withdrawals_count', v_pending_withdrawals_count,
    'active_products_count', v_active_products_count,
    'out_of_stock_products_count', v_out_of_stock_products_count,
    'low_stock_products_count', v_low_stock_products_count,
    'registered_users_count', v_registered_users_count,
    'banned_users_count', v_banned_users_count,
    'daily_series', v_daily_series
  );
END;
$$;

REVOKE ALL ON FUNCTION public.get_admin_dashboard_metrics() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_admin_dashboard_metrics() TO authenticated, service_role;
