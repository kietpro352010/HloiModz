-- =============================================================================
-- HLoi Mods — v11.4 Multi-Format Auto/Manual Commerce, Finite Stock Limits,
--                     Manual Deposit & Rejection Notifications, Support Status
--                     Notifications, and Free-Tier Storage/Bandwidth Pruning
-- Migration: 202612030018_v11_4_commerce_notifications_and_lean_storage.sql
-- =============================================================================

-- ---------------------------------------------------------------------------
-- 1. Finite Stock Limit (`stock_limit`) on public.products & products_public
-- ---------------------------------------------------------------------------

ALTER TABLE public.products
  ADD COLUMN IF NOT EXISTS stock_limit integer
    CHECK (stock_limit IS NULL OR stock_limit >= 0);

GRANT SELECT (stock_limit) ON public.products TO anon, authenticated;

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
  (
    CASE
      WHEN p.stock_limit IS NOT NULL
           AND (
             (p.product_mode = 'paid_auto' AND COALESCE(p.product_specs ->> 'auto_delivery_kind', '') = 'fixed')
             OR p.product_mode IN ('paid_manual', 'service')
           )
        THEN GREATEST(0, p.stock_limit)::integer
      ELSE stock.available_keys
    END
  ) AS available_keys,
  (
    CASE
      WHEN p.operational_status = 'maintenance' THEN false
      WHEN NOT p.is_on_sale THEN false
      WHEN p.product_mode IN ('free_link', 'free_direct') THEN true
      WHEN p.product_mode = 'paid_auto' THEN (
        CASE
          WHEN COALESCE(p.product_specs ->> 'auto_delivery_kind', '') = 'fixed'
            THEN (p.stock_limit IS NULL OR p.stock_limit > 0)
          ELSE (stock.available_keys >= 1 OR p.allow_preorder = true)
        END
      )
      ELSE (p.stock_limit IS NULL OR p.stock_limit > 0)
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
  p.product_specs,
  p.stock_limit
FROM public.products p
CROSS JOIN LATERAL (
  SELECT public.count_available_keys(p.id) AS available_keys
) stock
CROSS JOIN LATERAL public.get_product_rating_summary(p.id) rev;

GRANT SELECT ON public.products_public TO anon, authenticated, service_role;

-- ---------------------------------------------------------------------------
-- 2. Storage Bucket Delivery MIME Support & Staff Policies (if storage exists)
-- ---------------------------------------------------------------------------

DO $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM information_schema.tables
    WHERE table_schema = 'storage'
      AND table_name = 'buckets'
  ) THEN
    EXECUTE $sql$
      INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
      VALUES (
        'public-media',
        'public-media',
        true,
        15728640,
        ARRAY[
          'image/jpeg',
          'image/png',
          'image/webp',
          'image/gif',
          'video/mp4',
          'video/webm',
          'application/json',
          'text/plain',
          'text/csv',
          'application/pdf',
          'application/zip',
          'application/x-zip-compressed',
          'application/vnd.rar',
          'application/x-rar-compressed',
          'application/x-7z-compressed',
          'application/octet-stream'
        ]
      )
      ON CONFLICT (id) DO UPDATE SET
        public = EXCLUDED.public,
        file_size_limit = EXCLUDED.file_size_limit,
        allowed_mime_types = EXCLUDED.allowed_mime_types;
    $sql$;
  END IF;

  IF EXISTS (
    SELECT 1
    FROM information_schema.tables
    WHERE table_schema = 'storage'
      AND table_name = 'objects'
  ) THEN
    EXECUTE $sql$
      DROP POLICY IF EXISTS "public_media_insert_staff" ON storage.objects;
      CREATE POLICY "public_media_insert_staff"
        ON storage.objects FOR INSERT
        TO authenticated
        WITH CHECK (
          bucket_id = 'public-media'
          AND (
            public.has_permission('manage_products')
            OR public.has_permission('manage_theme')
            OR public.has_permission('manage_orders')
            OR public.has_permission('manage_keys')
          )
        );

      DROP POLICY IF EXISTS "public_media_update_staff" ON storage.objects;
      CREATE POLICY "public_media_update_staff"
        ON storage.objects FOR UPDATE
        TO authenticated
        USING (
          bucket_id = 'public-media'
          AND (
            public.has_permission('manage_products')
            OR public.has_permission('manage_theme')
            OR public.has_permission('manage_orders')
            OR public.has_permission('manage_keys')
          )
        )
        WITH CHECK (
          bucket_id = 'public-media'
          AND (
            public.has_permission('manage_products')
            OR public.has_permission('manage_theme')
            OR public.has_permission('manage_orders')
            OR public.has_permission('manage_keys')
          )
        );
    $sql$;
  END IF;
END $$;

-- ---------------------------------------------------------------------------
-- 3. Lean Free-Tier Maintenance Helper (keep Supabase 500MB DB tidy automatically)
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.prune_lean_free_tier_data(
  p_user_id uuid DEFAULT NULL
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_now timestamptz := now();
BEGIN
  IF p_user_id IS NOT NULL THEN
    DELETE FROM public.user_notifications
    WHERE user_id = p_user_id
      AND id IN (
        SELECT un.id
        FROM public.user_notifications un
        WHERE un.user_id = p_user_id
        ORDER BY un.created_at DESC, un.id DESC
        OFFSET 30
      );
  END IF;

  DELETE FROM public.rate_limits
  WHERE key IN (
    SELECT rl.key
    FROM public.rate_limits rl
    WHERE rl.window_start < v_now - interval '2 hours'
    LIMIT 200
  );

  DELETE FROM public.deposits
  WHERE id IN (
    SELECT d.id
    FROM public.deposits d
    WHERE d.status IN ('expired', 'cancelled')
      AND d.created_at < v_now - interval '60 days'
    LIMIT 100
  );
END;
$$;

REVOKE ALL ON FUNCTION public.prune_lean_free_tier_data(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.prune_lean_free_tier_data(uuid) TO service_role;

-- ---------------------------------------------------------------------------
-- 4. Update purchase_product (Stock Limit Enforcement, Order-Code Notification & Pruning)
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
  v_auto_delivery_note text := NULL;
  v_unit_cost bigint := 0;
  v_uses_stock_limit boolean := false;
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

  -- Lock product row so finite stock_limit checks & decrements remain race-free
  SELECT *
  INTO v_product
  FROM public.products
  WHERE id = p_product_id
  FOR UPDATE;

  IF NOT FOUND OR NOT v_product.is_visible OR NOT v_product.is_on_sale THEN
    RAISE EXCEPTION 'PRODUCT_UNAVAILABLE' USING ERRCODE = 'P0001';
  END IF;

  IF v_product.operational_status = 'maintenance' THEN
    RAISE EXCEPTION 'PRODUCT_MAINTENANCE' USING ERRCODE = 'P0001';
  END IF;

  IF v_product.product_mode IN ('free_link', 'free_direct') THEN
    RAISE EXCEPTION 'FREE_PRODUCT_NO_ORDER' USING ERRCODE = 'P0001';
  END IF;

  v_uses_stock_limit :=
    (v_product.product_mode = 'paid_auto' AND COALESCE(v_product.product_specs ->> 'auto_delivery_kind', '') = 'fixed')
    OR v_product.product_mode IN ('paid_manual', 'service');

  IF v_uses_stock_limit AND v_product.stock_limit IS NOT NULL AND v_product.stock_limit < p_quantity THEN
    RAISE EXCEPTION 'OUT_OF_STOCK' USING ERRCODE = 'P0001';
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
    IF COALESCE(v_product.product_specs ->> 'auto_delivery_kind', '') = 'fixed' THEN
      v_key_ids := NULL;
      v_order_status := 'completed';
      v_fulfillment_mode := 'auto';
      v_is_preorder := false;
      v_auto_delivery_note := NULLIF(btrim(COALESCE(v_product.free_public_code, '')), '');
    ELSE
      SELECT array_agg(k.id ORDER BY k.created_at ASC, k.seq ASC, k.id ASC)
      INTO v_key_ids
      FROM (
        SELECT pk.id, pk.created_at, pk.seq
        FROM public.product_keys pk
        WHERE pk.product_id = p_product_id
          AND pk.status = 'available'
        ORDER BY pk.created_at ASC, pk.seq ASC, pk.id ASC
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
        admin_delivery_note,
        approved_at,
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
        v_auto_delivery_note,
        CASE WHEN v_order_status = 'completed' THEN v_now ELSE NULL END,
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
  END IF;

  UPDATE public.products
  SET sold_count = sold_count + CASE WHEN v_order_status = 'completed' THEN p_quantity ELSE 0 END,
      stock_limit = CASE
        WHEN v_uses_stock_limit AND stock_limit IS NOT NULL
          THEN GREATEST(0, stock_limit - p_quantity)
        ELSE stock_limit
      END
  WHERE id = p_product_id;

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
      ELSE 'Đã tiếp nhận đơn thủ công ' || v_order_code
    END,
    v_product.name || ' (x' || p_quantity || ')',
    '/orders/' || v_order_code
  );

  PERFORM public.prune_lean_free_tier_data(v_user_id);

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

REVOKE ALL ON FUNCTION public.purchase_product(uuid, integer, text, text, text, jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.purchase_product(uuid, integer, text, text, text, jsonb) TO authenticated;

-- ---------------------------------------------------------------------------
-- 5. Update checkout_cart (Finite stock_limit Decrement & Order-Code Href)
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
  v_first_order_code text := NULL;
  v_rec record;
  v_product public.products%ROWTYPE;
  v_clean_service_inputs jsonb;
  v_unit_price bigint;
  v_item_subtotal bigint;
  v_item_discount bigint;
  v_item_total bigint;
  v_key_ids uuid[];
  v_order_status text;
  v_fulfillment_mode text;
  v_is_preorder boolean;
  v_sla_deadline_at timestamptz;
  v_item_delivery_note text;
  v_order_code text;
  v_order_id uuid;
  v_attempt integer;
  v_snapshot jsonb;
  v_unit_cost bigint;
  v_uses_stock_limit boolean;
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
    FOR UPDATE;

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

  -- Lock 3: product_keys (strict FIFO) + finite stock_limit atomic decrements
  FOR v_rec IN
    SELECT t.*, p.product_mode, p.allow_preorder, p.sla_hours, p.product_specs, p.stock_limit
    FROM _tmp_cart_items t
    JOIN public.products p ON p.id = t.product_id
    ORDER BY t.product_id ASC, t.orig_idx ASC
  LOOP
    v_key_ids := NULL;
    v_is_preorder := false;
    v_sla_deadline_at := NULL;
    v_uses_stock_limit :=
      (v_rec.product_mode = 'paid_auto' AND COALESCE(v_rec.product_specs ->> 'auto_delivery_kind', '') = 'fixed')
      OR v_rec.product_mode IN ('paid_manual', 'service');

    IF v_uses_stock_limit AND v_rec.stock_limit IS NOT NULL THEN
      UPDATE public.products
      SET stock_limit = stock_limit - v_rec.quantity
      WHERE id = v_rec.product_id
        AND stock_limit >= v_rec.quantity;

      IF NOT FOUND THEN
        RAISE EXCEPTION 'OUT_OF_STOCK' USING ERRCODE = 'P0001';
      END IF;
    END IF;

    IF v_rec.product_mode = 'paid_auto' THEN
      IF COALESCE(v_rec.product_specs ->> 'auto_delivery_kind', '') = 'fixed' THEN
        v_key_ids := NULL;
        v_order_status := 'completed';
        v_fulfillment_mode := 'auto';
        v_is_preorder := false;
      ELSE
        SELECT array_agg(k.id ORDER BY k.created_at ASC, k.seq ASC, k.id ASC)
        INTO v_key_ids
        FROM (
          SELECT pk.id, pk.created_at, pk.seq
          FROM public.product_keys pk
          WHERE pk.product_id = v_rec.product_id
            AND pk.status = 'available'
            AND NOT (pk.id = ANY(v_claimed_all_key_ids))
          ORDER BY pk.created_at ASC, pk.seq ASC, pk.id ASC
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
    v_item_delivery_note := CASE
      WHEN v_rec.order_status = 'completed'
           AND v_product.product_mode = 'paid_auto'
           AND COALESCE(v_product.product_specs ->> 'auto_delivery_kind', '') = 'fixed'
        THEN NULLIF(btrim(COALESCE(v_product.free_public_code, '')), '')
      ELSE NULL
    END;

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
          admin_delivery_note,
          approved_at,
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
          v_item_delivery_note,
          CASE WHEN v_rec.order_status = 'completed' THEN v_now ELSE NULL END,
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

    IF v_first_order_code IS NULL THEN
      v_first_order_code := v_order_code;
    END IF;

    v_unit_cost := COALESCE(v_product.cost_price, 0);
    INSERT INTO public.order_costs (order_id, unit_cost, total_cost)
    VALUES (v_order_id, v_unit_cost, v_unit_cost * v_rec.quantity::bigint);

    IF v_rec.order_status = 'completed' THEN
      IF v_rec.key_ids IS NOT NULL THEN
        UPDATE public.product_keys
        SET status = 'sold',
            order_id = v_order_id,
            sold_to = v_user_id,
            sold_at = v_now
        WHERE id = ANY(v_rec.key_ids);
      END IF;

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
    CASE WHEN v_item_count = 1 AND v_first_order_code IS NOT NULL THEN '/orders/' || v_first_order_code ELSE '/orders' END
  );

  PERFORM public.prune_lean_free_tier_data(v_user_id);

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
-- 6. Update admin_approve_manual_order (4000-char Rich Payload & Clean Preview)
-- ---------------------------------------------------------------------------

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
  v_clean_note text := left(btrim(COALESCE(p_delivery_note, '')), 4000);
  v_notif_preview text := '';
  v_raw_key text;
  v_trimmed_key text;
  v_clean_keys text[] := ARRAY[]::text[];
  v_existing_key_id uuid;
  v_pulled_ids uuid[];
  v_pulled_count integer := 0;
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
    IF v_order.is_preorder
       AND array_length(v_clean_keys, 1) < v_order.quantity
       AND v_clean_note = '' THEN
      RAISE EXCEPTION 'INSUFFICIENT_STOCK' USING ERRCODE = 'P0001';
    END IF;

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
    SELECT array_agg(k.id ORDER BY k.created_at ASC, k.seq ASC, k.id ASC)
    INTO v_pulled_ids
    FROM (
      SELECT pk.id, pk.created_at, pk.seq
      FROM public.product_keys pk
      WHERE pk.product_id = v_order.product_id
        AND pk.status = 'available'
      ORDER BY pk.created_at ASC, pk.seq ASC, pk.id ASC
      LIMIT v_order.quantity
      FOR UPDATE SKIP LOCKED
    ) k;

    v_pulled_count := COALESCE(array_length(v_pulled_ids, 1), 0);

    IF v_pulled_count = v_order.quantity THEN
      UPDATE public.product_keys
      SET status = 'sold',
          order_id = v_order.id,
          sold_to = v_order.user_id,
          sold_at = v_now
      WHERE id = ANY(v_pulled_ids);

      v_delivered_count := v_pulled_count;
    ELSIF v_clean_note = '' THEN
      IF v_pulled_count > 0 THEN
        RAISE EXCEPTION 'INSUFFICIENT_STOCK' USING ERRCODE = 'P0001';
      ELSE
        RAISE EXCEPTION 'EMPTY_DELIVERY_CONTENT' USING ERRCODE = 'P0001';
      END IF;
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

  v_notif_preview := left(
    btrim(
      regexp_replace(
        v_clean_note,
        E'\\n?\\[\\[HLOI_ATTACHMENTS_V1:\\{.*\\}\\]\\]\\s*$',
        ''
      )
    ),
    160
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
    'admin_approve_manual_order',
    'order',
    v_order.id::text,
    jsonb_build_object('status', v_order.status),
    jsonb_build_object(
      'status', 'completed',
      'delivered_keys_count', v_delivered_count,
      'has_delivery_note', v_clean_note <> ''
    ),
    COALESCE(NULLIF(v_notif_preview, ''), 'Admin duyệt và giao đơn hàng thủ công')
  );

  INSERT INTO public.user_notifications (user_id, kind, title, body, href)
  VALUES (
    v_order.user_id,
    'order',
    'Đơn hàng ' || v_order.order_code || ' đã hoàn tất',
    COALESCE(
      NULLIF(v_notif_preview, ''),
      CASE
        WHEN v_clean_note LIKE '%[[HLOI_ATTACHMENTS_V1:%'
          THEN 'Admin đã bàn giao ảnh / tệp kết quả — bấm vào đơn để xem & tải về.'
        ELSE 'Kết quả / Key của bạn đã sẵn sàng trong hóa đơn.'
      END
    ),
    '/orders/' || v_order.order_code
  );

  PERFORM public.prune_lean_free_tier_data(v_order.user_id);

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
-- 7. Update admin_refund_order (Restore Finite stock_limit on Refund)
-- ---------------------------------------------------------------------------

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

  IF v_order.coupon_id IS NOT NULL THEN
    IF v_order.batch_code IS NULL OR NOT EXISTS (
      SELECT 1
      FROM public.orders o2
      WHERE o2.batch_code = v_order.batch_code
        AND o2.coupon_id = v_order.coupon_id
        AND o2.status <> 'refunded'
        AND o2.id <> v_order.id
    ) THEN
      UPDATE public.coupons
      SET used_count = GREATEST(0, used_count - 1)
      WHERE id = v_order.coupon_id;
    END IF;
  END IF;

  UPDATE public.products
  SET sold_count = CASE
        WHEN v_order.status = 'completed'
          THEN GREATEST(0, sold_count - v_order.quantity)
        ELSE sold_count
      END,
      stock_limit = CASE
        WHEN stock_limit IS NOT NULL
             AND (
               product_mode IN ('paid_manual', 'service')
               OR (product_mode = 'paid_auto' AND COALESCE(product_specs ->> 'auto_delivery_kind', '') = 'fixed')
             )
          THEN stock_limit + v_order.quantity
        ELSE stock_limit
      END
  WHERE id = v_order.product_id;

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
    '/orders/' || v_order.order_code
  );

  PERFORM public.prune_lean_free_tier_data(v_profile.id);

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

-- ---------------------------------------------------------------------------
-- 8. Update Manual Deposit Creation, Approval & Rejection + Balance Adjust + Support Status Notifications
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.create_manual_deposit_request(
  p_amount bigint,
  p_user_note text DEFAULT ''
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
  v_candidate_code text := btrim(COALESCE(p_user_note, ''));
  v_transfer_note text := '';
  v_rand_num bigint;
  v_attempt integer := 0;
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
      v_min_amount := GREATEST(10000, v_min_text::bigint);
    END IF;
    IF v_max_text ~ '^[0-9]+$' THEN
      v_max_amount := GREATEST(v_min_amount, v_max_text::bigint);
    END IF;
  END IF;

  IF p_amount IS NULL OR p_amount < v_min_amount OR p_amount > v_max_amount THEN
    RAISE EXCEPTION 'INVALID_AMOUNT' USING ERRCODE = 'P0001';
  END IF;

  IF (p_amount % 10000) <> 0 THEN
    RAISE EXCEPTION 'INVALID_AMOUNT_DENOMINATION' USING ERRCODE = 'P0001';
  END IF;

  UPDATE public.deposits
  SET status = 'expired',
      updated_at = v_now
  WHERE user_id = v_user_id
    AND provider = 'manual_bank'
    AND status = 'pending'
    AND expires_at IS NOT NULL
    AND expires_at < v_now;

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

  IF v_candidate_code ~ '^[1-9][0-9]{8}$'
     AND NOT EXISTS (
       SELECT 1
       FROM public.deposits d
       WHERE d.transfer_note = v_candidate_code
     ) THEN
    v_transfer_note := v_candidate_code;
  ELSE
    LOOP
      v_attempt := v_attempt + 1;
      v_rand_num :=
        (abs(('x' || substr(replace(gen_random_uuid()::text, '-', ''), 1, 8))::bit(32)::integer::bigint) % 900000000)
        + 100000000;
      v_transfer_note := v_rand_num::text;

      EXIT WHEN NOT EXISTS (
        SELECT 1
        FROM public.deposits d
        WHERE d.transfer_note = v_transfer_note
      ) OR v_attempt >= 8;
    END LOOP;
  END IF;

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
    v_transfer_note,
    v_now + interval '24 hours'
  )
  RETURNING *
  INTO v_inserted;

  INSERT INTO public.user_notifications (user_id, kind, title, body, href)
  VALUES (
    v_user_id,
    'deposit',
    'Đã gửi đơn nạp ' || p_amount::text || ' ₫ chờ Admin duyệt',
    'Mã chuyển khoản: ' || v_transfer_note || ' — Admin sẽ kiểm tra và cộng tiền vào ví sau khi nhận.',
    '/deposit'
  );

  PERFORM public.prune_lean_free_tier_data(v_user_id);

  RETURN to_jsonb(v_inserted);
END;
$$;

REVOKE ALL ON FUNCTION public.create_manual_deposit_request(bigint, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.create_manual_deposit_request(bigint, text) TO authenticated;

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

  PERFORM public.prune_lean_free_tier_data(v_profile.id);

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

CREATE OR REPLACE FUNCTION public.admin_reject_manual_deposit(
  p_deposit_id uuid,
  p_reason text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_actor_id uuid;
  v_clean_reason text := left(btrim(COALESCE(p_reason, '')), 500);
  v_deposit public.deposits%ROWTYPE;
  v_now timestamptz := now();
BEGIN
  v_actor_id := auth.uid();
  IF v_actor_id IS NULL OR NOT public.has_permission('manage_deposits') THEN
    RAISE EXCEPTION 'FORBIDDEN' USING ERRCODE = '42501';
  END IF;

  IF char_length(v_clean_reason) < 5 THEN
    RAISE EXCEPTION 'EMPTY_REASON' USING ERRCODE = 'P0001';
  END IF;

  SELECT *
  INTO v_deposit
  FROM public.deposits
  WHERE id = p_deposit_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'DEPOSIT_NOT_FOUND' USING ERRCODE = 'P0001';
  END IF;

  IF v_deposit.status <> 'pending' THEN
    RAISE EXCEPTION 'DEPOSIT_NOT_PAYABLE' USING ERRCODE = 'P0001';
  END IF;

  UPDATE public.deposits
  SET status = 'cancelled',
      error_note = v_clean_reason,
      reviewed_by = v_actor_id,
      reviewed_at = v_now
  WHERE id = v_deposit.id;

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
    'admin_reject_manual_deposit',
    'deposit',
    v_deposit.id::text,
    jsonb_build_object('status', v_deposit.status, 'amount', v_deposit.amount),
    jsonb_build_object('status', 'cancelled'),
    v_clean_reason
  );

  INSERT INTO public.user_notifications (user_id, kind, title, body, href)
  VALUES (
    v_deposit.user_id,
    'deposit',
    'Yêu cầu nạp ' || v_deposit.amount::text || ' ₫ không được duyệt',
    'Lý do: ' || left(v_clean_reason, 180),
    '/deposit'
  );

  PERFORM public.prune_lean_free_tier_data(v_deposit.user_id);

  RETURN jsonb_build_object(
    'deposit_id', v_deposit.id,
    'status', 'cancelled'
  );
END;
$$;

REVOKE ALL ON FUNCTION public.admin_reject_manual_deposit(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_reject_manual_deposit(uuid, text) TO authenticated;

CREATE OR REPLACE FUNCTION public.admin_adjust_balance(
  p_target_user_id uuid,
  p_amount bigint,
  p_reason text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_actor_id uuid;
  v_profile public.profiles%ROWTYPE;
  v_balance_before bigint;
  v_balance_after bigint;
  v_clean_reason text;
  v_tx_type text;
BEGIN
  v_actor_id := auth.uid();
  IF v_actor_id IS NULL OR NOT public.is_admin() THEN
    RAISE EXCEPTION 'FORBIDDEN' USING ERRCODE = '42501';
  END IF;

  IF p_amount IS NULL OR p_amount = 0 THEN
    RAISE EXCEPTION 'INVALID_AMOUNT' USING ERRCODE = 'P0001';
  END IF;

  v_clean_reason := btrim(COALESCE(p_reason, ''));
  IF char_length(v_clean_reason) < 5 THEN
    RAISE EXCEPTION 'EMPTY_REASON' USING ERRCODE = 'P0001';
  END IF;

  SELECT *
  INTO v_profile
  FROM public.profiles
  WHERE id = p_target_user_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'USER_NOT_FOUND' USING ERRCODE = 'P0001';
  END IF;

  v_balance_before := v_profile.balance;
  v_balance_after := v_balance_before + p_amount;

  IF v_balance_after < 0 THEN
    RAISE EXCEPTION 'INSUFFICIENT_BALANCE' USING ERRCODE = 'P0001';
  END IF;

  UPDATE public.profiles
  SET balance = v_balance_after
  WHERE id = p_target_user_id;

  v_tx_type := CASE WHEN p_amount > 0 THEN 'admin_credit' ELSE 'admin_debit' END;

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
    p_target_user_id,
    v_tx_type,
    p_amount,
    v_balance_before,
    v_balance_after,
    NULL,
    v_clean_reason,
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
    'admin_adjust_balance',
    'profile',
    p_target_user_id::text,
    jsonb_build_object('balance', v_balance_before),
    jsonb_build_object('balance', v_balance_after, 'delta', p_amount),
    v_clean_reason
  );

  INSERT INTO public.user_notifications (user_id, kind, title, body, href)
  VALUES (
    p_target_user_id,
    'deposit',
    CASE
      WHEN p_amount > 0 THEN 'Ví được cộng +' || p_amount::text || ' ₫'
      ELSE 'Ví bị trừ ' || abs(p_amount)::text || ' ₫'
    END,
    'Lý do: ' || left(v_clean_reason, 180),
    '/deposit'
  );

  PERFORM public.prune_lean_free_tier_data(p_target_user_id);

  RETURN jsonb_build_object(
    'user_id', p_target_user_id,
    'balance_before', v_balance_before,
    'balance_after', v_balance_after,
    'amount', p_amount
  );
END;
$$;

REVOKE ALL ON FUNCTION public.admin_adjust_balance(uuid, bigint, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_adjust_balance(uuid, bigint, text) TO authenticated;

-- ---------------------------------------------------------------------------
-- 9. Notify User When Staff Updates Support Ticket Status
-- ---------------------------------------------------------------------------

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
      resolved_at = CASE WHEN v_clean_status IN ('resolved', 'closed') THEN v_now ELSE NULL END,
      resolved_by = CASE WHEN v_clean_status IN ('resolved', 'closed') THEN v_caller_id ELSE NULL END
  WHERE id = v_ticket.id;

  IF v_is_staff AND v_ticket.user_id <> v_caller_id AND v_clean_status <> v_ticket.status THEN
    INSERT INTO public.user_notifications (user_id, kind, title, body, href)
    VALUES (
      v_ticket.user_id,
      'ticket',
      'Cập nhật hỗ trợ ' || v_ticket.ticket_code,
      CASE
        WHEN v_clean_status = 'resolved' THEN 'Yêu cầu hỗ trợ của bạn đã được đánh dấu hoàn tất.'
        WHEN v_clean_status = 'closed' THEN 'Phiên hỗ trợ đã đóng.'
        ELSE 'Trạng thái phiên hỗ trợ vừa được cập nhật.'
      END,
      '/tickets/' || v_ticket.id::text
    );

    PERFORM public.prune_lean_free_tier_data(v_ticket.user_id);
  END IF;

  RETURN jsonb_build_object(
    'id', v_ticket.id,
    'status', v_clean_status
  );
END;
$$;

REVOKE ALL ON FUNCTION public.set_support_ticket_status(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.set_support_ticket_status(uuid, text) TO authenticated;
