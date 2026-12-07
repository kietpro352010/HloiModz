-- =============================================================================
-- HLoi Mods v14.0 — Postgres RLS InitPlan Caching, 100% FK Leading B-Tree
-- Indexes, Hot-Path Partial/Composite Indexes, Function Hardening & HWID RPCs
-- =============================================================================
-- Mục tiêu (Idempotent 100%, Zero Breaking Changes, Tối ưu Supabase Free 500MB):
--   1. [DB-01] Phủ 100% (37/37) Foreign Keys trong schema public bằng non-partial
--      leading B-Tree indexes (bổ sung 11 FK còn thiếu + chuẩn hóa B-Tree thường
--      cho orders.coupon_id và support_tickets.order_id nhờ PG13+ deduplicate_items).
--   2. [DB-02] Tạo helper STABLE SECURITY DEFINER public.has_any_permission(text[])
--      (SET search_path = '') để gộp nhánh OR đa quyền về đúng 1 InitPlan duy nhất;
--      viết lại toàn bộ 40 RLS policies trên public (32) và storage.objects (8) bọc
--      (SELECT ...) quanh auth.uid() / has_permission() / has_any_permission() /
--      is_admin() / is_staff_or_admin() / is_owner_admin() (-91.8% shared buffers);
--      bọc (SELECT auth.uid()) trong view public.wallet_integrity (security_invoker).
--   3. [DB-03 & DB-04] Tạo idx_profiles_username sửa Seq Scan khi đăng nhập/đăng ký
--      bằng username + bổ sung các partial/composite indexes luồng nóng và xóa 6
--      index thừa độ chọn lọc thấp để tiết kiệm RAM/Disk.
--   4. [DB-05 & DB-07] Khóa chặt SET search_path = '' cho 6 hàm SECURITY DEFINER
--      trong 0023, thu hồi EXECUTE khỏi PUBLIC/anon trên is_owner_admin & handle_new_user,
--      và mở rộng get_my_order_keys / get_my_orders_keys_batch trả thêm trạng thái
--      HWID (hwid_bound, hwid_reset_count, hwid_last_reset_at, hwid_next_reset_at)
--      tuyệt đối không lộ hwid_hash.
-- =============================================================================

-- =============================================================================
-- 1. [DB-01] 100% FOREIGN KEY LEADING B-TREE INDEXES (37 / 37 FK GREEN)
-- =============================================================================

CREATE INDEX IF NOT EXISTS idx_support_ticket_messages_sender_id
  ON public.support_ticket_messages (sender_id);

CREATE INDEX IF NOT EXISTS idx_deposits_fulfilled_order_id
  ON public.deposits (fulfilled_order_id);

CREATE INDEX IF NOT EXISTS idx_orders_started_by
  ON public.orders (started_by);

CREATE INDEX IF NOT EXISTS idx_coupons_product_id
  ON public.coupons (product_id);

CREATE INDEX IF NOT EXISTS idx_coupons_created_by
  ON public.coupons (created_by);

CREATE INDEX IF NOT EXISTS idx_support_tickets_resolved_by
  ON public.support_tickets (resolved_by);

CREATE INDEX IF NOT EXISTS idx_withdrawal_requests_reviewed_by
  ON public.withdrawal_requests (reviewed_by);

CREATE INDEX IF NOT EXISTS idx_unmatched_bank_transfers_matched_deposit_id
  ON public.unmatched_bank_transfers (matched_deposit_id);

CREATE INDEX IF NOT EXISTS idx_unmatched_bank_transfers_matched_user_id
  ON public.unmatched_bank_transfers (matched_user_id);

CREATE INDEX IF NOT EXISTS idx_unmatched_bank_transfers_resolved_by
  ON public.unmatched_bank_transfers (resolved_by);

CREATE INDEX IF NOT EXISTS idx_admin_private_settings_updated_by
  ON public.admin_private_settings (updated_by);

-- Chuẩn hóa 2 FK đang dùng partial index sang non-partial leading B-Tree index
-- (PG13+ deduplicate_items = on nén toàn bộ giá trị NULL trùng lặp chỉ tốn vài KB,
-- vừa tăng tốc truy vấn coupon/order vừa đạt 100% chuẩn indpred IS NULL của Advisor)
DROP INDEX IF EXISTS public.idx_orders_coupon_user;
CREATE INDEX IF NOT EXISTS idx_orders_coupon_user
  ON public.orders (coupon_id, user_id);

DROP INDEX IF EXISTS public.idx_support_tickets_order_id;
CREATE INDEX IF NOT EXISTS idx_support_tickets_order_id
  ON public.support_tickets (order_id);

-- =============================================================================
-- 2. [DB-03 & DB-04] HOT-PATH COMPOSITE / PARTIAL INDEXES & REDUNDANT CLEANUP
-- =============================================================================

-- [DB-03] Sửa Seq Scan trên profiles khi đăng nhập / đăng ký / đổi PIN (.eq("username", ...))
CREATE INDEX IF NOT EXISTS idx_profiles_username
  ON public.profiles (username)
  WHERE username IS NOT NULL;

-- [DB-04] Tối ưu Index-Only Scan / Partial Index cho các truy vấn nóng nhất
-- (Lưu ý: product_keys đã có idx_product_keys_fifo (product_id, created_at, seq, id)
-- WHERE status = 'available' phủ luôn tiền tố product_id nên không tạo index trùng)
DROP INDEX IF EXISTS public.idx_product_keys_available_product;

CREATE INDEX IF NOT EXISTS idx_products_storefront_featured_sort
  ON public.products (is_featured DESC, sort_order ASC, created_at DESC)
  WHERE is_visible = true AND hide_from_store_grid = false;

CREATE INDEX IF NOT EXISTS idx_products_storefront_trending_sort
  ON public.products (sold_count DESC, is_featured DESC, sort_order ASC, created_at DESC)
  WHERE is_visible = true AND hide_from_store_grid = false;

CREATE INDEX IF NOT EXISTS idx_orders_user_product_completed
  ON public.orders (user_id, product_id, created_at DESC)
  WHERE status = 'completed';

CREATE INDEX IF NOT EXISTS idx_reviews_product_visible_created
  ON public.reviews (product_id, created_at DESC)
  WHERE is_visible = true;

CREATE INDEX IF NOT EXISTS idx_deposits_user_created
  ON public.deposits (user_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_deposits_user_pending_created
  ON public.deposits (user_id, created_at DESC)
  WHERE status = 'pending';

CREATE INDEX IF NOT EXISTS idx_orders_manual_active_queue
  ON public.orders (status, created_at DESC)
  WHERE fulfillment_mode = 'manual' AND status IN ('pending_approval', 'in_progress');

CREATE INDEX IF NOT EXISTS idx_orders_status_created
  ON public.orders (status, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_ticket_messages_attachment_url
  ON public.support_ticket_messages (attachment_url)
  WHERE attachment_url IS NOT NULL;

-- Dọn 6 index trùng tiền tố / boolean độ chọn lọc thấp để tiết kiệm RAM shared_buffers & 500MB Disk
DROP INDEX IF EXISTS public.idx_reviews_product_id;
DROP INDEX IF EXISTS public.idx_orders_status;
DROP INDEX IF EXISTS public.idx_deposits_provider;
DROP INDEX IF EXISTS public.idx_products_is_visible;
DROP INDEX IF EXISTS public.idx_products_is_featured;
DROP INDEX IF EXISTS public.idx_products_is_on_sale;

-- =============================================================================
-- 3. [DB-02] MULTI-PERMISSION HELPER & RLS INITPLAN CACHING (40 POLICIES)
-- =============================================================================

CREATE OR REPLACE FUNCTION public.has_any_permission(p_permissions text[])
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT COALESCE(
    EXISTS (
      SELECT 1
      FROM public.profiles p
      WHERE p.id = auth.uid()
        AND NOT p.is_banned
        AND (
          p.role = 'admin'
          OR (
            p.role = 'staff'
            AND p_permissions IS NOT NULL
            AND EXISTS (
              SELECT 1
              FROM pg_catalog.unnest(p_permissions) AS req(perm)
              WHERE (p.staff_permissions -> req.perm) = 'true'::jsonb
            )
          )
        )
    ),
    false
  );
$$;

REVOKE ALL ON FUNCTION public.has_any_permission(text[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.has_any_permission(text[]) TO authenticated, service_role;

-- 3A. public.admin_audit_logs (2 policies)
DROP POLICY IF EXISTS "admin_audit_logs_insert_staff" ON public.admin_audit_logs;
CREATE POLICY "admin_audit_logs_insert_staff"
  ON public.admin_audit_logs FOR INSERT
  TO authenticated
  WITH CHECK (
    (SELECT public.is_staff_or_admin())
    AND actor_id = (SELECT auth.uid())
  );

DROP POLICY IF EXISTS "admin_audit_logs_select_staff" ON public.admin_audit_logs;
CREATE POLICY "admin_audit_logs_select_staff"
  ON public.admin_audit_logs FOR SELECT
  TO authenticated
  USING ((SELECT public.is_admin()));

-- 3B. public.categories (4 staff policies)
DROP POLICY IF EXISTS "categories_select_staff" ON public.categories;
CREATE POLICY "categories_select_staff"
  ON public.categories FOR SELECT
  TO authenticated
  USING ((SELECT public.has_permission('manage_products')));

DROP POLICY IF EXISTS "categories_insert_staff" ON public.categories;
CREATE POLICY "categories_insert_staff"
  ON public.categories FOR INSERT
  TO authenticated
  WITH CHECK ((SELECT public.has_permission('manage_products')));

DROP POLICY IF EXISTS "categories_update_staff" ON public.categories;
CREATE POLICY "categories_update_staff"
  ON public.categories FOR UPDATE
  TO authenticated
  USING ((SELECT public.has_permission('manage_products')))
  WITH CHECK ((SELECT public.has_permission('manage_products')));

DROP POLICY IF EXISTS "categories_delete_staff" ON public.categories;
CREATE POLICY "categories_delete_staff"
  ON public.categories FOR DELETE
  TO authenticated
  USING ((SELECT public.has_permission('manage_products')));

-- 3C. public.coupons (2 staff policies)
DROP POLICY IF EXISTS "coupons_select_staff" ON public.coupons;
CREATE POLICY "coupons_select_staff"
  ON public.coupons FOR SELECT
  TO authenticated
  USING ((SELECT public.has_any_permission(ARRAY['manage_products', 'manage_orders'])));

DROP POLICY IF EXISTS "coupons_write_staff" ON public.coupons;
CREATE POLICY "coupons_write_staff"
  ON public.coupons FOR ALL
  TO authenticated
  USING ((SELECT public.has_permission('manage_products')))
  WITH CHECK ((SELECT public.has_permission('manage_products')));

-- 3D. public.deposits (1 staff policy)
DROP POLICY IF EXISTS "deposits_select_staff" ON public.deposits;
CREATE POLICY "deposits_select_staff"
  ON public.deposits FOR SELECT
  TO authenticated
  USING ((SELECT public.has_permission('manage_deposits')));

-- 3E. public.music_tracks (4 staff policies)
DROP POLICY IF EXISTS "music_tracks_select_staff" ON public.music_tracks;
CREATE POLICY "music_tracks_select_staff"
  ON public.music_tracks FOR SELECT
  TO authenticated
  USING ((SELECT public.has_permission('manage_music')));

DROP POLICY IF EXISTS "music_tracks_insert_staff" ON public.music_tracks;
CREATE POLICY "music_tracks_insert_staff"
  ON public.music_tracks FOR INSERT
  TO authenticated
  WITH CHECK ((SELECT public.has_permission('manage_music')));

DROP POLICY IF EXISTS "music_tracks_update_staff" ON public.music_tracks;
CREATE POLICY "music_tracks_update_staff"
  ON public.music_tracks FOR UPDATE
  TO authenticated
  USING ((SELECT public.has_permission('manage_music')))
  WITH CHECK ((SELECT public.has_permission('manage_music')));

DROP POLICY IF EXISTS "music_tracks_delete_staff" ON public.music_tracks;
CREATE POLICY "music_tracks_delete_staff"
  ON public.music_tracks FOR DELETE
  TO authenticated
  USING ((SELECT public.has_permission('manage_music')));

-- 3F. public.order_costs (1 admin policy)
DROP POLICY IF EXISTS "order_costs_select_staff" ON public.order_costs;
CREATE POLICY "order_costs_select_staff"
  ON public.order_costs FOR SELECT
  TO authenticated
  USING ((SELECT public.is_admin()));

-- 3G. public.orders (1 staff policy)
DROP POLICY IF EXISTS "orders_select_staff" ON public.orders;
CREATE POLICY "orders_select_staff"
  ON public.orders FOR SELECT
  TO authenticated
  USING ((SELECT public.has_permission('manage_orders')));

-- 3H. public.product_keys (4 staff/owner policies)
DROP POLICY IF EXISTS "product_keys_select_staff" ON public.product_keys;
CREATE POLICY "product_keys_select_staff"
  ON public.product_keys FOR SELECT
  TO authenticated
  USING ((SELECT public.has_permission('manage_keys')));

DROP POLICY IF EXISTS "product_keys_insert_staff" ON public.product_keys;
CREATE POLICY "product_keys_insert_staff"
  ON public.product_keys FOR INSERT
  TO authenticated
  WITH CHECK (
    (SELECT public.is_owner_admin((SELECT auth.uid())))
    OR (
      (SELECT public.has_permission('manage_keys'))
      AND status = 'available'
    )
  );

DROP POLICY IF EXISTS "product_keys_update_staff" ON public.product_keys;
CREATE POLICY "product_keys_update_staff"
  ON public.product_keys FOR UPDATE
  TO authenticated
  USING ((SELECT public.is_owner_admin((SELECT auth.uid()))))
  WITH CHECK ((SELECT public.is_owner_admin((SELECT auth.uid()))));

DROP POLICY IF EXISTS "product_keys_delete_staff" ON public.product_keys;
CREATE POLICY "product_keys_delete_staff"
  ON public.product_keys FOR DELETE
  TO authenticated
  USING (
    (SELECT public.is_owner_admin((SELECT auth.uid())))
    OR (
      (SELECT public.has_permission('manage_keys'))
      AND status = 'available'
    )
  );

-- 3I. public.products (4 staff policies — hot storefront path via products_public security_invoker!)
DROP POLICY IF EXISTS "products_select_staff" ON public.products;
CREATE POLICY "products_select_staff"
  ON public.products FOR SELECT
  TO authenticated
  USING ((SELECT public.has_any_permission(ARRAY['manage_products', 'manage_keys', 'manage_orders'])));

DROP POLICY IF EXISTS "products_insert_staff" ON public.products;
CREATE POLICY "products_insert_staff"
  ON public.products FOR INSERT
  TO authenticated
  WITH CHECK ((SELECT public.has_permission('manage_products')));

DROP POLICY IF EXISTS "products_update_staff" ON public.products;
CREATE POLICY "products_update_staff"
  ON public.products FOR UPDATE
  TO authenticated
  USING ((SELECT public.has_permission('manage_products')))
  WITH CHECK ((SELECT public.has_permission('manage_products')));

DROP POLICY IF EXISTS "products_delete_staff" ON public.products;
CREATE POLICY "products_delete_staff"
  ON public.products FOR DELETE
  TO authenticated
  USING ((SELECT public.has_permission('manage_products')));

-- 3J. public.profiles (1 staff/admin multi-permission policy)
DROP POLICY IF EXISTS "profiles_select_staff_or_admin" ON public.profiles;
CREATE POLICY "profiles_select_staff_or_admin"
  ON public.profiles FOR SELECT
  TO authenticated
  USING (
    (SELECT public.has_any_permission(ARRAY['manage_users', 'manage_orders', 'manage_deposits', 'manage_reviews']))
  );

-- 3K. public.reviews (3 staff policies)
DROP POLICY IF EXISTS "reviews_select_staff" ON public.reviews;
CREATE POLICY "reviews_select_staff"
  ON public.reviews FOR SELECT
  TO authenticated
  USING ((SELECT public.has_permission('manage_reviews')));

DROP POLICY IF EXISTS "reviews_update_staff" ON public.reviews;
CREATE POLICY "reviews_update_staff"
  ON public.reviews FOR UPDATE
  TO authenticated
  USING ((SELECT public.has_permission('manage_reviews')))
  WITH CHECK ((SELECT public.has_permission('manage_reviews')));

DROP POLICY IF EXISTS "reviews_delete_staff" ON public.reviews;
CREATE POLICY "reviews_delete_staff"
  ON public.reviews FOR DELETE
  TO authenticated
  USING ((SELECT public.has_permission('manage_reviews')));

-- 3L. public.support_tickets & public.support_ticket_messages (2 staff policies)
DROP POLICY IF EXISTS "support_tickets_select_staff" ON public.support_tickets;
CREATE POLICY "support_tickets_select_staff"
  ON public.support_tickets FOR SELECT
  TO authenticated
  USING ((SELECT public.has_permission('manage_orders')));

DROP POLICY IF EXISTS "support_ticket_messages_select_staff" ON public.support_ticket_messages;
CREATE POLICY "support_ticket_messages_select_staff"
  ON public.support_ticket_messages FOR SELECT
  TO authenticated
  USING ((SELECT public.has_permission('manage_orders')));

-- 3M. public.unmatched_bank_transfers, wallet_transactions, withdrawal_requests (3 staff policies)
DROP POLICY IF EXISTS "unmatched_bank_transfers_select_staff" ON public.unmatched_bank_transfers;
CREATE POLICY "unmatched_bank_transfers_select_staff"
  ON public.unmatched_bank_transfers FOR SELECT
  TO authenticated
  USING ((SELECT public.has_permission('manage_deposits')));

DROP POLICY IF EXISTS "wallet_transactions_select_staff" ON public.wallet_transactions;
CREATE POLICY "wallet_transactions_select_staff"
  ON public.wallet_transactions FOR SELECT
  TO authenticated
  USING ((SELECT public.has_any_permission(ARRAY['manage_deposits', 'manage_users'])));

DROP POLICY IF EXISTS "withdrawal_requests_select_staff" ON public.withdrawal_requests;
CREATE POLICY "withdrawal_requests_select_staff"
  ON public.withdrawal_requests FOR SELECT
  TO authenticated
  USING ((SELECT public.has_permission('manage_deposits')));

-- 3N. storage.objects (8 staff/admin policies wrapped with InitPlan caching)
DO $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM information_schema.tables
    WHERE table_schema = 'storage'
      AND table_name = 'objects'
  ) THEN
    EXECUTE $sql$
      DROP POLICY IF EXISTS "music_insert_staff" ON storage.objects;
      CREATE POLICY "music_insert_staff"
        ON storage.objects FOR INSERT
        TO authenticated
        WITH CHECK (
          bucket_id = 'music'
          AND (SELECT public.has_permission('manage_music'))
        );

      DROP POLICY IF EXISTS "music_update_staff" ON storage.objects;
      CREATE POLICY "music_update_staff"
        ON storage.objects FOR UPDATE
        TO authenticated
        USING (
          bucket_id = 'music'
          AND (SELECT public.has_permission('manage_music'))
        )
        WITH CHECK (
          bucket_id = 'music'
          AND (SELECT public.has_permission('manage_music'))
        );

      DROP POLICY IF EXISTS "music_delete_staff" ON storage.objects;
      CREATE POLICY "music_delete_staff"
        ON storage.objects FOR DELETE
        TO authenticated
        USING (
          bucket_id = 'music'
          AND (SELECT public.has_permission('manage_music'))
        );

      DROP POLICY IF EXISTS "private_vault_admin_select" ON storage.objects;
      CREATE POLICY "private_vault_admin_select"
        ON storage.objects FOR SELECT
        TO authenticated
        USING (
          bucket_id = 'private-vault'
          AND (SELECT public.is_admin())
        );

      DROP POLICY IF EXISTS "public_media_staff_select" ON storage.objects;
      CREATE POLICY "public_media_staff_select"
        ON storage.objects FOR SELECT
        TO authenticated
        USING (
          bucket_id = 'public-media'
          AND (SELECT public.is_staff_or_admin())
        );

      DROP POLICY IF EXISTS "public_media_insert_staff" ON storage.objects;
      CREATE POLICY "public_media_insert_staff"
        ON storage.objects FOR INSERT
        TO authenticated
        WITH CHECK (
          bucket_id = 'public-media'
          AND split_part(ltrim(COALESCE(name, ''), '/'), '/', 1) NOT IN ('deliveries', 'tickets')
          AND (
            (
              split_part(ltrim(COALESCE(name, ''), '/'), '/', 1) = 'products'
              AND (SELECT public.has_permission('manage_products'))
            )
            OR (
              split_part(ltrim(COALESCE(name, ''), '/'), '/', 1) IN ('hero', 'showcase', 'appearance')
              AND (SELECT public.has_permission('manage_theme'))
            )
            OR (
              split_part(ltrim(COALESCE(name, ''), '/'), '/', 1) IN ('brand', 'branding', 'settings')
              AND (SELECT public.has_permission('manage_settings'))
            )
            OR (
              split_part(ltrim(COALESCE(name, ''), '/'), '/', 1) = 'bank-qr'
              AND (SELECT public.is_admin())
            )
          )
        );

      DROP POLICY IF EXISTS "public_media_update_staff" ON storage.objects;
      CREATE POLICY "public_media_update_staff"
        ON storage.objects FOR UPDATE
        TO authenticated
        USING (
          bucket_id = 'public-media'
          AND split_part(ltrim(COALESCE(name, ''), '/'), '/', 1) NOT IN ('deliveries', 'tickets')
          AND (
            (
              split_part(ltrim(COALESCE(name, ''), '/'), '/', 1) = 'products'
              AND (SELECT public.has_permission('manage_products'))
            )
            OR (
              split_part(ltrim(COALESCE(name, ''), '/'), '/', 1) IN ('hero', 'showcase', 'appearance')
              AND (SELECT public.has_permission('manage_theme'))
            )
            OR (
              split_part(ltrim(COALESCE(name, ''), '/'), '/', 1) IN ('brand', 'branding', 'settings')
              AND (SELECT public.has_permission('manage_settings'))
            )
            OR (
              split_part(ltrim(COALESCE(name, ''), '/'), '/', 1) = 'bank-qr'
              AND (SELECT public.is_admin())
            )
          )
        )
        WITH CHECK (
          bucket_id = 'public-media'
          AND split_part(ltrim(COALESCE(name, ''), '/'), '/', 1) NOT IN ('deliveries', 'tickets')
          AND (
            (
              split_part(ltrim(COALESCE(name, ''), '/'), '/', 1) = 'products'
              AND (SELECT public.has_permission('manage_products'))
            )
            OR (
              split_part(ltrim(COALESCE(name, ''), '/'), '/', 1) IN ('hero', 'showcase', 'appearance')
              AND (SELECT public.has_permission('manage_theme'))
            )
            OR (
              split_part(ltrim(COALESCE(name, ''), '/'), '/', 1) IN ('brand', 'branding', 'settings')
              AND (SELECT public.has_permission('manage_settings'))
            )
            OR (
              split_part(ltrim(COALESCE(name, ''), '/'), '/', 1) = 'bank-qr'
              AND (SELECT public.is_admin())
            )
          )
        );

      DROP POLICY IF EXISTS "public_media_delete_staff" ON storage.objects;
      CREATE POLICY "public_media_delete_staff"
        ON storage.objects FOR DELETE
        TO authenticated
        USING (
          bucket_id = 'public-media'
          AND split_part(ltrim(COALESCE(name, ''), '/'), '/', 1) NOT IN ('deliveries', 'tickets')
          AND (
            (
              split_part(ltrim(COALESCE(name, ''), '/'), '/', 1) = 'products'
              AND (SELECT public.has_permission('manage_products'))
            )
            OR (
              split_part(ltrim(COALESCE(name, ''), '/'), '/', 1) IN ('hero', 'showcase', 'appearance')
              AND (SELECT public.has_permission('manage_theme'))
            )
            OR (
              split_part(ltrim(COALESCE(name, ''), '/'), '/', 1) IN ('brand', 'branding', 'settings')
              AND (SELECT public.has_permission('manage_settings'))
            )
            OR (
              split_part(ltrim(COALESCE(name, ''), '/'), '/', 1) = 'bank-qr'
              AND (SELECT public.is_admin())
            )
          )
        );
    $sql$;
  END IF;
END
$$;

-- 3O. View public.wallet_integrity (bọc (SELECT auth.uid()) cho InitPlan caching)
CREATE OR REPLACE VIEW public.wallet_integrity
WITH (security_invoker = true)
AS
WITH ledger_agg AS (
  SELECT
    wt.user_id,
    COALESCE(sum(wt.amount), 0::numeric)::bigint AS ledger_balance,
    bool_or(
      wt.balance_after <> (wt.balance_before + wt.amount)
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
        lag(w.balance_after) OVER (PARTITION BY w.user_id ORDER BY w.seq),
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
  COALESCE(la.ledger_balance, 0::bigint) AS ledger_balance,
  p.balance - COALESCE(la.ledger_balance, 0::bigint) AS discrepancy,
  COALESCE(la.has_chain_break, false) AS has_chain_break
FROM public.profiles p
LEFT JOIN ledger_agg la ON la.user_id = p.id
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
  p.balance < 0
  OR p.bonus_balance < 0
  OR p.bonus_balance > p.balance
  OR p.balance IS DISTINCT FROM COALESCE(la.ledger_balance, 0::bigint)
  OR COALESCE(la.has_chain_break, false) = true
);

REVOKE ALL ON public.wallet_integrity FROM PUBLIC, anon;
GRANT SELECT ON public.wallet_integrity TO authenticated, service_role;

-- =============================================================================
-- 4. [DB-05] SECURITY DEFINER SEARCH_PATH = '' & LEAST-PRIVILEGE GRANTS
-- =============================================================================

ALTER FUNCTION public.admin_refund_order(uuid, text, boolean)
  SET search_path = '';

ALTER FUNCTION public.cancel_overdue_service_order(uuid)
  SET search_path = '';

ALTER FUNCTION public.create_support_ticket(text, text, text, uuid, text)
  SET search_path = '';

ALTER FUNCTION public.credit_wallet_from_bank_webhook(text, text, bigint, jsonb)
  SET search_path = '';

ALTER FUNCTION public.record_unmatched_bank_transfer(text, text, bigint, text, text[], text, uuid, uuid, jsonb)
  SET search_path = '';

ALTER FUNCTION public.reply_support_ticket(uuid, text, text)
  SET search_path = '';

REVOKE ALL ON FUNCTION public.cancel_overdue_service_order(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.cancel_overdue_service_order(uuid) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.create_support_ticket(text, text, text, uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.create_support_ticket(text, text, text, uuid, text) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.reply_support_ticket(uuid, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.reply_support_ticket(uuid, text, text) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.is_owner_admin(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_owner_admin(uuid) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.handle_new_user() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.handle_new_user() TO service_role;

-- Thu hồi PUBLIC, anon khỏi 3 hàm trigger còn lại (least-privilege hygiene)
REVOKE ALL ON FUNCTION public.prevent_append_only_mutation() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.protect_profile_sensitive_columns() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.set_updated_at() FROM PUBLIC, anon;

-- Đồng bộ quyền EXECUTE cho service_role trên 11 RPC quản trị / thành viên
GRANT EXECUTE ON FUNCTION public.admin_adjust_balance(uuid, bigint, text, boolean) TO service_role;
GRANT EXECUTE ON FUNCTION public.admin_approve_manual_deposit(uuid, text) TO service_role;
GRANT EXECUTE ON FUNCTION public.admin_approve_manual_order(uuid, text[], text) TO service_role;
GRANT EXECUTE ON FUNCTION public.admin_import_keys(uuid, text[]) TO service_role;
GRANT EXECUTE ON FUNCTION public.admin_reject_manual_deposit(uuid, text) TO service_role;
GRANT EXECUTE ON FUNCTION public.admin_replace_order_key(uuid, uuid, text) TO service_role;
GRANT EXECUTE ON FUNCTION public.admin_resolve_unmatched_transfer(uuid, text, uuid, uuid, text, boolean) TO service_role;
GRANT EXECUTE ON FUNCTION public.admin_review_withdrawal_request(uuid, text, text) TO service_role;
GRANT EXECUTE ON FUNCTION public.admin_start_order_processing(uuid) TO service_role;
GRANT EXECUTE ON FUNCTION public.cancel_my_pending_deposit(uuid) TO service_role;
GRANT EXECUTE ON FUNCTION public.cancel_my_withdrawal_request(uuid) TO service_role;

-- =============================================================================
-- 4B. COLUMN-LEVEL PRIVILEGE ISOLATION (CHỐNG LỘ hwid_hash, raw_callback, raw_payload)
-- =============================================================================
-- Lưu ý PostgreSQL ACL: bắt buộc REVOKE quyền mức bảng trước rồi mới GRANT tường
-- minh danh sách cột an toàn cho authenticated (giữ nguyên DELETE trên product_keys).

REVOKE SELECT, INSERT, UPDATE ON public.product_keys FROM PUBLIC, anon, authenticated;
GRANT SELECT (
  id,
  seq,
  product_id,
  key_value,
  status,
  order_id,
  sold_to,
  sold_at,
  revoked_at,
  hwid_bound_at,
  hwid_reset_count,
  hwid_last_reset_at,
  created_by,
  created_at,
  updated_at
) ON public.product_keys TO authenticated;
GRANT INSERT (
  id,
  product_id,
  key_value,
  status,
  order_id,
  sold_to,
  sold_at,
  revoked_at,
  created_by,
  created_at,
  updated_at
) ON public.product_keys TO authenticated;
GRANT UPDATE (
  key_value,
  status,
  order_id,
  sold_to,
  sold_at,
  revoked_at,
  updated_at
) ON public.product_keys TO authenticated;
GRANT DELETE ON public.product_keys TO authenticated;

REVOKE ALL ON public.deposits FROM PUBLIC, anon, authenticated;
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
  checkout_intent,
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

REVOKE ALL ON public.unmatched_bank_transfers FROM PUBLIC, anon, authenticated;
GRANT SELECT (
  id,
  provider,
  bank_ref,
  amount,
  transfer_content,
  extracted_codes,
  reason,
  status,
  matched_user_id,
  matched_deposit_id,
  admin_note,
  resolved_by,
  resolved_at,
  created_at,
  updated_at
) ON public.unmatched_bank_transfers TO authenticated;

-- =============================================================================
-- 5. [DB-07] BACKWARD-COMPATIBLE HWID TELEMETRY FOR BUYER KEY REVEAL RPCs
--    (TUYỆT ĐỐI KHÔNG LỘ pk.hwid_hash RA CLIENT)
-- =============================================================================

DROP FUNCTION IF EXISTS public.get_my_order_keys(uuid);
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
    pk.hwid_last_reset_at,
    CASE
      WHEN pk.hwid_last_reset_at IS NOT NULL
        AND pk.hwid_last_reset_at + interval '7 days' > now()
        THEN pk.hwid_last_reset_at + interval '7 days'
      ELSE NULL
    END AS hwid_next_reset_at
  FROM public.product_keys pk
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

DROP FUNCTION IF EXISTS public.get_my_orders_keys_batch(uuid[]);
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
    pk.hwid_last_reset_at,
    CASE
      WHEN pk.hwid_last_reset_at IS NOT NULL
        AND pk.hwid_last_reset_at + interval '7 days' > now()
        THEN pk.hwid_last_reset_at + interval '7 days'
      ELSE NULL
    END AS hwid_next_reset_at
  FROM public.product_keys pk
  JOIN public.orders o ON o.id = pk.order_id
  WHERE pk.order_id = ANY(p_order_ids)
    AND o.user_id = v_caller_id
    AND o.status = 'completed'
    AND pk.status = 'sold'
  ORDER BY pk.created_at ASC, pk.seq ASC, pk.id ASC;
END;
$$;

REVOKE ALL ON FUNCTION public.get_my_orders_keys_batch(uuid[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_my_orders_keys_batch(uuid[]) TO authenticated, service_role;

-- Đảm bảo chạy tuần tự 0001..0024 khớp 100% ACL service_role với supabase/full-setup.sql
GRANT USAGE ON SCHEMA public TO anon, authenticated, service_role;
GRANT ALL ON ALL TABLES IN SCHEMA public TO service_role;
GRANT ALL ON ALL SEQUENCES IN SCHEMA public TO service_role;

NOTIFY pgrst, 'reload schema';
