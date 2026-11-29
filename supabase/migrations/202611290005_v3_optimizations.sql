-- HLoi Mods — Migration 0005: v3 Performance Optimizations, Admin Metrics, Deposit Cancel & Admin Bootstrap
-- Safe additive migration preserving all existing v1-v2 security boundaries and RPC contracts.

-- ---------------------------------------------------------------------------
-- 1. Partial Indexes for FIFO Key Allocation & Visible Product Rating Summary
-- ---------------------------------------------------------------------------

CREATE INDEX IF NOT EXISTS idx_product_keys_available_fifo
  ON public.product_keys (product_id, created_at ASC, id ASC)
  WHERE status = 'available';

CREATE INDEX IF NOT EXISTS idx_reviews_product_visible_rating
  ON public.reviews (product_id, rating)
  WHERE is_visible = true;

-- ---------------------------------------------------------------------------
-- 2. Narrow Rating Summary Helper & Optimized products_public View
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.get_product_rating_summary(p_product_id uuid)
RETURNS TABLE (
  avg_rating double precision,
  review_count integer
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT
    COALESCE(ROUND(AVG(r.rating)::numeric, 2)::double precision, 0::double precision) AS avg_rating,
    COUNT(r.id)::integer AS review_count
  FROM public.reviews r
  WHERE r.product_id = p_product_id
    AND r.is_visible = true;
$$;

REVOKE ALL ON FUNCTION public.get_product_rating_summary(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_product_rating_summary(uuid) TO anon, authenticated, service_role;

-- Append new columns at the end to satisfy CREATE OR REPLACE VIEW column order rules.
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
  stock.available_keys,
  (p.is_on_sale AND stock.available_keys >= 1) AS in_stock,
  p.created_at,
  p.updated_at,
  COALESCE(rev.avg_rating, 0::double precision) AS avg_rating,
  COALESCE(rev.review_count, 0)::integer AS review_count
FROM public.products p
CROSS JOIN LATERAL (
  SELECT public.count_available_keys(p.id) AS available_keys
) stock
CROSS JOIN LATERAL public.get_product_rating_summary(p.id) rev;

GRANT SELECT ON public.products_public TO anon, authenticated, service_role;

-- ---------------------------------------------------------------------------
-- 3. Single-RTT Atomic Rate-Limit RPC (Postgres fallback)
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.consume_rate_limit(
  p_key text,
  p_limit integer,
  p_window_seconds integer
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_now timestamptz := now();
  v_clean_key text;
  v_safe_limit integer;
  v_safe_window integer;
  v_window_start timestamptz;
  v_count integer;
BEGIN
  v_clean_key := btrim(COALESCE(p_key, ''));
  IF v_clean_key = '' THEN
    RAISE EXCEPTION 'INVALID_RATE_LIMIT_KEY' USING ERRCODE = 'P0001';
  END IF;

  v_safe_limit := GREATEST(1, COALESCE(p_limit, 1));
  v_safe_window := GREATEST(1, COALESCE(p_window_seconds, 60));

  INSERT INTO public.rate_limits (key, window_start, count)
  VALUES (v_clean_key, v_now, 1)
  ON CONFLICT (key) DO UPDATE
  SET
    count = CASE
      WHEN public.rate_limits.window_start + make_interval(secs => v_safe_window) <= v_now
        THEN 1
      ELSE public.rate_limits.count + 1
    END,
    window_start = CASE
      WHEN public.rate_limits.window_start + make_interval(secs => v_safe_window) <= v_now
        THEN v_now
      ELSE public.rate_limits.window_start
    END
  RETURNING window_start, count
  INTO v_window_start, v_count;

  RETURN jsonb_build_object(
    'allowed', v_count <= v_safe_limit,
    'remaining', GREATEST(0, v_safe_limit - v_count),
    'reset_at', v_window_start + make_interval(secs => v_safe_window)
  );
END;
$$;

REVOKE ALL ON FUNCTION public.consume_rate_limit(text, integer, integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.consume_rate_limit(text, integer, integer) TO service_role;

-- ---------------------------------------------------------------------------
-- 4. SQL-Aggregated Admin Dashboard Metrics RPC (No 1000-row PostgREST cap)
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
  v_completed_orders_count bigint := 0;
  v_refunded_orders_count bigint := 0;
  v_total_deposits_paid bigint := 0;
  v_pending_deposits_count bigint := 0;
  v_failed_deposits_count bigint := 0;
  v_active_products_count bigint := 0;
  v_out_of_stock_products_count bigint := 0;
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
    COALESCE(SUM(CASE WHEN status = 'completed' THEN total_amount ELSE 0 END), 0)::bigint,
    COUNT(*) FILTER (WHERE status = 'completed')::bigint,
    COUNT(*) FILTER (WHERE status = 'refunded')::bigint
  INTO
    v_total_revenue,
    v_completed_orders_count,
    v_refunded_orders_count
  FROM public.orders;

  SELECT
    COALESCE(SUM(CASE WHEN status = 'paid' THEN amount ELSE 0 END), 0)::bigint,
    COUNT(*) FILTER (WHERE status = 'pending')::bigint,
    COUNT(*) FILTER (WHERE status = 'failed')::bigint
  INTO
    v_total_deposits_paid,
    v_pending_deposits_count,
    v_failed_deposits_count
  FROM public.deposits;

  SELECT
    COUNT(*) FILTER (WHERE p.is_visible AND p.is_on_sale)::bigint,
    COUNT(*) FILTER (
      WHERE p.is_visible AND p.is_on_sale AND public.count_available_keys(p.id) = 0
    )::bigint
  INTO
    v_active_products_count,
    v_out_of_stock_products_count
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
    WHERE o.status = 'completed'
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
    'completed_orders_count', v_completed_orders_count,
    'refunded_orders_count', v_refunded_orders_count,
    'total_deposits_paid', v_total_deposits_paid,
    'pending_deposits_count', v_pending_deposits_count,
    'failed_deposits_count', v_failed_deposits_count,
    'active_products_count', v_active_products_count,
    'out_of_stock_products_count', v_out_of_stock_products_count,
    'registered_users_count', v_registered_users_count,
    'banned_users_count', v_banned_users_count,
    'daily_series', v_daily_series
  );
END;
$$;

REVOKE ALL ON FUNCTION public.get_admin_dashboard_metrics() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_admin_dashboard_metrics() TO authenticated, service_role;

-- ---------------------------------------------------------------------------
-- 5. Member Self-Service Pending Deposit Cancellation RPC
-- ---------------------------------------------------------------------------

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
GRANT EXECUTE ON FUNCTION public.cancel_my_pending_deposit(uuid) TO authenticated;

-- ---------------------------------------------------------------------------
-- 6. Atomic First-Admin Bootstrap RPC (Advisory-Locked, Zero-Admin Guarded)
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.bootstrap_initial_admin(
  p_user_id uuid,
  p_expected_email text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_profile public.profiles%ROWTYPE;
BEGIN
  PERFORM pg_advisory_xact_lock(hashtext('hloi_initial_admin_bootstrap'));

  IF p_user_id IS NULL OR p_expected_email IS NULL OR btrim(p_expected_email) = '' THEN
    RETURN jsonb_build_object('promoted', false, 'reason', 'INVALID_INPUT');
  END IF;

  IF EXISTS (SELECT 1 FROM public.profiles WHERE role = 'admin') THEN
    RETURN jsonb_build_object('promoted', false, 'reason', 'ADMIN_ALREADY_EXISTS');
  END IF;

  SELECT *
  INTO v_profile
  FROM public.profiles
  WHERE id = p_user_id
    AND lower(btrim(email)) = lower(btrim(p_expected_email))
    AND is_banned = false
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('promoted', false, 'reason', 'PROFILE_NOT_MATCHED');
  END IF;

  UPDATE public.profiles
  SET role = 'admin'
  WHERE id = p_user_id;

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
    p_user_id,
    'initial_admin_bootstrap',
    'profile',
    p_user_id::text,
    jsonb_build_object('role', v_profile.role),
    jsonb_build_object('role', 'admin'),
    'Tự động cấp quyền Admin khởi tạo đầu tiên qua INITIAL_ADMIN_EMAIL / bootstrap script'
  );

  RETURN jsonb_build_object(
    'promoted', true,
    'user_id', p_user_id,
    'email', v_profile.email
  );
END;
$$;

REVOKE ALL ON FUNCTION public.bootstrap_initial_admin(uuid, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.bootstrap_initial_admin(uuid, text) TO service_role;
