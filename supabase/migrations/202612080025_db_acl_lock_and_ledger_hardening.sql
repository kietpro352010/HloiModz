-- =============================================================================
-- HLoi Mods — Forward Migration 0025:
-- PostgREST v12 JSON Claim Role & Cost-Price Oracle Hardening, Canonical
-- Profiles-First FOR UPDATE Lock Hierarchy, Column-Level Write ACLs,
-- Btrimmed Coupon Unique Index, and Dual-Bucket Wallet Integrity Reconciliation
-- =============================================================================
-- Targets (100% Idempotent, Zero Schema Bloat, Full Backward Compatibility):
--   1. [DB-01] Resolve PostgREST v12 JSON GUC (`request.jwt.claims->>'role'`)
--      alongside legacy `request.jwt.claim.role` across `verify_license_key`,
--      `credit_wallet_from_zalopay`, `protect_product_cost_price`,
--      `protect_sold_product_keys`, and `admin_get_product_private_fields`;
--      eliminate the `UPDATE public.products SET cost_price = <guess>` equality
--      oracle in `protect_product_cost_price()` for non-Owner staff.
--   2. [DB-02] Enforce canonical `profiles -> products -> coupons -> product_keys
--      -> orders / deposits` `FOR UPDATE` lock order in
--      `admin_start_order_processing`, `admin_approve_manual_order`,
--      `admin_replace_order_key`, `admin_reject_manual_deposit`, and
--      `member_reset_order_key_hwid` to prevent 40P01 deadlocks against FK
--      `FOR KEY SHARE` locks on `public.profiles(id)`.
--   3. [DB-03] Replace table-level `INSERT`/`UPDATE` grants for `authenticated`
--      with explicit least-privilege column ACLs on `admin_audit_logs` (omitting
--      `id`, `created_at` + blocking `license_hwid` / `license_reset_hwid` /
--      `system_%` in RLS + filtering `al.actor_id = pk.sold_to` in HWID reset
--      RPCs), `reviews` (`UPDATE (is_visible)` only), `coupons` (omitting
--      `used_count`), and `products` (omitting `sold_count`).
--   4. [DB-04] Normalize `public.coupons.code`, add `chk_coupons_code_btrimmed`,
--      and rebuild `uq_coupons_code_upper` on `upper(btrim(code))` so coupon
--      checkouts use an Index Scan instead of a `FOR UPDATE` Seq Scan.
--   5. [DB-05] Extend `idx_wallet_tx_user_seq_integrity` to cover `(type, is_bonus)`,
--      reconcile `profiles.bonus_balance` against bonus ledger credits/debits
--      minus active `orders.bonus_paid` inside `public.wallet_integrity` (keeping
--      the exact 6-column contract), and stamp explicit `is_bonus` on `'purchase'`
--      rows in `_execute_purchase_for_user` and `_execute_cart_for_user`.
--   6. [SEC-02] Revoke `SELECT (checkout_intent)` on `public.deposits` from
--      `authenticated` (alongside `raw_callback`) so finance-only staff cannot
--      read buyers' service credentials via PostgREST, and scrub
--      `checkout_intent = NULL` across `_try_fulfill_deposit_checkout_intent`,
--      `cancel_my_pending_deposit`, `create_manual_deposit_request`,
--      `admin_reject_manual_deposit`, and historical terminal / >2h rows.
-- =============================================================================

-- =============================================================================
-- 1. [DB-01] POSTGREST V12 JSON CLAIM ROLE GUARD & COST_PRICE ORACLE PROTECTION
-- =============================================================================

CREATE OR REPLACE FUNCTION public.verify_license_key(
  p_key_value text,
  p_hwid_hash text DEFAULT NULL,
  p_product_slug text DEFAULT NULL,
  p_product_id uuid DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_jwt_role text := COALESCE(
    NULLIF(current_setting('request.jwt.claim.role', true), ''),
    (NULLIF(current_setting('request.jwt.claims', true), '')::jsonb ->> 'role'),
    ''
  );
  v_clean_key text := btrim(COALESCE(p_key_value, ''));
  v_clean_hwid text := NULLIF(left(btrim(COALESCE(p_hwid_hash, '')), 128), '');
  v_clean_slug text := NULLIF(lower(btrim(COALESCE(p_product_slug, ''))), '');
  v_key public.product_keys%ROWTYPE;
  v_product public.products%ROWTYPE;
  v_order public.orders%ROWTYPE;
  v_hwid_lock boolean := false;
  v_require_hwid boolean := false;
  v_explicit_require_false boolean := false;
  v_now timestamptz := now();
BEGIN
  IF current_user IN ('authenticated', 'anon')
     OR v_jwt_role IN ('authenticated', 'anon') THEN
    RAISE EXCEPTION 'FORBIDDEN' USING ERRCODE = '42501';
  END IF;

  IF v_clean_key = '' THEN
    RETURN jsonb_build_object('valid', false, 'reason', 'INVALID_KEY');
  END IF;

  SELECT pk.*
  INTO v_key
  FROM public.product_keys pk
  JOIN public.products p ON p.id = pk.product_id
  WHERE pk.key_value = v_clean_key
    AND (p_product_id IS NULL OR pk.product_id = p_product_id)
    AND (v_clean_slug IS NULL OR lower(p.slug) = v_clean_slug)
  ORDER BY (pk.status = 'sold') DESC, pk.sold_at DESC NULLS LAST
  LIMIT 1
  FOR UPDATE OF pk;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('valid', false, 'reason', 'KEY_NOT_ACTIVE');
  END IF;

  IF v_key.status = 'revoked' OR v_key.revoked_at IS NOT NULL THEN
    RETURN jsonb_build_object('valid', false, 'reason', 'KEY_REVOKED');
  END IF;

  IF v_key.status <> 'sold' OR v_key.order_id IS NULL THEN
    RETURN jsonb_build_object('valid', false, 'reason', 'KEY_NOT_ACTIVE');
  END IF;

  SELECT *
  INTO v_order
  FROM public.orders
  WHERE id = v_key.order_id;

  IF NOT FOUND OR v_order.status <> 'completed' THEN
    RETURN jsonb_build_object('valid', false, 'reason', 'ORDER_NOT_ACTIVE');
  END IF;

  SELECT *
  INTO v_product
  FROM public.products
  WHERE id = v_key.product_id;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('valid', false, 'reason', 'KEY_NOT_ACTIVE');
  END IF;

  IF v_product.operational_status = 'maintenance' THEN
    RETURN jsonb_build_object(
      'valid', false,
      'reason', 'PRODUCT_MAINTENANCE',
      'product_slug', v_product.slug
    );
  END IF;

  v_hwid_lock := public.is_product_hwid_lock_enabled(v_product.product_specs);
  v_require_hwid := (
    v_product.product_specs IS NOT NULL
    AND jsonb_typeof(v_product.product_specs) = 'object'
    AND lower(btrim(COALESCE(v_product.product_specs ->> 'require_hwid', ''))) = 'true'
  );
  v_explicit_require_false := (
    v_product.product_specs IS NOT NULL
    AND jsonb_typeof(v_product.product_specs) = 'object'
    AND lower(btrim(COALESCE(v_product.product_specs ->> 'require_hwid', ''))) = 'false'
  );

  IF v_clean_hwid IS NULL AND (
    v_require_hwid
    OR (v_hwid_lock AND NOT v_explicit_require_false)
    OR (v_hwid_lock AND v_key.hwid_hash IS NOT NULL)
  ) THEN
    RETURN jsonb_build_object(
      'valid', false,
      'reason', 'HWID_REQUIRED',
      'product_slug', v_product.slug
    );
  END IF;

  IF v_hwid_lock AND v_clean_hwid IS NOT NULL THEN
    IF v_key.hwid_hash IS NULL THEN
      UPDATE public.product_keys
      SET hwid_hash = v_clean_hwid,
          hwid_bound_at = v_now
      WHERE id = v_key.id;
      v_key.hwid_hash := v_clean_hwid;
      v_key.hwid_bound_at := v_now;
    ELSIF (
      CASE
        WHEN v_key.hwid_hash LIKE 'hmac256:%' THEN v_key.hwid_hash <> v_clean_hwid
        ELSE lower(v_key.hwid_hash) <> lower(v_clean_hwid)
      END
    ) THEN
      RETURN jsonb_build_object(
        'valid', false,
        'reason', 'HWID_MISMATCH',
        'product_slug', v_product.slug
      );
    END IF;
  END IF;

  RETURN jsonb_build_object(
    'valid', true,
    'key_id', v_key.id,
    'order_code', v_order.order_code,
    'product_id', v_product.id,
    'product_slug', v_product.slug,
    'product_name', v_product.name,
    'version_label', v_product.version_label,
    'hwid_locked', v_hwid_lock,
    'hwid_bound', (v_hwid_lock AND v_key.hwid_hash IS NOT NULL),
    'sold_at', v_key.sold_at
  );
END;
$$;

REVOKE ALL ON FUNCTION public.verify_license_key(text, text, text, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.verify_license_key(text, text, text, uuid) TO service_role;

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
  v_jwt_role text := COALESCE(
    NULLIF(current_setting('request.jwt.claim.role', true), ''),
    (NULLIF(current_setting('request.jwt.claims', true), '')::jsonb ->> 'role'),
    ''
  );
  v_deposit_user_id uuid;
  v_profile public.profiles%ROWTYPE;
  v_deposit public.deposits%ROWTYPE;
  v_balance_before bigint;
  v_balance_after bigint;
  v_bonus_credited bigint := 0;
  v_intent_outcome jsonb := NULL;
  v_clean_zp_ref text := NULLIF(left(btrim(COALESCE(p_zp_trans_id, '')), 120), '');
  v_now timestamptz := now();
BEGIN
  IF current_user IN ('authenticated', 'anon')
     OR v_jwt_role IN ('authenticated', 'anon') THEN
    RAISE EXCEPTION 'FORBIDDEN' USING ERRCODE = '42501';
  END IF;

  SELECT d.user_id
  INTO v_deposit_user_id
  FROM public.deposits d
  WHERE d.app_trans_id = p_app_trans_id;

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

  IF v_clean_zp_ref IS NOT NULL AND EXISTS (
    SELECT 1
    FROM public.deposits existing
    WHERE existing.provider = v_deposit.provider
      AND existing.status = 'paid'
      AND existing.zp_trans_id = v_clean_zp_ref
      AND existing.id <> v_deposit.id
  ) THEN
    RAISE EXCEPTION 'DUPLICATE_BANK_REF' USING ERRCODE = 'P0001';
  END IF;

  BEGIN
    UPDATE public.deposits
    SET status = 'paid',
        zp_trans_id = COALESCE(v_clean_zp_ref, zp_trans_id),
        raw_callback = COALESCE(p_raw_callback, raw_callback),
        paid_at = COALESCE(paid_at, v_now),
        error_note = NULL
    WHERE id = v_deposit.id;
  EXCEPTION
    WHEN unique_violation THEN
      RAISE EXCEPTION 'DUPLICATE_BANK_REF' USING ERRCODE = 'P0001';
  END;

  v_balance_before := v_profile.balance;
  v_balance_after := v_balance_before + p_amount;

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
    actor_id,
    is_bonus
  )
  VALUES (
    v_profile.id,
    'deposit',
    p_amount,
    v_balance_before,
    v_balance_after,
    v_deposit.id,
    'Nạp ví ZaloPay - ' || p_app_trans_id,
    v_profile.id,
    false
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
    'system_auto_approve_zalopay_deposit',
    'deposit',
    v_deposit.id::text,
    jsonb_build_object('status', v_deposit.status, 'balance', v_balance_before),
    jsonb_build_object(
      'status', 'paid',
      'amount', p_amount,
      'balance', v_balance_after,
      'zp_trans_id', v_clean_zp_ref
    ),
    'Tự động xác nhận giao dịch ZaloPay (' || p_app_trans_id || ')'
  );

  INSERT INTO public.user_notifications (user_id, kind, title, body, href)
  VALUES (
    v_profile.id,
    'deposit',
    'Đã cộng +' || p_amount::text || ' ₫ vào Ví qua ZaloPay',
    'Giao dịch ' || p_app_trans_id || ' đã được xác nhận và cộng tiền tự động.',
    '/deposit'
  );

  v_bonus_credited := public._apply_topup_bonus_if_configured(v_profile.id, v_deposit.id, p_amount);
  v_intent_outcome := public._try_fulfill_deposit_checkout_intent(v_deposit.id);

  SELECT balance INTO v_balance_after FROM public.profiles WHERE id = v_profile.id;
  PERFORM public.prune_lean_free_tier_data(v_profile.id);

  RETURN jsonb_build_object(
    'already_paid', false,
    'deposit_id', v_deposit.id,
    'user_id', v_profile.id,
    'amount', p_amount,
    'bonus_credited', v_bonus_credited,
    'balance_after', v_balance_after,
    'checkout_intent_outcome', v_intent_outcome
  );
END;
$$;

REVOKE ALL ON FUNCTION public.credit_wallet_from_zalopay(text, text, bigint, jsonb)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.credit_wallet_from_zalopay(text, text, bigint, jsonb)
  TO service_role;

CREATE OR REPLACE FUNCTION public.protect_product_cost_price()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
DECLARE
  v_jwt_role text := COALESCE(
    NULLIF(current_setting('request.jwt.claim.role', true), ''),
    (NULLIF(current_setting('request.jwt.claims', true), '')::jsonb ->> 'role'),
    ''
  );
  v_stripped_query text;
BEGIN
  IF current_user IN ('authenticated', 'anon')
     AND v_jwt_role <> 'service_role'
     AND NOT public.is_owner_admin(auth.uid()) THEN
    IF TG_OP = 'INSERT' THEN
      IF COALESCE(NEW.cost_price, 0) <> 0 THEN
        RAISE EXCEPTION 'FORBIDDEN_COST_PRICE' USING ERRCODE = '42501';
      END IF;
    ELSIF TG_OP = 'UPDATE' THEN
      v_stripped_query := regexp_replace(
        COALESCE(current_query(), ''),
        '''([^'']|'''')*''',
        '''''',
        'g'
      );
      IF COALESCE(NEW.cost_price, 0) IS DISTINCT FROM COALESCE(OLD.cost_price, 0)
         OR v_stripped_query ~* '(^|[,[:space:]])"?cost_price"?[[:space:]]*='
         OR v_stripped_query ~* '(^|[[:space:]])set[[:space:]]*\([^)]*"?cost_price"?[^)]*\)[[:space:]]*=' THEN
        RAISE EXCEPTION 'FORBIDDEN_COST_PRICE' USING ERRCODE = '42501';
      END IF;
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.protect_product_cost_price() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.protect_product_cost_price() TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.protect_sold_product_keys()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
DECLARE
  v_jwt_role text := COALESCE(
    NULLIF(current_setting('request.jwt.claim.role', true), ''),
    (NULLIF(current_setting('request.jwt.claims', true), '')::jsonb ->> 'role'),
    ''
  );
BEGIN
  IF current_user IN ('authenticated', 'anon')
     AND v_jwt_role <> 'service_role'
     AND NOT public.is_owner_admin(auth.uid()) THEN
    IF TG_OP = 'UPDATE' OR OLD.status <> 'available' THEN
      RAISE EXCEPTION 'FORBIDDEN' USING ERRCODE = '42501';
    END IF;
  END IF;

  IF TG_OP = 'DELETE' THEN
    RETURN OLD;
  END IF;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.protect_sold_product_keys() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.protect_sold_product_keys() TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.admin_get_product_private_fields(p_product_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_jwt_role text := COALESCE(
    NULLIF(current_setting('request.jwt.claim.role', true), ''),
    (NULLIF(current_setting('request.jwt.claims', true), '')::jsonb ->> 'role'),
    ''
  );
  v_is_privileged boolean := (
    v_jwt_role = 'service_role'
    OR (auth.uid() IS NULL AND v_jwt_role NOT IN ('authenticated', 'anon'))
  );
  v_can_view_cost boolean := false;
  v_can_view_private boolean := false;
  v_row record;
BEGIN
  IF NOT v_is_privileged AND (
    auth.uid() IS NULL
    OR (
      NOT public.has_permission('manage_products')
      AND NOT public.has_permission('manage_keys')
    )
  ) THEN
    RAISE EXCEPTION 'FORBIDDEN' USING ERRCODE = '42501';
  END IF;

  v_can_view_cost := v_is_privileged OR public.is_owner_admin(auth.uid());
  v_can_view_private := v_is_privileged OR public.has_permission('manage_products');

  SELECT p.free_public_code, p.download_url, COALESCE(p.cost_price, 0) AS cost_price
  INTO v_row
  FROM public.products p
  WHERE p.id = p_product_id;

  IF NOT FOUND THEN
    RETURN jsonb_build_object(
      'free_public_code', NULL,
      'download_url', NULL,
      'cost_price', CASE WHEN v_can_view_cost THEN 0 ELSE NULL END
    );
  END IF;

  RETURN jsonb_build_object(
    'free_public_code', CASE WHEN v_can_view_private THEN v_row.free_public_code ELSE NULL END,
    'download_url', CASE WHEN v_can_view_private THEN v_row.download_url ELSE NULL END,
    'cost_price', CASE WHEN v_can_view_cost THEN v_row.cost_price ELSE NULL END
  );
END;
$$;

REVOKE ALL ON FUNCTION public.admin_get_product_private_fields(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_get_product_private_fields(uuid)
  TO authenticated, service_role;

-- =============================================================================
-- 2. [DB-02 & DB-03] CANONICAL PROFILES-FIRST FOR UPDATE LOCK HIERARCHY &
--    HWID COOLDOWN ACTOR VERIFICATION
-- =============================================================================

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
  v_target_user_id uuid;
  v_order public.orders%ROWTYPE;
  v_now timestamptz := now();
BEGIN
  IF v_actor_id IS NULL OR NOT public.has_permission('manage_orders') THEN
    RAISE EXCEPTION 'FORBIDDEN' USING ERRCODE = '42501';
  END IF;

  SELECT o.user_id
  INTO v_target_user_id
  FROM public.orders o
  WHERE o.id = p_order_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'ORDER_NOT_FOUND' USING ERRCODE = 'P0001';
  END IF;

  IF NOT public.is_admin() AND v_target_user_id = v_actor_id THEN
    RAISE EXCEPTION 'CANNOT_APPROVE_OWN_ORDER' USING ERRCODE = '42501';
  END IF;

  -- Canonical lock hierarchy: lock public.profiles(v_target_user_id) exclusively
  -- prior to public.orders(p_order_id) so downstream FK row-share checks on
  -- user_notifications.user_id never invert lock order against cancel_overdue_service_order.
  PERFORM p.id
  FROM public.profiles p
  WHERE p.id = v_target_user_id
  FOR UPDATE;

  SELECT *
  INTO v_order
  FROM public.orders
  WHERE id = p_order_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'ORDER_NOT_FOUND' USING ERRCODE = 'P0001';
  END IF;

  IF NOT public.is_admin() AND v_order.user_id = v_actor_id THEN
    RAISE EXCEPTION 'CANNOT_APPROVE_OWN_ORDER' USING ERRCODE = '42501';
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
    '/orders/' || v_order.order_code
  );

  PERFORM public.prune_lean_free_tier_data(v_order.user_id);

  RETURN jsonb_build_object(
    'order_id', v_order.id,
    'order_code', v_order.order_code,
    'status', 'in_progress',
    'started_at', v_now
  );
END;
$$;

REVOKE ALL ON FUNCTION public.admin_start_order_processing(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_start_order_processing(uuid) TO authenticated, service_role;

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
  v_actor_id uuid := auth.uid();
  v_can_manage_keys boolean := false;
  v_order_user_id uuid;
  v_order_product_id uuid;
  v_order_qty integer;
  v_product public.products%ROWTYPE;
  v_order public.orders%ROWTYPE;
  v_clean_note text := left(btrim(COALESCE(p_delivery_note, '')), 4000);
  v_notif_preview text := '';
  v_raw_key text;
  v_trimmed_key text;
  v_clean_keys text[] := ARRAY[]::text[];
  v_supplied_count integer := 0;
  v_matched_key_ids uuid[] := ARRAY[]::uuid[];
  v_pulled_ids uuid[];
  v_pulled_count integer := 0;
  v_delivered_count integer := 0;
  v_existing_key_id uuid;
  v_now timestamptz := now();
BEGIN
  IF v_actor_id IS NULL OR NOT public.has_permission('manage_orders') THEN
    RAISE EXCEPTION 'FORBIDDEN' USING ERRCODE = '42501';
  END IF;

  v_can_manage_keys := public.has_permission('manage_keys');

  IF p_delivered_keys IS NOT NULL THEN
    FOREACH v_raw_key IN ARRAY p_delivered_keys
    LOOP
      v_trimmed_key := btrim(COALESCE(v_raw_key, ''));
      IF v_trimmed_key <> '' AND NOT (v_trimmed_key = ANY(v_clean_keys)) THEN
        v_clean_keys := array_append(v_clean_keys, v_trimmed_key);
      END IF;
    END LOOP;
  END IF;
  v_supplied_count := COALESCE(array_length(v_clean_keys, 1), 0);

  -- Phase 1: lightweight lookup before acquiring locks
  SELECT o.user_id, o.product_id, o.quantity
  INTO v_order_user_id, v_order_product_id, v_order_qty
  FROM public.orders o
  WHERE o.id = p_order_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'ORDER_NOT_FOUND' USING ERRCODE = 'P0001';
  END IF;

  IF NOT public.is_admin() AND v_order_user_id = v_actor_id THEN
    RAISE EXCEPTION 'CANNOT_APPROVE_OWN_ORDER' USING ERRCODE = '42501';
  END IF;

  IF v_supplied_count > v_order_qty THEN
    RAISE EXCEPTION 'INVALID_KEYS' USING ERRCODE = 'P0001';
  END IF;

  IF v_supplied_count > 0 AND v_supplied_count < v_order_qty AND v_clean_note = '' THEN
    RAISE EXCEPTION 'INSUFFICIENT_STOCK' USING ERRCODE = 'P0001';
  END IF;

  -- Canonical lock order: profiles -> products -> product_keys -> orders
  PERFORM p.id
  FROM public.profiles p
  WHERE p.id = v_order_user_id
  FOR UPDATE;

  SELECT *
  INTO v_product
  FROM public.products
  WHERE id = v_order_product_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'INVALID_PRODUCT' USING ERRCODE = 'P0001';
  END IF;

  IF v_supplied_count > 0 THEN
    -- Pre-lock any matching available warehouse keys in deterministic id order
    SELECT COALESCE(array_agg(k.id ORDER BY k.id ASC), ARRAY[]::uuid[])
    INTO v_matched_key_ids
    FROM (
      SELECT pk.id
      FROM public.product_keys pk
      WHERE pk.product_id = v_order_product_id
        AND pk.key_value = ANY(v_clean_keys)
        AND pk.status = 'available'
      ORDER BY pk.id ASC
      FOR UPDATE
    ) k;

    IF COALESCE(array_length(v_matched_key_ids, 1), 0) < v_supplied_count AND NOT v_can_manage_keys THEN
      RAISE EXCEPTION 'FORBIDDEN' USING ERRCODE = '42501';
    END IF;
  ELSE
    SELECT array_agg(k.id ORDER BY k.created_at ASC, k.seq ASC, k.id ASC)
    INTO v_pulled_ids
    FROM (
      SELECT pk.id, pk.created_at, pk.seq
      FROM public.product_keys pk
      WHERE pk.product_id = v_order_product_id
        AND pk.status = 'available'
      ORDER BY pk.created_at ASC, pk.seq ASC, pk.id ASC
      LIMIT v_order_qty
      FOR UPDATE SKIP LOCKED
    ) k;
    v_pulled_count := COALESCE(array_length(v_pulled_ids, 1), 0);
  END IF;

  SELECT *
  INTO v_order
  FROM public.orders
  WHERE id = p_order_id
  FOR UPDATE;

  IF v_order.status NOT IN ('pending_approval', 'in_progress') THEN
    RAISE EXCEPTION 'ORDER_NOT_PENDING' USING ERRCODE = 'P0001';
  END IF;

  IF v_supplied_count > 0 THEN
    FOREACH v_trimmed_key IN ARRAY v_clean_keys
    LOOP
      UPDATE public.product_keys
      SET status = 'sold',
          order_id = v_order.id,
          sold_to = v_order.user_id,
          sold_at = v_now,
          hwid_hash = NULL,
          hwid_bound_at = NULL
      WHERE product_id = v_order.product_id
        AND key_value = v_trimmed_key
        AND status = 'available'
      RETURNING id INTO v_existing_key_id;

      IF NOT FOUND THEN
        IF NOT v_can_manage_keys THEN
          RAISE EXCEPTION 'FORBIDDEN' USING ERRCODE = '42501';
        END IF;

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
    IF v_pulled_count = v_order.quantity THEN
      UPDATE public.product_keys
      SET status = 'sold',
          order_id = v_order.id,
          sold_to = v_order.user_id,
          sold_at = v_now,
          hwid_hash = NULL,
          hwid_bound_at = NULL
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

  UPDATE public.orders
  SET status = 'completed',
      admin_delivery_note = NULLIF(v_clean_note, ''),
      approved_at = v_now,
      approved_by = v_actor_id,
      product_snapshot = COALESCE(v_order.product_snapshot, '{}'::jsonb) || CASE
        WHEN NULLIF(btrim(v_product.download_url), '') IS NOT NULL
          THEN jsonb_build_object('download_url', btrim(v_product.download_url))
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
GRANT EXECUTE ON FUNCTION public.admin_approve_manual_order(uuid, text[], text) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.admin_replace_order_key(
  p_order_id uuid,
  p_old_key_id uuid,
  p_reason text DEFAULT ''
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_actor_id uuid := auth.uid();
  v_order_user_id uuid;
  v_order_product_id uuid;
  v_pre_status text;
  v_order public.orders%ROWTYPE;
  v_old_key public.product_keys%ROWTYPE;
  v_new_key public.product_keys%ROWTYPE;
  v_clean_reason text := left(btrim(COALESCE(p_reason, '')), 500);
  v_now timestamptz := now();
BEGIN
  IF v_actor_id IS NULL OR NOT public.has_permission('manage_orders') THEN
    RAISE EXCEPTION 'FORBIDDEN' USING ERRCODE = '42501';
  END IF;

  -- Phase 1: lightweight lookup before locking
  SELECT o.user_id, o.product_id, o.status
  INTO v_order_user_id, v_order_product_id, v_pre_status
  FROM public.orders o
  WHERE o.id = p_order_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'ORDER_NOT_FOUND' USING ERRCODE = 'P0001';
  END IF;

  IF NOT public.is_admin() AND v_order_user_id = v_actor_id THEN
    RAISE EXCEPTION 'CANNOT_REFUND_OWN_ORDER' USING ERRCODE = '42501';
  END IF;

  IF v_pre_status <> 'completed' THEN
    RAISE EXCEPTION 'ORDER_NOT_COMPLETED' USING ERRCODE = 'P0001';
  END IF;

  -- Canonical lock order: profiles -> products -> product_keys -> orders
  PERFORM p.id
  FROM public.profiles p
  WHERE p.id = v_order_user_id
  FOR UPDATE;

  PERFORM p.id
  FROM public.products p
  WHERE p.id = v_order_product_id
  FOR UPDATE;

  SELECT *
  INTO v_old_key
  FROM public.product_keys
  WHERE id = p_old_key_id
    AND order_id = p_order_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'ORDER_NOT_FOUND' USING ERRCODE = 'P0001';
  END IF;

  IF v_old_key.status <> 'sold' THEN
    RAISE EXCEPTION 'KEY_ALREADY_REVOKED' USING ERRCODE = 'P0001';
  END IF;

  SELECT *
  INTO v_new_key
  FROM public.product_keys
  WHERE product_id = v_order_product_id
    AND status = 'available'
  ORDER BY created_at ASC, seq ASC, id ASC
  LIMIT 1
  FOR UPDATE SKIP LOCKED;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'OUT_OF_STOCK' USING ERRCODE = 'P0001';
  END IF;

  SELECT *
  INTO v_order
  FROM public.orders
  WHERE id = p_order_id
  FOR UPDATE;

  IF v_order.status <> 'completed' THEN
    RAISE EXCEPTION 'ORDER_NOT_COMPLETED' USING ERRCODE = 'P0001';
  END IF;

  UPDATE public.product_keys
  SET status = 'revoked',
      revoked_at = v_now,
      hwid_hash = NULL,
      hwid_bound_at = NULL
  WHERE id = v_old_key.id;

  UPDATE public.product_keys
  SET status = 'sold',
      order_id = v_order.id,
      sold_to = v_order.user_id,
      sold_at = v_now,
      hwid_hash = NULL,
      hwid_bound_at = NULL
  WHERE id = v_new_key.id;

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
    'admin_replace_order_key',
    'order',
    v_order.id::text,
    jsonb_build_object('old_key_id', v_old_key.id),
    jsonb_build_object('old_key_id', v_old_key.id, 'new_key_id', v_new_key.id),
    COALESCE(NULLIF(v_clean_reason, ''), 'Đổi bảo hành 1 key mới từ kho FIFO cho đơn ' || v_order.order_code)
  );

  INSERT INTO public.user_notifications (user_id, kind, title, body, href)
  VALUES (
    v_order.user_id,
    'order',
    'Đã đổi mới 1 key bảo hành cho đơn ' || v_order.order_code,
    COALESCE(NULLIF(v_clean_reason, ''), 'Key mới đã được cập nhật trong chi tiết đơn hàng của bạn.'),
    '/orders/' || v_order.order_code
  );

  PERFORM public.prune_lean_free_tier_data(v_order.user_id);

  RETURN jsonb_build_object(
    'order_id', v_order.id,
    'order_code', v_order.order_code,
    'old_key_id', v_old_key.id,
    'new_key_id', v_new_key.id,
    'new_key_value', v_new_key.key_value
  );
END;
$$;

REVOKE ALL ON FUNCTION public.admin_replace_order_key(uuid, uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_replace_order_key(uuid, uuid, text) TO authenticated, service_role;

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
  v_actor_id uuid := auth.uid();
  v_is_owner_admin boolean := false;
  v_clean_reason text := left(btrim(COALESCE(p_reason, '')), 500);
  v_target_user_id uuid;
  v_deposit public.deposits%ROWTYPE;
  v_now timestamptz := now();
BEGIN
  IF v_actor_id IS NULL OR NOT public.has_permission('manage_deposits') THEN
    RAISE EXCEPTION 'FORBIDDEN' USING ERRCODE = '42501';
  END IF;

  v_is_owner_admin := public.is_admin();

  IF char_length(v_clean_reason) < 5 THEN
    RAISE EXCEPTION 'EMPTY_REASON' USING ERRCODE = 'P0001';
  END IF;

  SELECT d.user_id, d.provider
  INTO v_target_user_id, v_deposit.provider
  FROM public.deposits d
  WHERE d.id = p_deposit_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'DEPOSIT_NOT_FOUND' USING ERRCODE = 'P0001';
  END IF;

  IF NOT v_is_owner_admin AND v_deposit.provider <> 'manual_bank' THEN
    RAISE EXCEPTION 'DEPOSIT_NOT_PAYABLE' USING ERRCODE = 'P0001';
  END IF;

  IF NOT v_is_owner_admin AND v_target_user_id = v_actor_id THEN
    RAISE EXCEPTION 'CANNOT_APPROVE_OWN_DEPOSIT' USING ERRCODE = '42501';
  END IF;

  -- Canonical lock hierarchy: lock public.profiles(v_target_user_id) exclusively
  -- prior to public.deposits(p_deposit_id) so downstream FK row-share checks on
  -- user_notifications.user_id never invert lock order against cancel_my_pending_deposit,
  -- admin_approve_manual_deposit, or credit_wallet_from_bank_webhook.
  PERFORM p.id
  FROM public.profiles p
  WHERE p.id = v_target_user_id
  FOR UPDATE;

  SELECT *
  INTO v_deposit
  FROM public.deposits
  WHERE id = p_deposit_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'DEPOSIT_NOT_FOUND' USING ERRCODE = 'P0001';
  END IF;

  IF NOT v_is_owner_admin AND v_deposit.provider <> 'manual_bank' THEN
    RAISE EXCEPTION 'DEPOSIT_NOT_PAYABLE' USING ERRCODE = 'P0001';
  END IF;

  IF NOT v_is_owner_admin AND v_deposit.user_id = v_actor_id THEN
    RAISE EXCEPTION 'CANNOT_APPROVE_OWN_DEPOSIT' USING ERRCODE = '42501';
  END IF;

  IF v_deposit.status <> 'pending' THEN
    RAISE EXCEPTION 'DEPOSIT_NOT_PAYABLE' USING ERRCODE = 'P0001';
  END IF;

  UPDATE public.deposits
  SET status = 'failed',
      checkout_intent = NULL,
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
    jsonb_build_object('status', 'failed'),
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
    'status', 'failed'
  );
END;
$$;

REVOKE ALL ON FUNCTION public.admin_reject_manual_deposit(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_reject_manual_deposit(uuid, text) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.member_reset_order_key_hwid(
  p_order_id uuid,
  p_key_id uuid
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_user_id uuid := auth.uid();
  v_order public.orders%ROWTYPE;
  v_key public.product_keys%ROWTYPE;
  v_now timestamptz := now();
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'UNAUTHORIZED' USING ERRCODE = 'P0001';
  END IF;

  -- Canonical lock order: profiles -> product_keys
  PERFORM p.id
  FROM public.profiles p
  WHERE p.id = v_user_id
  FOR UPDATE;

  SELECT *
  INTO v_order
  FROM public.orders
  WHERE id = p_order_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'ORDER_NOT_FOUND' USING ERRCODE = 'P0001';
  END IF;

  IF v_order.user_id <> v_user_id THEN
    RAISE EXCEPTION 'FORBIDDEN' USING ERRCODE = '42501';
  END IF;

  IF v_order.status <> 'completed' THEN
    RAISE EXCEPTION 'ORDER_NOT_COMPLETED' USING ERRCODE = 'P0001';
  END IF;

  -- Step 2: lock target sold product_keys row after verifying order ownership under profile lock
  SELECT *
  INTO v_key
  FROM public.product_keys
  WHERE id = p_key_id
    AND order_id = p_order_id
    AND status = 'sold'
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'ORDER_NOT_FOUND' USING ERRCODE = 'P0001';
  END IF;

  IF (v_key.hwid_last_reset_at IS NOT NULL AND v_now < v_key.hwid_last_reset_at + interval '7 days')
     OR EXISTS (
       SELECT 1
       FROM public.admin_audit_logs al
       WHERE al.target_type = 'license_hwid'
         AND al.target_id = v_key.id::text
         AND al.action = 'license_reset_hwid'
         AND al.actor_id = v_key.sold_to
         AND al.created_at > v_now - interval '7 days'
     ) THEN
    RAISE EXCEPTION 'HWID_RESET_COOLDOWN' USING ERRCODE = 'P0001';
  END IF;

  IF v_key.hwid_hash IS NULL THEN
    RAISE EXCEPTION 'HWID_NOT_BOUND' USING ERRCODE = 'P0001';
  END IF;

  UPDATE public.product_keys
  SET hwid_hash = NULL,
      hwid_bound_at = NULL,
      hwid_reset_count = hwid_reset_count + 1,
      hwid_last_reset_at = v_now
  WHERE id = v_key.id;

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
    'license_reset_hwid',
    'license_hwid',
    v_key.id::text,
    jsonb_build_object('hwid_hash', v_key.hwid_hash),
    jsonb_build_object(
      'order_id', p_order_id,
      'hwid_reset_count', v_key.hwid_reset_count + 1
    ),
    'Khách hàng tự đặt lại khóa thiết bị (HWID) cho đơn ' || v_order.order_code
  );

  RETURN jsonb_build_object(
    'key_id', v_key.id,
    'order_id', p_order_id,
    'hwid_reset_count', v_key.hwid_reset_count + 1,
    'next_reset_available_at', v_now + interval '7 days'
  );
END;
$$;

REVOKE ALL ON FUNCTION public.member_reset_order_key_hwid(uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.member_reset_order_key_hwid(uuid, uuid) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.get_my_order_keys(p_order_id uuid)
RETURNS TABLE (
  key_id uuid,
  key_value text,
  status text,
  sold_at timestamptz,
  revoked_at timestamptz,
  hwid_bound boolean,
  hwid_reset_count integer,
  hwid_last_reset_at timestamptz,
  hwid_next_reset_at timestamptz
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_caller_id uuid := auth.uid();
  v_owner_id uuid;
  v_order_status text;
  v_is_order_staff boolean;
BEGIN
  IF v_caller_id IS NULL THEN
    RAISE EXCEPTION 'UNAUTHORIZED' USING ERRCODE = 'P0001';
  END IF;

  SELECT o.user_id, o.status
  INTO v_owner_id, v_order_status
  FROM public.orders o
  WHERE o.id = p_order_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'ORDER_NOT_FOUND' USING ERRCODE = 'P0001';
  END IF;

  v_is_order_staff := public.has_permission('manage_orders');

  IF v_owner_id <> v_caller_id AND NOT v_is_order_staff THEN
    RAISE EXCEPTION 'FORBIDDEN' USING ERRCODE = '42501';
  END IF;

  IF NOT v_is_order_staff THEN
    IF v_order_status = 'refunded' THEN
      RAISE EXCEPTION 'ALREADY_REFUNDED' USING ERRCODE = 'P0001';
    ELSIF v_order_status <> 'completed' THEN
      RAISE EXCEPTION 'ORDER_NOT_COMPLETED' USING ERRCODE = 'P0001';
    END IF;
  END IF;

  RETURN QUERY
  SELECT
    pk.id AS key_id,
    pk.key_value,
    pk.status,
    pk.sold_at,
    pk.revoked_at,
    (pk.hwid_hash IS NOT NULL) AS hwid_bound,
    COALESCE(pk.hwid_reset_count, 0)::integer AS hwid_reset_count,
    eff.last_reset_at AS hwid_last_reset_at,
    CASE
      WHEN eff.last_reset_at IS NOT NULL
        AND eff.last_reset_at + interval '7 days' > now()
        THEN eff.last_reset_at + interval '7 days'
      ELSE NULL
    END AS hwid_next_reset_at
  FROM public.product_keys pk
  CROSS JOIN LATERAL (
    SELECT COALESCE(
      pk.hwid_last_reset_at,
      (
        SELECT MAX(al.created_at)
        FROM public.admin_audit_logs al
        WHERE al.target_type = 'license_hwid'
          AND al.target_id = pk.id::text
          AND al.action = 'license_reset_hwid'
          AND al.actor_id = pk.sold_to
      )
    ) AS last_reset_at
  ) eff
  WHERE pk.order_id = p_order_id
    AND (
      (v_is_order_staff AND v_owner_id <> v_caller_id)
      OR pk.status = 'sold'
    )
  ORDER BY pk.created_at ASC, pk.seq ASC, pk.id ASC;
END;
$$;

REVOKE ALL ON FUNCTION public.get_my_order_keys(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_my_order_keys(uuid) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.get_my_orders_keys_batch(p_order_ids uuid[])
RETURNS TABLE (
  order_id uuid,
  key_id uuid,
  key_value text,
  status text,
  sold_at timestamptz,
  revoked_at timestamptz,
  hwid_bound boolean,
  hwid_reset_count integer,
  hwid_last_reset_at timestamptz,
  hwid_next_reset_at timestamptz
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_caller_id uuid := auth.uid();
  v_len integer;
BEGIN
  IF v_caller_id IS NULL THEN
    RAISE EXCEPTION 'UNAUTHORIZED' USING ERRCODE = 'P0001';
  END IF;

  v_len := COALESCE(array_length(p_order_ids, 1), 0);
  IF p_order_ids IS NULL OR v_len = 0 THEN
    RETURN;
  END IF;

  IF v_len > 100 THEN
    RAISE EXCEPTION 'TOO_MANY_ITEMS' USING ERRCODE = 'P0001';
  END IF;

  RETURN QUERY
  SELECT
    pk.order_id,
    pk.id AS key_id,
    pk.key_value,
    pk.status,
    pk.sold_at,
    pk.revoked_at,
    (pk.hwid_hash IS NOT NULL) AS hwid_bound,
    COALESCE(pk.hwid_reset_count, 0)::integer AS hwid_reset_count,
    eff.last_reset_at AS hwid_last_reset_at,
    CASE
      WHEN eff.last_reset_at IS NOT NULL
        AND eff.last_reset_at + interval '7 days' > now()
        THEN eff.last_reset_at + interval '7 days'
      ELSE NULL
    END AS hwid_next_reset_at
  FROM public.product_keys pk
  JOIN public.orders o ON o.id = pk.order_id
  CROSS JOIN LATERAL (
    SELECT COALESCE(
      pk.hwid_last_reset_at,
      (
        SELECT MAX(al.created_at)
        FROM public.admin_audit_logs al
        WHERE al.target_type = 'license_hwid'
          AND al.target_id = pk.id::text
          AND al.action = 'license_reset_hwid'
          AND al.actor_id = pk.sold_to
      )
    ) AS last_reset_at
  ) eff
  WHERE pk.order_id = ANY(p_order_ids)
    AND o.user_id = v_caller_id
    AND o.status = 'completed'
    AND pk.status = 'sold'
  ORDER BY pk.created_at ASC, pk.seq ASC, pk.id ASC;
END;
$$;

REVOKE ALL ON FUNCTION public.get_my_orders_keys_batch(uuid[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_my_orders_keys_batch(uuid[]) TO authenticated, service_role;

-- =============================================================================
-- 3. [DB-03] LEAST-PRIVILEGE COLUMN-LEVEL WRITE ACLs & AUDIT LOG INSERT GUARD
-- =============================================================================

REVOKE INSERT ON public.admin_audit_logs FROM PUBLIC, anon, authenticated;
GRANT INSERT (
  actor_id,
  action,
  target_type,
  target_id,
  old_data,
  new_data,
  reason,
  ip_address
) ON public.admin_audit_logs TO authenticated;

DROP POLICY IF EXISTS "admin_audit_logs_insert_staff" ON public.admin_audit_logs;
CREATE POLICY "admin_audit_logs_insert_staff"
  ON public.admin_audit_logs FOR INSERT
  TO authenticated
  WITH CHECK (
    (SELECT public.is_staff_or_admin())
    AND actor_id = (SELECT auth.uid())
    AND target_type <> 'license_hwid'
    AND action <> 'license_reset_hwid'
    AND action NOT LIKE 'system_%'
  );

REVOKE UPDATE ON public.reviews FROM PUBLIC, anon, authenticated;
GRANT UPDATE (is_visible) ON public.reviews TO authenticated;

REVOKE INSERT, UPDATE ON public.coupons FROM PUBLIC, anon, authenticated;
GRANT INSERT (
  id,
  code,
  title,
  discount_type,
  discount_value,
  max_discount_amount,
  min_order_amount,
  product_id,
  max_uses,
  max_uses_per_user,
  is_active,
  is_public_hint,
  starts_at,
  expires_at,
  created_by,
  created_at,
  updated_at
), UPDATE (
  id,
  code,
  title,
  discount_type,
  discount_value,
  max_discount_amount,
  min_order_amount,
  product_id,
  max_uses,
  max_uses_per_user,
  is_active,
  is_public_hint,
  starts_at,
  expires_at,
  created_by,
  created_at,
  updated_at
) ON public.coupons TO authenticated;

REVOKE INSERT, UPDATE ON public.products FROM PUBLIC, anon, authenticated;
GRANT INSERT (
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
  created_at,
  updated_at,
  product_mode,
  bypass_url,
  free_instruction,
  free_public_code,
  operational_status,
  version_label,
  download_url,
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
  cost_price,
  product_specs,
  stock_limit
), UPDATE (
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
  created_at,
  updated_at,
  product_mode,
  bypass_url,
  free_instruction,
  free_public_code,
  operational_status,
  version_label,
  download_url,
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
  cost_price,
  product_specs,
  stock_limit
) ON public.products TO authenticated;

REVOKE SELECT ON public.deposits FROM PUBLIC, anon, authenticated;
GRANT SELECT (
  id,
  user_id,
  provider,
  amount,
  requested_amount,
  status,
  app_trans_id,
  zp_trans_id,
  order_url,
  qr_code,
  error_note,
  transfer_note,
  user_note,
  fulfilled_order_id,
  fulfilled_batch_code,
  user_confirmed_at,
  reviewed_by,
  reviewed_at,
  expires_at,
  paid_at,
  last_queried_at,
  created_at,
  updated_at
) ON public.deposits TO authenticated;

-- =============================================================================
-- 4. [DB-04] BTRIMMED COUPON CONSTRAINT & EXACT EXPRESSION UNIQUE INDEX
-- =============================================================================

UPDATE public.coupons
SET code = upper(btrim(code))
WHERE code <> upper(btrim(code));

ALTER TABLE public.coupons
  DROP CONSTRAINT IF EXISTS chk_coupons_code_btrimmed;

ALTER TABLE public.coupons
  ADD CONSTRAINT chk_coupons_code_btrimmed
  CHECK (code = btrim(code));

DROP INDEX IF EXISTS public.uq_coupons_code_upper;
CREATE UNIQUE INDEX uq_coupons_code_upper
  ON public.coupons USING btree (upper(btrim(code)));

-- =============================================================================
-- 5. [DB-05] DUAL-BUCKET WALLET_INTEGRITY & EXPLICIT PURCHASE IS_BONUS SYMMETRY
-- =============================================================================

DROP INDEX IF EXISTS public.idx_wallet_tx_user_seq_integrity;
CREATE INDEX idx_wallet_tx_user_seq_integrity
  ON public.wallet_transactions (user_id, seq ASC)
  INCLUDE (amount, balance_before, balance_after, type, is_bonus);

CREATE OR REPLACE VIEW public.wallet_integrity
WITH (security_invoker = true)
AS
WITH ledger_agg AS (
  SELECT
    wt.user_id,
    COALESCE(sum(wt.amount), 0::numeric)::bigint AS ledger_balance,
    COALESCE(
      sum(wt.amount) FILTER (
        WHERE wt.is_bonus
          AND wt.type IN ('admin_credit', 'admin_debit')
      ),
      0::numeric
    )::bigint AS net_bonus_ledger,
    bool_or(
      wt.balance_after <> (wt.balance_before + wt.amount)
      OR wt.balance_before <> wt.prev_after
    ) AS has_tx_chain_break
  FROM (
    SELECT
      w.user_id,
      w.seq,
      w.amount,
      w.balance_before,
      w.balance_after,
      w.type,
      w.is_bonus,
      COALESCE(
        lag(w.balance_after) OVER (PARTITION BY w.user_id ORDER BY w.seq),
        0::bigint
      ) AS prev_after
    FROM public.wallet_transactions w
  ) wt
  GROUP BY wt.user_id
),
profile_reconciled AS (
  SELECT
    p.id AS user_id,
    p.email,
    p.balance AS profile_balance,
    p.bonus_balance AS profile_bonus_balance,
    COALESCE(la.ledger_balance, 0::bigint) AS ledger_balance,
    GREATEST(
      0::bigint,
      COALESCE(la.net_bonus_ledger, 0::bigint)
      - COALESCE(
          (
            SELECT sum(o.bonus_paid)::bigint
            FROM public.orders o
            WHERE o.user_id = p.id
              AND o.status <> 'refunded'
          ),
          0::bigint
        )
    ) AS expected_bonus_balance,
    COALESCE(la.has_tx_chain_break, false) AS has_tx_chain_break
  FROM public.profiles p
  LEFT JOIN ledger_agg la ON la.user_id = p.id
)
SELECT
  pr.user_id,
  pr.email,
  pr.profile_balance,
  pr.ledger_balance,
  pr.profile_balance - pr.ledger_balance AS discrepancy,
  (
    pr.has_tx_chain_break
    OR pr.profile_bonus_balance IS DISTINCT FROM pr.expected_bonus_balance
  ) AS has_chain_break
FROM profile_reconciled pr
WHERE (
  current_user IN ('postgres', 'service_role')
  OR EXISTS (
    SELECT 1
    FROM public.profiles me
    WHERE me.id = (SELECT auth.uid())
      AND NOT me.is_banned
      AND (
        me.role = 'admin'
        OR (
          me.role = 'staff'
          AND (
            (me.staff_permissions -> 'manage_deposits') = 'true'::jsonb
            OR (me.staff_permissions -> 'manage_users') = 'true'::jsonb
          )
        )
      )
  )
)
AND (
  pr.profile_balance < 0
  OR pr.profile_bonus_balance < 0
  OR pr.profile_bonus_balance > pr.profile_balance
  OR pr.profile_balance IS DISTINCT FROM pr.ledger_balance
  OR pr.profile_bonus_balance IS DISTINCT FROM pr.expected_bonus_balance
  OR pr.has_tx_chain_break = true
);

REVOKE ALL ON public.wallet_integrity FROM PUBLIC, anon;
GRANT SELECT ON public.wallet_integrity TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public._execute_purchase_for_user(
  p_buyer_id uuid,
  p_product_id uuid,
  p_quantity integer,
  p_idempotency_key text,
  p_customer_note text DEFAULT '',
  p_coupon_code text DEFAULT NULL,
  p_service_inputs jsonb DEFAULT '{}'::jsonb,
  p_expected_total_amount bigint DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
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
  v_bonus_used bigint := 0;
  v_cash_used bigint := 0;
  v_key_ids uuid[];
  v_now timestamptz := now();
  v_today_vn text;
  v_order_code text;
  v_order_id uuid;
  v_attempt integer := 0;
  v_balance_before bigint;
  v_balance_after bigint;
  v_bonus_after bigint;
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
  IF p_buyer_id IS NULL THEN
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
  WHERE id = p_buyer_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'UNAUTHORIZED' USING ERRCODE = 'P0001';
  END IF;

  IF v_profile.is_banned THEN
    RAISE EXCEPTION 'ACCOUNT_BANNED' USING ERRCODE = 'P0001';
  END IF;

  SELECT *
  INTO v_existing_order
  FROM public.orders
  WHERE idempotency_key = p_idempotency_key;

  IF FOUND THEN
    IF v_existing_order.user_id <> p_buyer_id THEN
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
      'cash_paid', v_existing_order.cash_paid,
      'bonus_paid', v_existing_order.bonus_paid,
      'balance_after', v_profile.balance,
      'is_preorder', v_existing_order.is_preorder,
      'sla_deadline_at', v_existing_order.sla_deadline_at,
      'idempotent', true
    );
  END IF;

  -- Lock 2: products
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

  -- Lock 3 (optional): coupons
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

    SELECT COUNT(DISTINCT COALESCE(o.batch_code, o.id::text))::integer
    INTO v_user_coupon_uses
    FROM public.orders o
    WHERE o.user_id = p_buyer_id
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
    IF v_discount_amount > 0 THEN
      v_coupon_id := v_coupon.id;
      v_applied_coupon_code := upper(btrim(v_coupon.code));
    END IF;
  END IF;

  v_total_amount := GREATEST(0::bigint, v_subtotal - v_discount_amount);

  IF p_expected_total_amount IS NOT NULL AND v_total_amount > p_expected_total_amount THEN
    RAISE EXCEPTION 'PRICE_CHANGED' USING ERRCODE = 'P0001';
  END IF;

  IF v_profile.balance < v_total_amount THEN
    RAISE EXCEPTION 'INSUFFICIENT_BALANCE' USING ERRCODE = 'P0001';
  END IF;

  -- Lock 4: product_keys (FIFO) or atomic fixed auto-delivery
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

  v_bonus_used := LEAST(v_profile.bonus_balance, v_total_amount);
  v_cash_used := v_total_amount - v_bonus_used;

  -- Lock 5: orders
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
        cash_paid,
        bonus_paid,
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
        p_buyer_id,
        p_product_id,
        p_quantity,
        v_unit_price,
        v_subtotal,
        v_discount_amount,
        v_coupon_id,
        v_applied_coupon_code,
        v_total_amount,
        v_cash_used,
        v_bonus_used,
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
        sold_to = p_buyer_id,
        sold_at = v_now,
        hwid_hash = NULL,
        hwid_bound_at = NULL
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
  v_bonus_after := v_profile.bonus_balance - v_bonus_used;

  UPDATE public.profiles
  SET balance = v_balance_after,
      bonus_balance = v_bonus_after
  WHERE id = p_buyer_id;

  INSERT INTO public.wallet_transactions (
    user_id,
    type,
    amount,
    balance_before,
    balance_after,
    reference_id,
    note,
    actor_id,
    is_bonus
  )
  VALUES (
    p_buyer_id,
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
    p_buyer_id,
    (v_bonus_used > 0 AND v_cash_used = 0)
  );

  INSERT INTO public.user_notifications (user_id, kind, title, body, href)
  VALUES (
    p_buyer_id,
    CASE WHEN v_product.product_mode = 'service' THEN 'service' ELSE 'order' END,
    CASE
      WHEN v_order_status = 'completed' THEN 'Đơn hàng ' || v_order_code || ' đã giao tự động'
      WHEN v_is_preorder THEN 'Đã ghi nhận Đặt trước ' || v_order_code
      ELSE 'Đã tiếp nhận đơn thủ công ' || v_order_code
    END,
    v_product.name || ' (x' || p_quantity || ')',
    '/orders/' || v_order_code
  );

  PERFORM public.prune_lean_free_tier_data(p_buyer_id);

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
    'cash_paid', v_cash_used,
    'bonus_paid', v_bonus_used,
    'balance_after', v_balance_after,
    'is_preorder', v_is_preorder,
    'sla_deadline_at', v_sla_deadline_at,
    'idempotent', false
  );
END;
$$;

REVOKE ALL ON FUNCTION public._execute_purchase_for_user(uuid, uuid, integer, text, text, text, jsonb, bigint)
  FROM PUBLIC, anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION public._execute_cart_for_user(
  p_buyer_id uuid,
  p_items jsonb,
  p_idempotency_key text,
  p_coupon_code text DEFAULT NULL,
  p_expected_total_amount bigint DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_profile public.profiles%ROWTYPE;
  v_first_existing public.orders%ROWTYPE;
  v_existing_orders_json jsonb;
  v_existing_coupon_code text := NULL;
  v_clean_coupon_code text := upper(btrim(COALESCE(p_coupon_code, '')));
  v_coupon public.coupons%ROWTYPE;
  v_coupon_id uuid := NULL;
  v_applied_coupon_code text := NULL;
  v_user_coupon_uses integer := 0;
  v_now timestamptz := now();
  v_today_vn text;
  v_batch_code text;
  v_item_count integer;
  v_distinct_product_count integer := 0;
  v_cart_subtotal bigint := 0;
  v_eligible_subtotal bigint := 0;
  v_raw_discount bigint := 0;
  v_cart_discount bigint := 0;
  v_cart_total bigint := 0;
  v_qualifying_count integer := 0;
  v_qualifying_seen integer := 0;
  v_discount_allocated bigint := 0;
  v_running_balance bigint;
  v_running_bonus bigint;
  v_balance_before bigint;
  v_bonus_used bigint;
  v_cash_used bigint;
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
  v_item_coupon_id uuid;
  v_item_coupon_code text;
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
  IF p_buyer_id IS NULL THEN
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
  WHERE id = p_buyer_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'UNAUTHORIZED' USING ERRCODE = 'P0001';
  END IF;

  IF v_profile.is_banned THEN
    RAISE EXCEPTION 'ACCOUNT_BANNED' USING ERRCODE = 'P0001';
  END IF;

  SELECT *
  INTO v_first_existing
  FROM public.orders
  WHERE idempotency_key = p_idempotency_key || ':1';

  IF FOUND THEN
    IF v_first_existing.user_id <> p_buyer_id THEN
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
      COALESCE(SUM(o.total_amount), 0)::bigint,
      MAX(o.coupon_code)
    INTO
      v_existing_orders_json,
      v_cart_subtotal,
      v_cart_discount,
      v_cart_total,
      v_existing_coupon_code
    FROM public.orders o
    WHERE o.user_id = p_buyer_id
      AND o.batch_code = v_first_existing.batch_code;

    RETURN jsonb_build_object(
      'batch_code', v_first_existing.batch_code,
      'coupon_code', v_existing_coupon_code,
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

  -- Lock 2: products in deterministic UUID order & block duplicate product_id scalping
  FOR v_rec IN
    SELECT
      elem.ordinality::integer AS orig_idx,
      NULLIF(btrim(COALESCE(elem.val ->> 'product_id', elem.val ->> 'productId', '')), '') AS raw_pid,
      COALESCE(elem.val ->> 'quantity', '') AS raw_qty,
      left(btrim(COALESCE(elem.val ->> 'customer_note', elem.val ->> 'customerNote', '')), 500) AS clean_note,
      COALESCE(elem.val -> 'service_inputs', elem.val -> 'serviceInputs', '{}'::jsonb) AS raw_service_inputs
    FROM jsonb_array_elements(p_items) WITH ORDINALITY AS elem(val, ordinality)
    ORDER BY NULLIF(btrim(COALESCE(elem.val ->> 'product_id', elem.val ->> 'productId', '')), '') ASC, elem.ordinality ASC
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

    IF EXISTS (SELECT 1 FROM _tmp_cart_items t WHERE t.product_id = v_rec.raw_pid::uuid) THEN
      RAISE EXCEPTION 'DUPLICATE_CART_PRODUCT' USING ERRCODE = 'P0001';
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

  SELECT COUNT(DISTINCT product_id)::integer
  INTO v_distinct_product_count
  FROM _tmp_cart_items;

  IF v_distinct_product_count <> v_item_count THEN
    RAISE EXCEPTION 'DUPLICATE_CART_PRODUCT' USING ERRCODE = 'P0001';
  END IF;

  -- Lock 3 (optional): coupons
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

    SELECT COUNT(DISTINCT COALESCE(o.batch_code, o.id::text))::integer
    INTO v_user_coupon_uses
    FROM public.orders o
    WHERE o.user_id = p_buyer_id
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
    IF v_cart_discount > 0 THEN
      v_coupon_id := v_coupon.id;
      v_applied_coupon_code := upper(btrim(v_coupon.code));
    END IF;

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

  IF p_expected_total_amount IS NOT NULL AND v_cart_total > p_expected_total_amount THEN
    RAISE EXCEPTION 'PRICE_CHANGED' USING ERRCODE = 'P0001';
  END IF;

  IF v_profile.balance < v_cart_total THEN
    RAISE EXCEPTION 'INSUFFICIENT_BALANCE' USING ERRCODE = 'P0001';
  END IF;

  -- Lock 4: product_keys (FIFO) + finite stock_limit atomic decrements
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

  -- Lock 5: create batch orders + split cash/bonus ledger entries
  v_today_vn := to_char(v_now AT TIME ZONE 'Asia/Ho_Chi_Minh', 'YYYYMMDD');
  v_batch_code := 'CART-' || v_today_vn || '-' ||
    upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 6));
  v_running_balance := v_profile.balance;
  v_running_bonus := v_profile.bonus_balance;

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
    v_bonus_used := LEAST(v_running_bonus, v_item_total);
    v_cash_used := v_item_total - v_bonus_used;
    v_running_bonus := v_running_bonus - v_bonus_used;

    -- Stamp coupon_id ONLY on items that actually received a discount (> 0)
    IF v_rec.discount_amount > 0 AND v_coupon_id IS NOT NULL THEN
      v_item_coupon_id := v_coupon_id;
      v_item_coupon_code := v_applied_coupon_code;
    ELSE
      v_item_coupon_id := NULL;
      v_item_coupon_code := NULL;
    END IF;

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
      'coupon_code', v_item_coupon_code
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
          cash_paid,
          bonus_paid,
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
          p_buyer_id,
          v_product.id,
          v_rec.quantity,
          v_rec.unit_price,
          v_rec.subtotal_amount,
          v_rec.discount_amount,
          v_item_coupon_id,
          v_item_coupon_code,
          v_item_total,
          v_cash_used,
          v_bonus_used,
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
            sold_to = p_buyer_id,
            sold_at = v_now,
            hwid_hash = NULL,
            hwid_bound_at = NULL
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
      actor_id,
      is_bonus
    )
    VALUES (
      p_buyer_id,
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
        COALESCE(' [Mã: ' || v_item_coupon_code || ']', ''),
      p_buyer_id,
      (v_bonus_used > 0 AND v_cash_used = 0)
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
  SET balance = v_running_balance,
      bonus_balance = v_running_bonus
  WHERE id = p_buyer_id;

  IF v_coupon_id IS NOT NULL THEN
    UPDATE public.coupons
    SET used_count = used_count + 1
    WHERE id = v_coupon_id;
  END IF;

  INSERT INTO public.user_notifications (user_id, kind, title, body, href)
  VALUES (
    p_buyer_id,
    'order',
    'Thanh toán giỏ hàng ' || v_batch_code || ' (' || v_item_count || ' sản phẩm)',
    'Tổng thanh toán: ' || v_cart_total::text || ' ₫',
    CASE WHEN v_item_count = 1 AND v_first_order_code IS NOT NULL THEN '/orders/' || v_first_order_code ELSE '/orders' END
  );

  PERFORM public.prune_lean_free_tier_data(p_buyer_id);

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

REVOKE ALL ON FUNCTION public._execute_cart_for_user(uuid, jsonb, text, text, bigint)
  FROM PUBLIC, anon, authenticated, service_role;

-- =============================================================================
-- 6. [SEC-02] EPHEMERAL CHECKOUT_INTENT LIFECYCLE SCRUBBING & HISTORICAL BACKFILL
-- =============================================================================

CREATE OR REPLACE FUNCTION public._try_fulfill_deposit_checkout_intent(
  p_deposit_id uuid
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_dep public.deposits%ROWTYPE;
  v_intent jsonb;
  v_kind text;
  v_idem text;
  v_res jsonb;
  v_expected bigint := NULL;
  v_err_msg text;
BEGIN
  SELECT *
  INTO v_dep
  FROM public.deposits
  WHERE id = p_deposit_id;

  IF NOT FOUND
     OR v_dep.status <> 'paid'
     OR v_dep.checkout_intent IS NULL
     OR jsonb_typeof(v_dep.checkout_intent) <> 'object'
     OR v_dep.fulfilled_order_id IS NOT NULL
     OR v_dep.fulfilled_batch_code IS NOT NULL THEN
    IF FOUND
       AND v_dep.status = 'paid'
       AND v_dep.checkout_intent IS NOT NULL THEN
      UPDATE public.deposits
      SET checkout_intent = NULL
      WHERE id = v_dep.id;
    END IF;

    RETURN jsonb_build_object('attempted', false);
  END IF;

  IF v_dep.created_at < now() - interval '2 hours' THEN
    UPDATE public.deposits
    SET checkout_intent = NULL
    WHERE id = v_dep.id;

    INSERT INTO public.user_notifications (user_id, kind, title, body, href)
    VALUES (
      v_dep.user_id,
      'deposit',
      'Đã cộng ví an toàn — đơn tự động kèm theo đã quá 2 giờ',
      'Số tiền nạp đã được cộng nguyên vẹn vào Ví của bạn (hệ thống bỏ qua tự chốt đơn cũ quá 2 giờ để tránh mua trùng).',
      '/deposit'
    );

    RETURN jsonb_build_object(
      'attempted', false,
      'fulfilled', false,
      'reason', 'INTENT_EXPIRED_CREDITED_TO_WALLET'
    );
  END IF;

  v_intent := v_dep.checkout_intent;
  v_kind := lower(btrim(COALESCE(v_intent ->> 'kind', 'single')));
  v_idem := 'dep-intent-' || v_dep.id::text;

  IF COALESCE(v_intent ->> 'expected_total_amount', v_intent ->> 'expectedTotalAmount', '') ~ '^[0-9]+$' THEN
    v_expected := COALESCE(v_intent ->> 'expected_total_amount', v_intent ->> 'expectedTotalAmount')::bigint;
  END IF;

  BEGIN
    IF v_kind = 'cart' AND jsonb_typeof(v_intent -> 'items') = 'array' THEN
      v_res := public._execute_cart_for_user(
        v_dep.user_id,
        v_intent -> 'items',
        v_idem,
        NULLIF(btrim(COALESCE(v_intent ->> 'coupon_code', v_intent ->> 'couponCode', '')), ''),
        v_expected
      );

      UPDATE public.deposits
      SET fulfilled_batch_code = v_res ->> 'batch_code',
          checkout_intent = NULL
      WHERE id = v_dep.id;

      RETURN jsonb_build_object(
        'attempted', true,
        'fulfilled', true,
        'kind', 'cart',
        'batch_code', v_res ->> 'batch_code',
        'result', v_res
      );
    ELSIF COALESCE(v_intent ->> 'product_id', v_intent ->> 'productId', '') ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN
      v_res := public._execute_purchase_for_user(
        v_dep.user_id,
        COALESCE(v_intent ->> 'product_id', v_intent ->> 'productId')::uuid,
        GREATEST(1, LEAST(10, COALESCE(NULLIF(regexp_replace(COALESCE(v_intent ->> 'quantity', '1'), '[^0-9]', '', 'g'), '')::integer, 1))),
        v_idem,
        COALESCE(v_intent ->> 'customer_note', v_intent ->> 'customerNote', ''),
        NULLIF(btrim(COALESCE(v_intent ->> 'coupon_code', v_intent ->> 'couponCode', '')), ''),
        CASE
          WHEN jsonb_typeof(COALESCE(v_intent -> 'service_inputs', v_intent -> 'serviceInputs')) = 'object'
            THEN COALESCE(v_intent -> 'service_inputs', v_intent -> 'serviceInputs')
          ELSE '{}'::jsonb
        END,
        v_expected
      );

      UPDATE public.deposits
      SET fulfilled_order_id = NULLIF(v_res ->> 'order_id', '')::uuid,
          checkout_intent = NULL
      WHERE id = v_dep.id;

      RETURN jsonb_build_object(
        'attempted', true,
        'fulfilled', true,
        'kind', 'single',
        'order_id', v_res ->> 'order_id',
        'order_code', v_res ->> 'order_code',
        'result', v_res
      );
    END IF;

    UPDATE public.deposits
    SET checkout_intent = NULL
    WHERE id = v_dep.id;

    RETURN jsonb_build_object('attempted', false);
  EXCEPTION
    WHEN OTHERS THEN
      v_err_msg := SQLERRM;

      UPDATE public.deposits
      SET checkout_intent = NULL
      WHERE id = v_dep.id;

      INSERT INTO public.user_notifications (user_id, kind, title, body, href)
      VALUES (
        v_dep.user_id,
        'deposit',
        'Đã cộng ví an toàn — đơn tự động kèm theo chưa thể chốt',
        'Số tiền nạp đã nằm nguyên trong Ví của bạn (sản phẩm đặt kèm vừa hết hàng, đổi giá hoặc thiếu số dư).',
        '/orders'
      );

      RETURN jsonb_build_object(
        'attempted', true,
        'fulfilled', false,
        'error_code', v_err_msg
      );
  END;
END;
$$;

REVOKE ALL ON FUNCTION public._try_fulfill_deposit_checkout_intent(uuid)
  FROM PUBLIC, anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION public.cancel_my_pending_deposit(p_deposit_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid uuid;
  v_is_banned boolean;
  v_dep public.deposits%ROWTYPE;
BEGIN
  v_uid := auth.uid();
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'UNAUTHORIZED' USING ERRCODE = '42501';
  END IF;

  SELECT is_banned
  INTO v_is_banned
  FROM public.profiles
  WHERE id = v_uid
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'UNAUTHORIZED' USING ERRCODE = '42501';
  END IF;

  IF v_is_banned THEN
    RAISE EXCEPTION 'ACCOUNT_BANNED' USING ERRCODE = 'P0001';
  END IF;

  SELECT *
  INTO v_dep
  FROM public.deposits
  WHERE id = p_deposit_id
    AND user_id = v_uid
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'DEPOSIT_NOT_FOUND' USING ERRCODE = 'P0001';
  END IF;

  IF v_dep.status <> 'pending' THEN
    RAISE EXCEPTION 'DEPOSIT_NOT_PAYABLE' USING ERRCODE = 'P0001';
  END IF;

  UPDATE public.deposits
  SET
    status = 'cancelled',
    checkout_intent = NULL,
    error_note = 'Người dùng chủ động hủy giao dịch chờ'
  WHERE id = v_dep.id;

  RETURN jsonb_build_object(
    'id', v_dep.id,
    'app_trans_id', v_dep.app_trans_id,
    'status', 'cancelled'
  );
END;
$$;

REVOKE ALL ON FUNCTION public.cancel_my_pending_deposit(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.cancel_my_pending_deposit(uuid) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.create_manual_deposit_request(
  p_amount bigint,
  p_user_note text DEFAULT '',
  p_checkout_intent jsonb DEFAULT NULL,
  p_replace_deposit_id uuid DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_user_id uuid := auth.uid();
  v_profile public.profiles%ROWTYPE;
  v_pending_count integer;
  v_settings_data jsonb;
  v_min_amount bigint := 10000;
  v_max_amount bigint := 10000000;
  v_min_text text;
  v_max_text text;
  v_clean_intent jsonb := NULL;
  v_now timestamptz := now();
  v_today_vn text;
  v_app_trans_id text;
  v_transfer_note text := '';
  v_rand_num bigint;
  v_attempt integer := 0;
  v_inserted public.deposits%ROWTYPE;
BEGIN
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
      v_min_amount := GREATEST(10000, ((v_min_text::bigint + 9999) / 10000) * 10000);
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

  IF p_checkout_intent IS NOT NULL THEN
    IF jsonb_typeof(p_checkout_intent) <> 'object' OR octet_length(p_checkout_intent::text) > 8192 THEN
      RAISE EXCEPTION 'INVALID_AMOUNT' USING ERRCODE = 'P0001';
    END IF;
    v_clean_intent := p_checkout_intent;
  END IF;

  -- Atomically cancel replaced unconfirmed pending QR deposit owned by caller and scrub checkout_intent
  IF p_replace_deposit_id IS NOT NULL THEN
    UPDATE public.deposits
    SET status = 'cancelled',
        checkout_intent = NULL,
        updated_at = v_now
    WHERE id = p_replace_deposit_id
      AND user_id = v_user_id
      AND status = 'pending'
      AND user_confirmed_at IS NULL;
  END IF;

  -- Auto-expire stale pending deposits across ALL providers (`manual_bank` & `zalopay`)
  UPDATE public.deposits
  SET status = 'expired',
      updated_at = v_now
  WHERE user_id = v_user_id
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

  LOOP
    v_attempt := v_attempt + 1;
    v_app_trans_id := 'MANUAL_' || v_today_vn || '_' ||
      upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 8));
    v_rand_num :=
      (abs(('x' || substr(replace(gen_random_uuid()::text, '-', ''), 1, 8))::bit(32)::integer::bigint) % 900000000)
      + 100000000;
    v_transfer_note := 'HLM' || v_rand_num::text;

    IF EXISTS (
      SELECT 1
      FROM public.deposits d
      WHERE d.transfer_note = v_transfer_note
    ) AND v_attempt < 10 THEN
      CONTINUE;
    END IF;

    BEGIN
      INSERT INTO public.deposits (
        user_id,
        provider,
        amount,
        requested_amount,
        status,
        app_trans_id,
        transfer_note,
        user_note,
        checkout_intent,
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
        v_clean_intent,
        v_now + interval '24 hours'
      )
      RETURNING *
      INTO v_inserted;

      EXIT;
    EXCEPTION
      WHEN unique_violation THEN
        IF v_attempt >= 10 THEN
          RAISE;
        END IF;
    END;
  END LOOP;

  INSERT INTO public.user_notifications (user_id, kind, title, body, href)
  VALUES (
    v_user_id,
    'deposit',
    'Đã tạo lệnh nạp ' || p_amount::text || ' ₫ (' || v_transfer_note || ')',
    'Nội dung chuyển khoản: ' || v_transfer_note || ' — Quét VietQR để được cộng ví nhanh chóng.',
    '/deposit'
  );

  PERFORM public.prune_lean_free_tier_data(v_user_id);

  RETURN to_jsonb(v_inserted);
END;
$$;

REVOKE ALL ON FUNCTION public.create_manual_deposit_request(bigint, text, jsonb, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.create_manual_deposit_request(bigint, text, jsonb, uuid) TO authenticated;

-- Scrub lingering checkout_intent from terminal ('paid', 'cancelled', 'failed')
-- or >2h TTL-expired deposit rows while preserving <2h 'expired' rows for late recovery.
UPDATE public.deposits
SET checkout_intent = NULL
WHERE checkout_intent IS NOT NULL
  AND (
    status IN ('paid', 'cancelled', 'failed')
    OR created_at < now() - interval '2 hours'
  );

-- Ensure sequential 0001..0025 ACLs match supabase/full-setup.sql 100%
GRANT USAGE ON SCHEMA public TO anon, authenticated, service_role;
GRANT ALL ON ALL TABLES IN SCHEMA public TO service_role;
GRANT ALL ON ALL SEQUENCES IN SCHEMA public TO service_role;

NOTIFY pgrst, 'reload schema';
