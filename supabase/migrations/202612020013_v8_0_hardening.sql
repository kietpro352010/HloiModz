-- ===========================================================================
-- Migration: 202612020013_v8_0_hardening.sql
-- Purpose  : v8.0 — Prevent silent partial key delivery in admin_approve_manual_order
--            and add immutable admin_audit_logs + user_notifications parity to
--            credit_wallet_from_zalopay.
-- ===========================================================================

-- ---------------------------------------------------------------------------
-- 1. Prevent silent partial key delivery in admin_approve_manual_order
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
  v_clean_note text := left(btrim(COALESCE(p_delivery_note, '')), 1000);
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
    -- Guard pre-orders against accidentally approving fewer manual keys than ordered without a delivery note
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
        -- Refuse partial warehouse auto-pull rather than completing quantity > pulled keys silently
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
    '/orders/' || v_order.order_code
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
-- 2. Upgrade credit_wallet_from_zalopay to audit_logs & user_notifications parity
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
  v_clean_zp_ref text := NULLIF(left(btrim(COALESCE(p_zp_trans_id, '')), 120), '');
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

  -- Lock 1: profiles -> Lock 2: deposits (strict deadlock prevention order)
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
      zp_trans_id = COALESCE(v_clean_zp_ref, zp_trans_id),
      raw_callback = COALESCE(p_raw_callback, raw_callback),
      paid_at = COALESCE(paid_at, v_now),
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
    p_amount,
    v_balance_before,
    v_balance_after,
    v_deposit.id,
    'Nạp ví ZaloPay - ' || p_app_trans_id,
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
