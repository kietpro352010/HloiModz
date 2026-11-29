-- HLoi Mods — pgTAP Specification for `supabase test db`
-- Note: Requires Docker + Supabase local stack (`supabase start` / `supabase test db`).
-- Local non-Docker equivalent runs in Vitest + @electric-sql/pglite (`supabase/tests/pglite/db-rls-rpc.test.ts`).

BEGIN;

SELECT plan(34);

-- 1. All 12 tables have RLS enabled
SELECT is(
  (
    SELECT COUNT(*)::int
    FROM pg_class c
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname = 'public'
      AND c.relkind = 'r'
      AND c.relrowsecurity = true
      AND c.relname IN (
        'profiles', 'categories', 'products', 'product_keys',
        'orders', 'deposits', 'wallet_transactions', 'reviews',
        'site_settings', 'music_tracks', 'admin_audit_logs', 'rate_limits'
      )
  ),
  12,
  'All 12 public tables must have Row Level Security enabled'
);

-- 2. Views exist
SELECT has_view('public', 'products_public', 'View products_public exists');
SELECT has_view('public', 'wallet_integrity', 'View wallet_integrity exists');

-- 3. products_public does not expose key_value
SELECT hasnt_column('public', 'products_public', 'key_value', 'products_public must never expose key_value');

-- 4. 3 RBAC helper functions exist
SELECT has_function('public', 'is_admin', ARRAY[]::text[], 'is_admin() exists');
SELECT has_function('public', 'is_staff_or_admin', ARRAY[]::text[], 'is_staff_or_admin() exists');
SELECT has_function('public', 'has_permission', ARRAY['text'], 'has_permission(text) exists');

-- 5. 6 Atomic RPC functions exist
SELECT has_function('public', 'purchase_product', ARRAY['uuid', 'integer', 'text'], 'purchase_product RPC exists');
SELECT has_function('public', 'credit_wallet_from_zalopay', ARRAY['text', 'text', 'bigint', 'jsonb'], 'credit_wallet_from_zalopay RPC exists');
SELECT has_function('public', 'admin_adjust_balance', ARRAY['uuid', 'bigint', 'text'], 'admin_adjust_balance RPC exists');
SELECT has_function('public', 'admin_refund_order', ARRAY['uuid', 'text', 'boolean'], 'admin_refund_order RPC exists');
SELECT has_function('public', 'get_my_order_keys', ARRAY['uuid'], 'get_my_order_keys RPC exists');
SELECT has_function('public', 'admin_import_keys', ARRAY['uuid', 'text[]'], 'admin_import_keys RPC exists');
SELECT has_function('public', 'admin_set_user_ban', ARRAY['uuid', 'boolean', 'text'], 'admin_set_user_ban RPC exists');
SELECT has_function('public', 'admin_update_user_role', ARRAY['uuid', 'text', 'jsonb', 'text'], 'admin_update_user_role RPC exists');
SELECT has_function('public', 'get_product_rating_summary', ARRAY['uuid'], 'get_product_rating_summary helper exists');
SELECT has_function('public', 'consume_rate_limit', ARRAY['text', 'integer', 'integer'], 'consume_rate_limit RPC exists');
SELECT has_function('public', 'get_admin_dashboard_metrics', ARRAY[]::text[], 'get_admin_dashboard_metrics RPC exists');
SELECT has_function('public', 'cancel_my_pending_deposit', ARRAY['uuid'], 'cancel_my_pending_deposit RPC exists');
SELECT has_function('public', 'bootstrap_initial_admin', ARRAY['uuid', 'text'], 'bootstrap_initial_admin RPC exists');
SELECT has_function('public', 'get_free_destination_code', ARRAY['text'], 'get_free_destination_code RPC exists');
SELECT has_function('public', 'admin_approve_manual_order', ARRAY['uuid', 'text[]', 'text'], 'admin_approve_manual_order RPC exists');
SELECT has_function('public', 'create_manual_deposit_request', ARRAY['bigint', 'text'], 'create_manual_deposit_request RPC exists');
SELECT has_function('public', 'admin_approve_manual_deposit', ARRAY['uuid', 'text'], 'admin_approve_manual_deposit RPC exists');
SELECT has_function('public', 'get_public_direct_code', ARRAY['uuid'], 'get_public_direct_code RPC exists');
SELECT has_function('public', 'admin_get_product_free_code', ARRAY['uuid'], 'admin_get_product_free_code RPC exists');
SELECT has_column('public', 'profiles', 'username', 'profiles table has username column');
SELECT has_function('public', 'bootstrap_default_admin_account', ARRAY['uuid'], 'bootstrap_default_admin_account RPC exists');

-- 6. Wallet integrity is clean initially & wallet_transactions has monotonic seq
SELECT has_column('public', 'wallet_transactions', 'seq', 'wallet_transactions has seq identity column');
SELECT col_not_null('public', 'wallet_transactions', 'seq', 'wallet_transactions.seq is NOT NULL');

SELECT is(
  (SELECT COUNT(*)::int FROM public.wallet_integrity),
  0,
  'wallet_integrity view has 0 anomalous rows initially'
);

-- 7. Staff financial RLS policies do not use blanket is_staff_or_admin()
SELECT is(
  (
    SELECT COUNT(*)::int
    FROM pg_policies
    WHERE schemaname = 'public'
      AND tablename IN ('orders', 'deposits', 'wallet_transactions')
      AND policyname LIKE '%_select_staff'
      AND qual LIKE '%is_staff_or_admin%'
  ),
  0,
  'Staff SELECT policies on orders, deposits, wallet_transactions must not use is_staff_or_admin()'
);

-- 8. reviews_insert_verified_buyer policy qualifies product_id and order_id against reviews
SELECT ok(
  EXISTS (
    SELECT 1
    FROM pg_policies
    WHERE schemaname = 'public'
      AND tablename = 'reviews'
      AND policyname = 'reviews_insert_verified_buyer'
      AND with_check LIKE '%reviews.product_id%'
      AND NOT (with_check LIKE '%o.product_id = o.product_id%')
  ),
  'reviews_insert_verified_buyer must qualify reviews.product_id rather than resolving to o.product_id'
);

-- 9. wallet_integrity view orders window function by seq rather than created_at
SELECT ok(
  pg_get_viewdef('public.wallet_integrity'::regclass, true) LIKE '%ORDER BY%seq%',
  'wallet_integrity orders LAG window by seq'
);

SELECT * FROM finish();
ROLLBACK;
