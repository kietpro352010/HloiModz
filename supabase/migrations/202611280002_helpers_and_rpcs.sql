-- HLoi Mods — Migration 0002: RBAC Helpers & 6 Atomic RPCs
-- Global Lock Order: profiles -> product_keys -> orders
-- Standard P0001 Error Codes:
--   INSUFFICIENT_BALANCE, OUT_OF_STOCK, ACCOUNT_BANNED, PRODUCT_UNAVAILABLE, INVALID_QUANTITY

-- ---------------------------------------------------------------------------
-- 1. RBAC Helper Functions (STABLE, SECURITY DEFINER, SET search_path = '')
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.is_admin()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.profiles p
    WHERE p.id = auth.uid()
      AND NOT p.is_banned
      AND p.role = 'admin'
  );
$$;

CREATE OR REPLACE FUNCTION public.is_staff_or_admin()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.profiles p
    WHERE p.id = auth.uid()
      AND NOT p.is_banned
      AND p.role IN ('admin', 'staff')
  );
$$;

CREATE OR REPLACE FUNCTION public.has_permission(p_perm text)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.profiles p
    WHERE p.id = auth.uid()
      AND NOT p.is_banned
      AND (
        p.role = 'admin'
        OR (
          p.role = 'staff'
          AND (p.staff_permissions -> p_perm) = 'true'::jsonb
        )
      )
  );
$$;

REVOKE ALL ON FUNCTION public.is_admin() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.is_staff_or_admin() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.has_permission(text) FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION public.is_admin() TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.is_staff_or_admin() TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.has_permission(text) TO authenticated, service_role;

-- ---------------------------------------------------------------------------
-- 2. RPC 1: purchase_product
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.purchase_product(
  p_product_id uuid,
  p_quantity integer,
  p_idempotency_key text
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
BEGIN
  v_user_id := auth.uid();
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'UNAUTHORIZED' USING ERRCODE = 'P0001';
  END IF;

  IF p_quantity IS NULL OR p_quantity < 1 OR p_quantity > 50 THEN
    RAISE EXCEPTION 'INVALID_QUANTITY' USING ERRCODE = 'P0001';
  END IF;

  IF p_idempotency_key IS NULL OR btrim(p_idempotency_key) = '' THEN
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

  -- Idempotency check (after locking caller's profile to serialize retries)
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
      'total_amount', v_existing_order.total_amount,
      'balance_after', v_profile.balance,
      'idempotent', true
    );
  END IF;

  -- Check product availability
  SELECT *
  INTO v_product
  FROM public.products
  WHERE id = p_product_id
  FOR SHARE;

  IF NOT FOUND OR NOT v_product.is_visible OR NOT v_product.is_on_sale THEN
    RAISE EXCEPTION 'PRODUCT_UNAVAILABLE' USING ERRCODE = 'P0001';
  END IF;

  v_total_amount := v_product.price * p_quantity::bigint;

  IF v_profile.balance < v_total_amount THEN
    RAISE EXCEPTION 'INSUFFICIENT_BALANCE' USING ERRCODE = 'P0001';
  END IF;

  -- Lock 2: product_keys
  SELECT array_agg(k.id)
  INTO v_key_ids
  FROM (
    SELECT pk.id
    FROM public.product_keys pk
    WHERE pk.product_id = p_product_id
      AND pk.status = 'available'
    ORDER BY pk.created_at ASC, pk.id ASC
    LIMIT p_quantity
    FOR UPDATE
  ) k;

  IF v_key_ids IS NULL OR COALESCE(array_length(v_key_ids, 1), 0) < p_quantity THEN
    RAISE EXCEPTION 'OUT_OF_STOCK' USING ERRCODE = 'P0001';
  END IF;

  -- Lock 3: orders (generate unique HLOI-YYYYMMDD-XXXXXX in Asia/Ho_Chi_Minh)
  v_today_vn := to_char(v_now AT TIME ZONE 'Asia/Ho_Chi_Minh', 'YYYYMMDD');
  v_snapshot := jsonb_build_object(
    'id', v_product.id,
    'name', v_product.name,
    'slug', v_product.slug,
    'price', v_product.price,
    'thumbnail_url', v_product.thumbnail_url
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
        total_amount,
        status,
        idempotency_key,
        product_snapshot
      )
      VALUES (
        v_order_code,
        v_user_id,
        p_product_id,
        p_quantity,
        v_product.price,
        v_total_amount,
        'completed',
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

  UPDATE public.product_keys
  SET status = 'sold',
      order_id = v_order_id,
      sold_to = v_user_id,
      sold_at = v_now
  WHERE id = ANY(v_key_ids);

  UPDATE public.products
  SET sold_count = sold_count + p_quantity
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
    'Mua ' || v_product.name || ' (x' || p_quantity || ') - ' || v_order_code,
    v_user_id
  );

  RETURN jsonb_build_object(
    'order_id', v_order_id,
    'order_code', v_order_code,
    'status', 'completed',
    'quantity', p_quantity,
    'unit_price', v_product.price,
    'total_amount', v_total_amount,
    'balance_after', v_balance_after,
    'idempotent', false
  );
END;
$$;

REVOKE ALL ON FUNCTION public.purchase_product(uuid, integer, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.purchase_product(uuid, integer, text) TO authenticated;

-- ---------------------------------------------------------------------------
-- 3. RPC 2: credit_wallet_from_zalopay (service_role ONLY)
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.credit_wallet_from_zalopay(
  p_app_trans_id text,
  p_zp_trans_id text,
  p_amount bigint,
  p_raw_callback jsonb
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

  -- Lock profile first, then deposit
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
      'balance_after', v_profile.balance
    );
  END IF;

  IF v_deposit.status IN ('cancelled', 'failed') THEN
    RAISE EXCEPTION 'DEPOSIT_NOT_PAYABLE' USING ERRCODE = 'P0001';
  END IF;

  IF p_amount IS NULL OR p_amount <= 0 OR v_deposit.amount <> p_amount THEN
    RAISE EXCEPTION 'AMOUNT_MISMATCH' USING ERRCODE = 'P0001';
  END IF;

  v_balance_before := v_profile.balance;
  v_balance_after := v_balance_before + p_amount;

  UPDATE public.profiles
  SET balance = v_balance_after
  WHERE id = v_profile.id;

  UPDATE public.deposits
  SET status = 'paid',
      zp_trans_id = COALESCE(NULLIF(p_zp_trans_id, ''), zp_trans_id),
      raw_callback = COALESCE(p_raw_callback, raw_callback),
      paid_at = COALESCE(paid_at, now())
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
    'Nạp ví ZaloPay - ' || p_app_trans_id,
    v_profile.id
  );

  RETURN jsonb_build_object(
    'already_paid', false,
    'deposit_id', v_deposit.id,
    'user_id', v_profile.id,
    'amount', p_amount,
    'balance_after', v_balance_after
  );
END;
$$;

REVOKE ALL ON FUNCTION public.credit_wallet_from_zalopay(text, text, bigint, jsonb)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.credit_wallet_from_zalopay(text, text, bigint, jsonb)
  TO service_role;

-- ---------------------------------------------------------------------------
-- 4. RPC 3: admin_adjust_balance
-- ---------------------------------------------------------------------------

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
  IF v_actor_id IS NULL OR NOT (public.is_admin() OR public.has_permission('manage_users')) THEN
    RAISE EXCEPTION 'FORBIDDEN' USING ERRCODE = '42501';
  END IF;

  IF p_amount IS NULL OR p_amount = 0 THEN
    RAISE EXCEPTION 'INVALID_AMOUNT' USING ERRCODE = 'P0001';
  END IF;

  v_clean_reason := btrim(COALESCE(p_reason, ''));
  IF v_clean_reason = '' THEN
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
-- 5. RPC 4: admin_refund_order (Global lock order: profiles -> product_keys -> orders)
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.admin_refund_order(
  p_order_id uuid,
  p_reason text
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
  v_revoked_count integer := 0;
  v_now timestamptz := now();
BEGIN
  v_actor_id := auth.uid();
  IF v_actor_id IS NULL OR NOT public.has_permission('manage_orders') THEN
    RAISE EXCEPTION 'FORBIDDEN' USING ERRCODE = '42501';
  END IF;

  v_clean_reason := btrim(COALESCE(p_reason, ''));
  IF v_clean_reason = '' THEN
    RAISE EXCEPTION 'EMPTY_REASON' USING ERRCODE = 'P0001';
  END IF;

  SELECT o.user_id
  INTO v_order_user_id
  FROM public.orders o
  WHERE o.id = p_order_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'ORDER_NOT_FOUND' USING ERRCODE = 'P0001';
  END IF;

  -- Lock 1: profiles
  SELECT *
  INTO v_profile
  FROM public.profiles
  WHERE id = v_order_user_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'USER_NOT_FOUND' USING ERRCODE = 'P0001';
  END IF;

  -- Lock 2: product_keys
  PERFORM pk.id
  FROM public.product_keys pk
  WHERE pk.order_id = p_order_id
  ORDER BY pk.id ASC
  FOR UPDATE;

  -- Lock 3: orders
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

  UPDATE public.product_keys
  SET status = 'revoked',
      revoked_at = v_now
  WHERE order_id = p_order_id
    AND status = 'sold';
  GET DIAGNOSTICS v_revoked_count = ROW_COUNT;

  UPDATE public.orders
  SET status = 'refunded',
      refund_reason = v_clean_reason,
      refunded_at = v_now,
      refunded_by = v_actor_id
  WHERE id = p_order_id;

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
    jsonb_build_object('status', 'completed', 'balance', v_balance_before),
    jsonb_build_object(
      'status', 'refunded',
      'balance', v_balance_after,
      'revoked_keys', v_revoked_count
    ),
    v_clean_reason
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

REVOKE ALL ON FUNCTION public.admin_refund_order(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_refund_order(uuid, text) TO authenticated;

-- ---------------------------------------------------------------------------
-- 6. RPC 5: get_my_order_keys
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.get_my_order_keys(p_order_id uuid)
RETURNS TABLE (
  key_id uuid,
  key_value text,
  status text,
  sold_at timestamptz,
  revoked_at timestamptz
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_caller_id uuid;
  v_owner_id uuid;
BEGIN
  v_caller_id := auth.uid();
  IF v_caller_id IS NULL THEN
    RAISE EXCEPTION 'UNAUTHORIZED' USING ERRCODE = 'P0001';
  END IF;

  SELECT o.user_id
  INTO v_owner_id
  FROM public.orders o
  WHERE o.id = p_order_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'ORDER_NOT_FOUND' USING ERRCODE = 'P0001';
  END IF;

  IF v_owner_id <> v_caller_id AND NOT public.has_permission('manage_orders') THEN
    RAISE EXCEPTION 'FORBIDDEN' USING ERRCODE = '42501';
  END IF;

  RETURN QUERY
  SELECT
    pk.id AS key_id,
    pk.key_value,
    pk.status,
    pk.sold_at,
    pk.revoked_at
  FROM public.product_keys pk
  WHERE pk.order_id = p_order_id
  ORDER BY pk.sold_at ASC NULLS LAST, pk.id ASC;
END;
$$;

REVOKE ALL ON FUNCTION public.get_my_order_keys(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_my_order_keys(uuid) TO authenticated;

-- ---------------------------------------------------------------------------
-- 7. RPC 6: admin_import_keys
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.admin_import_keys(
  p_product_id uuid,
  p_keys text[]
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_actor_id uuid;
  v_product_name text;
  v_submitted_count integer := 0;
  v_inserted_count integer := 0;
  v_skipped_count integer := 0;
BEGIN
  v_actor_id := auth.uid();
  IF v_actor_id IS NULL OR NOT public.has_permission('manage_keys') THEN
    RAISE EXCEPTION 'FORBIDDEN' USING ERRCODE = '42501';
  END IF;

  SELECT p.name
  INTO v_product_name
  FROM public.products p
  WHERE p.id = p_product_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'INVALID_PRODUCT' USING ERRCODE = 'P0001';
  END IF;

  IF p_keys IS NULL OR COALESCE(array_length(p_keys, 1), 0) = 0 THEN
    RAISE EXCEPTION 'INVALID_KEYS' USING ERRCODE = 'P0001';
  END IF;

  WITH cleaned AS (
    SELECT btrim(raw_key) AS key_val
    FROM unnest(p_keys) AS raw_key
    WHERE btrim(COALESCE(raw_key, '')) <> ''
  ),
  deduped AS (
    SELECT DISTINCT key_val FROM cleaned
  ),
  inserted AS (
    INSERT INTO public.product_keys (product_id, key_value, status, created_by)
    SELECT p_product_id, d.key_val, 'available', v_actor_id
    FROM deduped d
    ON CONFLICT (product_id, key_value) DO NOTHING
    RETURNING id
  )
  SELECT
    (SELECT COUNT(*)::integer FROM cleaned),
    (SELECT COUNT(*)::integer FROM inserted)
  INTO v_submitted_count, v_inserted_count;

  IF v_submitted_count = 0 THEN
    RAISE EXCEPTION 'INVALID_KEYS' USING ERRCODE = 'P0001';
  END IF;

  v_skipped_count := v_submitted_count - v_inserted_count;

  INSERT INTO public.admin_audit_logs (
    actor_id,
    action,
    target_type,
    target_id,
    new_data
  )
  VALUES (
    v_actor_id,
    'admin_import_keys',
    'product',
    p_product_id::text,
    jsonb_build_object(
      'product_name', v_product_name,
      'submitted', v_submitted_count,
      'inserted', v_inserted_count,
      'skipped', v_skipped_count
    )
  );

  RETURN jsonb_build_object(
    'product_id', p_product_id,
    'submitted', v_submitted_count,
    'inserted', v_inserted_count,
    'skipped', v_skipped_count
  );
END;
$$;

REVOKE ALL ON FUNCTION public.admin_import_keys(uuid, text[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_import_keys(uuid, text[]) TO authenticated;
