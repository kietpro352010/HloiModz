-- ===========================================================================
-- Migration: 202612010012_v7_3_audit_fixes.sql
-- Purpose  : v7.3 — Fix free maintenance leak, stale manual_bank 24h lock,
--            admin bonus withdrawal exploit, order notification order_code links,
--            and coupon.used_count restoration on refund / SLA cancellation.
-- ===========================================================================

-- ---------------------------------------------------------------------------
-- 1. Enforce is_on_sale & non-maintenance on free_direct & /free/[slug]
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.get_public_direct_code(p_product_id uuid)
RETURNS text
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT p.free_public_code
  FROM public.products p
  WHERE p.id = p_product_id
    AND p.product_mode = 'free_direct'
    AND p.is_visible = true
    AND p.is_on_sale = true
    AND COALESCE(p.operational_status, 'working') <> 'maintenance'
  LIMIT 1;
$$;

REVOKE ALL ON FUNCTION public.get_public_direct_code(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_public_direct_code(uuid) TO anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION public.get_free_destination_code(p_slug text)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_clean_slug text;
  v_product public.products%ROWTYPE;
BEGIN
  v_clean_slug := btrim(COALESCE(p_slug, ''));
  IF v_clean_slug = '' THEN
    RETURN jsonb_build_object('found', false);
  END IF;

  SELECT *
  INTO v_product
  FROM public.products
  WHERE slug = v_clean_slug
    AND is_visible = true
    AND is_on_sale = true
    AND COALESCE(operational_status, 'working') <> 'maintenance'
    AND product_mode IN ('free_link', 'free_direct');

  IF NOT FOUND THEN
    RETURN jsonb_build_object('found', false);
  END IF;

  RETURN jsonb_build_object(
    'found', true,
    'id', v_product.id,
    'name', v_product.name,
    'slug', v_product.slug,
    'product_mode', v_product.product_mode,
    'code', v_product.free_public_code,
    'instruction', v_product.free_instruction,
    'bypass_url', v_product.bypass_url
  );
END;
$$;

REVOKE ALL ON FUNCTION public.get_free_destination_code(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_free_destination_code(text) TO anon, authenticated, service_role;

-- ---------------------------------------------------------------------------
-- 2. Auto-expire stale 24h manual_bank pending deposits before checking cap
-- ---------------------------------------------------------------------------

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

-- ---------------------------------------------------------------------------
-- 3. Prevent unspent admin_credit bonus withdrawal exploit
-- ---------------------------------------------------------------------------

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
  v_admin_bonus bigint := 0;
  v_net_spent bigint := 0;
  v_unspent_bonus bigint := 0;
  v_withdrawable bigint := 0;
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

  SELECT
    GREATEST(
      0::bigint,
      COALESCE(
        SUM(
          CASE
            WHEN wt.type IN ('admin_credit', 'admin_debit') THEN wt.amount
            ELSE 0
          END
        ),
        0
      )::bigint
    ),
    GREATEST(
      0::bigint,
      (
        COALESCE(SUM(CASE WHEN wt.type = 'purchase' THEN -wt.amount ELSE 0 END), 0)
        - COALESCE(SUM(CASE WHEN wt.type = 'refund' THEN wt.amount ELSE 0 END), 0)
      )::bigint
    )
  INTO v_admin_bonus, v_net_spent
  FROM public.wallet_transactions wt
  WHERE wt.user_id = v_user_id;

  v_unspent_bonus := GREATEST(0::bigint, v_admin_bonus - v_net_spent);
  v_withdrawable := GREATEST(0::bigint, v_profile.balance - v_unspent_bonus);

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

-- ---------------------------------------------------------------------------
-- 4. Use order_code in user_notifications.href & restore coupons.used_count
--    on admin_refund_order / cancel_overdue_service_order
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
    '/orders/' || v_order.order_code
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
    '/orders/' || v_order.order_code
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
