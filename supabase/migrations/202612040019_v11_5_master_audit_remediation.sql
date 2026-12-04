-- =============================================================================
-- HLoi Mods — v11.5 Master Audit Remediation:
--   - Storage bucket object-listing lockdown (SEC-01, SEC-06) + Showcase audio/* MIME (ADM-BUG-05)
--   - Staff self-dealing prevention across deposits, refunds & withdrawals (RBAC-01)
--   -Canonical lock ordering across refund & SLA self-cancel (DB-01)
--   - Rejected deposit status='failed' + Owner approval of late expired deposits (LOGIC-01, LOGIC-04a)
--   - Overdue SLA self-cancel finite stock_limit restoration (LOGIC-02)
--   - Lock-free probabilistic & cron-driven Free-Tier pruning + deposits index (PERF-01, PERF-NEW-02)
--   - Accurate finite-stock & fixed-auto Admin Dashboard metrics (ADM-BUG-01)
--   - Batch order keys RPC, SQL user lifetime stats RPC, atomic sold_count increment,
--     and 1-click FIFO warranty key replacement RPC (PERF-NEW-04, PERF-NEW-06, LOGIC-05)
-- Migration: 202612040019_v11_5_master_audit_remediation.sql
-- =============================================================================

-- ---------------------------------------------------------------------------
-- 1. Storage Bucket Audio MIME Support & Object-Listing Lockdown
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
          'audio/mpeg',
          'audio/mp3',
          'audio/wav',
          'audio/ogg',
          'audio/aac',
          'audio/mp4',
          'audio/webm',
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
      DROP POLICY IF EXISTS "public_media_and_music_select" ON storage.objects;
      DROP POLICY IF EXISTS "music_public_select" ON storage.objects;
      CREATE POLICY "music_public_select"
        ON storage.objects FOR SELECT
        TO anon, authenticated
        USING (bucket_id = 'music');

      DROP POLICY IF EXISTS "public_media_staff_select" ON storage.objects;
      CREATE POLICY "public_media_staff_select"
        ON storage.objects FOR SELECT
        TO authenticated
        USING (
          bucket_id = 'public-media'
          AND public.is_staff_or_admin()
        );

      DROP POLICY IF EXISTS "public_media_insert_staff" ON storage.objects;
      CREATE POLICY "public_media_insert_staff"
        ON storage.objects FOR INSERT
        TO authenticated
        WITH CHECK (
          bucket_id = 'public-media'
          AND (
            public.has_permission('manage_products')
            OR public.has_permission('manage_theme')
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
          )
        )
        WITH CHECK (
          bucket_id = 'public-media'
          AND (
            public.has_permission('manage_products')
            OR public.has_permission('manage_theme')
          )
        );
    $sql$;
  END IF;
END $$;

-- ---------------------------------------------------------------------------
-- 2. Composite Deposit Index & Lock-Free Free-Tier Pruning Helper
-- ---------------------------------------------------------------------------

CREATE INDEX IF NOT EXISTS idx_deposits_status_created_at
  ON public.deposits (status, created_at);

DROP FUNCTION IF EXISTS public.prune_lean_free_tier_data(uuid);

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

  IF COALESCE(p_include_global, false) OR random() < 0.05 THEN
    DELETE FROM public.rate_limits
    WHERE key IN (
      SELECT rl.key
      FROM public.rate_limits rl
      WHERE rl.window_start < v_now - interval '2 hours'
      LIMIT 200
      FOR UPDATE SKIP LOCKED
    );

    DELETE FROM public.deposits
    WHERE id IN (
      SELECT d.id
      FROM public.deposits d
      WHERE d.status IN ('expired', 'cancelled')
        AND d.created_at < v_now - interval '60 days'
      LIMIT 100
      FOR UPDATE SKIP LOCKED
    );
  END IF;
END;
$$;

REVOKE ALL ON FUNCTION public.prune_lean_free_tier_data(uuid, boolean) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.prune_lean_free_tier_data(uuid, boolean) TO service_role;

-- ---------------------------------------------------------------------------
-- 3. Deposit Approval & Rejection Hardening (RBAC-01, LOGIC-01, LOGIC-04a)
-- ---------------------------------------------------------------------------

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
  v_is_owner_admin boolean := false;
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

  v_is_owner_admin := public.is_admin();

  SELECT d.user_id
  INTO v_deposit_user_id
  FROM public.deposits d
  WHERE d.id = p_deposit_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'DEPOSIT_NOT_FOUND' USING ERRCODE = 'P0001';
  END IF;

  IF NOT v_is_owner_admin AND v_deposit_user_id = v_actor_id THEN
    RAISE EXCEPTION 'CANNOT_APPROVE_OWN_DEPOSIT' USING ERRCODE = '42501';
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
      'status', 'paid',
      'amount', v_deposit.amount,
      'balance_after', v_profile.balance
    );
  END IF;

  IF NOT (
    v_deposit.status = 'pending'
    OR (v_deposit.status = 'expired' AND v_is_owner_admin)
  ) THEN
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
    'status', 'paid',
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
  SET status = 'failed',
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
GRANT EXECUTE ON FUNCTION public.admin_reject_manual_deposit(uuid, text) TO authenticated;

-- ---------------------------------------------------------------------------
-- 4. Refund, Withdrawal Review & Overdue SLA Self-Cancel Hardening
--    (RBAC-01, DB-01, LOGIC-02)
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
  v_is_owner_admin boolean := false;
  v_order_user_id uuid;
  v_order_product_id uuid;
  v_order_coupon_id uuid;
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

  v_balance_before := v_profile.balance;
  v_balance_after := v_balance_before + v_order.total_amount;

  UPDATE public.profiles
  SET balance = v_balance_after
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

  IF NOT public.is_admin() AND v_req_user_id = v_actor_id THEN
    RAISE EXCEPTION 'CANNOT_REVIEW_OWN_WITHDRAWAL' USING ERRCODE = '42501';
  END IF;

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

    PERFORM public.prune_lean_free_tier_data(v_profile.id);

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

    PERFORM public.prune_lean_free_tier_data(v_profile.id);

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
  v_order_owner_id uuid;
  v_order_product_id uuid;
  v_order_coupon_id uuid;
  v_profile public.profiles%ROWTYPE;
  v_order public.orders%ROWTYPE;
  v_balance_before bigint;
  v_balance_after bigint;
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

  v_balance_before := v_profile.balance;
  v_balance_after := v_balance_before + v_order.total_amount;

  UPDATE public.profiles
  SET balance = v_balance_after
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

-- ---------------------------------------------------------------------------
-- 5. Accurate Dashboard Stock Metrics across Key-Pool, Fixed-Auto & Manual/Service (ADM-BUG-01)
-- ---------------------------------------------------------------------------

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
        AND (
          (
            p.product_mode = 'paid_auto'
            AND COALESCE(p.product_specs ->> 'auto_delivery_kind', '') <> 'fixed'
            AND NOT COALESCE(p.allow_preorder, false)
            AND public.count_available_keys(p.id) = 0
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
            AND public.count_available_keys(p.id) <= p.low_stock_threshold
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

-- ---------------------------------------------------------------------------
-- 6. Order Keys Active Filter, Batch Keys RPC, Warranty Replacement RPC,
--    SQL User Summary Stats RPC & Atomic sold_count Increment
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
  v_order_status text;
  v_is_order_staff boolean;
BEGIN
  v_caller_id := auth.uid();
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

  IF NOT v_is_order_staff AND v_order_status <> 'completed' THEN
    RAISE EXCEPTION 'ALREADY_REFUNDED' USING ERRCODE = 'P0001';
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
    AND (v_is_order_staff OR pk.status = 'sold')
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
  revoked_at timestamptz
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_caller_id uuid := auth.uid();
  v_is_order_staff boolean := false;
BEGIN
  IF v_caller_id IS NULL THEN
    RAISE EXCEPTION 'UNAUTHORIZED' USING ERRCODE = 'P0001';
  END IF;

  IF p_order_ids IS NULL OR COALESCE(array_length(p_order_ids, 1), 0) = 0 THEN
    RETURN;
  END IF;

  v_is_order_staff := public.has_permission('manage_orders');

  RETURN QUERY
  SELECT
    pk.order_id,
    pk.id AS key_id,
    pk.key_value,
    pk.status,
    pk.sold_at,
    pk.revoked_at
  FROM public.product_keys pk
  JOIN public.orders o ON o.id = pk.order_id
  WHERE pk.order_id = ANY(p_order_ids)
    AND (
      v_is_order_staff
      OR (o.user_id = v_caller_id AND o.status = 'completed' AND pk.status = 'sold')
    )
  ORDER BY pk.created_at ASC, pk.seq ASC, pk.id ASC;
END;
$$;

REVOKE ALL ON FUNCTION public.get_my_orders_keys_batch(uuid[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_my_orders_keys_batch(uuid[]) TO authenticated, service_role;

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
  v_order public.orders%ROWTYPE;
  v_old_key public.product_keys%ROWTYPE;
  v_new_key public.product_keys%ROWTYPE;
  v_clean_reason text := left(btrim(COALESCE(p_reason, '')), 500);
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

  IF NOT public.is_admin() AND v_order.user_id = v_actor_id THEN
    RAISE EXCEPTION 'CANNOT_REFUND_OWN_ORDER' USING ERRCODE = '42501';
  END IF;

  IF v_order.status <> 'completed' THEN
    RAISE EXCEPTION 'ORDER_NOT_FOUND' USING ERRCODE = 'P0001';
  END IF;

  SELECT *
  INTO v_old_key
  FROM public.product_keys
  WHERE id = p_old_key_id
    AND order_id = p_order_id
    AND status = 'sold'
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'ORDER_NOT_FOUND' USING ERRCODE = 'P0001';
  END IF;

  SELECT *
  INTO v_new_key
  FROM public.product_keys
  WHERE product_id = v_order.product_id
    AND status = 'available'
  ORDER BY created_at ASC, seq ASC, id ASC
  LIMIT 1
  FOR UPDATE SKIP LOCKED;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'OUT_OF_STOCK' USING ERRCODE = 'P0001';
  END IF;

  UPDATE public.product_keys
  SET status = 'revoked',
      revoked_at = v_now
  WHERE id = v_old_key.id;

  UPDATE public.product_keys
  SET status = 'sold',
      order_id = v_order.id,
      sold_to = v_order.user_id,
      sold_at = v_now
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
GRANT EXECUTE ON FUNCTION public.admin_replace_order_key(uuid, uuid, text) TO authenticated;

CREATE OR REPLACE FUNCTION public.admin_get_users_summary_stats(p_user_ids uuid[])
RETURNS TABLE (
  user_id uuid,
  total_deposited_vnd bigint,
  total_spent_vnd bigint,
  completed_orders_count bigint,
  pending_orders_count bigint,
  total_orders_count bigint,
  open_tickets_count bigint
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF auth.uid() IS NULL OR NOT public.has_permission('manage_users') THEN
    RAISE EXCEPTION 'FORBIDDEN' USING ERRCODE = '42501';
  END IF;

  IF p_user_ids IS NULL OR COALESCE(array_length(p_user_ids, 1), 0) = 0 THEN
    RETURN;
  END IF;

  RETURN QUERY
  WITH target_users AS (
    SELECT DISTINCT u_id AS id
    FROM unnest(p_user_ids) AS u_id
  ),
  dep_agg AS (
    SELECT
      d.user_id,
      COALESCE(SUM(d.amount) FILTER (WHERE d.status = 'paid'), 0)::bigint AS deposited_vnd
    FROM public.deposits d
    WHERE d.user_id = ANY(p_user_ids)
    GROUP BY d.user_id
  ),
  ord_agg AS (
    SELECT
      o.user_id,
      COALESCE(SUM(o.total_amount) FILTER (WHERE o.status IN ('completed', 'pending_approval', 'in_progress')), 0)::bigint AS spent_vnd,
      COUNT(*) FILTER (WHERE o.status = 'completed')::bigint AS completed_cnt,
      COUNT(*) FILTER (WHERE o.status IN ('pending_approval', 'in_progress'))::bigint AS pending_cnt,
      COUNT(*)::bigint AS total_cnt
    FROM public.orders o
    WHERE o.user_id = ANY(p_user_ids)
    GROUP BY o.user_id
  ),
  tck_agg AS (
    SELECT
      t.user_id,
      COUNT(*) FILTER (WHERE t.status IN ('open', 'member_replied', 'staff_replied'))::bigint AS open_cnt
    FROM public.support_tickets t
    WHERE t.user_id = ANY(p_user_ids)
    GROUP BY t.user_id
  )
  SELECT
    tu.id AS user_id,
    COALESCE(da.deposited_vnd, 0)::bigint AS total_deposited_vnd,
    COALESCE(oa.spent_vnd, 0)::bigint AS total_spent_vnd,
    COALESCE(oa.completed_cnt, 0)::bigint AS completed_orders_count,
    COALESCE(oa.pending_cnt, 0)::bigint AS pending_orders_count,
    COALESCE(oa.total_cnt, 0)::bigint AS total_orders_count,
    COALESCE(ta.open_cnt, 0)::bigint AS open_tickets_count
  FROM target_users tu
  LEFT JOIN dep_agg da ON da.user_id = tu.id
  LEFT JOIN ord_agg oa ON oa.user_id = tu.id
  LEFT JOIN tck_agg ta ON ta.user_id = tu.id;
END;
$$;

REVOKE ALL ON FUNCTION public.admin_get_users_summary_stats(uuid[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_get_users_summary_stats(uuid[]) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.increment_product_sold_count(
  p_product_id uuid,
  p_delta integer DEFAULT 1
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  UPDATE public.products
  SET sold_count = GREATEST(0, sold_count + COALESCE(p_delta, 0))
  WHERE id = p_product_id;
END;
$$;

REVOKE ALL ON FUNCTION public.increment_product_sold_count(uuid, integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.increment_product_sold_count(uuid, integer) TO service_role;
