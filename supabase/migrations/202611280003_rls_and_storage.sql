-- HLoi Mods — Migration 0003: RLS Policies (100% of Tables) & Storage Buckets/Policies

-- ---------------------------------------------------------------------------
-- 0. Table-level Privileges & Enable RLS on ALL 12 Tables
-- ---------------------------------------------------------------------------

ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.categories ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.products ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.product_keys ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.orders ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.deposits ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.wallet_transactions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.reviews ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.site_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.music_tracks ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.admin_audit_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.rate_limits ENABLE ROW LEVEL SECURITY;

-- Restrict profiles client UPDATE strictly to (full_name, avatar_url)
REVOKE INSERT, UPDATE, DELETE ON public.profiles FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.profiles TO authenticated;
GRANT UPDATE (full_name, avatar_url) ON public.profiles TO authenticated;

-- Public readable catalog/settings tables
GRANT SELECT ON public.categories TO anon, authenticated;
GRANT INSERT, UPDATE, DELETE ON public.categories TO authenticated;

GRANT SELECT ON public.products TO anon, authenticated;
GRANT INSERT, UPDATE, DELETE ON public.products TO authenticated;

GRANT SELECT, INSERT, UPDATE, DELETE ON public.product_keys TO authenticated;

-- Orders, deposits, wallet_transactions: client read-only (no INSERT/UPDATE/DELETE grants)
REVOKE INSERT, UPDATE, DELETE ON public.orders FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.orders TO authenticated;

REVOKE INSERT, UPDATE, DELETE ON public.deposits FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.deposits TO authenticated;

REVOKE INSERT, UPDATE, DELETE ON public.wallet_transactions FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.wallet_transactions TO authenticated;

GRANT SELECT ON public.reviews TO anon, authenticated;
GRANT INSERT, UPDATE, DELETE ON public.reviews TO authenticated;

GRANT SELECT ON public.site_settings TO anon, authenticated;
GRANT INSERT, UPDATE ON public.site_settings TO authenticated;

GRANT SELECT ON public.music_tracks TO anon, authenticated;
GRANT INSERT, UPDATE, DELETE ON public.music_tracks TO authenticated;

REVOKE UPDATE, DELETE ON public.admin_audit_logs FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT ON public.admin_audit_logs TO authenticated;

-- rate_limits: server/service_role only
REVOKE ALL ON public.rate_limits FROM PUBLIC, anon, authenticated;

-- ---------------------------------------------------------------------------
-- 1. profiles policies
-- ---------------------------------------------------------------------------

CREATE POLICY "profiles_select_own"
  ON public.profiles FOR SELECT
  TO authenticated
  USING ((SELECT auth.uid()) = id);

CREATE POLICY "profiles_select_staff_or_admin"
  ON public.profiles FOR SELECT
  TO authenticated
  USING (public.is_staff_or_admin());

CREATE POLICY "profiles_update_own_safe_columns"
  ON public.profiles FOR UPDATE
  TO authenticated
  USING ((SELECT auth.uid()) = id)
  WITH CHECK ((SELECT auth.uid()) = id);

-- ---------------------------------------------------------------------------
-- 2. categories policies
-- ---------------------------------------------------------------------------

CREATE POLICY "categories_select_public"
  ON public.categories FOR SELECT
  TO anon, authenticated
  USING (is_visible = true);

CREATE POLICY "categories_select_staff"
  ON public.categories FOR SELECT
  TO authenticated
  USING (public.has_permission('manage_products'));

CREATE POLICY "categories_insert_staff"
  ON public.categories FOR INSERT
  TO authenticated
  WITH CHECK (public.has_permission('manage_products'));

CREATE POLICY "categories_update_staff"
  ON public.categories FOR UPDATE
  TO authenticated
  USING (public.has_permission('manage_products'))
  WITH CHECK (public.has_permission('manage_products'));

CREATE POLICY "categories_delete_staff"
  ON public.categories FOR DELETE
  TO authenticated
  USING (public.has_permission('manage_products'));

-- ---------------------------------------------------------------------------
-- 3. products policies
-- ---------------------------------------------------------------------------

CREATE POLICY "products_select_public"
  ON public.products FOR SELECT
  TO anon, authenticated
  USING (is_visible = true);

CREATE POLICY "products_select_staff"
  ON public.products FOR SELECT
  TO authenticated
  USING (
    public.has_permission('manage_products')
    OR public.has_permission('manage_keys')
    OR public.has_permission('manage_orders')
  );

CREATE POLICY "products_insert_staff"
  ON public.products FOR INSERT
  TO authenticated
  WITH CHECK (public.has_permission('manage_products'));

CREATE POLICY "products_update_staff"
  ON public.products FOR UPDATE
  TO authenticated
  USING (public.has_permission('manage_products'))
  WITH CHECK (public.has_permission('manage_products'));

CREATE POLICY "products_delete_staff"
  ON public.products FOR DELETE
  TO authenticated
  USING (public.has_permission('manage_products'));

-- ---------------------------------------------------------------------------
-- 4. product_keys policies (ZERO member SELECT policy)
-- ---------------------------------------------------------------------------

CREATE POLICY "product_keys_select_staff"
  ON public.product_keys FOR SELECT
  TO authenticated
  USING (public.has_permission('manage_keys'));

CREATE POLICY "product_keys_insert_staff"
  ON public.product_keys FOR INSERT
  TO authenticated
  WITH CHECK (public.has_permission('manage_keys'));

CREATE POLICY "product_keys_update_staff"
  ON public.product_keys FOR UPDATE
  TO authenticated
  USING (public.has_permission('manage_keys'))
  WITH CHECK (public.has_permission('manage_keys'));

CREATE POLICY "product_keys_delete_staff"
  ON public.product_keys FOR DELETE
  TO authenticated
  USING (public.has_permission('manage_keys'));

-- ---------------------------------------------------------------------------
-- 5. orders policies (ZERO client write policies)
-- ---------------------------------------------------------------------------

CREATE POLICY "orders_select_own"
  ON public.orders FOR SELECT
  TO authenticated
  USING ((SELECT auth.uid()) = user_id);

CREATE POLICY "orders_select_staff"
  ON public.orders FOR SELECT
  TO authenticated
  USING (public.has_permission('manage_orders'));

-- ---------------------------------------------------------------------------
-- 6. deposits policies (ZERO client write policies)
-- ---------------------------------------------------------------------------

CREATE POLICY "deposits_select_own"
  ON public.deposits FOR SELECT
  TO authenticated
  USING ((SELECT auth.uid()) = user_id);

CREATE POLICY "deposits_select_staff"
  ON public.deposits FOR SELECT
  TO authenticated
  USING (public.has_permission('manage_deposits'));

-- ---------------------------------------------------------------------------
-- 7. wallet_transactions policies (ZERO client write policies)
-- ---------------------------------------------------------------------------

CREATE POLICY "wallet_transactions_select_own"
  ON public.wallet_transactions FOR SELECT
  TO authenticated
  USING ((SELECT auth.uid()) = user_id);

CREATE POLICY "wallet_transactions_select_staff"
  ON public.wallet_transactions FOR SELECT
  TO authenticated
  USING (
    public.has_permission('manage_deposits')
    OR public.has_permission('manage_users')
  );

-- ---------------------------------------------------------------------------
-- 8. reviews policies
-- ---------------------------------------------------------------------------

CREATE POLICY "reviews_select_visible"
  ON public.reviews FOR SELECT
  TO anon, authenticated
  USING (is_visible = true);

CREATE POLICY "reviews_select_own"
  ON public.reviews FOR SELECT
  TO authenticated
  USING ((SELECT auth.uid()) = user_id);

CREATE POLICY "reviews_select_staff"
  ON public.reviews FOR SELECT
  TO authenticated
  USING (public.has_permission('manage_reviews'));

CREATE POLICY "reviews_insert_verified_buyer"
  ON public.reviews FOR INSERT
  TO authenticated
  WITH CHECK (
    reviews.user_id = (SELECT auth.uid())
    AND reviews.is_visible = false
    AND EXISTS (
      SELECT 1
      FROM public.profiles p
      WHERE p.id = (SELECT auth.uid())
        AND NOT p.is_banned
    )
    AND EXISTS (
      SELECT 1
      FROM public.orders o
      WHERE o.id = reviews.order_id
        AND o.user_id = (SELECT auth.uid())
        AND o.product_id = reviews.product_id
        AND o.status = 'completed'
    )
  );

CREATE POLICY "reviews_update_staff"
  ON public.reviews FOR UPDATE
  TO authenticated
  USING (public.has_permission('manage_reviews'))
  WITH CHECK (public.has_permission('manage_reviews'));

CREATE POLICY "reviews_delete_staff"
  ON public.reviews FOR DELETE
  TO authenticated
  USING (public.has_permission('manage_reviews'));

-- ---------------------------------------------------------------------------
-- 9. site_settings policies
-- ---------------------------------------------------------------------------

CREATE POLICY "site_settings_select_public"
  ON public.site_settings FOR SELECT
  TO anon, authenticated
  USING (true);

CREATE POLICY "site_settings_insert_staff"
  ON public.site_settings FOR INSERT
  TO authenticated
  WITH CHECK (
    public.has_permission('manage_theme')
    OR public.has_permission('manage_settings')
  );

CREATE POLICY "site_settings_update_staff"
  ON public.site_settings FOR UPDATE
  TO authenticated
  USING (
    public.has_permission('manage_theme')
    OR public.has_permission('manage_settings')
  )
  WITH CHECK (
    public.has_permission('manage_theme')
    OR public.has_permission('manage_settings')
  );

-- ---------------------------------------------------------------------------
-- 10. music_tracks policies
-- ---------------------------------------------------------------------------

CREATE POLICY "music_tracks_select_active"
  ON public.music_tracks FOR SELECT
  TO anon, authenticated
  USING (is_active = true);

CREATE POLICY "music_tracks_select_staff"
  ON public.music_tracks FOR SELECT
  TO authenticated
  USING (public.has_permission('manage_music'));

CREATE POLICY "music_tracks_insert_staff"
  ON public.music_tracks FOR INSERT
  TO authenticated
  WITH CHECK (public.has_permission('manage_music'));

CREATE POLICY "music_tracks_update_staff"
  ON public.music_tracks FOR UPDATE
  TO authenticated
  USING (public.has_permission('manage_music'))
  WITH CHECK (public.has_permission('manage_music'));

CREATE POLICY "music_tracks_delete_staff"
  ON public.music_tracks FOR DELETE
  TO authenticated
  USING (public.has_permission('manage_music'));

-- ---------------------------------------------------------------------------
-- 11. admin_audit_logs policies (append-only, staff/admin only)
-- ---------------------------------------------------------------------------

CREATE POLICY "admin_audit_logs_select_staff"
  ON public.admin_audit_logs FOR SELECT
  TO authenticated
  USING (public.is_staff_or_admin());

CREATE POLICY "admin_audit_logs_insert_staff"
  ON public.admin_audit_logs FOR INSERT
  TO authenticated
  WITH CHECK (
    public.is_staff_or_admin()
    AND actor_id = (SELECT auth.uid())
  );

-- ---------------------------------------------------------------------------
-- 12. rate_limits (no client policies — locked down by default)
-- ---------------------------------------------------------------------------

-- ---------------------------------------------------------------------------
-- 13. Storage Buckets & RLS Policies (executed when storage schema exists)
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
          'application/json'
        ]
      )
      ON CONFLICT (id) DO UPDATE SET
        public = EXCLUDED.public,
        file_size_limit = EXCLUDED.file_size_limit,
        allowed_mime_types = EXCLUDED.allowed_mime_types;

      INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
      VALUES (
        'music',
        'music',
        true,
        20971520,
        ARRAY[
          'audio/mpeg',
          'audio/mp3',
          'audio/wav',
          'audio/ogg',
          'audio/aac',
          'audio/mp4',
          'audio/webm'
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
      CREATE POLICY "public_media_and_music_select"
        ON storage.objects FOR SELECT
        TO anon, authenticated
        USING (bucket_id IN ('public-media', 'music'));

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

      DROP POLICY IF EXISTS "public_media_delete_staff" ON storage.objects;
      CREATE POLICY "public_media_delete_staff"
        ON storage.objects FOR DELETE
        TO authenticated
        USING (
          bucket_id = 'public-media'
          AND (
            public.has_permission('manage_products')
            OR public.has_permission('manage_theme')
          )
        );

      DROP POLICY IF EXISTS "music_insert_staff" ON storage.objects;
      CREATE POLICY "music_insert_staff"
        ON storage.objects FOR INSERT
        TO authenticated
        WITH CHECK (
          bucket_id = 'music'
          AND public.has_permission('manage_music')
        );

      DROP POLICY IF EXISTS "music_update_staff" ON storage.objects;
      CREATE POLICY "music_update_staff"
        ON storage.objects FOR UPDATE
        TO authenticated
        USING (
          bucket_id = 'music'
          AND public.has_permission('manage_music')
        )
        WITH CHECK (
          bucket_id = 'music'
          AND public.has_permission('manage_music')
        );

      DROP POLICY IF EXISTS "music_delete_staff" ON storage.objects;
      CREATE POLICY "music_delete_staff"
        ON storage.objects FOR DELETE
        TO authenticated
        USING (
          bucket_id = 'music'
          AND public.has_permission('manage_music')
        );
    $sql$;
  END IF;
END
$$;
