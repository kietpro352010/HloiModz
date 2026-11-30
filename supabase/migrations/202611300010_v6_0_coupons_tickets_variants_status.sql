-- =============================================================================
-- HLoi Mods — v6.0 Commercial Upgrade:
-- 1. Operational Status, Loader Download Visibility, Warranty & Pre-purchase Note
-- 2. Duration / Edition Variant Groups
-- 3. Coupons / Vouchers + Atomic Checkout Discount
-- 4. Member <-> Staff Support & Warranty Tickets
-- Migration: 202611300010_v6_0_coupons_tickets_variants_status.sql
-- =============================================================================

-- ---------------------------------------------------------------------------
-- 1. Extend public.products (Status, Loader Download, Warranty, Variants)
-- ---------------------------------------------------------------------------

ALTER TABLE public.products
  ADD COLUMN IF NOT EXISTS operational_status text NOT NULL DEFAULT 'working'
    CHECK (operational_status IN ('working', 'updating', 'maintenance')),
  ADD COLUMN IF NOT EXISTS version_label text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS download_url text,
  ADD COLUMN IF NOT EXISTS download_visibility text NOT NULL DEFAULT 'buyers_only'
    CHECK (download_visibility IN ('public', 'buyers_only')),
  ADD COLUMN IF NOT EXISTS warranty_label text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS pre_purchase_note text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS variant_group text,
  ADD COLUMN IF NOT EXISTS variant_label text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS variant_sort_order integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS hide_from_store_grid boolean NOT NULL DEFAULT false;

CREATE INDEX IF NOT EXISTS idx_products_variant_group
  ON public.products(variant_group, variant_sort_order ASC)
  WHERE variant_group IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_products_operational_status
  ON public.products(operational_status);

-- ---------------------------------------------------------------------------
-- 2. Safe Public/Admin Download Readers & Hardened Column Grants on products
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.get_public_download_url(p_product_id uuid)
RETURNS text
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT NULLIF(btrim(p.download_url), '')
  FROM public.products p
  WHERE p.id = p_product_id
    AND p.is_visible = true
    AND p.download_visibility = 'public'
    AND NULLIF(btrim(p.download_url), '') IS NOT NULL;
$$;

REVOKE ALL ON FUNCTION public.get_public_download_url(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_public_download_url(uuid)
  TO anon, authenticated, service_role;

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

  SELECT p.free_public_code, p.download_url
  INTO v_row
  FROM public.products p
  WHERE p.id = p_product_id;

  IF NOT FOUND THEN
    RETURN jsonb_build_object(
      'free_public_code', NULL,
      'download_url', NULL
    );
  END IF;

  RETURN jsonb_build_object(
    'free_public_code', v_row.free_public_code,
    'download_url', v_row.download_url
  );
END;
$$;

REVOKE ALL ON FUNCTION public.admin_get_product_private_fields(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_get_product_private_fields(uuid)
  TO authenticated, service_role;

-- Append v6 columns strictly AFTER column 27 (free_direct_code) for CREATE OR REPLACE VIEW compatibility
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
  p.hide_from_store_grid
FROM public.products p
CROSS JOIN LATERAL (
  SELECT public.count_available_keys(p.id) AS available_keys
) stock
CROSS JOIN LATERAL public.get_product_rating_summary(p.id) rev;

GRANT SELECT ON public.products_public TO anon, authenticated, service_role;

-- Column-level privacy: hide BOTH free_public_code AND download_url from direct SELECT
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
  hide_from_store_grid
) ON public.products TO anon, authenticated;

-- ---------------------------------------------------------------------------
-- 3. Coupons Table & Order Discount Columns
-- ---------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.coupons (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  code text NOT NULL CHECK (char_length(btrim(code)) BETWEEN 3 AND 40),
  title text NOT NULL DEFAULT '',
  discount_type text NOT NULL CHECK (discount_type IN ('percent', 'fixed')),
  discount_value bigint NOT NULL CHECK (discount_value > 0),
  max_discount_amount bigint CHECK (max_discount_amount IS NULL OR max_discount_amount > 0),
  min_order_amount bigint NOT NULL DEFAULT 0 CHECK (min_order_amount >= 0),
  product_id uuid REFERENCES public.products(id) ON DELETE SET NULL,
  max_uses integer CHECK (max_uses IS NULL OR max_uses > 0),
  max_uses_per_user integer NOT NULL DEFAULT 1 CHECK (max_uses_per_user >= 1),
  used_count integer NOT NULL DEFAULT 0 CHECK (used_count >= 0),
  is_active boolean NOT NULL DEFAULT true,
  is_public_hint boolean NOT NULL DEFAULT false,
  starts_at timestamptz,
  expires_at timestamptz,
  created_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT chk_coupons_percent_range CHECK (
    discount_type <> 'percent' OR (discount_value BETWEEN 1 AND 100)
  ),
  CONSTRAINT chk_coupons_date_range CHECK (
    starts_at IS NULL OR expires_at IS NULL OR expires_at > starts_at
  )
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_coupons_code_upper
  ON public.coupons (upper(code));

CREATE INDEX IF NOT EXISTS idx_coupons_active_public
  ON public.coupons (is_active, is_public_hint, product_id);

DROP TRIGGER IF EXISTS trg_coupons_updated_at ON public.coupons;
CREATE TRIGGER trg_coupons_updated_at
  BEFORE UPDATE ON public.coupons
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

ALTER TABLE public.coupons ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.coupons FROM PUBLIC, anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.coupons TO authenticated, service_role;

DROP POLICY IF EXISTS "coupons_manage_staff" ON public.coupons;
CREATE POLICY "coupons_manage_staff"
  ON public.coupons FOR ALL
  TO authenticated
  USING (
    public.has_permission('manage_products')
    OR public.has_permission('manage_orders')
  )
  WITH CHECK (
    public.has_permission('manage_products')
    OR public.has_permission('manage_orders')
  );

ALTER TABLE public.orders
  ADD COLUMN IF NOT EXISTS subtotal_amount bigint,
  ADD COLUMN IF NOT EXISTS discount_amount bigint NOT NULL DEFAULT 0 CHECK (discount_amount >= 0),
  ADD COLUMN IF NOT EXISTS coupon_id uuid REFERENCES public.coupons(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS coupon_code text;

UPDATE public.orders
SET subtotal_amount = total_amount
WHERE subtotal_amount IS NULL;

ALTER TABLE public.orders
  ALTER COLUMN subtotal_amount SET DEFAULT 0,
  ALTER COLUMN subtotal_amount SET NOT NULL;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conrelid = 'public.orders'::regclass
      AND conname = 'chk_orders_subtotal_non_negative'
  ) THEN
    ALTER TABLE public.orders
      ADD CONSTRAINT chk_orders_subtotal_non_negative CHECK (subtotal_amount >= 0);
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_orders_coupon_user
  ON public.orders (coupon_id, user_id)
  WHERE coupon_id IS NOT NULL;

-- ---------------------------------------------------------------------------
-- 4. Coupon Reader & Preview RPCs
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.get_public_hint_coupons(
  p_product_id uuid DEFAULT NULL
)
RETURNS TABLE (
  id uuid,
  code text,
  title text,
  discount_type text,
  discount_value bigint,
  max_discount_amount bigint,
  min_order_amount bigint,
  product_id uuid,
  expires_at timestamptz
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT
    c.id,
    upper(btrim(c.code)) AS code,
    c.title,
    c.discount_type,
    c.discount_value,
    c.max_discount_amount,
    c.min_order_amount,
    c.product_id,
    c.expires_at
  FROM public.coupons c
  WHERE c.is_active = true
    AND c.is_public_hint = true
    AND (c.starts_at IS NULL OR c.starts_at <= now())
    AND (c.expires_at IS NULL OR c.expires_at >= now())
    AND (c.max_uses IS NULL OR c.used_count < c.max_uses)
    AND (
      p_product_id IS NULL
      OR c.product_id IS NULL
      OR c.product_id = p_product_id
    )
  ORDER BY c.discount_type DESC, c.discount_value DESC, c.created_at DESC
  LIMIT 6;
$$;

REVOKE ALL ON FUNCTION public.get_public_hint_coupons(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_public_hint_coupons(uuid)
  TO anon, authenticated, service_role;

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

  v_subtotal := v_product.price * p_quantity::bigint;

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
-- 5. Upgrade purchase_product (5-arg + 4-arg/3-arg wrappers without DEFAULT overlap)
-- Global Lock Order: profiles -> coupons -> product_keys -> orders
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.purchase_product(
  p_product_id uuid,
  p_quantity integer,
  p_idempotency_key text,
  p_customer_note text,
  p_coupon_code text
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
  v_order_status text;
  v_fulfillment_mode text;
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

  v_subtotal := v_product.price * p_quantity::bigint;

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
    v_order_status := 'completed';
    v_fulfillment_mode := 'auto';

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

    IF v_key_ids IS NULL OR COALESCE(array_length(v_key_ids, 1), 0) < p_quantity THEN
      RAISE EXCEPTION 'OUT_OF_STOCK' USING ERRCODE = 'P0001';
    END IF;
  ELSE
    v_order_status := 'pending_approval';
    v_fulfillment_mode := 'manual';
  END IF;

  -- Lock 4: orders
  v_today_vn := to_char(v_now AT TIME ZONE 'Asia/Ho_Chi_Minh', 'YYYYMMDD');
  v_snapshot := jsonb_build_object(
    'id', v_product.id,
    'name', v_product.name,
    'slug', v_product.slug,
    'price', v_product.price,
    'thumbnail_url', v_product.thumbnail_url,
    'product_mode', v_product.product_mode,
    'variant_label', NULLIF(btrim(v_product.variant_label), ''),
    'warranty_label', NULLIF(btrim(v_product.warranty_label), ''),
    'version_label', NULLIF(btrim(v_product.version_label), ''),
    'download_url', CASE
      WHEN v_order_status = 'completed' THEN NULLIF(btrim(v_product.download_url), '')
      ELSE NULL
    END,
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
        idempotency_key,
        product_snapshot
      )
      VALUES (
        v_order_code,
        v_user_id,
        p_product_id,
        p_quantity,
        v_product.price,
        v_subtotal,
        v_discount_amount,
        v_coupon_id,
        v_applied_coupon_code,
        v_total_amount,
        v_order_status,
        v_fulfillment_mode,
        v_clean_note,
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

  IF v_coupon_id IS NOT NULL THEN
    UPDATE public.coupons
    SET used_count = used_count + 1
    WHERE id = v_coupon_id;
  END IF;

  IF v_product.product_mode = 'paid_auto' THEN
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
      WHEN v_fulfillment_mode = 'manual'
        THEN 'Đặt mua (chờ duyệt) ' || v_product.name || ' (x' || p_quantity || ') - ' || v_order_code
      ELSE 'Mua ' || v_product.name || ' (x' || p_quantity || ') - ' || v_order_code
    END || COALESCE(' [Mã: ' || v_applied_coupon_code || ']', ''),
    v_user_id
  );

  RETURN jsonb_build_object(
    'order_id', v_order_id,
    'order_code', v_order_code,
    'status', v_order_status,
    'quantity', p_quantity,
    'unit_price', v_product.price,
    'subtotal_amount', v_subtotal,
    'discount_amount', v_discount_amount,
    'coupon_code', v_applied_coupon_code,
    'total_amount', v_total_amount,
    'balance_after', v_balance_after,
    'idempotent', false
  );
END;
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
  SELECT public.purchase_product(p_product_id, p_quantity, p_idempotency_key, p_customer_note, NULL::text);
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
  SELECT public.purchase_product(p_product_id, p_quantity, p_idempotency_key, ''::text, NULL::text);
$$;

REVOKE ALL ON FUNCTION public.purchase_product(uuid, integer, text, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.purchase_product(uuid, integer, text, text, text) TO authenticated;
REVOKE ALL ON FUNCTION public.purchase_product(uuid, integer, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.purchase_product(uuid, integer, text, text) TO authenticated;
REVOKE ALL ON FUNCTION public.purchase_product(uuid, integer, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.purchase_product(uuid, integer, text) TO authenticated;

-- Sync download_url into product_snapshot when approving a paid_manual order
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

  IF v_order.status <> 'pending_approval' THEN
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

-- ---------------------------------------------------------------------------
-- 6. Support & Warranty Tickets + Messages
-- ---------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.support_tickets (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  ticket_code text NOT NULL UNIQUE,
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  order_id uuid REFERENCES public.orders(id) ON DELETE SET NULL,
  category text NOT NULL CHECK (category IN ('warranty', 'key_issue', 'deposit', 'order_support', 'other')),
  subject text NOT NULL CHECK (char_length(btrim(subject)) BETWEEN 3 AND 160),
  status text NOT NULL DEFAULT 'open'
    CHECK (status IN ('open', 'staff_replied', 'member_replied', 'resolved', 'closed')),
  priority text NOT NULL DEFAULT 'normal' CHECK (priority IN ('normal', 'high')),
  last_message_at timestamptz NOT NULL DEFAULT now(),
  resolved_at timestamptz,
  resolved_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_support_tickets_user_id
  ON public.support_tickets (user_id, last_message_at DESC);

CREATE INDEX IF NOT EXISTS idx_support_tickets_status_last_msg
  ON public.support_tickets (status, last_message_at DESC);

CREATE INDEX IF NOT EXISTS idx_support_tickets_order_id
  ON public.support_tickets (order_id)
  WHERE order_id IS NOT NULL;

DROP TRIGGER IF EXISTS trg_support_tickets_updated_at ON public.support_tickets;
CREATE TRIGGER trg_support_tickets_updated_at
  BEFORE UPDATE ON public.support_tickets
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

CREATE TABLE IF NOT EXISTS public.support_ticket_messages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  ticket_id uuid NOT NULL REFERENCES public.support_tickets(id) ON DELETE CASCADE,
  sender_id uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  sender_role text NOT NULL CHECK (sender_role IN ('member', 'staff', 'admin')),
  body text NOT NULL CHECK (char_length(btrim(body)) BETWEEN 1 AND 4000),
  attachment_url text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_ticket_messages_ticket_created
  ON public.support_ticket_messages (ticket_id, created_at ASC, id ASC);

ALTER TABLE public.support_tickets ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.support_ticket_messages ENABLE ROW LEVEL SECURITY;

REVOKE INSERT, UPDATE, DELETE ON public.support_tickets FROM PUBLIC, anon, authenticated;
REVOKE INSERT, UPDATE, DELETE ON public.support_ticket_messages FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.support_tickets, public.support_ticket_messages TO authenticated, service_role;

DROP POLICY IF EXISTS "support_tickets_select_own" ON public.support_tickets;
CREATE POLICY "support_tickets_select_own"
  ON public.support_tickets FOR SELECT
  TO authenticated
  USING ((SELECT auth.uid()) = user_id);

DROP POLICY IF EXISTS "support_tickets_select_staff" ON public.support_tickets;
CREATE POLICY "support_tickets_select_staff"
  ON public.support_tickets FOR SELECT
  TO authenticated
  USING (public.has_permission('manage_orders'));

DROP POLICY IF EXISTS "support_ticket_messages_select_own" ON public.support_ticket_messages;
CREATE POLICY "support_ticket_messages_select_own"
  ON public.support_ticket_messages FOR SELECT
  TO authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM public.support_tickets t
      WHERE t.id = support_ticket_messages.ticket_id
        AND t.user_id = (SELECT auth.uid())
    )
  );

DROP POLICY IF EXISTS "support_ticket_messages_select_staff" ON public.support_ticket_messages;
CREATE POLICY "support_ticket_messages_select_staff"
  ON public.support_ticket_messages FOR SELECT
  TO authenticated
  USING (public.has_permission('manage_orders'));

-- ---------------------------------------------------------------------------
-- 7. Support Ticket RPCs
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.create_support_ticket(
  p_category text,
  p_subject text,
  p_message text,
  p_order_id uuid DEFAULT NULL,
  p_attachment_url text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_user_id uuid := auth.uid();
  v_profile public.profiles%ROWTYPE;
  v_open_count integer := 0;
  v_clean_category text := btrim(COALESCE(p_category, ''));
  v_clean_subject text := left(btrim(COALESCE(p_subject, '')), 160);
  v_clean_message text := left(btrim(COALESCE(p_message, '')), 4000);
  v_clean_attachment text := NULLIF(btrim(COALESCE(p_attachment_url, '')), '');
  v_priority text := 'normal';
  v_now timestamptz := now();
  v_today_vn text;
  v_ticket_code text;
  v_ticket_id uuid;
  v_attempt integer := 0;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'UNAUTHORIZED' USING ERRCODE = 'P0001';
  END IF;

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

  IF v_clean_category NOT IN ('warranty', 'key_issue', 'deposit', 'order_support', 'other') THEN
    RAISE EXCEPTION 'INVALID_TICKET_CATEGORY' USING ERRCODE = 'P0001';
  END IF;

  IF char_length(v_clean_subject) < 3 THEN
    RAISE EXCEPTION 'INVALID_TICKET_SUBJECT' USING ERRCODE = 'P0001';
  END IF;

  IF char_length(v_clean_message) < 5 THEN
    RAISE EXCEPTION 'INVALID_TICKET_MESSAGE' USING ERRCODE = 'P0001';
  END IF;

  IF v_clean_attachment IS NOT NULL THEN
    IF char_length(v_clean_attachment) > 500
       OR left(lower(v_clean_attachment), 8) <> 'https://' THEN
      RAISE EXCEPTION 'INVALID_ATTACHMENT_URL' USING ERRCODE = 'P0001';
    END IF;
  END IF;

  SELECT COUNT(*)::integer
  INTO v_open_count
  FROM public.support_tickets t
  WHERE t.user_id = v_user_id
    AND t.status IN ('open', 'staff_replied', 'member_replied');

  IF v_open_count >= 5 THEN
    RAISE EXCEPTION 'TOO_MANY_OPEN_TICKETS' USING ERRCODE = 'P0001';
  END IF;

  IF p_order_id IS NOT NULL THEN
    PERFORM 1
    FROM public.orders o
    WHERE o.id = p_order_id
      AND o.user_id = v_user_id;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'ORDER_NOT_FOUND' USING ERRCODE = 'P0001';
    END IF;
  END IF;

  IF v_clean_category IN ('warranty', 'key_issue', 'deposit') THEN
    v_priority := 'high';
  END IF;

  v_today_vn := to_char(v_now AT TIME ZONE 'Asia/Ho_Chi_Minh', 'YYYYMMDD');

  LOOP
    v_attempt := v_attempt + 1;
    v_ticket_code := 'TCK-' || v_today_vn || '-' ||
      upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 6));

    BEGIN
      INSERT INTO public.support_tickets (
        ticket_code,
        user_id,
        order_id,
        category,
        subject,
        status,
        priority,
        last_message_at
      )
      VALUES (
        v_ticket_code,
        v_user_id,
        p_order_id,
        v_clean_category,
        v_clean_subject,
        'open',
        v_priority,
        v_now
      )
      RETURNING id INTO v_ticket_id;

      EXIT;
    EXCEPTION
      WHEN unique_violation THEN
        IF v_attempt >= 5 THEN
          RAISE;
        END IF;
    END;
  END LOOP;

  INSERT INTO public.support_ticket_messages (
    ticket_id,
    sender_id,
    sender_role,
    body,
    attachment_url,
    created_at
  )
  VALUES (
    v_ticket_id,
    v_user_id,
    'member',
    v_clean_message,
    v_clean_attachment,
    v_now
  );

  RETURN jsonb_build_object(
    'ticket_id', v_ticket_id,
    'ticket_code', v_ticket_code,
    'status', 'open'
  );
END;
$$;

REVOKE ALL ON FUNCTION public.create_support_ticket(text, text, text, uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.create_support_ticket(text, text, text, uuid, text) TO authenticated;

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

CREATE OR REPLACE FUNCTION public.set_support_ticket_status(
  p_ticket_id uuid,
  p_status text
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
  v_clean_status text := btrim(COALESCE(p_status, ''));
  v_now timestamptz := now();
BEGIN
  IF v_caller_id IS NULL THEN
    RAISE EXCEPTION 'UNAUTHORIZED' USING ERRCODE = 'P0001';
  END IF;

  SELECT *
  INTO v_caller
  FROM public.profiles
  WHERE id = v_caller_id;

  IF NOT FOUND OR v_caller.is_banned THEN
    RAISE EXCEPTION 'UNAUTHORIZED' USING ERRCODE = 'P0001';
  END IF;

  v_is_staff := public.has_permission('manage_orders');

  IF v_clean_status NOT IN ('open', 'staff_replied', 'member_replied', 'resolved', 'closed') THEN
    RAISE EXCEPTION 'INVALID_TICKET_STATUS' USING ERRCODE = 'P0001';
  END IF;

  SELECT *
  INTO v_ticket
  FROM public.support_tickets
  WHERE id = p_ticket_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'TICKET_NOT_FOUND' USING ERRCODE = 'P0001';
  END IF;

  IF v_is_staff THEN
    NULL;
  ELSIF v_ticket.user_id = v_caller_id THEN
    IF v_ticket.status = 'closed' THEN
      RAISE EXCEPTION 'TICKET_CLOSED' USING ERRCODE = 'P0001';
    END IF;
    IF v_clean_status NOT IN ('resolved', 'open') THEN
      RAISE EXCEPTION 'FORBIDDEN' USING ERRCODE = '42501';
    END IF;
  ELSE
    RAISE EXCEPTION 'FORBIDDEN' USING ERRCODE = '42501';
  END IF;

  UPDATE public.support_tickets
  SET status = v_clean_status,
      resolved_at = CASE
        WHEN v_clean_status IN ('resolved', 'closed') THEN v_now
        ELSE NULL
      END,
      resolved_by = CASE
        WHEN v_clean_status IN ('resolved', 'closed') THEN v_caller_id
        ELSE NULL
      END
  WHERE id = v_ticket.id;

  IF v_is_staff AND v_ticket.user_id <> v_caller_id THEN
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
      v_caller_id,
      'set_support_ticket_status',
      'support_ticket',
      v_ticket.id::text,
      jsonb_build_object('status', v_ticket.status),
      jsonb_build_object('status', v_clean_status),
      'Cập nhật trạng thái ticket hỗ trợ ' || v_ticket.ticket_code
    );
  END IF;

  RETURN jsonb_build_object(
    'ticket_id', v_ticket.id,
    'ticket_code', v_ticket.ticket_code,
    'status', v_clean_status
  );
END;
$$;

REVOKE ALL ON FUNCTION public.set_support_ticket_status(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.set_support_ticket_status(uuid, text) TO authenticated;
