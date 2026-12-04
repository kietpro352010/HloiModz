-- =============================================================================
-- HLoi Mods — v12.1 Surgical Ledger, Unmatched Reconciliation, Intent & HWID Hardening
-- Migration: 202612040021_v12_1_surgical_hardening_and_smoothness.sql
--
-- Scope:
--   1. [P0-02] + O(1) Withdrawal:
--      - Fix bidirectional `p_is_bonus` bucket math in `admin_adjust_balance` when `p_amount < 0`
--        (clawing back cash `p_is_bonus = false` preserves `bonus_balance` so bonus funds can never
--        be laundered via withdrawal, while crediting real cash `p_is_bonus = false` remains 100%
--        withdrawable).
--      - Replace N+1 `wallet_transactions` scan in `create_withdrawal_request` with atomic O(1)
--        `GREATEST(0::bigint, v_profile.balance - v_profile.bonus_balance)` under `FOR UPDATE`.
--   2. [P0-01] + [P1-04] Unmatched Bank Transfer Resolution (`admin_resolve_unmatched_transfer`):
--      - Add 6th param `p_ignore_matched_deposit boolean DEFAULT false` so clearing deposit ID
--        creates a clean `RECON_...` deposit without reviving stale/cancelled intents.
--      - Raise `DEPOSIT_USER_MISMATCH` if an explicit `p_deposit_id` does not belong to target user.
--      - Wrap `deposits` write in `unique_violation -> DUPLICATE_BANK_REF` guard.
--      - Apply `_apply_topup_bonus_if_configured` and run `_try_fulfill_deposit_checkout_intent`
--        only when `v_has_deposit AND v_prev_dep_status IN ('pending', 'expired')`, returning both
--        `bonus_credited` and `checkout_intent_outcome`.
--      - Explicit `GRANT ALL ON TABLE public.unmatched_bank_transfers TO service_role`.
--   3. [P1-05] Live Checkout-Intent Sync (`update_pending_deposit_checkout_intent`):
--      - Allow authenticated deposit owner to update `checkout_intent` while `status = 'pending'`.
--   4. [P1-08] & [P1-09] Unified HWID Lock Helper, Order Snapshot Trigger, 4-Arg `verify_license_key`
--      & 10k+ Index Tuning (`idx_product_keys_key_value`, `idx_audit_logs_target_lookup`,
--      `idx_deposits_pending_provider_poll`).
-- =============================================================================

-- ---------------------------------------------------------------------------
-- 1. [P0-02] Bidirectional `admin_adjust_balance` & O(1) `create_withdrawal_request`
-- ---------------------------------------------------------------------------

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
    IF COALESCE(p_is_bonus, true) THEN
      v_bonus_after := LEAST(v_balance_after, v_profile.bonus_balance + p_amount);
    ELSE
      v_bonus_after := LEAST(v_balance_after, v_profile.bonus_balance);
    END IF;
    v_tx_type := 'admin_credit';
  ELSE
    IF COALESCE(p_is_bonus, true) THEN
      v_bonus_after := LEAST(
        v_balance_after,
        GREATEST(0::bigint, v_profile.bonus_balance + p_amount)
      );
    ELSE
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
    jsonb_build_object('balance', v_balance_before, 'bonus_balance', v_profile.bonus_balance),
    jsonb_build_object(
      'balance', v_balance_after,
      'bonus_balance', v_bonus_after,
      'delta', p_amount,
      'is_bonus', COALESCE(p_is_bonus, true)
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
    'amount', p_amount
  );
END;
$$;

REVOKE ALL ON FUNCTION public.admin_adjust_balance(uuid, bigint, text, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_adjust_balance(uuid, bigint, text, boolean) TO authenticated;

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
  v_withdrawable bigint := 0;
  v_attempt integer := 0;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'UNAUTHORIZED' USING ERRCODE = 'P0001';
  END IF;

  IF p_amount IS NULL OR p_amount < 10000 OR p_amount > 100000000 THEN
    RAISE EXCEPTION 'INVALID_AMOUNT' USING ERRCODE = 'P0001';
  END IF;

  IF (p_amount % 10000) <> 0 THEN
    RAISE EXCEPTION 'INVALID_AMOUNT_DENOMINATION' USING ERRCODE = 'P0001';
  END IF;

  IF char_length(v_clean_bank) < 2 OR char_length(v_clean_acc) < 4 OR char_length(v_clean_holder) < 2 THEN
    RAISE EXCEPTION 'INVALID_BANK_INFO' USING ERRCODE = 'P0001';
  END IF;

  -- Lock 1: profiles (O(1) dual-bucket withdrawable check under row lock)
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

  v_withdrawable := GREATEST(0::bigint, v_profile.balance - v_profile.bonus_balance);

  IF p_amount > v_withdrawable THEN
    RAISE EXCEPTION 'BONUS_NOT_WITHDRAWABLE' USING ERRCODE = 'P0001';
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

  INSERT INTO public.user_notifications (user_id, kind, title, body, href)
  VALUES (
    v_user_id,
    'withdrawal',
    'Đã tạo yêu cầu rút ' || p_amount::text || ' ₫ (' || v_req.request_code || ')',
    'Số tiền đang được tạm giữ để Admin chuyển khoản tới ' || v_clean_bank || ' - ' || v_clean_acc || '.',
    '/deposit'
  );

  PERFORM public.prune_lean_free_tier_data(v_user_id);

  RETURN jsonb_build_object(
    'id', v_req.id,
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

-- ---------------------------------------------------------------------------
-- 2. [P0-01] + [P1-04] Hardened `admin_resolve_unmatched_transfer` & Grants
-- ---------------------------------------------------------------------------

GRANT ALL ON TABLE public.unmatched_bank_transfers TO service_role;

DROP FUNCTION IF EXISTS public.admin_resolve_unmatched_transfer(uuid, text, uuid, uuid, text);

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

  v_is_owner := public.is_admin();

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
      IF v_deposit.status = 'paid' THEN
        RAISE EXCEPTION 'DEPOSIT_NOT_PAYABLE' USING ERRCODE = 'P0001';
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

  IF EXISTS (
    SELECT 1
    FROM public.deposits existing
    WHERE existing.status = 'paid'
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
        CASE WHEN v_transfer.provider = 'zalopay' THEN 'zalopay' ELSE 'manual_bank' END,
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
    actor_id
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
    v_actor_id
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
-- 3. [P1-05] Live Checkout-Intent Sync (`update_pending_deposit_checkout_intent`)
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.update_pending_deposit_checkout_intent(
  p_deposit_id uuid,
  p_checkout_intent jsonb DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_user_id uuid := auth.uid();
  v_dep public.deposits%ROWTYPE;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'UNAUTHORIZED' USING ERRCODE = '42501';
  END IF;

  IF p_checkout_intent IS NOT NULL
     AND (
       jsonb_typeof(p_checkout_intent) <> 'object'
       OR octet_length(p_checkout_intent::text) > 8192
     ) THEN
    RAISE EXCEPTION 'INVALID_AMOUNT' USING ERRCODE = 'P0001';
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

  IF v_dep.status <> 'pending' THEN
    RAISE EXCEPTION 'DEPOSIT_NOT_PAYABLE' USING ERRCODE = 'P0001';
  END IF;

  UPDATE public.deposits
  SET checkout_intent = p_checkout_intent
  WHERE id = v_dep.id;

  RETURN jsonb_build_object(
    'updated', true,
    'deposit_id', v_dep.id
  );
END;
$$;

REVOKE ALL ON FUNCTION public.update_pending_deposit_checkout_intent(uuid, jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.update_pending_deposit_checkout_intent(uuid, jsonb) TO authenticated;

-- ---------------------------------------------------------------------------
-- 4. [P1-08] & [P1-09] Unified HWID Lock Helper, Order Snapshot Trigger,
--    4-Arg `verify_license_key` & 10k+ Index Optimization
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.is_product_hwid_lock_enabled(p_specs jsonb)
RETURNS boolean
LANGUAGE plpgsql
IMMUTABLE
SET search_path = ''
AS $$
DECLARE
  v_hwid_lock text;
  v_require_hwid text;
  v_device_limit text;
BEGIN
  IF p_specs IS NULL OR jsonb_typeof(p_specs) <> 'object' THEN
    RETURN false;
  END IF;

  v_hwid_lock := lower(btrim(COALESCE(p_specs ->> 'hwid_lock', '')));
  v_require_hwid := lower(btrim(COALESCE(p_specs ->> 'require_hwid', '')));

  IF v_hwid_lock = 'true' OR v_require_hwid = 'true' THEN
    RETURN true;
  END IF;

  IF v_hwid_lock = 'false' THEN
    RETURN false;
  END IF;

  v_device_limit := btrim(COALESCE(p_specs ->> 'device_limit', ''));
  IF v_device_limit = '' THEN
    RETURN false;
  END IF;

  IF v_device_limit = '1' THEN
    RETURN true;
  END IF;

  RETURN v_device_limit ~* '^(1|một|mot)\s*(thiết bị|thiet bi|pc|máy|may|device|hwid)\y';
END;
$$;

GRANT EXECUTE ON FUNCTION public.is_product_hwid_lock_enabled(jsonb)
  TO anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION public.enrich_order_product_snapshot()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_specs jsonb;
BEGIN
  IF NEW.product_id IS NOT NULL THEN
    SELECT COALESCE(p.product_specs, '{}'::jsonb)
    INTO v_specs
    FROM public.products p
    WHERE p.id = NEW.product_id;

    IF FOUND THEN
      NEW.product_snapshot := COALESCE(
        CASE
          WHEN jsonb_typeof(NEW.product_snapshot) = 'object' THEN NEW.product_snapshot
          ELSE '{}'::jsonb
        END,
        '{}'::jsonb
      ) || jsonb_build_object(
        'hwid_lock', public.is_product_hwid_lock_enabled(v_specs),
        'product_specs', v_specs
      );
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.enrich_order_product_snapshot() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_orders_enrich_product_snapshot ON public.orders;
CREATE TRIGGER trg_orders_enrich_product_snapshot
  BEFORE INSERT ON public.orders
  FOR EACH ROW
  EXECUTE FUNCTION public.enrich_order_product_snapshot();

UPDATE public.orders o
SET product_snapshot = COALESCE(
      CASE
        WHEN jsonb_typeof(o.product_snapshot) = 'object' THEN o.product_snapshot
        ELSE '{}'::jsonb
      END,
      '{}'::jsonb
    ) || jsonb_build_object(
      'hwid_lock', public.is_product_hwid_lock_enabled(p.product_specs),
      'product_specs', COALESCE(p.product_specs, '{}'::jsonb)
    )
FROM public.products p
WHERE p.id = o.product_id
  AND NOT (COALESCE(o.product_snapshot, '{}'::jsonb) ? 'hwid_lock');

DROP FUNCTION IF EXISTS public.verify_license_key(text, text, text);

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
  v_now timestamptz := now();
BEGIN
  IF current_user IN ('authenticated', 'anon') THEN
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

  IF v_require_hwid AND v_clean_hwid IS NULL THEN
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
    ELSIF v_key.hwid_hash <> v_clean_hwid THEN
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

-- Index optimizations verified via EXPLAIN (COSTS OFF)
DROP INDEX IF EXISTS public.idx_product_keys_key_value;
CREATE INDEX IF NOT EXISTS idx_product_keys_key_value
  ON public.product_keys (key_value, status);

CREATE INDEX IF NOT EXISTS idx_audit_logs_target_lookup
  ON public.admin_audit_logs (target_type, target_id, created_at DESC);

DROP INDEX IF EXISTS public.idx_deposits_pending_provider_poll;
CREATE INDEX IF NOT EXISTS idx_deposits_pending_provider_poll
  ON public.deposits (provider, created_at ASC)
  WHERE status = 'pending';
