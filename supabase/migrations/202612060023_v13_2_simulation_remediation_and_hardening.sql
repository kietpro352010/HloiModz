-- =============================================================================
-- HLoi Mods — v13.2 Full-Stack Simulation Remediation & Defense-in-Depth Hardening
-- Migration: 202612060023_v13_2_simulation_remediation_and_hardening.sql
--
-- Scope:
--   1. Allow loopback Supabase Storage (`^http://(127\.0\.0\.1|localhost):54321/`)
--      in addition to `https://` (rejecting whitespace, control chars, and `\`)
--      in `public.create_support_ticket` and `public.reply_support_ticket` so
--      local private-vault ticket attachments succeed end-to-end.
--   2. Add PostgREST JWT claim role defense-in-depth (`request.jwt.claim.role` /
--      `request.jwt.claims->>'role'`) alongside `current_user` in
--      `public.credit_wallet_from_bank_webhook` and `public.record_unmatched_bank_transfer`.
--   3. Populate explicit `wallet_transactions.is_bonus` in `public.admin_refund_order`
--      and `public.cancel_overdue_service_order` when an order was paid purely via
--      `bonus_paid` (`v_bonus_refund > 0 AND v_cash_refund = 0`), preserving 100%
--      canonical `FOR UPDATE` lock order, hash chain, and `wallet_integrity`.
-- =============================================================================

-- ---------------------------------------------------------------------------
-- 1. Ticket RPCs: Support Local `:54321` Private-Vault Attachments Safely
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
SET search_path = public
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
       OR v_clean_attachment ~ '[[:space:][:cntrl:]]'
       OR position('\' in v_clean_attachment) > 0
       OR NOT (
         (left(lower(v_clean_attachment), 8) = 'https://' AND char_length(v_clean_attachment) > 8)
         OR v_clean_attachment ~* '^http://(127\.0\.0\.1|localhost):54321/'
       ) THEN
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
SET search_path = public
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
       OR v_clean_attachment ~ '[[:space:][:cntrl:]]'
       OR position('\' in v_clean_attachment) > 0
       OR NOT (
         (left(lower(v_clean_attachment), 8) = 'https://' AND char_length(v_clean_attachment) > 8)
         OR v_clean_attachment ~* '^http://(127\.0\.0\.1|localhost):54321/'
       ) THEN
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
-- 2. Bank Webhook RPCs: Defense-in-Depth PostgREST JWT Role Guard
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.credit_wallet_from_bank_webhook(
  p_app_trans_id text,
  p_bank_ref text,
  p_amount bigint,
  p_raw_webhook jsonb
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_deposit_user_id uuid;
  v_profile public.profiles%ROWTYPE;
  v_deposit public.deposits%ROWTYPE;
  v_balance_before bigint;
  v_balance_after bigint;
  v_bonus_credited bigint := 0;
  v_intent_outcome jsonb := NULL;
  v_clean_ref text := left(btrim(COALESCE(p_bank_ref, '')), 120);
  v_requested_amount bigint;
  v_diff bigint := 0;
  v_diff_note text := NULL;
  v_now timestamptz := now();
BEGIN
  IF current_user IN ('authenticated', 'anon')
     OR COALESCE(
       NULLIF(current_setting('request.jwt.claim.role', true), ''),
       (NULLIF(current_setting('request.jwt.claims', true), '')::jsonb ->> 'role'),
       ''
     ) IN ('authenticated', 'anon') THEN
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
      'requested_amount', COALESCE(v_deposit.requested_amount, v_deposit.amount),
      'amount_diff', v_deposit.amount - COALESCE(v_deposit.requested_amount, v_deposit.amount),
      'balance_after', v_profile.balance
    );
  END IF;

  IF NOT (
    v_deposit.status = 'pending'
    OR (v_deposit.status = 'expired' AND v_deposit.expires_at >= v_now - interval '48 hours')
  ) THEN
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

  IF p_amount IS NULL OR p_amount < 10000 OR p_amount > 500000000 OR (p_amount % 10000) <> 0 THEN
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

  BEGIN
    UPDATE public.deposits
    SET status = 'paid',
        requested_amount = v_requested_amount,
        amount = p_amount,
        zp_trans_id = COALESCE(NULLIF(v_clean_ref, ''), zp_trans_id),
        raw_callback = COALESCE(p_raw_webhook, raw_callback),
        paid_at = COALESCE(paid_at, v_now),
        error_note = v_diff_note
    WHERE id = v_deposit.id;
  EXCEPTION
    WHEN unique_violation THEN
      RAISE EXCEPTION 'DUPLICATE_BANK_REF' USING ERRCODE = 'P0001';
  END;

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
    'Nạp ví Ngân hàng tự động (' ||
      COALESCE(NULLIF(v_deposit.transfer_note, ''), p_app_trans_id) || ')' ||
      CASE
        WHEN v_diff > 0 THEN ' [Dư +' || v_diff::text || ' ₫]'
        WHEN v_diff < 0 THEN ' [Thiếu ' || abs(v_diff)::text || ' ₫]'
        ELSE ''
      END,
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
    'requested_amount', v_requested_amount,
    'amount_diff', v_diff,
    'balance_after', v_balance_after,
    'checkout_intent_outcome', v_intent_outcome
  );
END;
$$;

REVOKE ALL ON FUNCTION public.credit_wallet_from_bank_webhook(text, text, bigint, jsonb)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.credit_wallet_from_bank_webhook(text, text, bigint, jsonb)
  TO service_role;

CREATE OR REPLACE FUNCTION public.record_unmatched_bank_transfer(
  p_provider text,
  p_bank_ref text,
  p_amount bigint,
  p_transfer_content text DEFAULT '',
  p_extracted_codes text[] DEFAULT ARRAY[]::text[],
  p_reason text DEFAULT 'unmatched',
  p_matched_deposit_id uuid DEFAULT NULL,
  p_matched_user_id uuid DEFAULT NULL,
  p_raw_payload jsonb DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_clean_provider text := lower(btrim(COALESCE(p_provider, 'manual')));
  v_clean_ref text := left(btrim(COALESCE(p_bank_ref, '')), 160);
  v_row public.unmatched_bank_transfers%ROWTYPE;
BEGIN
  IF current_user IN ('authenticated', 'anon')
     OR COALESCE(
       NULLIF(current_setting('request.jwt.claim.role', true), ''),
       (NULLIF(current_setting('request.jwt.claims', true), '')::jsonb ->> 'role'),
       ''
     ) IN ('authenticated', 'anon') THEN
    RAISE EXCEPTION 'FORBIDDEN' USING ERRCODE = '42501';
  END IF;

  IF v_clean_provider NOT IN ('sepay', 'casso', 'zalopay', 'manual') THEN
    v_clean_provider := 'manual';
  END IF;

  IF v_clean_ref = '' OR p_amount IS NULL OR p_amount <= 0 THEN
    RETURN jsonb_build_object('recorded', false);
  END IF;

  INSERT INTO public.unmatched_bank_transfers (
    provider,
    bank_ref,
    amount,
    transfer_content,
    extracted_codes,
    reason,
    matched_deposit_id,
    matched_user_id,
    status,
    raw_payload
  )
  VALUES (
    v_clean_provider,
    v_clean_ref,
    p_amount,
    left(btrim(COALESCE(p_transfer_content, '')), 500),
    COALESCE(p_extracted_codes, ARRAY[]::text[]),
    left(btrim(COALESCE(p_reason, 'unmatched')), 120),
    p_matched_deposit_id,
    p_matched_user_id,
    'unmatched',
    p_raw_payload
  )
  ON CONFLICT (provider, bank_ref) DO NOTHING
  RETURNING * INTO v_row;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('recorded', false, 'duplicate', true);
  END IF;

  RETURN jsonb_build_object(
    'recorded', true,
    'duplicate', false,
    'id', v_row.id
  );
END;
$$;

REVOKE ALL ON FUNCTION public.record_unmatched_bank_transfer(text, text, bigint, text, text[], text, uuid, uuid, jsonb)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.record_unmatched_bank_transfer(text, text, bigint, text, text[], text, uuid, uuid, jsonb)
  TO service_role;

-- ---------------------------------------------------------------------------
-- 3. Order Refund RPCs: Explicit `wallet_transactions.is_bonus` Classification
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.admin_refund_order(
  p_order_id uuid,
  p_reason text,
  p_revoke_keys boolean DEFAULT true
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_actor_id uuid;
  v_is_owner_admin boolean := false;
  v_order_user_id uuid;
  v_order_product_id uuid;
  v_order_coupon_id uuid;
  v_profile public.profiles%ROWTYPE;
  v_order public.orders%ROWTYPE;
  v_balance_before bigint;
  v_balance_after bigint;
  v_bonus_after bigint;
  v_bonus_refund bigint := 0;
  v_cash_refund bigint := 0;
  v_clean_reason text;
  v_should_revoke boolean := COALESCE(p_revoke_keys, true);
  v_revoked_count integer := 0;
  v_now timestamptz := now();
BEGIN
  v_actor_id := auth.uid();
  IF v_actor_id IS NULL OR NOT public.has_permission('manage_orders') THEN
    RAISE EXCEPTION 'FORBIDDEN' USING ERRCODE = '42501';
  END IF;

  v_is_owner_admin := public.is_admin();
  IF NOT v_is_owner_admin THEN
    v_should_revoke := true;
  END IF;

  v_clean_reason := btrim(COALESCE(p_reason, ''));
  IF char_length(v_clean_reason) < 5 THEN
    RAISE EXCEPTION 'EMPTY_REASON' USING ERRCODE = 'P0001';
  END IF;

  SELECT o.user_id, o.product_id, o.coupon_id
  INTO v_order_user_id, v_order_product_id, v_order_coupon_id
  FROM public.orders o
  WHERE o.id = p_order_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'ORDER_NOT_FOUND' USING ERRCODE = 'P0001';
  END IF;

  IF NOT v_is_owner_admin AND v_order_user_id = v_actor_id THEN
    RAISE EXCEPTION 'CANNOT_REFUND_OWN_ORDER' USING ERRCODE = '42501';
  END IF;

  -- Canonical lock hierarchy: profiles -> products -> coupons -> product_keys -> orders
  SELECT *
  INTO v_profile
  FROM public.profiles
  WHERE id = v_order_user_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'USER_NOT_FOUND' USING ERRCODE = 'P0001';
  END IF;

  PERFORM p.id
  FROM public.products p
  WHERE p.id = v_order_product_id
  FOR UPDATE;

  IF v_order_coupon_id IS NOT NULL THEN
    PERFORM c.id
    FROM public.coupons c
    WHERE c.id = v_order_coupon_id
    FOR UPDATE;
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

  v_bonus_refund := COALESCE(v_order.bonus_paid, 0);
  v_cash_refund := COALESCE(v_order.cash_paid, GREATEST(0, v_order.total_amount - v_bonus_refund));
  v_balance_before := v_profile.balance;
  v_balance_after := v_balance_before + v_order.total_amount;
  v_bonus_after := LEAST(
    v_balance_after,
    v_profile.bonus_balance + v_bonus_refund
  );

  UPDATE public.profiles
  SET balance = v_balance_after,
      bonus_balance = v_bonus_after
  WHERE id = v_profile.id;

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

  IF v_should_revoke THEN
    UPDATE public.product_keys
    SET status = 'revoked',
        revoked_at = v_now,
        hwid_hash = NULL,
        hwid_bound_at = NULL
    WHERE order_id = p_order_id
      AND status = 'sold';
    GET DIAGNOSTICS v_revoked_count = ROW_COUNT;
  END IF;

  UPDATE public.orders
  SET status = 'refunded',
      admin_delivery_note = NULL,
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
    actor_id,
    is_bonus
  )
  VALUES (
    v_profile.id,
    'refund',
    v_order.total_amount,
    v_balance_before,
    v_balance_after,
    p_order_id,
    'Hoàn tiền đơn ' || v_order.order_code || ': ' || v_clean_reason,
    v_actor_id,
    (COALESCE(v_bonus_refund, 0) > 0 AND COALESCE(v_cash_refund, 0) = 0)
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
    jsonb_build_object(
      'status', v_order.status,
      'balance', v_balance_before,
      'archived_delivery_note', CASE
        WHEN v_order.admin_delivery_note IS NOT NULL THEN left(v_order.admin_delivery_note, 2000)
        ELSE NULL
      END
    ),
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
    'revoke_keys', v_should_revoke,
    'revoked_keys', v_revoked_count
  );
END;
$$;

REVOKE ALL ON FUNCTION public.admin_refund_order(uuid, text, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_refund_order(uuid, text, boolean) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.cancel_overdue_service_order(
  p_order_id uuid
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_user_id uuid := auth.uid();
  v_order_owner_id uuid;
  v_order_product_id uuid;
  v_order_coupon_id uuid;
  v_profile public.profiles%ROWTYPE;
  v_order public.orders%ROWTYPE;
  v_balance_before bigint;
  v_balance_after bigint;
  v_bonus_after bigint;
  v_bonus_refund bigint := 0;
  v_cash_refund bigint := 0;
  v_now timestamptz := now();
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'UNAUTHORIZED' USING ERRCODE = 'P0001';
  END IF;

  SELECT o.user_id, o.product_id, o.coupon_id
  INTO v_order_owner_id, v_order_product_id, v_order_coupon_id
  FROM public.orders o
  WHERE o.id = p_order_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'ORDER_NOT_FOUND' USING ERRCODE = 'P0001';
  END IF;

  IF v_order_owner_id <> v_user_id THEN
    RAISE EXCEPTION 'FORBIDDEN' USING ERRCODE = '42501';
  END IF;

  -- Canonical lock hierarchy: profiles -> products -> coupons -> orders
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

  PERFORM p.id
  FROM public.products p
  WHERE p.id = v_order_product_id
  FOR UPDATE;

  IF v_order_coupon_id IS NOT NULL THEN
    PERFORM c.id
    FROM public.coupons c
    WHERE c.id = v_order_coupon_id
    FOR UPDATE;
  END IF;

  SELECT *
  INTO v_order
  FROM public.orders
  WHERE id = p_order_id
  FOR UPDATE;

  IF v_order.status = 'in_progress' THEN
    RAISE EXCEPTION 'ORDER_ALREADY_IN_PROGRESS' USING ERRCODE = 'P0001';
  END IF;

  IF v_order.status <> 'pending_approval' THEN
    RAISE EXCEPTION 'ORDER_NOT_CANCELLABLE' USING ERRCODE = 'P0001';
  END IF;

  IF v_order.sla_deadline_at IS NULL OR v_now <= v_order.sla_deadline_at THEN
    RAISE EXCEPTION 'SLA_NOT_EXPIRED' USING ERRCODE = 'P0001';
  END IF;

  v_bonus_refund := COALESCE(v_order.bonus_paid, 0);
  v_cash_refund := COALESCE(v_order.cash_paid, GREATEST(0, v_order.total_amount - v_bonus_refund));
  v_balance_before := v_profile.balance;
  v_balance_after := v_balance_before + v_order.total_amount;
  v_bonus_after := LEAST(
    v_balance_after,
    v_profile.bonus_balance + v_bonus_refund
  );

  UPDATE public.profiles
  SET balance = v_balance_after,
      bonus_balance = v_bonus_after
  WHERE id = v_user_id;

  UPDATE public.products
  SET stock_limit = CASE
        WHEN stock_limit IS NOT NULL
          AND (
            product_mode IN ('paid_manual', 'service')
            OR (product_mode = 'paid_auto' AND COALESCE(product_specs ->> 'auto_delivery_kind', '') = 'fixed')
          )
          THEN stock_limit + v_order.quantity
        ELSE stock_limit
      END
  WHERE id = v_order.product_id;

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

  UPDATE public.orders
  SET status = 'refunded',
      admin_delivery_note = NULL,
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
    actor_id,
    is_bonus
  )
  VALUES (
    v_user_id,
    'refund',
    v_order.total_amount,
    v_balance_before,
    v_balance_after,
    v_order.id,
    'Hoàn ví 100% do quá hạn SLA đơn ' || v_order.order_code,
    v_user_id,
    (COALESCE(v_bonus_refund, 0) > 0 AND COALESCE(v_cash_refund, 0) = 0)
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
    '/orders/' || v_order.order_code
  );

  PERFORM public.prune_lean_free_tier_data(v_user_id);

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
