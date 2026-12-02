-- =============================================================================
-- Migration: 202612030016_v11_0_user_ux_leaderboard_and_wallet.sql
-- Purpose  : v11.0 User UX Overhaul:
--   1. Public anonymized Top Users leaderboard RPC (no email/balance PII).
--   2. Manual deposit RPC enforces even 10,000 VND denominations and generates a
--      random 9-digit numeric order code as transfer_note & user_note (ignoring
--      caller-supplied notes).
-- =============================================================================

-- ---------------------------------------------------------------------------
-- 1. Public Top Users Leaderboard RPC
-- ---------------------------------------------------------------------------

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
  LIMIT LEAST(12, GREATEST(1, COALESCE(p_limit, 6)));
$$;

REVOKE ALL ON FUNCTION public.get_public_top_users(integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_public_top_users(integer)
  TO anon, authenticated, service_role;

-- ---------------------------------------------------------------------------
-- 2. Manual VietQR Deposit: Even 10,000 VND Denominations & Random Numeric Code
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

  RETURN to_jsonb(v_inserted);
END;
$$;

REVOKE ALL ON FUNCTION public.create_manual_deposit_request(bigint, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.create_manual_deposit_request(bigint, text) TO authenticated;
