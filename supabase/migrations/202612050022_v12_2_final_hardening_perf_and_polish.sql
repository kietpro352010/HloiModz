-- =============================================================================
-- HLoi Mods — v12.2 Final Hardening, Dual-Bucket Ledger Isolation & 50k+ SQL Performance
-- Migration: 202612050022_v12_2_final_hardening_perf_and_polish.sql
--
-- Scope:
--   1. [V122-P0-03 & V122-P2-19] Explicit `wallet_transactions.is_bonus` column + backfill
--      (safely around append-only trigger) & strict dual-bucket debit isolation in
--      `admin_adjust_balance` (`INSUFFICIENT_BONUS_BALANCE` / `INSUFFICIENT_CASH_BALANCE`).
--   2. [V122-P0-04A & 4D] Null-HWID bypass prevention in `verify_license_key` once bound or
--      required, and `HWID_NOT_BOUND` guard (after 7-day cooldown check) in
--      `member_reset_order_key_hwid`.
--   3. [V122-P1-07] Direct PostgREST & RPC privilege hardening:
--      - `public.is_owner_admin(uuid)` helper.
--      - `trg_protect_product_cost_price` blocking non-owner `cost_price` writes.
--      - `product_keys` RLS & `trg_protect_sold_product_keys` blocking direct staff tampering
--        on non-`available` keys.
--      - Mask `cost_price = NULL` for non-owner callers in `admin_get_product_private_fields`.
--      - Enforce `INVALID_DEPOSIT_STATUS` and Owner-only `FORBIDDEN_EXPIRED_DEPOSIT_RESCUE`
--        in `admin_resolve_unmatched_transfer`.
--   4. [V122-P1-08, V122-P1-10C, V122-P1-11, V122-P2-21]
--      - 4-arg `create_manual_deposit_request(..., p_replace_deposit_id)` with atomic
--        unconfirmed QR replacement and all-provider stale pending expiry.
--      - `INVALID_DEPOSIT_PROVIDER` guard in `confirm_manual_deposit_transferred`.
--      - Provider-wide unique paid reference index `idx_deposits_paid_provider_ref_unique`.
--      - 2-hour TTL (`INTENT_EXPIRED_CREDITED_TO_WALLET`) in `_try_fulfill_deposit_checkout_intent`.
--      - Bump `last_message_at` & `updated_at` when reopening a ticket in `set_support_ticket_status`.
--   5. [50k+ Row SQL Performance Pack]
--      - `idx_wallet_tx_user_seq_integrity` covering index + zero-temp-spill `wallet_integrity`.
--      - `uq_wallet_tx_seq_desc` & `idx_deposits_paid_needs_scrub`.
--      - Remove `random() < 0.05` global table pruning from hot `FOR UPDATE` checkout path.
--      - Single-pass pre-aggregated `products_public` view (`get_all_available_key_counts()`)
--        and single-join `get_admin_dashboard_metrics()`, `get_public_top_users` clamp `<= 10`,
--        plus redundant prefix index cleanup.
-- =============================================================================

-- ---------------------------------------------------------------------------
-- 0. Owner Admin Check Helper (`public.is_owner_admin`)
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.is_owner_admin(
  p_uid uuid DEFAULT auth.uid()
)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT COALESCE(
    EXISTS (
      SELECT 1
      FROM public.profiles pr
      WHERE pr.id = p_uid
        AND pr.role = 'admin'
        AND NOT pr.is_banned
    ),
    false
  );
$$;

REVOKE ALL ON FUNCTION public.is_owner_admin(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.is_owner_admin(uuid)
  TO anon, authenticated, service_role;

-- ---------------------------------------------------------------------------
-- 1. [V122-P0-03 & V122-P2-19] `wallet_transactions.is_bonus` & Strict Dual-Bucket `admin_adjust_balance`
-- ---------------------------------------------------------------------------

ALTER TABLE public.wallet_transactions
  ADD COLUMN IF NOT EXISTS is_bonus boolean NOT NULL DEFAULT false;

ALTER TABLE public.wallet_transactions
  DISABLE TRIGGER trg_wallet_transactions_append_only;

UPDATE public.wallet_transactions
SET is_bonus = true
WHERE is_bonus = false
  AND type IN ('admin_credit', 'admin_debit')
  AND (
    note ILIKE '%thưởng%'
    OR note ILIKE '%thuong%'
    OR note ILIKE '%bonus%'
    OR note ILIKE '%khuyến mãi%'
    OR note ILIKE '%khuyen mai%'
    OR note ILIKE '%chỉ dùng mua hàng%'
  );

ALTER TABLE public.wallet_transactions
  ENABLE TRIGGER trg_wallet_transactions_append_only;

CREATE OR REPLACE FUNCTION public._apply_topup_bonus_if_configured(
  p_user_id uuid,
  p_deposit_id uuid,
  p_deposit_amount bigint
)
RETURNS bigint
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_tiers jsonb;
  v_bonus_pct integer := 0;
  v_bonus_amount bigint := 0;
  v_profile public.profiles%ROWTYPE;
  v_balance_before bigint;
  v_balance_after bigint;
BEGIN
  SELECT s.data -> 'topup_bonus_tiers'
  INTO v_tiers
  FROM public.site_settings s
  WHERE s.id = 1;

  IF v_tiers IS NULL OR jsonb_typeof(v_tiers) <> 'array' THEN
    RETURN 0;
  END IF;

  SELECT COALESCE(MAX((elem ->> 'bonus_percent')::integer), 0)
  INTO v_bonus_pct
  FROM jsonb_array_elements(v_tiers) AS elem
  WHERE jsonb_typeof(elem) = 'object'
    AND COALESCE(elem ->> 'min_amount', '') ~ '^[0-9]+$'
    AND COALESCE(elem ->> 'bonus_percent', '') ~ '^[0-9]+$'
    AND (elem ->> 'min_amount')::bigint <= p_deposit_amount
    AND (elem ->> 'bonus_percent')::integer BETWEEN 1 AND 100;

  IF v_bonus_pct <= 0 THEN
    RETURN 0;
  END IF;

  v_bonus_amount := (p_deposit_amount * v_bonus_pct::bigint) / 100;
  IF v_bonus_amount <= 0 THEN
    RETURN 0;
  END IF;

  SELECT *
  INTO v_profile
  FROM public.profiles
  WHERE id = p_user_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN 0;
  END IF;

  v_balance_before := v_profile.balance;
  v_balance_after := v_balance_before + v_bonus_amount;

  UPDATE public.profiles
  SET balance = v_balance_after,
      bonus_balance = LEAST(v_balance_after, bonus_balance + v_bonus_amount)
  WHERE id = p_user_id;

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
    p_user_id,
    'admin_credit',
    v_bonus_amount,
    v_balance_before,
    v_balance_after,
    p_deposit_id,
    'Thưởng nạp ví +' || v_bonus_pct::text || '% (chỉ dùng mua hàng)',
    NULL,
    true
  );

  RETURN v_bonus_amount;
END;
$$;

REVOKE ALL ON FUNCTION public._apply_topup_bonus_if_configured(uuid, uuid, bigint)
  FROM PUBLIC, anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION public.admin_adjust_balance(
  p_target_user_id uuid,
  p_amount bigint,
  p_reason text,
  p_is_bonus boolean DEFAULT true
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_actor_id uuid := auth.uid();
  v_profile public.profiles%ROWTYPE;
  v_effective_is_bonus boolean := COALESCE(p_is_bonus, true);
  v_abs_amount bigint;
  v_cash_before bigint;
  v_balance_before bigint;
  v_balance_after bigint;
  v_bonus_after bigint;
  v_clean_reason text;
  v_tx_type text;
BEGIN
  IF v_actor_id IS NULL OR NOT public.is_admin() THEN
    RAISE EXCEPTION 'FORBIDDEN' USING ERRCODE = '42501';
  END IF;

  IF p_amount IS NULL OR p_amount = 0 OR abs(p_amount) > 500000000 THEN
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

  IF p_amount > 0 THEN
    IF v_effective_is_bonus THEN
      v_bonus_after := LEAST(v_balance_after, v_profile.bonus_balance + p_amount);
    ELSE
      v_bonus_after := LEAST(v_balance_after, v_profile.bonus_balance);
    END IF;
    v_tx_type := 'admin_credit';
  ELSE
    v_abs_amount := abs(p_amount);
    v_cash_before := GREATEST(0::bigint, v_profile.balance - v_profile.bonus_balance);

    IF v_effective_is_bonus THEN
      IF v_profile.bonus_balance < v_abs_amount THEN
        RAISE EXCEPTION 'INSUFFICIENT_BONUS_BALANCE' USING ERRCODE = 'P0001';
      END IF;
      v_bonus_after := LEAST(v_balance_after, v_profile.bonus_balance - v_abs_amount);
    ELSE
      IF v_cash_before < v_abs_amount THEN
        RAISE EXCEPTION 'INSUFFICIENT_CASH_BALANCE' USING ERRCODE = 'P0001';
      END IF;
      v_bonus_after := LEAST(v_balance_after, v_profile.bonus_balance);
    END IF;
    v_tx_type := 'admin_debit';
  END IF;

  UPDATE public.profiles
  SET balance = v_balance_after,
      bonus_balance = v_bonus_after
  WHERE id = p_target_user_id;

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
    p_target_user_id,
    v_tx_type,
    p_amount,
    v_balance_before,
    v_balance_after,
    NULL,
    v_clean_reason,
    v_actor_id,
    v_effective_is_bonus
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
    jsonb_build_object('balance', v_balance_before, 'bonus_balance', v_profile.bonus_balance),
    jsonb_build_object(
      'balance', v_balance_after,
      'bonus_balance', v_bonus_after,
      'delta', p_amount,
      'is_bonus', v_effective_is_bonus
    ),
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
    'bonus_balance_after', v_bonus_after,
    'amount', p_amount,
    'is_bonus', v_effective_is_bonus
  );
END;
$$;

REVOKE ALL ON FUNCTION public.admin_adjust_balance(uuid, bigint, text, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_adjust_balance(uuid, bigint, text, boolean) TO authenticated;

-- ---------------------------------------------------------------------------
-- 2. [V122-P0-04A & 4D] Hardened `verify_license_key` & `member_reset_order_key_hwid`
-- ---------------------------------------------------------------------------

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
     OR COALESCE(NULLIF(current_setting('request.jwt.claim.role', true), ''), '') IN ('authenticated', 'anon') THEN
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
GRANT EXECUTE ON FUNCTION public.member_reset_order_key_hwid(uuid, uuid) TO authenticated;

-- ---------------------------------------------------------------------------
-- 3. [V122-P1-07] PostgREST & RPC Privilege Hardening (`cost_price`, `product_keys`,
--    `admin_get_product_private_fields`, `admin_resolve_unmatched_transfer`)
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.protect_product_cost_price()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  IF current_user IN ('authenticated', 'anon')
     AND COALESCE(NULLIF(current_setting('request.jwt.claim.role', true), ''), '') <> 'service_role'
     AND NOT public.is_owner_admin(auth.uid()) THEN
    IF TG_OP = 'INSERT' THEN
      IF COALESCE(NEW.cost_price, 0) <> 0 THEN
        RAISE EXCEPTION 'FORBIDDEN_COST_PRICE' USING ERRCODE = '42501';
      END IF;
    ELSIF TG_OP = 'UPDATE' THEN
      IF COALESCE(NEW.cost_price, 0) IS DISTINCT FROM COALESCE(OLD.cost_price, 0) THEN
        RAISE EXCEPTION 'FORBIDDEN_COST_PRICE' USING ERRCODE = '42501';
      END IF;
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.protect_product_cost_price() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.protect_product_cost_price() TO authenticated, service_role;

DROP TRIGGER IF EXISTS trg_protect_product_cost_price ON public.products;
CREATE TRIGGER trg_protect_product_cost_price
  BEFORE INSERT OR UPDATE ON public.products
  FOR EACH ROW
  EXECUTE FUNCTION public.protect_product_cost_price();

DROP POLICY IF EXISTS "product_keys_insert_staff" ON public.product_keys;
CREATE POLICY "product_keys_insert_staff"
  ON public.product_keys FOR INSERT
  TO authenticated
  WITH CHECK (
    public.is_owner_admin(auth.uid())
    OR (public.has_permission('manage_keys') AND status = 'available')
  );

DROP POLICY IF EXISTS "product_keys_update_staff" ON public.product_keys;
CREATE POLICY "product_keys_update_staff"
  ON public.product_keys FOR UPDATE
  TO authenticated
  USING (public.is_owner_admin(auth.uid()))
  WITH CHECK (public.is_owner_admin(auth.uid()));

DROP POLICY IF EXISTS "product_keys_delete_staff" ON public.product_keys;
CREATE POLICY "product_keys_delete_staff"
  ON public.product_keys FOR DELETE
  TO authenticated
  USING (
    public.is_owner_admin(auth.uid())
    OR (public.has_permission('manage_keys') AND status = 'available')
  );

CREATE OR REPLACE FUNCTION public.protect_sold_product_keys()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  IF current_user IN ('authenticated', 'anon')
     AND COALESCE(NULLIF(current_setting('request.jwt.claim.role', true), ''), '') <> 'service_role'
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

DROP TRIGGER IF EXISTS trg_protect_sold_product_keys ON public.product_keys;
CREATE TRIGGER trg_protect_sold_product_keys
  BEFORE UPDATE OR DELETE ON public.product_keys
  FOR EACH ROW
  EXECUTE FUNCTION public.protect_sold_product_keys();

CREATE OR REPLACE FUNCTION public.admin_get_product_private_fields(p_product_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_jwt_role text := COALESCE(NULLIF(current_setting('request.jwt.claim.role', true), ''), '');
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

CREATE OR REPLACE FUNCTION public.admin_resolve_unmatched_transfer(
  p_transfer_id uuid,
  p_action text,
  p_target_user_id uuid DEFAULT NULL,
  p_deposit_id uuid DEFAULT NULL,
  p_note text DEFAULT '',
  p_ignore_matched_deposit boolean DEFAULT false
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_actor_id uuid := auth.uid();
  v_is_owner boolean := false;
  v_clean_action text := lower(btrim(COALESCE(p_action, '')));
  v_clean_note text := left(btrim(COALESCE(p_note, '')), 500);
  v_transfer public.unmatched_bank_transfers%ROWTYPE;
  v_effective_deposit_id uuid;
  v_resolved_user_id uuid;
  v_profile public.profiles%ROWTYPE;
  v_deposit public.deposits%ROWTYPE;
  v_has_deposit boolean := false;
  v_prev_dep_status text := NULL;
  v_target_provider text;
  v_deposit_id uuid;
  v_balance_before bigint;
  v_balance_after bigint;
  v_bonus_credited bigint := 0;
  v_intent_outcome jsonb := jsonb_build_object('attempted', false);
  v_now timestamptz := now();
  v_today_vn text;
BEGIN
  IF v_actor_id IS NULL OR NOT public.has_permission('manage_deposits') THEN
    RAISE EXCEPTION 'FORBIDDEN' USING ERRCODE = '42501';
  END IF;

  v_is_owner := public.is_owner_admin(v_actor_id);

  IF v_clean_action IN ('credit_user', 'resolve') THEN
    v_clean_action := 'credit';
  END IF;

  IF v_clean_action NOT IN ('credit', 'ignore') THEN
    RAISE EXCEPTION 'INVALID_AMOUNT' USING ERRCODE = 'P0001';
  END IF;

  SELECT *
  INTO v_transfer
  FROM public.unmatched_bank_transfers
  WHERE id = p_transfer_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'DEPOSIT_NOT_FOUND' USING ERRCODE = 'P0001';
  END IF;

  IF v_transfer.status <> 'unmatched' THEN
    RAISE EXCEPTION 'DEPOSIT_NOT_PAYABLE' USING ERRCODE = 'P0001';
  END IF;

  IF v_clean_action = 'ignore' THEN
    IF char_length(v_clean_note) < 5 THEN
      RAISE EXCEPTION 'EMPTY_REASON' USING ERRCODE = 'P0001';
    END IF;

    UPDATE public.unmatched_bank_transfers
    SET status = 'ignored',
        admin_note = v_clean_note,
        resolved_by = v_actor_id,
        resolved_at = v_now
    WHERE id = p_transfer_id
      AND status = 'unmatched';

    IF NOT FOUND THEN
      RAISE EXCEPTION 'DEPOSIT_NOT_PAYABLE' USING ERRCODE = 'P0001';
    END IF;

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
      'admin_ignore_unmatched_transfer',
      'unmatched_bank_transfer',
      p_transfer_id::text,
      jsonb_build_object('bank_ref', v_transfer.bank_ref, 'amount', v_transfer.amount),
      v_clean_note
    );

    RETURN jsonb_build_object(
      'transfer_id', p_transfer_id,
      'status', 'ignored'
    );
  END IF;

  v_effective_deposit_id := CASE
    WHEN p_deposit_id IS NOT NULL THEN p_deposit_id
    WHEN COALESCE(p_ignore_matched_deposit, false) THEN NULL
    ELSE v_transfer.matched_deposit_id
  END;

  IF p_target_user_id IS NOT NULL THEN
    v_resolved_user_id := p_target_user_id;
  ELSIF p_deposit_id IS NOT NULL THEN
    SELECT d.user_id
    INTO v_resolved_user_id
    FROM public.deposits d
    WHERE d.id = p_deposit_id;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'DEPOSIT_USER_MISMATCH' USING ERRCODE = 'P0001';
    END IF;
  ELSE
    v_resolved_user_id := v_transfer.matched_user_id;
    IF v_resolved_user_id IS NULL AND v_effective_deposit_id IS NOT NULL THEN
      SELECT d.user_id
      INTO v_resolved_user_id
      FROM public.deposits d
      WHERE d.id = v_effective_deposit_id;
    END IF;
  END IF;

  IF v_resolved_user_id IS NULL THEN
    RAISE EXCEPTION 'USER_NOT_FOUND' USING ERRCODE = 'P0001';
  END IF;

  IF NOT v_is_owner AND v_resolved_user_id = v_actor_id THEN
    RAISE EXCEPTION 'CANNOT_APPROVE_OWN_DEPOSIT' USING ERRCODE = '42501';
  END IF;

  -- Canonical lock order: profiles -> deposits -> unmatched_bank_transfers
  SELECT *
  INTO v_profile
  FROM public.profiles
  WHERE id = v_resolved_user_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'USER_NOT_FOUND' USING ERRCODE = 'P0001';
  END IF;

  IF v_effective_deposit_id IS NOT NULL THEN
    SELECT *
    INTO v_deposit
    FROM public.deposits
    WHERE id = v_effective_deposit_id
      AND user_id = v_resolved_user_id
    FOR UPDATE;
    v_has_deposit := FOUND;

    IF NOT v_has_deposit AND p_deposit_id IS NOT NULL THEN
      RAISE EXCEPTION 'DEPOSIT_USER_MISMATCH' USING ERRCODE = 'P0001';
    END IF;

    IF v_has_deposit THEN
      IF v_deposit.status NOT IN ('pending', 'expired') THEN
        IF p_deposit_id IS NULL
           OR (
             v_deposit.status = 'paid'
             AND p_deposit_id = v_transfer.matched_deposit_id
           ) THEN
          -- Detach from non-payable matched hint (`paid_deposit_reused_transfer_note`,
          -- `deposit_cancelled_or_stale`, `zalopay_deposit_not_payable`) so a clean `RECON_...`
          -- deposit row is minted without overwriting historical deposit rows.
          v_has_deposit := false;
        ELSE
          RAISE EXCEPTION 'INVALID_DEPOSIT_STATUS' USING ERRCODE = 'P0001';
        END IF;
      END IF;
    END IF;

    IF v_has_deposit THEN
      IF v_deposit.status = 'expired' AND NOT v_is_owner THEN
        RAISE EXCEPTION 'FORBIDDEN_EXPIRED_DEPOSIT_RESCUE' USING ERRCODE = '42501';
      END IF;

      v_prev_dep_status := v_deposit.status;
    END IF;
  END IF;

  SELECT *
  INTO v_transfer
  FROM public.unmatched_bank_transfers
  WHERE id = p_transfer_id
  FOR UPDATE;

  IF v_transfer.status <> 'unmatched' THEN
    RAISE EXCEPTION 'DEPOSIT_NOT_PAYABLE' USING ERRCODE = 'P0001';
  END IF;

  v_target_provider := CASE
    WHEN v_has_deposit THEN v_deposit.provider
    WHEN v_transfer.provider = 'zalopay' THEN 'zalopay'
    ELSE 'manual_bank'
  END;

  IF EXISTS (
    SELECT 1
    FROM public.deposits existing
    WHERE existing.provider = v_target_provider
      AND existing.status = 'paid'
      AND existing.zp_trans_id = left(v_transfer.bank_ref, 120)
  ) THEN
    RAISE EXCEPTION 'DUPLICATE_BANK_REF' USING ERRCODE = 'P0001';
  END IF;

  BEGIN
    IF v_has_deposit THEN
      v_deposit_id := v_deposit.id;
      UPDATE public.deposits
      SET status = 'paid',
          requested_amount = COALESCE(requested_amount, amount),
          amount = v_transfer.amount,
          zp_trans_id = left(v_transfer.bank_ref, 120),
          paid_at = v_now,
          reviewed_by = v_actor_id,
          reviewed_at = v_now,
          error_note = COALESCE(NULLIF(v_clean_note, ''), 'Đối soát thủ công từ hộp thư giao dịch treo')
      WHERE id = v_deposit_id;
    ELSE
      v_today_vn := to_char(v_now AT TIME ZONE 'Asia/Ho_Chi_Minh', 'YYMMDD');
      INSERT INTO public.deposits (
        user_id,
        provider,
        amount,
        requested_amount,
        status,
        app_trans_id,
        zp_trans_id,
        paid_at,
        reviewed_by,
        reviewed_at,
        expires_at,
        error_note
      )
      VALUES (
        v_profile.id,
        v_target_provider,
        v_transfer.amount,
        v_transfer.amount,
        'paid',
        'RECON_' || v_today_vn || '_' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 8)),
        left(v_transfer.bank_ref, 120),
        v_now,
        v_actor_id,
        v_now,
        v_now + interval '24 hours',
        COALESCE(NULLIF(v_clean_note, ''), 'Đối soát 1-chạm từ hộp thư giao dịch treo')
      )
      RETURNING id INTO v_deposit_id;
    END IF;
  EXCEPTION
    WHEN unique_violation THEN
      RAISE EXCEPTION 'DUPLICATE_BANK_REF' USING ERRCODE = 'P0001';
  END;

  v_balance_before := v_profile.balance;
  v_balance_after := v_balance_before + v_transfer.amount;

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
    v_transfer.amount,
    v_balance_before,
    v_balance_after,
    v_deposit_id,
    'Đối soát giao dịch chuyển khoản (' || v_transfer.bank_ref || ')' ||
      CASE WHEN v_clean_note <> '' THEN ' - ' || v_clean_note ELSE '' END,
    v_actor_id,
    false
  );

  UPDATE public.unmatched_bank_transfers
  SET status = 'resolved',
      matched_user_id = v_profile.id,
      matched_deposit_id = v_deposit_id,
      admin_note = COALESCE(NULLIF(v_clean_note, ''), 'Đã khớp lệnh và cộng ví'),
      resolved_by = v_actor_id,
      resolved_at = v_now
  WHERE id = v_transfer.id;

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
    'admin_resolve_unmatched_transfer',
    'unmatched_bank_transfer',
    v_transfer.id::text,
    jsonb_build_object(
      'user_id', v_profile.id,
      'deposit_id', v_deposit_id,
      'amount', v_transfer.amount,
      'bank_ref', v_transfer.bank_ref,
      'balance_after', v_balance_after
    ),
    COALESCE(NULLIF(v_clean_note, ''), 'Khớp lệnh 1-chạm giao dịch ngân hàng treo')
  );

  INSERT INTO public.user_notifications (user_id, kind, title, body, href)
  VALUES (
    v_profile.id,
    'deposit',
    'Đã đối soát & cộng +' || v_transfer.amount::text || ' ₫ vào Ví',
    'Giao dịch ngân hàng (' || left(v_transfer.bank_ref, 40) || ') đã được Admin đối soát thành công.',
    '/deposit'
  );

  v_bonus_credited := public._apply_topup_bonus_if_configured(
    v_profile.id,
    v_deposit_id,
    v_transfer.amount
  );

  IF v_has_deposit AND v_prev_dep_status IN ('pending', 'expired') THEN
    v_intent_outcome := public._try_fulfill_deposit_checkout_intent(v_deposit_id);
  ELSE
    v_intent_outcome := jsonb_build_object('attempted', false);
  END IF;

  SELECT balance INTO v_balance_after FROM public.profiles WHERE id = v_profile.id;
  PERFORM public.prune_lean_free_tier_data(v_profile.id);

  RETURN jsonb_build_object(
    'transfer_id', v_transfer.id,
    'deposit_id', v_deposit_id,
    'user_id', v_profile.id,
    'status', 'resolved',
    'amount', v_transfer.amount,
    'bonus_credited', v_bonus_credited,
    'balance_after', v_balance_after,
    'checkout_intent_outcome', v_intent_outcome
  );
END;
$$;

REVOKE ALL ON FUNCTION public.admin_resolve_unmatched_transfer(uuid, text, uuid, uuid, text, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_resolve_unmatched_transfer(uuid, text, uuid, uuid, text, boolean) TO authenticated;

-- ---------------------------------------------------------------------------
-- 4. [V122-P1-08, V122-P1-10C, V122-P1-11, V122-P2-21]
--    Deposits QR Replacement, Provider Guard, Unique Ref Index, 2h Intent TTL & Ticket Reopen
-- ---------------------------------------------------------------------------

CREATE UNIQUE INDEX IF NOT EXISTS idx_deposits_paid_provider_ref_unique
  ON public.deposits (provider, zp_trans_id)
  WHERE status = 'paid' AND zp_trans_id IS NOT NULL;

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
  v_bonus_credited bigint := 0;
  v_intent_outcome jsonb := NULL;
  v_clean_zp_ref text := NULLIF(left(btrim(COALESCE(p_zp_trans_id, '')), 120), '');
  v_now timestamptz := now();
BEGIN
  IF current_user IN ('authenticated', 'anon')
     OR COALESCE(NULLIF(current_setting('request.jwt.claim.role', true), ''), '') IN ('authenticated', 'anon') THEN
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
    RETURN jsonb_build_object('attempted', false);
  END IF;

  IF v_dep.created_at < now() - interval '2 hours' THEN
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
      SET fulfilled_batch_code = v_res ->> 'batch_code'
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
      SET fulfilled_order_id = NULLIF(v_res ->> 'order_id', '')::uuid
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

    RETURN jsonb_build_object('attempted', false);
  EXCEPTION
    WHEN OTHERS THEN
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
        'error_code', SQLERRM
      );
  END;
END;
$$;

REVOKE ALL ON FUNCTION public._try_fulfill_deposit_checkout_intent(uuid)
  FROM PUBLIC, anon, authenticated, service_role;

DROP FUNCTION IF EXISTS public.create_manual_deposit_request(bigint, text, jsonb);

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

  -- Atomically cancel replaced unconfirmed pending QR deposit owned by caller
  IF p_replace_deposit_id IS NOT NULL THEN
    UPDATE public.deposits
    SET status = 'cancelled',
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

CREATE OR REPLACE FUNCTION public.confirm_manual_deposit_transferred(
  p_deposit_id uuid
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_user_id uuid := auth.uid();
  v_dep public.deposits%ROWTYPE;
  v_now timestamptz := now();
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'UNAUTHORIZED' USING ERRCODE = '42501';
  END IF;

  SELECT *
  INTO v_dep
  FROM public.deposits
  WHERE id = p_deposit_id
    AND user_id = v_user_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'DEPOSIT_NOT_FOUND' USING ERRCODE = 'P0001';
  END IF;

  IF v_dep.provider <> 'manual_bank' THEN
    RAISE EXCEPTION 'INVALID_DEPOSIT_PROVIDER' USING ERRCODE = 'P0001';
  END IF;

  IF v_dep.status = 'paid' THEN
    RETURN jsonb_build_object(
      'deposit_id', v_dep.id,
      'status', 'paid',
      'already_paid', true,
      'user_confirmed_at', COALESCE(v_dep.user_confirmed_at, v_dep.paid_at)
    );
  END IF;

  IF v_dep.status <> 'pending' THEN
    RAISE EXCEPTION 'DEPOSIT_NOT_PAYABLE' USING ERRCODE = 'P0001';
  END IF;

  UPDATE public.deposits
  SET user_confirmed_at = COALESCE(user_confirmed_at, v_now)
  WHERE id = v_dep.id
  RETURNING * INTO v_dep;

  RETURN jsonb_build_object(
    'deposit_id', v_dep.id,
    'transfer_note', v_dep.transfer_note,
    'amount', v_dep.amount,
    'status', v_dep.status,
    'already_paid', false,
    'user_confirmed_at', v_dep.user_confirmed_at
  );
END;
$$;

REVOKE ALL ON FUNCTION public.confirm_manual_deposit_transferred(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.confirm_manual_deposit_transferred(uuid) TO authenticated;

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
      last_message_at = CASE WHEN v_clean_status = 'open' THEN v_now ELSE last_message_at END,
      updated_at = v_now,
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

-- ---------------------------------------------------------------------------
-- 5. [50k+ Row SQL Performance Pack]
--    Covering Integrity Index, Sequence Guard, Lean Prune Decoupling & Single-Pass Views
-- ---------------------------------------------------------------------------

CREATE INDEX IF NOT EXISTS idx_wallet_tx_user_seq_integrity
  ON public.wallet_transactions (user_id, seq ASC)
  INCLUDE (amount, balance_before, balance_after);

CREATE UNIQUE INDEX IF NOT EXISTS uq_wallet_tx_seq_desc
  ON public.wallet_transactions (seq DESC);

CREATE INDEX IF NOT EXISTS idx_deposits_paid_needs_scrub
  ON public.deposits (created_at ASC)
  WHERE status = 'paid'
    AND (raw_callback IS NOT NULL OR qr_code IS NOT NULL OR order_url IS NOT NULL);

CREATE OR REPLACE VIEW public.wallet_integrity
WITH (security_invoker = true)
AS
WITH ledger_agg AS (
  SELECT
    wt.user_id,
    COALESCE(SUM(wt.amount), 0)::bigint AS ledger_balance,
    BOOL_OR(
      wt.balance_after <> wt.balance_before + wt.amount
      OR wt.balance_before <> wt.prev_after
    ) AS has_chain_break
  FROM (
    SELECT
      w.user_id,
      w.seq,
      w.amount,
      w.balance_before,
      w.balance_after,
      COALESCE(
        LAG(w.balance_after) OVER (PARTITION BY w.user_id ORDER BY w.seq ASC),
        0::bigint
      ) AS prev_after
    FROM public.wallet_transactions w
  ) wt
  GROUP BY wt.user_id
)
SELECT
  p.id AS user_id,
  p.email,
  p.balance AS profile_balance,
  COALESCE(la.ledger_balance, 0)::bigint AS ledger_balance,
  (p.balance - COALESCE(la.ledger_balance, 0))::bigint AS discrepancy,
  COALESCE(la.has_chain_break, false) AS has_chain_break
FROM public.profiles p
LEFT JOIN ledger_agg la ON la.user_id = p.id
WHERE (
  current_user IN ('postgres', 'service_role')
  OR EXISTS (
    SELECT 1
    FROM public.profiles me
    WHERE me.id = auth.uid()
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
  p.balance < 0
  OR p.bonus_balance < 0
  OR p.bonus_balance > p.balance
  OR p.balance IS DISTINCT FROM COALESCE(la.ledger_balance, 0)
  OR COALESCE(la.has_chain_break, false) = true
);

REVOKE ALL ON public.wallet_integrity FROM PUBLIC, anon;
GRANT SELECT ON public.wallet_integrity TO authenticated, service_role;

-- Decouple global table pruning (`random() < 0.05`) from hot `FOR UPDATE` checkout transactions;
-- global pruning runs deterministically via cron (`p_include_global := true`)
CREATE OR REPLACE FUNCTION public.prune_lean_free_tier_data(
  p_user_id uuid DEFAULT NULL,
  p_include_global boolean DEFAULT false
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
        FOR UPDATE SKIP LOCKED
      );
  END IF;

  IF COALESCE(p_include_global, false) THEN
    -- 1. Auto-expire stale pending deposits across all providers
    UPDATE public.deposits
    SET status = 'expired',
        updated_at = v_now
    WHERE id IN (
      SELECT d.id
      FROM public.deposits d
      WHERE d.status = 'pending'
        AND d.expires_at IS NOT NULL
        AND d.expires_at < v_now
      LIMIT 200
      FOR UPDATE SKIP LOCKED
    );

    -- 2. Prune expired rate_limits in batches of 2000
    DELETE FROM public.rate_limits
    WHERE key IN (
      SELECT rl.key
      FROM public.rate_limits rl
      WHERE rl.window_start < v_now - interval '2 hours'
      LIMIT 2000
      FOR UPDATE SKIP LOCKED
    );

    -- 3. Delete terminal non-paid deposits ('expired', 'cancelled', 'failed') > 60 days
    DELETE FROM public.deposits
    WHERE id IN (
      SELECT d.id
      FROM public.deposits d
      WHERE d.status IN ('expired', 'cancelled', 'failed')
        AND d.created_at < v_now - interval '60 days'
      LIMIT 200
      FOR UPDATE SKIP LOCKED
    );

    -- 4. Scrub heavy TOAST blobs on paid deposits > 30 days (uses `idx_deposits_paid_needs_scrub`)
    UPDATE public.deposits
    SET raw_callback = NULL,
        qr_code = NULL,
        order_url = NULL
    WHERE id IN (
      SELECT d.id
      FROM public.deposits d
      WHERE d.status = 'paid'
        AND d.created_at < v_now - interval '30 days'
        AND (d.raw_callback IS NOT NULL OR d.qr_code IS NOT NULL OR d.order_url IS NOT NULL)
      ORDER BY d.created_at ASC
      LIMIT 200
      FOR UPDATE SKIP LOCKED
    );

    -- 5. Prune resolved/ignored unmatched bank transfers > 60 days
    DELETE FROM public.unmatched_bank_transfers
    WHERE id IN (
      SELECT ubt.id
      FROM public.unmatched_bank_transfers ubt
      WHERE ubt.status IN ('resolved', 'ignored')
        AND ubt.created_at < v_now - interval '60 days'
      LIMIT 200
      FOR UPDATE SKIP LOCKED
    );
  END IF;
END;
$$;

REVOKE ALL ON FUNCTION public.prune_lean_free_tier_data(uuid, boolean) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.prune_lean_free_tier_data(uuid, boolean) TO service_role;

-- Single-pass SECURITY DEFINER key-stock aggregate for `products_public` (replaces N*LATERAL calls)
CREATE OR REPLACE FUNCTION public.get_all_available_key_counts()
RETURNS TABLE (
  product_id uuid,
  available_keys integer
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT
    pk.product_id,
    COUNT(*)::integer AS available_keys
  FROM public.product_keys pk
  WHERE pk.status = 'available'
  GROUP BY pk.product_id;
$$;

REVOKE ALL ON FUNCTION public.get_all_available_key_counts() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_all_available_key_counts()
  TO anon, authenticated, service_role;

CREATE OR REPLACE VIEW public.products_public
WITH (security_invoker = true)
AS
WITH key_stock AS (
  SELECT
    kc.product_id,
    kc.available_keys
  FROM public.get_all_available_key_counts() kc
),
review_agg AS (
  SELECT
    r.product_id,
    COALESCE(AVG(r.rating), 0)::double precision AS avg_rating,
    COUNT(*)::integer AS review_count
  FROM public.reviews r
  WHERE r.is_visible = true
  GROUP BY r.product_id
)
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
      ELSE COALESCE(stock.available_keys, 0)::integer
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
          ELSE (COALESCE(stock.available_keys, 0) >= 1 OR p.allow_preorder = true)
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
  p.stock_limit,
  public.resolve_effective_unit_price(
    p.price,
    p.flash_sale_price,
    p.flash_sale_ends_at,
    p.volume_tiers,
    1,
    now()
  ) AS effective_price
FROM public.products p
LEFT JOIN key_stock stock ON stock.product_id = p.id
LEFT JOIN review_agg rev ON rev.product_id = p.id;

GRANT SELECT ON public.products_public TO anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION public.get_admin_dashboard_metrics()
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_is_service boolean := COALESCE(auth.jwt() ->> 'role', '') = 'service_role';
  v_is_owner boolean := false;
  v_now timestamptz := now();
  v_today_vn date := (v_now AT TIME ZONE 'Asia/Ho_Chi_Minh')::date;
  v_window_start_utc timestamptz := ((date_trunc('day', v_now AT TIME ZONE 'Asia/Ho_Chi_Minh') - interval '13 days') AT TIME ZONE 'Asia/Ho_Chi_Minh');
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
  v_unmatched_transfers_count bigint := 0;
  v_active_products_count bigint := 0;
  v_out_of_stock_products_count bigint := 0;
  v_low_stock_products_count bigint := 0;
  v_registered_users_count bigint := 0;
  v_banned_users_count bigint := 0;
  v_daily_series jsonb := '[]'::jsonb;
BEGIN
  IF NOT v_is_service
     AND (
       auth.uid() IS NOT NULL
       OR COALESCE(auth.jwt() ->> 'role', '') IN ('anon', 'authenticated')
     )
     AND NOT public.is_staff_or_admin() THEN
    RAISE EXCEPTION 'FORBIDDEN' USING ERRCODE = '42501';
  END IF;

  v_is_owner := v_is_service OR public.is_admin() OR (auth.uid() IS NULL AND COALESCE(auth.jwt() ->> 'role', '') = '');

  SELECT
    COALESCE(SUM(CASE WHEN o.status IN ('completed', 'pending_approval', 'in_progress') THEN o.total_amount ELSE 0 END), 0)::bigint,
    COALESCE(SUM(CASE WHEN v_is_owner AND o.status IN ('completed', 'pending_approval', 'in_progress') THEN COALESCE(oc.total_cost, 0) ELSE 0 END), 0)::bigint,
    COUNT(*) FILTER (WHERE o.status = 'completed')::bigint,
    COUNT(*) FILTER (WHERE o.status = 'pending_approval')::bigint,
    COUNT(*) FILTER (WHERE o.status = 'in_progress')::bigint,
    COUNT(*) FILTER (WHERE o.status = 'refunded')::bigint
  INTO
    v_total_revenue,
    v_total_cost,
    v_completed_orders_count,
    v_pending_approval_orders_count,
    v_in_progress_orders_count,
    v_refunded_orders_count
  FROM public.orders o
  LEFT JOIN public.order_costs oc ON oc.order_id = o.id;

  IF v_is_owner THEN
    v_net_profit := v_total_revenue - v_total_cost;
  ELSE
    v_total_revenue := 0;
    v_total_cost := 0;
    v_net_profit := 0;
  END IF;

  SELECT
    CASE WHEN v_is_owner THEN COALESCE(SUM(CASE WHEN status = 'paid' THEN amount ELSE 0 END), 0)::bigint ELSE 0::bigint END,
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

  SELECT COUNT(*)::bigint
  INTO v_unmatched_transfers_count
  FROM public.unmatched_bank_transfers
  WHERE status = 'unmatched';

  WITH key_counts AS (
    SELECT
      pk.product_id,
      COUNT(*)::integer AS avail
    FROM public.product_keys pk
    WHERE pk.status = 'available'
    GROUP BY pk.product_id
  )
  SELECT
    COUNT(*) FILTER (WHERE p.is_visible AND p.is_on_sale)::bigint,
    COUNT(*) FILTER (
      WHERE p.is_visible
        AND p.is_on_sale
        AND (
          (
            p.product_mode = 'paid_auto'
            AND COALESCE(p.product_specs ->> 'auto_delivery_kind', '') <> 'fixed'
            AND NOT COALESCE(p.allow_preorder, false)
            AND COALESCE(kc.avail, 0) = 0
          )
          OR (
            (
              p.product_mode IN ('paid_manual', 'service')
              OR (p.product_mode = 'paid_auto' AND COALESCE(p.product_specs ->> 'auto_delivery_kind', '') = 'fixed')
            )
            AND p.stock_limit IS NOT NULL
            AND p.stock_limit <= 0
          )
        )
    )::bigint,
    COUNT(*) FILTER (
      WHERE p.is_visible
        AND p.is_on_sale
        AND p.low_stock_threshold > 0
        AND (
          (
            p.product_mode = 'paid_auto'
            AND COALESCE(p.product_specs ->> 'auto_delivery_kind', '') <> 'fixed'
            AND COALESCE(kc.avail, 0) <= p.low_stock_threshold
          )
          OR (
            (
              p.product_mode IN ('paid_manual', 'service')
              OR (p.product_mode = 'paid_auto' AND COALESCE(p.product_specs ->> 'auto_delivery_kind', '') = 'fixed')
            )
            AND p.stock_limit IS NOT NULL
            AND p.stock_limit > 0
            AND p.stock_limit <= p.low_stock_threshold
          )
        )
    )::bigint
  INTO
    v_active_products_count,
    v_out_of_stock_products_count,
    v_low_stock_products_count
  FROM public.products p
  LEFT JOIN key_counts kc ON kc.product_id = p.id;

  SELECT
    COUNT(*)::bigint,
    COUNT(*) FILTER (WHERE is_banned)::bigint
  INTO
    v_registered_users_count,
    v_banned_users_count
  FROM public.profiles;

  IF v_is_owner THEN
    WITH days AS (
      SELECT gs::date AS day_vn
      FROM generate_series(
        v_today_vn - 13,
        v_today_vn,
        interval '1 day'
      ) AS gs
    ),
    daily_orders AS (
      SELECT
        (o.created_at AT TIME ZONE 'Asia/Ho_Chi_Minh')::date AS day_vn,
        COALESCE(SUM(o.total_amount), 0)::bigint AS revenue
      FROM public.orders o
      WHERE o.status IN ('completed', 'pending_approval', 'in_progress')
        AND o.created_at >= v_window_start_utc
      GROUP BY 1
    ),
    daily_deposits AS (
      SELECT
        (d.created_at AT TIME ZONE 'Asia/Ho_Chi_Minh')::date AS day_vn,
        COALESCE(SUM(d.amount), 0)::bigint AS deposits
      FROM public.deposits d
      WHERE d.status = 'paid'
        AND d.created_at >= v_window_start_utc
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
  END IF;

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
    'unmatched_transfers_count', v_unmatched_transfers_count,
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

CREATE OR REPLACE FUNCTION public.get_public_top_users(
  p_limit integer DEFAULT 6
)
RETURNS TABLE (
  rank_position integer,
  username text,
  completed_orders bigint,
  total_items bigint,
  tier_label text
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  WITH ranked AS (
    SELECT
      pr.username,
      COUNT(o.id)::bigint AS completed_orders,
      COALESCE(SUM(o.quantity), 0)::bigint AS total_items,
      COALESCE(SUM(o.total_amount), 0)::bigint AS total_spent,
      MIN(o.created_at) AS first_order_at
    FROM public.orders o
    JOIN public.profiles pr ON pr.id = o.user_id
    WHERE o.status = 'completed'
      AND pr.is_banned = false
      AND char_length(COALESCE(pr.username, '')) > 0
    GROUP BY pr.id, pr.username
  )
  SELECT
    ROW_NUMBER() OVER (
      ORDER BY r.total_spent DESC, r.completed_orders DESC, r.first_order_at ASC
    )::integer AS rank_position,
    r.username,
    r.completed_orders,
    r.total_items,
    CASE
      WHEN r.total_spent >= 2000000 THEN 'Kim Cương'
      WHEN r.total_spent >= 500000 THEN 'Vàng'
      WHEN r.total_spent >= 100000 THEN 'Bạc'
      ELSE 'Thành viên tích cực'
    END AS tier_label
  FROM ranked r
  ORDER BY r.total_spent DESC, r.completed_orders DESC, r.first_order_at ASC
  LIMIT LEAST(10, GREATEST(1, COALESCE(p_limit, 6)));
$$;

REVOKE ALL ON FUNCTION public.get_public_top_users(integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_public_top_users(integer)
  TO anon, authenticated, service_role;

-- Drop redundant strict-prefix B-Tree indexes that are 100% covered by existing composite indexes
DROP INDEX IF EXISTS public.idx_orders_user_id;
DROP INDEX IF EXISTS public.idx_deposits_user_id;
DROP INDEX IF EXISTS public.idx_deposits_status;
DROP INDEX IF EXISTS public.idx_product_keys_available_fifo;
DROP INDEX IF EXISTS public.idx_audit_logs_target_type;
DROP INDEX IF EXISTS public.idx_wallet_tx_user_id;
DROP INDEX IF EXISTS public.idx_wallet_tx_user_seq;
