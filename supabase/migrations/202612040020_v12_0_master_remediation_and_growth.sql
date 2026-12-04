-- =============================================================================
-- HLoi Mods — v12.0 Master Security, Financial Ledger, Scale & Growth Migration
-- Migration: 202612040020_v12_0_master_remediation_and_growth.sql
--
-- Scope:
--   1. Dual-bucket wallet ledger (`profiles.bonus_balance`, `orders.cash_paid`/`bonus_paid`),
--      sequential unspent-bonus + real-deposit withdrawal guard, and 10k VND withdrawal step.
--   2. License/HWID columns on `product_keys`, `checkout_intent` & `user_confirmed_at` on `deposits`,
--      and `unmatched_bank_transfers` reconciliation inbox.
--   3. Private storage bucket `private-vault` (`public = false`) + prefix-isolated `public-media`
--      RLS restoring `manage_settings` (`brand/*`) and Owner-only `bank-qr/*`.
--   4. Section-scoped `admin_patch_site_settings_section` RPC (revoking direct client writes on
--      `site_settings`, Owner-only `bank_info`, compact JSON diff audit) + Owner-only masked
--      `admin_get_private_alert_settings` / secret-preserving `admin_save_private_alert_settings`
--      + strict least-privilege RLS on `order_costs`, `admin_audit_logs`, `profiles`, `coupons`.
--   5. 10k+ scale index optimization (drop 5 redundant indexes, add `uq_deposits_pending_transfer_note`,
--      `idx_deposits_transfer_note_created`, composite order/ledger/notification/poll indexes)
--      + expanded lock-free `prune_lean_free_tier_data`.
--   6. Canonical lock ordering (`profiles -> products -> coupons -> product_keys -> orders`),
--      anti-self-dealing guards, `PRICE_CHANGED` protection, atomic `fixed` auto-delivery,
--      deduplicated cart items, accurate `batch_code` coupon quotas, `checkout_intent` auto-fulfill,
--      CSPRNG `HLM` + 9-digit transfer codes, and sargable single-CTE Dashboard metrics.
-- =============================================================================

-- ---------------------------------------------------------------------------
-- 1. Schema Extensions: Dual-Bucket Ledger, HWID, Checkout Intent & Inbox
-- ---------------------------------------------------------------------------

ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS bonus_balance bigint NOT NULL DEFAULT 0
    CHECK (bonus_balance >= 0);

-- Backfill bonus_balance accurately using sequential ledger watermark on existing databases
DO $$
DECLARE
  v_user record;
  v_tx record;
  v_seq_bonus bigint;
BEGIN
  FOR v_user IN SELECT id, balance FROM public.profiles LOOP
    v_seq_bonus := 0;
    FOR v_tx IN
      SELECT wt.type, wt.amount
      FROM public.wallet_transactions wt
      WHERE wt.user_id = v_user.id
      ORDER BY wt.seq ASC
    LOOP
      IF v_tx.type = 'admin_credit' THEN
        v_seq_bonus := v_seq_bonus + v_tx.amount;
      ELSIF v_tx.type IN ('admin_debit', 'purchase') THEN
        v_seq_bonus := GREATEST(0::bigint, v_seq_bonus + v_tx.amount);
      END IF;
    END LOOP;

    UPDATE public.profiles
    SET bonus_balance = LEAST(balance, GREATEST(0::bigint, v_seq_bonus))
    WHERE id = v_user.id;
  END LOOP;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conrelid = 'public.profiles'::regclass
      AND conname = 'chk_profiles_bonus_le_balance'
  ) THEN
    ALTER TABLE public.profiles
      ADD CONSTRAINT chk_profiles_bonus_le_balance
      CHECK (bonus_balance <= balance);
  END IF;
END $$;

CREATE OR REPLACE FUNCTION public.protect_profile_sensitive_columns()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  IF current_user IN ('authenticated', 'anon') THEN
    IF NEW.id IS DISTINCT FROM OLD.id
       OR NEW.username IS DISTINCT FROM OLD.username
       OR NEW.email IS DISTINCT FROM OLD.email
       OR NEW.role IS DISTINCT FROM OLD.role
       OR NEW.staff_permissions IS DISTINCT FROM OLD.staff_permissions
       OR NEW.balance IS DISTINCT FROM OLD.balance
       OR NEW.bonus_balance IS DISTINCT FROM OLD.bonus_balance
       OR NEW.is_banned IS DISTINCT FROM OLD.is_banned
       OR NEW.banned_reason IS DISTINCT FROM OLD.banned_reason THEN
      RAISE EXCEPTION 'FORBIDDEN_PROFILE_COLUMN_UPDATE'
        USING ERRCODE = '42501';
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

ALTER TABLE public.orders
  ADD COLUMN IF NOT EXISTS cash_paid bigint NOT NULL DEFAULT 0 CHECK (cash_paid >= 0),
  ADD COLUMN IF NOT EXISTS bonus_paid bigint NOT NULL DEFAULT 0 CHECK (bonus_paid >= 0);

UPDATE public.orders
SET cash_paid = total_amount,
    bonus_paid = 0
WHERE (cash_paid + bonus_paid) <> total_amount;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conrelid = 'public.orders'::regclass
      AND conname = 'chk_orders_split_payment_sum'
  ) THEN
    ALTER TABLE public.orders
      ADD CONSTRAINT chk_orders_split_payment_sum
      CHECK (cash_paid + bonus_paid = total_amount);
  END IF;
END $$;

ALTER TABLE public.product_keys
  ADD COLUMN IF NOT EXISTS hwid_hash text,
  ADD COLUMN IF NOT EXISTS hwid_bound_at timestamptz,
  ADD COLUMN IF NOT EXISTS hwid_reset_count integer NOT NULL DEFAULT 0 CHECK (hwid_reset_count >= 0),
  ADD COLUMN IF NOT EXISTS hwid_last_reset_at timestamptz;

ALTER TABLE public.deposits
  ADD COLUMN IF NOT EXISTS checkout_intent jsonb
    CHECK (checkout_intent IS NULL OR jsonb_typeof(checkout_intent) = 'object'),
  ADD COLUMN IF NOT EXISTS fulfilled_order_id uuid REFERENCES public.orders(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS fulfilled_batch_code text,
  ADD COLUMN IF NOT EXISTS user_confirmed_at timestamptz;

CREATE TABLE IF NOT EXISTS public.unmatched_bank_transfers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  provider text NOT NULL CHECK (provider IN ('sepay', 'casso', 'zalopay', 'manual')),
  bank_ref text NOT NULL CHECK (char_length(btrim(bank_ref)) BETWEEN 1 AND 160),
  amount bigint NOT NULL CHECK (amount > 0),
  transfer_content text NOT NULL DEFAULT '',
  extracted_codes text[] NOT NULL DEFAULT ARRAY[]::text[],
  reason text NOT NULL DEFAULT 'unmatched',
  matched_deposit_id uuid REFERENCES public.deposits(id) ON DELETE SET NULL,
  matched_user_id uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  status text NOT NULL DEFAULT 'unmatched' CHECK (status IN ('unmatched', 'resolved', 'ignored')),
  raw_payload jsonb,
  admin_note text,
  resolved_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  resolved_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT uq_unmatched_bank_transfers_provider_ref UNIQUE (provider, bank_ref)
);

CREATE INDEX IF NOT EXISTS idx_unmatched_transfers_status_created
  ON public.unmatched_bank_transfers (status, created_at DESC);

DROP TRIGGER IF EXISTS trg_unmatched_bank_transfers_updated_at ON public.unmatched_bank_transfers;
CREATE TRIGGER trg_unmatched_bank_transfers_updated_at
  BEFORE UPDATE ON public.unmatched_bank_transfers
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

ALTER TABLE public.unmatched_bank_transfers ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.unmatched_bank_transfers FROM PUBLIC, anon;
REVOKE INSERT, UPDATE, DELETE ON public.unmatched_bank_transfers FROM authenticated;
GRANT SELECT ON public.unmatched_bank_transfers TO authenticated, service_role;

DROP POLICY IF EXISTS "unmatched_bank_transfers_select_staff" ON public.unmatched_bank_transfers;
CREATE POLICY "unmatched_bank_transfers_select_staff"
  ON public.unmatched_bank_transfers FOR SELECT
  TO authenticated
  USING (public.has_permission('manage_deposits'));

-- Append computed `effective_price` at the end of `products_public` (column 48)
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
  (
    CASE
      WHEN p.stock_limit IS NOT NULL
           AND (
             (p.product_mode = 'paid_auto' AND COALESCE(p.product_specs ->> 'auto_delivery_kind', '') = 'fixed')
             OR p.product_mode IN ('paid_manual', 'service')
           )
        THEN GREATEST(0, p.stock_limit)::integer
      ELSE stock.available_keys
    END
  ) AS available_keys,
  (
    CASE
      WHEN p.operational_status = 'maintenance' THEN false
      WHEN NOT p.is_on_sale THEN false
      WHEN p.product_mode IN ('free_link', 'free_direct') THEN true
      WHEN p.product_mode = 'paid_auto' THEN (
        CASE
          WHEN COALESCE(p.product_specs ->> 'auto_delivery_kind', '') = 'fixed'
            THEN (p.stock_limit IS NULL OR p.stock_limit > 0)
          ELSE (stock.available_keys >= 1 OR p.allow_preorder = true)
        END
      )
      ELSE (p.stock_limit IS NULL OR p.stock_limit > 0)
    END
  ) AS in_stock,
  p.created_at,
  p.updated_at,
  COALESCE(rev.avg_rating, 0::double precision) AS avg_rating,
  COALESCE(rev.review_count, 0)::integer AS review_count,
  p.product_mode,
  p.bypass_url,
  p.free_instruction,
  public.get_public_direct_code(p.id) AS free_direct_code,
  p.operational_status,
  p.version_label,
  p.download_visibility,
  public.get_public_download_url(p.id) AS public_download_url,
  p.warranty_label,
  p.pre_purchase_note,
  p.variant_group,
  p.variant_label,
  p.variant_sort_order,
  p.hide_from_store_grid,
  p.service_fields,
  p.sla_hours,
  p.sla_label,
  p.volume_tiers,
  p.allow_preorder,
  p.flash_sale_price,
  p.flash_sale_ends_at,
  p.low_stock_threshold,
  p.product_specs,
  p.stock_limit,
  public.resolve_effective_unit_price(
    p.price,
    p.flash_sale_price,
    p.flash_sale_ends_at,
    p.volume_tiers,
    1,
    now()
  ) AS effective_price
FROM public.products p
CROSS JOIN LATERAL (
  SELECT public.count_available_keys(p.id) AS available_keys
) stock
CROSS JOIN LATERAL public.get_product_rating_summary(p.id) rev;

GRANT SELECT ON public.products_public TO anon, authenticated, service_role;

-- ---------------------------------------------------------------------------
-- 2. Storage Vault (`private-vault`) & Prefix-Isolated `public-media` RLS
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
        'private-vault',
        'private-vault',
        false,
        10485760,
        ARRAY[
          'image/jpeg',
          'image/png',
          'image/webp',
          'image/gif',
          'application/pdf',
          'text/plain',
          'text/csv',
          'application/json',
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
      DROP POLICY IF EXISTS "public_media_staff_select" ON storage.objects;
      CREATE POLICY "public_media_staff_select"
        ON storage.objects FOR SELECT
        TO authenticated
        USING (
          bucket_id = 'public-media'
          AND public.is_staff_or_admin()
        );

      DROP POLICY IF EXISTS "private_vault_admin_select" ON storage.objects;
      CREATE POLICY "private_vault_admin_select"
        ON storage.objects FOR SELECT
        TO authenticated
        USING (
          bucket_id = 'private-vault'
          AND public.is_admin()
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
              AND public.has_permission('manage_products')
            )
            OR (
              split_part(ltrim(COALESCE(name, ''), '/'), '/', 1) IN ('hero', 'showcase', 'appearance')
              AND public.has_permission('manage_theme')
            )
            OR (
              split_part(ltrim(COALESCE(name, ''), '/'), '/', 1) IN ('brand', 'branding', 'settings')
              AND public.has_permission('manage_settings')
            )
            OR (
              split_part(ltrim(COALESCE(name, ''), '/'), '/', 1) = 'bank-qr'
              AND public.is_admin()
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
              AND public.has_permission('manage_products')
            )
            OR (
              split_part(ltrim(COALESCE(name, ''), '/'), '/', 1) IN ('hero', 'showcase', 'appearance')
              AND public.has_permission('manage_theme')
            )
            OR (
              split_part(ltrim(COALESCE(name, ''), '/'), '/', 1) IN ('brand', 'branding', 'settings')
              AND public.has_permission('manage_settings')
            )
            OR (
              split_part(ltrim(COALESCE(name, ''), '/'), '/', 1) = 'bank-qr'
              AND public.is_admin()
            )
          )
        )
        WITH CHECK (
          bucket_id = 'public-media'
          AND split_part(ltrim(COALESCE(name, ''), '/'), '/', 1) NOT IN ('deliveries', 'tickets')
          AND (
            (
              split_part(ltrim(COALESCE(name, ''), '/'), '/', 1) = 'products'
              AND public.has_permission('manage_products')
            )
            OR (
              split_part(ltrim(COALESCE(name, ''), '/'), '/', 1) IN ('hero', 'showcase', 'appearance')
              AND public.has_permission('manage_theme')
            )
            OR (
              split_part(ltrim(COALESCE(name, ''), '/'), '/', 1) IN ('brand', 'branding', 'settings')
              AND public.has_permission('manage_settings')
            )
            OR (
              split_part(ltrim(COALESCE(name, ''), '/'), '/', 1) = 'bank-qr'
              AND public.is_admin()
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
              AND public.has_permission('manage_products')
            )
            OR (
              split_part(ltrim(COALESCE(name, ''), '/'), '/', 1) IN ('hero', 'showcase', 'appearance')
              AND public.has_permission('manage_theme')
            )
            OR (
              split_part(ltrim(COALESCE(name, ''), '/'), '/', 1) IN ('brand', 'branding', 'settings')
              AND public.has_permission('manage_settings')
            )
            OR (
              split_part(ltrim(COALESCE(name, ''), '/'), '/', 1) = 'bank-qr'
              AND public.is_admin()
            )
          )
        );
    $sql$;
  END IF;
END $$;

-- ---------------------------------------------------------------------------
-- 3. Section-Scoped `site_settings`, Masked Secrets & Least-Privilege RLS
-- ---------------------------------------------------------------------------

REVOKE INSERT, UPDATE, DELETE ON public.site_settings FROM PUBLIC, anon, authenticated;
DROP POLICY IF EXISTS "site_settings_insert_staff" ON public.site_settings;
DROP POLICY IF EXISTS "site_settings_update_staff" ON public.site_settings;

DROP POLICY IF EXISTS "order_costs_select_staff" ON public.order_costs;
CREATE POLICY "order_costs_select_staff"
  ON public.order_costs FOR SELECT
  TO authenticated
  USING (public.is_admin());

DROP POLICY IF EXISTS "admin_audit_logs_select_staff" ON public.admin_audit_logs;
CREATE POLICY "admin_audit_logs_select_staff"
  ON public.admin_audit_logs FOR SELECT
  TO authenticated
  USING (public.is_admin());

DROP POLICY IF EXISTS "profiles_select_staff_or_admin" ON public.profiles;
CREATE POLICY "profiles_select_staff_or_admin"
  ON public.profiles FOR SELECT
  TO authenticated
  USING (
    public.is_admin()
    OR public.has_permission('manage_users')
    OR public.has_permission('manage_orders')
    OR public.has_permission('manage_deposits')
    OR public.has_permission('manage_reviews')
  );

DROP POLICY IF EXISTS "coupons_manage_staff" ON public.coupons;
DROP POLICY IF EXISTS "coupons_select_staff" ON public.coupons;
DROP POLICY IF EXISTS "coupons_write_staff" ON public.coupons;

CREATE POLICY "coupons_select_staff"
  ON public.coupons FOR SELECT
  TO authenticated
  USING (
    public.has_permission('manage_products')
    OR public.has_permission('manage_orders')
  );

CREATE POLICY "coupons_write_staff"
  ON public.coupons FOR ALL
  TO authenticated
  USING (public.has_permission('manage_products'))
  WITH CHECK (public.has_permission('manage_products'));

CREATE OR REPLACE FUNCTION public.admin_patch_site_settings_section(
  p_section text,
  p_patch jsonb,
  p_reason text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_actor_id uuid := auth.uid();
  v_is_owner boolean := false;
  v_can_theme boolean := false;
  v_can_settings boolean := false;
  v_can_music boolean := false;
  v_clean_section text := lower(btrim(COALESCE(p_section, 'general')));
  v_clean_reason text := NULLIF(left(btrim(COALESCE(p_reason, '')), 500), '');
  v_effective_patch jsonb;
  v_current_data jsonb;
  v_next_data jsonb;
  v_old_diff jsonb := '{}'::jsonb;
  v_new_diff jsonb := '{}'::jsonb;
  v_key text;
  v_val jsonb;
  v_cur_sub jsonb;
  v_slot text;
  v_now timestamptz := now();
BEGIN
  IF v_actor_id IS NULL THEN
    RAISE EXCEPTION 'UNAUTHORIZED' USING ERRCODE = '42501';
  END IF;

  IF p_patch IS NULL OR jsonb_typeof(p_patch) <> 'object' THEN
    RAISE EXCEPTION 'INVALID_SETTINGS_PATCH' USING ERRCODE = 'P0001';
  END IF;

  v_is_owner := public.is_admin();
  v_can_theme := public.has_permission('manage_theme');
  v_can_settings := public.has_permission('manage_settings');
  v_can_music := public.has_permission('manage_music');

  IF NOT v_is_owner AND NOT v_can_theme AND NOT v_can_settings AND NOT v_can_music THEN
    RAISE EXCEPTION 'FORBIDDEN' USING ERRCODE = '42501';
  END IF;

  -- Support BOTH wrapped top-level patches (`{"hero": {...}}`) AND unwrapped section patches (`p_section='hero', p_patch={...}`)
  IF v_clean_section IN (
       'theme',
       'hero',
       'character_slots',
       'homepage_sections',
       'storefront_content',
       'announcement',
       'global_announcement',
       'footer',
       'support',
       'policies',
       'bank_info'
     )
     AND NOT EXISTS (
       SELECT 1
       FROM jsonb_object_keys(p_patch) AS k
       WHERE k IN (
         'bank_info',
         'deposit_min_vnd',
         'deposit_max_vnd',
         'topup_bonus_tiers',
         'vip_tiers_enabled',
         'theme',
         'hero',
         'character_slots',
         'homepage_sections',
         'storefront_content',
         'announcement',
         'global_announcement',
         'music_widget_enabled',
         'store_name',
         'store_tagline',
         'logo_url',
         'favicon_url',
         'og_image_url',
         'maintenance_mode',
         'maintenance_message',
         'footer',
         'support',
         'faq_items',
         'policies'
       )
     ) THEN
    v_effective_patch := jsonb_build_object(v_clean_section, p_patch);
  ELSE
    v_effective_patch := p_patch;
  END IF;

  INSERT INTO public.site_settings (id, data, updated_at)
  VALUES (1, '{}'::jsonb, v_now)
  ON CONFLICT (id) DO NOTHING;

  SELECT COALESCE(s.data, '{}'::jsonb)
  INTO v_current_data
  FROM public.site_settings s
  WHERE s.id = 1
  FOR UPDATE;

  v_next_data := v_current_data;

  -- Enforce per-key authorization so Staff cannot smuggle bank_info or unauthorized keys
  FOR v_key, v_val IN SELECT * FROM jsonb_each(v_effective_patch)
  LOOP
    IF v_key IN ('bank_info', 'deposit_min_vnd', 'deposit_max_vnd', 'topup_bonus_tiers', 'vip_tiers_enabled') THEN
      -- If caller is non-owner staff submitting general settings form with unchanged bank_info,
      -- allow ONLY when the value is identical to existing DB value; block any mutation!
      IF NOT v_is_owner THEN
        IF (v_current_data -> v_key) IS DISTINCT FROM v_val THEN
          RAISE EXCEPTION 'FORBIDDEN' USING ERRCODE = '42501';
        END IF;
        CONTINUE;
      END IF;
    ELSIF v_key IN ('theme', 'hero', 'character_slots', 'homepage_sections', 'storefront_content') THEN
      IF NOT v_can_theme THEN
        RAISE EXCEPTION 'FORBIDDEN' USING ERRCODE = '42501';
      END IF;
    ELSIF v_key IN ('announcement', 'global_announcement') THEN
      IF NOT (v_can_theme OR v_can_settings) THEN
        RAISE EXCEPTION 'FORBIDDEN' USING ERRCODE = '42501';
      END IF;
    ELSIF v_key = 'music_widget_enabled' THEN
      IF NOT (v_can_music OR v_can_theme OR v_can_settings) THEN
        RAISE EXCEPTION 'FORBIDDEN' USING ERRCODE = '42501';
      END IF;
    ELSIF v_key IN (
      'store_name',
      'store_tagline',
      'logo_url',
      'favicon_url',
      'og_image_url',
      'maintenance_mode',
      'maintenance_message',
      'footer',
      'support',
      'faq_items',
      'policies'
    ) THEN
      IF NOT v_can_settings THEN
        RAISE EXCEPTION 'FORBIDDEN' USING ERRCODE = '42501';
      END IF;
    ELSE
      IF NOT v_is_owner THEN
        RAISE EXCEPTION 'FORBIDDEN' USING ERRCODE = '42501';
      END IF;
    END IF;

    -- Deep-merge nested configuration objects to prevent cross-tab Lost-Update
    IF v_key = 'character_slots' AND jsonb_typeof(v_val) = 'object' THEN
      v_cur_sub := CASE
        WHEN jsonb_typeof(v_next_data -> 'character_slots') = 'object' THEN v_next_data -> 'character_slots'
        ELSE '{}'::jsonb
      END;
      FOREACH v_slot IN ARRAY ARRAY['gojo', 'sukuna', 'leon'] LOOP
        IF jsonb_typeof(v_val -> v_slot) = 'object' THEN
          v_cur_sub := jsonb_set(
            v_cur_sub,
            ARRAY[v_slot],
            COALESCE(
              CASE WHEN jsonb_typeof(v_cur_sub -> v_slot) = 'object' THEN v_cur_sub -> v_slot ELSE '{}'::jsonb END,
              '{}'::jsonb
            ) || (v_val -> v_slot),
            true
          );
        END IF;
      END LOOP;
      v_next_data := jsonb_set(v_next_data, ARRAY['character_slots'], v_cur_sub, true);
    ELSIF v_key = 'storefront_content' AND jsonb_typeof(v_val) = 'object' THEN
      v_cur_sub := CASE
        WHEN jsonb_typeof(v_next_data -> 'storefront_content') = 'object' THEN v_next_data -> 'storefront_content'
        ELSE '{}'::jsonb
      END;
      v_cur_sub := v_cur_sub || (v_val - 'bottom_cta');
      IF jsonb_typeof(v_val -> 'bottom_cta') = 'object' THEN
        v_cur_sub := jsonb_set(
          v_cur_sub,
          ARRAY['bottom_cta'],
          COALESCE(
            CASE WHEN jsonb_typeof(v_cur_sub -> 'bottom_cta') = 'object' THEN v_cur_sub -> 'bottom_cta' ELSE '{}'::jsonb END,
            '{}'::jsonb
          ) || (v_val -> 'bottom_cta'),
          true
        );
      END IF;
      v_next_data := jsonb_set(v_next_data, ARRAY['storefront_content'], v_cur_sub, true);
    ELSIF v_key IN ('theme', 'announcement', 'global_announcement', 'hero', 'homepage_sections', 'footer', 'support', 'bank_info', 'policies')
          AND jsonb_typeof(v_val) = 'object' THEN
      v_cur_sub := CASE
        WHEN jsonb_typeof(v_next_data -> v_key) = 'object' THEN v_next_data -> v_key
        ELSE '{}'::jsonb
      END;
      v_next_data := jsonb_set(v_next_data, ARRAY[v_key], v_cur_sub || v_val, true);
    ELSE
      v_next_data := jsonb_set(v_next_data, ARRAY[v_key], v_val, true);
    END IF;

    -- Record compact diff (truncate oversized policy blobs to preserve 500MB DB budget)
    IF (v_current_data -> v_key) IS DISTINCT FROM (v_next_data -> v_key) THEN
      IF octet_length(COALESCE((v_current_data -> v_key)::text, '')) <= 2048 THEN
        v_old_diff := jsonb_set(v_old_diff, ARRAY[v_key], COALESCE(v_current_data -> v_key, 'null'::jsonb), true);
      ELSE
        v_old_diff := jsonb_set(v_old_diff, ARRAY[v_key], to_jsonb('[truncated_large_field]'::text), true);
      END IF;

      IF octet_length(COALESCE((v_next_data -> v_key)::text, '')) <= 2048 THEN
        v_new_diff := jsonb_set(v_new_diff, ARRAY[v_key], COALESCE(v_next_data -> v_key, 'null'::jsonb), true);
      ELSE
        v_new_diff := jsonb_set(v_new_diff, ARRAY[v_key], to_jsonb('[updated_large_field]'::text), true);
      END IF;
    END IF;
  END LOOP;

  UPDATE public.site_settings
  SET data = v_next_data,
      updated_by = v_actor_id,
      updated_at = v_now
  WHERE id = 1;

  IF v_new_diff <> '{}'::jsonb THEN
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
      'admin_patch_site_settings:' || left(v_clean_section, 40),
      'site_settings',
      '1',
      v_old_diff,
      v_new_diff,
      COALESCE(v_clean_reason, 'Cập nhật phân khu cấu hình ' || v_clean_section)
    );
  END IF;

  RETURN jsonb_build_object(
    'updated', true,
    'section', v_clean_section,
    'data', v_next_data,
    'updated_at', v_now
  );
END;
$$;

REVOKE ALL ON FUNCTION public.admin_patch_site_settings_section(text, jsonb, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_patch_site_settings_section(text, jsonb, text) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.admin_get_private_alert_settings()
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_row public.admin_private_settings%ROWTYPE;
  v_clean_tg text;
  v_clean_dc text;
  v_has_tg boolean := false;
  v_has_dc boolean := false;
  v_masked_tg text := '';
  v_masked_dc text := '';
BEGIN
  IF COALESCE(auth.jwt() ->> 'role', '') <> 'service_role'
     AND (auth.uid() IS NULL OR NOT public.is_admin()) THEN
    RAISE EXCEPTION 'FORBIDDEN' USING ERRCODE = '42501';
  END IF;

  SELECT *
  INTO v_row
  FROM public.admin_private_settings
  WHERE id = 1;

  IF NOT FOUND THEN
    RETURN jsonb_build_object(
      'telegram_enabled', false,
      'telegram_bot_token', '',
      'has_telegram_bot_token', false,
      'masked_telegram_bot_token', '',
      'telegram_chat_id', '',
      'discord_enabled', false,
      'discord_webhook_url', '',
      'has_discord_webhook_url', false,
      'masked_discord_webhook_url', '',
      'notify_on_order', true,
      'notify_on_deposit', true,
      'notify_on_withdrawal', true,
      'notify_on_ticket', true,
      'notify_on_low_stock', true
    );
  END IF;

  v_clean_tg := btrim(COALESCE(v_row.telegram_bot_token, ''));
  v_clean_dc := btrim(COALESCE(v_row.discord_webhook_url, ''));
  v_has_tg := char_length(v_clean_tg) > 0;
  v_has_dc := char_length(v_clean_dc) > 0;

  IF v_has_tg THEN
    v_masked_tg := '••••••••' || right(v_clean_tg, LEAST(4, char_length(v_clean_tg)));
  END IF;

  IF v_has_dc THEN
    v_masked_dc := 'https://discord.com/api/webhooks/••••••••' || right(v_clean_dc, LEAST(6, char_length(v_clean_dc)));
  END IF;

  RETURN jsonb_build_object(
    'telegram_enabled', v_row.telegram_enabled,
    'telegram_bot_token', '',
    'has_telegram_bot_token', v_has_tg,
    'masked_telegram_bot_token', v_masked_tg,
    'telegram_chat_id', v_row.telegram_chat_id,
    'discord_enabled', v_row.discord_enabled,
    'discord_webhook_url', '',
    'has_discord_webhook_url', v_has_dc,
    'masked_discord_webhook_url', v_masked_dc,
    'notify_on_order', v_row.notify_on_order,
    'notify_on_deposit', v_row.notify_on_deposit,
    'notify_on_withdrawal', v_row.notify_on_withdrawal,
    'notify_on_ticket', v_row.notify_on_ticket,
    'notify_on_low_stock', v_row.notify_on_low_stock
  );
END;
$$;

REVOKE ALL ON FUNCTION public.admin_get_private_alert_settings() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_get_private_alert_settings() TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.admin_save_private_alert_settings(
  p_payload jsonb
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_actor_id uuid := auth.uid();
  v_existing public.admin_private_settings%ROWTYPE;
  v_has_existing boolean := false;
  v_raw_tg text := btrim(COALESCE(p_payload ->> 'telegram_bot_token', ''));
  v_raw_dc text := btrim(COALESCE(p_payload ->> 'discord_webhook_url', ''));
  v_clear_tg boolean := COALESCE((p_payload ->> 'clear_telegram_bot_token')::boolean, false);
  v_clear_dc boolean := COALESCE((p_payload ->> 'clear_discord_webhook_url')::boolean, false);
  v_telegram_enabled boolean := COALESCE((p_payload ->> 'telegram_enabled')::boolean, false);
  v_telegram_bot_token text;
  v_telegram_chat_id text := left(btrim(COALESCE(p_payload ->> 'telegram_chat_id', '')), 80);
  v_discord_enabled boolean := COALESCE((p_payload ->> 'discord_enabled')::boolean, false);
  v_discord_webhook_url text;
  v_notify_on_order boolean := COALESCE((p_payload ->> 'notify_on_order')::boolean, true);
  v_notify_on_deposit boolean := COALESCE((p_payload ->> 'notify_on_deposit')::boolean, true);
  v_notify_on_withdrawal boolean := COALESCE((p_payload ->> 'notify_on_withdrawal')::boolean, true);
  v_notify_on_ticket boolean := COALESCE((p_payload ->> 'notify_on_ticket')::boolean, true);
  v_notify_on_low_stock boolean := COALESCE((p_payload ->> 'notify_on_low_stock')::boolean, true);
BEGIN
  IF v_actor_id IS NULL OR NOT public.is_admin() THEN
    RAISE EXCEPTION 'FORBIDDEN' USING ERRCODE = '42501';
  END IF;

  SELECT *
  INTO v_existing
  FROM public.admin_private_settings
  WHERE id = 1
  FOR UPDATE;
  v_has_existing := FOUND;

  IF v_clear_tg THEN
    v_telegram_bot_token := '';
  ELSIF v_raw_tg = '' OR position('••••' in v_raw_tg) > 0 THEN
    v_telegram_bot_token := CASE WHEN v_has_existing THEN v_existing.telegram_bot_token ELSE '' END;
  ELSE
    v_telegram_bot_token := left(v_raw_tg, 200);
  END IF;

  IF v_clear_dc THEN
    v_discord_webhook_url := '';
  ELSIF v_raw_dc = '' OR position('••••' in v_raw_dc) > 0 THEN
    v_discord_webhook_url := CASE WHEN v_has_existing THEN v_existing.discord_webhook_url ELSE '' END;
  ELSE
    v_discord_webhook_url := left(v_raw_dc, 500);
  END IF;

  INSERT INTO public.admin_private_settings (
    id,
    telegram_enabled,
    telegram_bot_token,
    telegram_chat_id,
    discord_enabled,
    discord_webhook_url,
    notify_on_order,
    notify_on_deposit,
    notify_on_withdrawal,
    notify_on_ticket,
    notify_on_low_stock,
    updated_by
  )
  VALUES (
    1,
    v_telegram_enabled,
    v_telegram_bot_token,
    v_telegram_chat_id,
    v_discord_enabled,
    v_discord_webhook_url,
    v_notify_on_order,
    v_notify_on_deposit,
    v_notify_on_withdrawal,
    v_notify_on_ticket,
    v_notify_on_low_stock,
    v_actor_id
  )
  ON CONFLICT (id) DO UPDATE
  SET telegram_enabled = EXCLUDED.telegram_enabled,
      telegram_bot_token = EXCLUDED.telegram_bot_token,
      telegram_chat_id = EXCLUDED.telegram_chat_id,
      discord_enabled = EXCLUDED.discord_enabled,
      discord_webhook_url = EXCLUDED.discord_webhook_url,
      notify_on_order = EXCLUDED.notify_on_order,
      notify_on_deposit = EXCLUDED.notify_on_deposit,
      notify_on_withdrawal = EXCLUDED.notify_on_withdrawal,
      notify_on_ticket = EXCLUDED.notify_on_ticket,
      notify_on_low_stock = EXCLUDED.notify_on_low_stock,
      updated_by = v_actor_id;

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
    'admin_save_private_alert_settings',
    'admin_private_settings',
    '1',
    jsonb_build_object(
      'telegram_enabled', v_telegram_enabled,
      'telegram_configured', v_telegram_bot_token <> '' AND v_telegram_chat_id <> '',
      'discord_enabled', v_discord_enabled,
      'discord_configured', v_discord_webhook_url <> '',
      'notify_on_order', v_notify_on_order,
      'notify_on_deposit', v_notify_on_deposit,
      'notify_on_withdrawal', v_notify_on_withdrawal,
      'notify_on_ticket', v_notify_on_ticket,
      'notify_on_low_stock', v_notify_on_low_stock
    ),
    'Cập nhật cấu hình cảnh báo Telegram Bot / Discord Webhook'
  );

  RETURN jsonb_build_object(
    'saved', true,
    'has_telegram_bot_token', v_telegram_bot_token <> '',
    'has_discord_webhook_url', v_discord_webhook_url <> ''
  );
END;
$$;

REVOKE ALL ON FUNCTION public.admin_save_private_alert_settings(jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_save_private_alert_settings(jsonb) TO authenticated, service_role;

-- ---------------------------------------------------------------------------
-- 4. 10k+ Index Optimization & Expanded Free-Tier Maintenance Pruner
-- ---------------------------------------------------------------------------

DROP INDEX IF EXISTS public.idx_product_keys_available_fifo;
DROP INDEX IF EXISTS public.idx_product_keys_status;
DROP INDEX IF EXISTS public.idx_wallet_tx_user_id;
DROP INDEX IF EXISTS public.idx_deposits_user_id;
DROP INDEX IF EXISTS public.idx_deposits_status;
DROP INDEX IF EXISTS public.idx_deposits_pending_transfer_note;

-- Deduplicate any hypothetical legacy duplicate pending transfer_note before creating UNIQUE index
WITH dup_pending AS (
  SELECT
    id,
    ROW_NUMBER() OVER (PARTITION BY transfer_note ORDER BY created_at DESC, id DESC) AS rn
  FROM public.deposits
  WHERE status = 'pending'
    AND transfer_note IS NOT NULL
)
UPDATE public.deposits d
SET status = 'expired',
    error_note = 'Tự động đóng bản ghi trùng mã chuyển khoản lịch sử'
FROM dup_pending dp
WHERE d.id = dp.id
  AND dp.rn > 1;

CREATE UNIQUE INDEX IF NOT EXISTS uq_deposits_pending_transfer_note
  ON public.deposits (transfer_note)
  WHERE status = 'pending' AND transfer_note IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_deposits_transfer_note_created
  ON public.deposits (transfer_note, created_at DESC)
  WHERE transfer_note IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_deposits_pending_provider_poll
  ON public.deposits (provider, last_queried_at ASC NULLS FIRST, created_at ASC)
  WHERE status = 'pending';

CREATE INDEX IF NOT EXISTS idx_orders_user_created
  ON public.orders (user_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_wallet_tx_user_created_seq
  ON public.wallet_transactions (user_id, created_at DESC, seq DESC);

CREATE INDEX IF NOT EXISTS idx_user_notifications_user_created
  ON public.user_notifications (user_id, created_at DESC, id DESC);

CREATE INDEX IF NOT EXISTS idx_product_keys_key_value
  ON public.product_keys (key_value)
  WHERE status = 'sold';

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
    -- 1. Auto-expire stale manual_bank deposits (> 24h past expires_at)
    UPDATE public.deposits
    SET status = 'expired',
        updated_at = v_now
    WHERE id IN (
      SELECT d.id
      FROM public.deposits d
      WHERE d.provider = 'manual_bank'
        AND d.status = 'pending'
        AND d.expires_at < v_now
      LIMIT 200
      FOR UPDATE SKIP LOCKED
    );

    -- 2. Prune expired rate_limits in larger batches (2000) to protect 500MB budget
    DELETE FROM public.rate_limits
    WHERE key IN (
      SELECT rl.key
      FROM public.rate_limits rl
      WHERE rl.window_start < v_now - interval '2 hours'
      LIMIT 2000
      FOR UPDATE SKIP LOCKED
    );

    -- 3. Delete terminal non-paid deposits ('expired', 'cancelled', 'failed') > 60 days
    DELETE FROM public.deposits
    WHERE id IN (
      SELECT d.id
      FROM public.deposits d
      WHERE d.status IN ('expired', 'cancelled', 'failed')
        AND d.created_at < v_now - interval '60 days'
      LIMIT 200
      FOR UPDATE SKIP LOCKED
    );

    -- 4. Scrub heavy TOAST blobs (raw_callback, qr_code, order_url) on paid deposits > 30 days
    UPDATE public.deposits
    SET raw_callback = NULL,
        qr_code = NULL,
        order_url = NULL
    WHERE id IN (
      SELECT d.id
      FROM public.deposits d
      WHERE d.status = 'paid'
        AND d.created_at < v_now - interval '30 days'
        AND (d.raw_callback IS NOT NULL OR d.qr_code IS NOT NULL OR d.order_url IS NOT NULL)
      LIMIT 200
      FOR UPDATE SKIP LOCKED
    );

    -- 5. Prune resolved/ignored unmatched bank transfers > 60 days
    DELETE FROM public.unmatched_bank_transfers
    WHERE id IN (
      SELECT ubt.id
      FROM public.unmatched_bank_transfers ubt
      WHERE ubt.status IN ('resolved', 'ignored')
        AND ubt.created_at < v_now - interval '60 days'
      LIMIT 200
      FOR UPDATE SKIP LOCKED
    );
  END IF;
END;
$$;

REVOKE ALL ON FUNCTION public.prune_lean_free_tier_data(uuid, boolean) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.prune_lean_free_tier_data(uuid, boolean) TO service_role;

-- ---------------------------------------------------------------------------
-- 5. Service Input Normalization, Coupon Preview & Atomic Checkout Engine
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.validate_and_normalize_service_inputs(
  p_product_mode text,
  p_service_fields jsonb,
  p_raw_inputs jsonb
)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_inputs jsonb := CASE
    WHEN p_raw_inputs IS NOT NULL AND jsonb_typeof(p_raw_inputs) = 'object' THEN p_raw_inputs
    ELSE '{}'::jsonb
  END;
  v_result jsonb := '{}'::jsonb;
  v_seen_ids text[] := ARRAY[]::text[];
  v_field jsonb;
  v_idx integer := 0;
  v_kept integer := 0;
  v_field_id text;
  v_field_label text;
  v_display_key text;
  v_required boolean;
  v_raw_val text;
  v_clean_val text;
BEGIN
  IF p_product_mode <> 'service' THEN
    RETURN '{}'::jsonb;
  END IF;

  IF p_service_fields IS NULL OR jsonb_typeof(p_service_fields) <> 'array' THEN
    RETURN '{}'::jsonb;
  END IF;

  FOR v_field IN
    SELECT elem
    FROM jsonb_array_elements(p_service_fields) WITH ORDINALITY AS t(elem, ord)
    WHERE jsonb_typeof(elem) = 'object'
    ORDER BY ord ASC
  LOOP
    v_idx := v_idx + 1;
    EXIT WHEN v_kept >= 6;

    v_field_id := left(btrim(COALESCE(NULLIF(btrim(v_field ->> 'id'), ''), 'field_' || v_idx)), 80);
    IF v_field_id = ANY(v_seen_ids) THEN
      CONTINUE;
    END IF;
    v_seen_ids := array_append(v_seen_ids, v_field_id);
    v_kept := v_kept + 1;

    v_field_label := left(btrim(COALESCE(NULLIF(btrim(v_field ->> 'label'), ''), v_field_id)), 80);
    v_display_key := COALESCE(NULLIF(v_field_label, ''), v_field_id, 'field_' || v_idx);
    IF v_result ? v_display_key THEN
      v_display_key := left(v_display_key, 64) || ' (' || left(v_field_id, 12) || ')';
    END IF;

    v_required := CASE
      WHEN jsonb_typeof(v_field -> 'required') = 'boolean' THEN (v_field ->> 'required')::boolean
      ELSE true
    END;

    v_raw_val := COALESCE(
      NULLIF(v_inputs ->> v_field_id, ''),
      NULLIF(v_inputs ->> v_field_label, ''),
      ''
    );
    v_clean_val := left(btrim(COALESCE(v_raw_val, '')), 500);

    IF v_required AND v_clean_val = '' THEN
      RAISE EXCEPTION 'MISSING_SERVICE_INPUT' USING ERRCODE = 'P0001';
    END IF;

    IF v_clean_val <> '' THEN
      v_result := jsonb_set(v_result, ARRAY[v_display_key], to_jsonb(v_clean_val), true);
    END IF;
  END LOOP;

  RETURN v_result;
END;
$$;

REVOKE ALL ON FUNCTION public.validate_and_normalize_service_inputs(text, jsonb, jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.validate_and_normalize_service_inputs(text, jsonb, jsonb)
  TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.validate_coupon_preview(
  p_coupon_code text,
  p_product_id uuid,
  p_quantity integer
)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_user_id uuid := auth.uid();
  v_now timestamptz := now();
  v_clean_code text := upper(btrim(COALESCE(p_coupon_code, '')));
  v_product public.products%ROWTYPE;
  v_coupon public.coupons%ROWTYPE;
  v_unit_price bigint;
  v_subtotal bigint;
  v_raw_discount bigint;
  v_discount_amount bigint := 0;
  v_user_uses integer := 0;
BEGIN
  IF p_quantity IS NULL OR p_quantity < 1 OR p_quantity > 10 THEN
    RAISE EXCEPTION 'INVALID_QUANTITY' USING ERRCODE = 'P0001';
  END IF;

  IF v_clean_code = '' THEN
    RAISE EXCEPTION 'COUPON_INVALID' USING ERRCODE = 'P0001';
  END IF;

  SELECT *
  INTO v_product
  FROM public.products
  WHERE id = p_product_id;

  IF NOT FOUND OR NOT v_product.is_visible OR NOT v_product.is_on_sale THEN
    RAISE EXCEPTION 'PRODUCT_UNAVAILABLE' USING ERRCODE = 'P0001';
  END IF;

  IF v_product.operational_status = 'maintenance' THEN
    RAISE EXCEPTION 'PRODUCT_MAINTENANCE' USING ERRCODE = 'P0001';
  END IF;

  IF v_product.product_mode IN ('free_link', 'free_direct') THEN
    RAISE EXCEPTION 'FREE_PRODUCT_NO_ORDER' USING ERRCODE = 'P0001';
  END IF;

  v_unit_price := public.resolve_effective_unit_price(
    v_product.price,
    v_product.flash_sale_price,
    v_product.flash_sale_ends_at,
    v_product.volume_tiers,
    p_quantity,
    v_now
  );
  v_subtotal := v_unit_price * p_quantity::bigint;

  SELECT *
  INTO v_coupon
  FROM public.coupons c
  WHERE upper(btrim(c.code)) = v_clean_code;

  IF NOT FOUND OR NOT v_coupon.is_active THEN
    RAISE EXCEPTION 'COUPON_INVALID' USING ERRCODE = 'P0001';
  END IF;

  IF v_coupon.starts_at IS NOT NULL AND v_now < v_coupon.starts_at THEN
    RAISE EXCEPTION 'COUPON_NOT_STARTED' USING ERRCODE = 'P0001';
  END IF;

  IF v_coupon.expires_at IS NOT NULL AND v_now > v_coupon.expires_at THEN
    RAISE EXCEPTION 'COUPON_EXPIRED' USING ERRCODE = 'P0001';
  END IF;

  IF v_coupon.product_id IS NOT NULL AND v_coupon.product_id <> v_product.id THEN
    RAISE EXCEPTION 'COUPON_WRONG_PRODUCT' USING ERRCODE = 'P0001';
  END IF;

  IF v_subtotal < v_coupon.min_order_amount THEN
    RAISE EXCEPTION 'COUPON_MIN_ORDER_NOT_MET' USING ERRCODE = 'P0001';
  END IF;

  IF v_coupon.max_uses IS NOT NULL AND v_coupon.used_count >= v_coupon.max_uses THEN
    RAISE EXCEPTION 'COUPON_USAGE_LIMIT_REACHED' USING ERRCODE = 'P0001';
  END IF;

  IF v_user_id IS NOT NULL THEN
    SELECT COUNT(DISTINCT COALESCE(o.batch_code, o.id::text))::integer
    INTO v_user_uses
    FROM public.orders o
    WHERE o.user_id = v_user_id
      AND o.coupon_id = v_coupon.id
      AND o.status <> 'refunded';

    IF v_user_uses >= v_coupon.max_uses_per_user THEN
      RAISE EXCEPTION 'COUPON_USER_LIMIT_REACHED' USING ERRCODE = 'P0001';
    END IF;
  END IF;

  IF v_coupon.discount_type = 'percent' THEN
    v_raw_discount := (v_subtotal * v_coupon.discount_value) / 100;
    IF v_coupon.max_discount_amount IS NOT NULL
       AND v_raw_discount > v_coupon.max_discount_amount THEN
      v_raw_discount := v_coupon.max_discount_amount;
    END IF;
  ELSE
    v_raw_discount := v_coupon.discount_value;
  END IF;

  v_discount_amount := LEAST(v_subtotal, GREATEST(0::bigint, v_raw_discount));

  RETURN jsonb_build_object(
    'valid', true,
    'coupon_id', v_coupon.id,
    'code', upper(btrim(v_coupon.code)),
    'title', v_coupon.title,
    'discount_type', v_coupon.discount_type,
    'discount_value', v_coupon.discount_value,
    'max_discount_amount', v_coupon.max_discount_amount,
    'unit_price', v_unit_price,
    'subtotal_amount', v_subtotal,
    'discount_amount', v_discount_amount,
    'final_amount', GREATEST(0::bigint, v_subtotal - v_discount_amount)
  );
END;
$$;

REVOKE ALL ON FUNCTION public.validate_coupon_preview(text, uuid, integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.validate_coupon_preview(text, uuid, integer)
  TO anon, authenticated, service_role;

-- Internal core single-product checkout engine (invoked by purchase_product & deposit checkout_intent)
CREATE OR REPLACE FUNCTION public._execute_purchase_for_user(
  p_buyer_id uuid,
  p_product_id uuid,
  p_quantity integer,
  p_idempotency_key text,
  p_customer_note text DEFAULT '',
  p_coupon_code text DEFAULT NULL,
  p_service_inputs jsonb DEFAULT '{}'::jsonb,
  p_expected_total_amount bigint DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_profile public.profiles%ROWTYPE;
  v_existing_order public.orders%ROWTYPE;
  v_product public.products%ROWTYPE;
  v_coupon public.coupons%ROWTYPE;
  v_coupon_id uuid := NULL;
  v_applied_coupon_code text := NULL;
  v_clean_coupon_code text := upper(btrim(COALESCE(p_coupon_code, '')));
  v_user_coupon_uses integer := 0;
  v_unit_price bigint;
  v_subtotal bigint;
  v_raw_discount bigint := 0;
  v_discount_amount bigint := 0;
  v_total_amount bigint;
  v_bonus_used bigint := 0;
  v_cash_used bigint := 0;
  v_key_ids uuid[];
  v_now timestamptz := now();
  v_today_vn text;
  v_order_code text;
  v_order_id uuid;
  v_attempt integer := 0;
  v_balance_before bigint;
  v_balance_after bigint;
  v_bonus_after bigint;
  v_snapshot jsonb;
  v_clean_note text := left(btrim(COALESCE(p_customer_note, '')), 500);
  v_clean_service_inputs jsonb := '{}'::jsonb;
  v_order_status text;
  v_fulfillment_mode text;
  v_is_preorder boolean := false;
  v_sla_deadline_at timestamptz := NULL;
  v_auto_delivery_note text := NULL;
  v_unit_cost bigint := 0;
  v_uses_stock_limit boolean := false;
BEGIN
  IF p_buyer_id IS NULL THEN
    RAISE EXCEPTION 'UNAUTHORIZED' USING ERRCODE = 'P0001';
  END IF;

  IF p_quantity IS NULL OR p_quantity < 1 OR p_quantity > 10 THEN
    RAISE EXCEPTION 'INVALID_QUANTITY' USING ERRCODE = 'P0001';
  END IF;

  IF p_idempotency_key IS NULL OR char_length(btrim(p_idempotency_key)) < 8 THEN
    RAISE EXCEPTION 'INVALID_IDEMPOTENCY_KEY' USING ERRCODE = 'P0001';
  END IF;

  -- Lock 1: profiles
  SELECT *
  INTO v_profile
  FROM public.profiles
  WHERE id = p_buyer_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'UNAUTHORIZED' USING ERRCODE = 'P0001';
  END IF;

  IF v_profile.is_banned THEN
    RAISE EXCEPTION 'ACCOUNT_BANNED' USING ERRCODE = 'P0001';
  END IF;

  SELECT *
  INTO v_existing_order
  FROM public.orders
  WHERE idempotency_key = p_idempotency_key;

  IF FOUND THEN
    IF v_existing_order.user_id <> p_buyer_id THEN
      RAISE EXCEPTION 'INVALID_IDEMPOTENCY_KEY' USING ERRCODE = 'P0001';
    END IF;

    RETURN jsonb_build_object(
      'order_id', v_existing_order.id,
      'order_code', v_existing_order.order_code,
      'status', v_existing_order.status,
      'quantity', v_existing_order.quantity,
      'unit_price', v_existing_order.unit_price,
      'subtotal_amount', v_existing_order.subtotal_amount,
      'discount_amount', v_existing_order.discount_amount,
      'coupon_code', v_existing_order.coupon_code,
      'total_amount', v_existing_order.total_amount,
      'cash_paid', v_existing_order.cash_paid,
      'bonus_paid', v_existing_order.bonus_paid,
      'balance_after', v_profile.balance,
      'is_preorder', v_existing_order.is_preorder,
      'sla_deadline_at', v_existing_order.sla_deadline_at,
      'idempotent', true
    );
  END IF;

  -- Lock 2: products
  SELECT *
  INTO v_product
  FROM public.products
  WHERE id = p_product_id
  FOR UPDATE;

  IF NOT FOUND OR NOT v_product.is_visible OR NOT v_product.is_on_sale THEN
    RAISE EXCEPTION 'PRODUCT_UNAVAILABLE' USING ERRCODE = 'P0001';
  END IF;

  IF v_product.operational_status = 'maintenance' THEN
    RAISE EXCEPTION 'PRODUCT_MAINTENANCE' USING ERRCODE = 'P0001';
  END IF;

  IF v_product.product_mode IN ('free_link', 'free_direct') THEN
    RAISE EXCEPTION 'FREE_PRODUCT_NO_ORDER' USING ERRCODE = 'P0001';
  END IF;

  v_uses_stock_limit :=
    (v_product.product_mode = 'paid_auto' AND COALESCE(v_product.product_specs ->> 'auto_delivery_kind', '') = 'fixed')
    OR v_product.product_mode IN ('paid_manual', 'service');

  IF v_uses_stock_limit AND v_product.stock_limit IS NOT NULL AND v_product.stock_limit < p_quantity THEN
    RAISE EXCEPTION 'OUT_OF_STOCK' USING ERRCODE = 'P0001';
  END IF;

  v_clean_service_inputs := public.validate_and_normalize_service_inputs(
    v_product.product_mode,
    v_product.service_fields,
    p_service_inputs
  );

  v_unit_price := public.resolve_effective_unit_price(
    v_product.price,
    v_product.flash_sale_price,
    v_product.flash_sale_ends_at,
    v_product.volume_tiers,
    p_quantity,
    v_now
  );
  v_subtotal := v_unit_price * p_quantity::bigint;

  -- Lock 3 (optional): coupons
  IF v_clean_coupon_code <> '' THEN
    SELECT *
    INTO v_coupon
    FROM public.coupons c
    WHERE upper(btrim(c.code)) = v_clean_coupon_code
    FOR UPDATE;

    IF NOT FOUND OR NOT v_coupon.is_active THEN
      RAISE EXCEPTION 'COUPON_INVALID' USING ERRCODE = 'P0001';
    END IF;

    IF v_coupon.starts_at IS NOT NULL AND v_now < v_coupon.starts_at THEN
      RAISE EXCEPTION 'COUPON_NOT_STARTED' USING ERRCODE = 'P0001';
    END IF;

    IF v_coupon.expires_at IS NOT NULL AND v_now > v_coupon.expires_at THEN
      RAISE EXCEPTION 'COUPON_EXPIRED' USING ERRCODE = 'P0001';
    END IF;

    IF v_coupon.product_id IS NOT NULL AND v_coupon.product_id <> v_product.id THEN
      RAISE EXCEPTION 'COUPON_WRONG_PRODUCT' USING ERRCODE = 'P0001';
    END IF;

    IF v_subtotal < v_coupon.min_order_amount THEN
      RAISE EXCEPTION 'COUPON_MIN_ORDER_NOT_MET' USING ERRCODE = 'P0001';
    END IF;

    IF v_coupon.max_uses IS NOT NULL AND v_coupon.used_count >= v_coupon.max_uses THEN
      RAISE EXCEPTION 'COUPON_USAGE_LIMIT_REACHED' USING ERRCODE = 'P0001';
    END IF;

    SELECT COUNT(DISTINCT COALESCE(o.batch_code, o.id::text))::integer
    INTO v_user_coupon_uses
    FROM public.orders o
    WHERE o.user_id = p_buyer_id
      AND o.coupon_id = v_coupon.id
      AND o.status <> 'refunded';

    IF v_user_coupon_uses >= v_coupon.max_uses_per_user THEN
      RAISE EXCEPTION 'COUPON_USER_LIMIT_REACHED' USING ERRCODE = 'P0001';
    END IF;

    IF v_coupon.discount_type = 'percent' THEN
      v_raw_discount := (v_subtotal * v_coupon.discount_value) / 100;
      IF v_coupon.max_discount_amount IS NOT NULL
         AND v_raw_discount > v_coupon.max_discount_amount THEN
        v_raw_discount := v_coupon.max_discount_amount;
      END IF;
    ELSE
      v_raw_discount := v_coupon.discount_value;
    END IF;

    v_discount_amount := LEAST(v_subtotal, GREATEST(0::bigint, v_raw_discount));
    IF v_discount_amount > 0 THEN
      v_coupon_id := v_coupon.id;
      v_applied_coupon_code := upper(btrim(v_coupon.code));
    END IF;
  END IF;

  v_total_amount := GREATEST(0::bigint, v_subtotal - v_discount_amount);

  IF p_expected_total_amount IS NOT NULL AND v_total_amount > p_expected_total_amount THEN
    RAISE EXCEPTION 'PRICE_CHANGED' USING ERRCODE = 'P0001';
  END IF;

  IF v_profile.balance < v_total_amount THEN
    RAISE EXCEPTION 'INSUFFICIENT_BALANCE' USING ERRCODE = 'P0001';
  END IF;

  -- Lock 4: product_keys (FIFO) or atomic fixed auto-delivery
  IF v_product.product_mode = 'paid_auto' THEN
    IF COALESCE(v_product.product_specs ->> 'auto_delivery_kind', '') = 'fixed' THEN
      v_key_ids := NULL;
      v_order_status := 'completed';
      v_fulfillment_mode := 'auto';
      v_is_preorder := false;
      v_auto_delivery_note := NULLIF(btrim(COALESCE(v_product.free_public_code, '')), '');
    ELSE
      SELECT array_agg(k.id ORDER BY k.created_at ASC, k.seq ASC, k.id ASC)
      INTO v_key_ids
      FROM (
        SELECT pk.id, pk.created_at, pk.seq
        FROM public.product_keys pk
        WHERE pk.product_id = p_product_id
          AND pk.status = 'available'
        ORDER BY pk.created_at ASC, pk.seq ASC, pk.id ASC
        LIMIT p_quantity
        FOR UPDATE SKIP LOCKED
      ) k;

      IF v_key_ids IS NOT NULL AND COALESCE(array_length(v_key_ids, 1), 0) = p_quantity THEN
        v_order_status := 'completed';
        v_fulfillment_mode := 'auto';
        v_is_preorder := false;
      ELSIF v_product.allow_preorder = true THEN
        v_key_ids := NULL;
        v_order_status := 'pending_approval';
        v_fulfillment_mode := 'manual';
        v_is_preorder := true;
      ELSE
        RAISE EXCEPTION 'OUT_OF_STOCK' USING ERRCODE = 'P0001';
      END IF;
    END IF;
  ELSE
    v_order_status := 'pending_approval';
    v_fulfillment_mode := 'manual';
    v_is_preorder := false;
  END IF;

  IF v_order_status = 'pending_approval'
     AND v_product.sla_hours IS NOT NULL
     AND v_product.sla_hours > 0 THEN
    v_sla_deadline_at := v_now + make_interval(hours => v_product.sla_hours);
  END IF;

  v_bonus_used := LEAST(v_profile.bonus_balance, v_total_amount);
  v_cash_used := v_total_amount - v_bonus_used;

  -- Lock 5: orders
  v_today_vn := to_char(v_now AT TIME ZONE 'Asia/Ho_Chi_Minh', 'YYYYMMDD');
  v_snapshot := jsonb_build_object(
    'id', v_product.id,
    'name', v_product.name,
    'slug', v_product.slug,
    'price', v_unit_price,
    'base_price', v_product.price,
    'thumbnail_url', v_product.thumbnail_url,
    'product_mode', v_product.product_mode,
    'variant_label', NULLIF(btrim(v_product.variant_label), ''),
    'warranty_label', NULLIF(btrim(v_product.warranty_label), ''),
    'version_label', NULLIF(btrim(v_product.version_label), ''),
    'download_url', CASE
      WHEN v_order_status = 'completed' THEN NULLIF(btrim(v_product.download_url), '')
      ELSE NULL
    END,
    'sla_hours', v_product.sla_hours,
    'sla_label', NULLIF(btrim(v_product.sla_label), ''),
    'is_preorder', v_is_preorder,
    'service_inputs', v_clean_service_inputs,
    'subtotal_amount', v_subtotal,
    'discount_amount', v_discount_amount,
    'coupon_code', v_applied_coupon_code
  );

  LOOP
    v_attempt := v_attempt + 1;
    v_order_code := 'HLOI-' || v_today_vn || '-' ||
      upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 6));

    BEGIN
      INSERT INTO public.orders (
        order_code,
        user_id,
        product_id,
        quantity,
        unit_price,
        subtotal_amount,
        discount_amount,
        coupon_id,
        coupon_code,
        total_amount,
        cash_paid,
        bonus_paid,
        status,
        fulfillment_mode,
        customer_note,
        admin_delivery_note,
        approved_at,
        service_inputs,
        sla_deadline_at,
        is_preorder,
        idempotency_key,
        product_snapshot
      )
      VALUES (
        v_order_code,
        p_buyer_id,
        p_product_id,
        p_quantity,
        v_unit_price,
        v_subtotal,
        v_discount_amount,
        v_coupon_id,
        v_applied_coupon_code,
        v_total_amount,
        v_cash_used,
        v_bonus_used,
        v_order_status,
        v_fulfillment_mode,
        v_clean_note,
        v_auto_delivery_note,
        CASE WHEN v_order_status = 'completed' THEN v_now ELSE NULL END,
        v_clean_service_inputs,
        v_sla_deadline_at,
        v_is_preorder,
        p_idempotency_key,
        v_snapshot
      )
      RETURNING id INTO v_order_id;

      EXIT;
    EXCEPTION
      WHEN unique_violation THEN
        IF v_attempt >= 5 THEN
          RAISE;
        END IF;
    END;
  END LOOP;

  v_unit_cost := COALESCE(v_product.cost_price, 0);
  INSERT INTO public.order_costs (order_id, unit_cost, total_cost)
  VALUES (v_order_id, v_unit_cost, v_unit_cost * p_quantity::bigint);

  IF v_coupon_id IS NOT NULL THEN
    UPDATE public.coupons
    SET used_count = used_count + 1
    WHERE id = v_coupon_id;
  END IF;

  IF v_order_status = 'completed' AND v_key_ids IS NOT NULL THEN
    UPDATE public.product_keys
    SET status = 'sold',
        order_id = v_order_id,
        sold_to = p_buyer_id,
        sold_at = v_now,
        hwid_hash = NULL,
        hwid_bound_at = NULL
    WHERE id = ANY(v_key_ids);
  END IF;

  UPDATE public.products
  SET sold_count = sold_count + CASE WHEN v_order_status = 'completed' THEN p_quantity ELSE 0 END,
      stock_limit = CASE
        WHEN v_uses_stock_limit AND stock_limit IS NOT NULL
          THEN GREATEST(0, stock_limit - p_quantity)
        ELSE stock_limit
      END
  WHERE id = p_product_id;

  v_balance_before := v_profile.balance;
  v_balance_after := v_balance_before - v_total_amount;
  v_bonus_after := v_profile.bonus_balance - v_bonus_used;

  UPDATE public.profiles
  SET balance = v_balance_after,
      bonus_balance = v_bonus_after
  WHERE id = p_buyer_id;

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
    p_buyer_id,
    'purchase',
    -v_total_amount,
    v_balance_before,
    v_balance_after,
    v_order_id,
    CASE
      WHEN v_is_preorder
        THEN 'Đặt trước ' || v_product.name || ' (x' || p_quantity || ') - ' || v_order_code
      WHEN v_product.product_mode = 'service'
        THEN 'Đặt dịch vụ ' || v_product.name || ' (x' || p_quantity || ') - ' || v_order_code
      WHEN v_fulfillment_mode = 'manual'
        THEN 'Đặt mua (chờ duyệt) ' || v_product.name || ' (x' || p_quantity || ') - ' || v_order_code
      ELSE 'Mua ' || v_product.name || ' (x' || p_quantity || ') - ' || v_order_code
    END || COALESCE(' [Mã: ' || v_applied_coupon_code || ']', ''),
    p_buyer_id
  );

  INSERT INTO public.user_notifications (user_id, kind, title, body, href)
  VALUES (
    p_buyer_id,
    CASE WHEN v_product.product_mode = 'service' THEN 'service' ELSE 'order' END,
    CASE
      WHEN v_order_status = 'completed' THEN 'Đơn hàng ' || v_order_code || ' đã giao tự động'
      WHEN v_is_preorder THEN 'Đã ghi nhận Đặt trước ' || v_order_code
      ELSE 'Đã tiếp nhận đơn thủ công ' || v_order_code
    END,
    v_product.name || ' (x' || p_quantity || ')',
    '/orders/' || v_order_code
  );

  PERFORM public.prune_lean_free_tier_data(p_buyer_id);

  RETURN jsonb_build_object(
    'order_id', v_order_id,
    'order_code', v_order_code,
    'status', v_order_status,
    'quantity', p_quantity,
    'unit_price', v_unit_price,
    'subtotal_amount', v_subtotal,
    'discount_amount', v_discount_amount,
    'coupon_code', v_applied_coupon_code,
    'total_amount', v_total_amount,
    'cash_paid', v_cash_used,
    'bonus_paid', v_bonus_used,
    'balance_after', v_balance_after,
    'is_preorder', v_is_preorder,
    'sla_deadline_at', v_sla_deadline_at,
    'idempotent', false
  );
END;
$$;

REVOKE ALL ON FUNCTION public._execute_purchase_for_user(uuid, uuid, integer, text, text, text, jsonb, bigint)
  FROM PUBLIC, anon, authenticated, service_role;

DROP FUNCTION IF EXISTS public.purchase_product(uuid, integer, text);
DROP FUNCTION IF EXISTS public.purchase_product(uuid, integer, text, text);
DROP FUNCTION IF EXISTS public.purchase_product(uuid, integer, text, text, text);
DROP FUNCTION IF EXISTS public.purchase_product(uuid, integer, text, text, text, jsonb);

CREATE OR REPLACE FUNCTION public.purchase_product(
  p_product_id uuid,
  p_quantity integer,
  p_idempotency_key text,
  p_customer_note text DEFAULT '',
  p_coupon_code text DEFAULT NULL,
  p_service_inputs jsonb DEFAULT '{}'::jsonb,
  p_expected_total_amount bigint DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_user_id uuid := auth.uid();
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'UNAUTHORIZED' USING ERRCODE = 'P0001';
  END IF;

  RETURN public._execute_purchase_for_user(
    v_user_id,
    p_product_id,
    p_quantity,
    p_idempotency_key,
    p_customer_note,
    p_coupon_code,
    p_service_inputs,
    p_expected_total_amount
  );
END;
$$;

REVOKE ALL ON FUNCTION public.purchase_product(uuid, integer, text, text, text, jsonb, bigint) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.purchase_product(uuid, integer, text, text, text, jsonb, bigint) TO authenticated;

-- Internal core cart checkout engine (invoked by checkout_cart & deposit checkout_intent)
CREATE OR REPLACE FUNCTION public._execute_cart_for_user(
  p_buyer_id uuid,
  p_items jsonb,
  p_idempotency_key text,
  p_coupon_code text DEFAULT NULL,
  p_expected_total_amount bigint DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_profile public.profiles%ROWTYPE;
  v_first_existing public.orders%ROWTYPE;
  v_existing_orders_json jsonb;
  v_existing_coupon_code text := NULL;
  v_clean_coupon_code text := upper(btrim(COALESCE(p_coupon_code, '')));
  v_coupon public.coupons%ROWTYPE;
  v_coupon_id uuid := NULL;
  v_applied_coupon_code text := NULL;
  v_user_coupon_uses integer := 0;
  v_now timestamptz := now();
  v_today_vn text;
  v_batch_code text;
  v_item_count integer;
  v_distinct_product_count integer := 0;
  v_cart_subtotal bigint := 0;
  v_eligible_subtotal bigint := 0;
  v_raw_discount bigint := 0;
  v_cart_discount bigint := 0;
  v_cart_total bigint := 0;
  v_qualifying_count integer := 0;
  v_qualifying_seen integer := 0;
  v_discount_allocated bigint := 0;
  v_running_balance bigint;
  v_running_bonus bigint;
  v_balance_before bigint;
  v_bonus_used bigint;
  v_cash_used bigint;
  v_claimed_all_key_ids uuid[] := ARRAY[]::uuid[];
  v_orders_out jsonb := '[]'::jsonb;
  v_first_order_code text := NULL;
  v_rec record;
  v_product public.products%ROWTYPE;
  v_clean_service_inputs jsonb;
  v_unit_price bigint;
  v_item_subtotal bigint;
  v_item_discount bigint;
  v_item_total bigint;
  v_item_coupon_id uuid;
  v_item_coupon_code text;
  v_key_ids uuid[];
  v_order_status text;
  v_fulfillment_mode text;
  v_is_preorder boolean;
  v_sla_deadline_at timestamptz;
  v_item_delivery_note text;
  v_order_code text;
  v_order_id uuid;
  v_attempt integer;
  v_snapshot jsonb;
  v_unit_cost bigint;
  v_uses_stock_limit boolean;
BEGIN
  IF p_buyer_id IS NULL THEN
    RAISE EXCEPTION 'UNAUTHORIZED' USING ERRCODE = 'P0001';
  END IF;

  IF p_idempotency_key IS NULL OR char_length(btrim(p_idempotency_key)) < 8 THEN
    RAISE EXCEPTION 'INVALID_IDEMPOTENCY_KEY' USING ERRCODE = 'P0001';
  END IF;

  IF p_items IS NULL OR jsonb_typeof(p_items) <> 'array' THEN
    RAISE EXCEPTION 'INVALID_QUANTITY' USING ERRCODE = 'P0001';
  END IF;

  v_item_count := jsonb_array_length(p_items);
  IF v_item_count < 1 OR v_item_count > 10 THEN
    RAISE EXCEPTION 'INVALID_QUANTITY' USING ERRCODE = 'P0001';
  END IF;

  -- Lock 1: profiles
  SELECT *
  INTO v_profile
  FROM public.profiles
  WHERE id = p_buyer_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'UNAUTHORIZED' USING ERRCODE = 'P0001';
  END IF;

  IF v_profile.is_banned THEN
    RAISE EXCEPTION 'ACCOUNT_BANNED' USING ERRCODE = 'P0001';
  END IF;

  SELECT *
  INTO v_first_existing
  FROM public.orders
  WHERE idempotency_key = p_idempotency_key || ':1';

  IF FOUND THEN
    IF v_first_existing.user_id <> p_buyer_id THEN
      RAISE EXCEPTION 'INVALID_IDEMPOTENCY_KEY' USING ERRCODE = 'P0001';
    END IF;

    SELECT
      COALESCE(jsonb_agg(
        jsonb_build_object(
          'order_id', o.id,
          'order_code', o.order_code,
          'product_id', o.product_id,
          'status', o.status,
          'quantity', o.quantity,
          'unit_price', o.unit_price,
          'subtotal_amount', o.subtotal_amount,
          'discount_amount', o.discount_amount,
          'total_amount', o.total_amount,
          'is_preorder', o.is_preorder,
          'sla_deadline_at', o.sla_deadline_at
        )
        ORDER BY o.created_at ASC, o.id ASC
      ), '[]'::jsonb),
      COALESCE(SUM(o.subtotal_amount), 0)::bigint,
      COALESCE(SUM(o.discount_amount), 0)::bigint,
      COALESCE(SUM(o.total_amount), 0)::bigint,
      MAX(o.coupon_code)
    INTO
      v_existing_orders_json,
      v_cart_subtotal,
      v_cart_discount,
      v_cart_total,
      v_existing_coupon_code
    FROM public.orders o
    WHERE o.user_id = p_buyer_id
      AND o.batch_code = v_first_existing.batch_code;

    RETURN jsonb_build_object(
      'batch_code', v_first_existing.batch_code,
      'coupon_code', v_existing_coupon_code,
      'orders', v_existing_orders_json,
      'subtotal_amount', v_cart_subtotal,
      'discount_amount', v_cart_discount,
      'total_amount', v_cart_total,
      'balance_after', v_profile.balance,
      'idempotent', true
    );
  END IF;

  CREATE TEMP TABLE IF NOT EXISTS _tmp_cart_items (
    orig_idx integer NOT NULL,
    product_id uuid NOT NULL,
    quantity integer NOT NULL,
    customer_note text NOT NULL,
    raw_service_inputs jsonb NOT NULL,
    clean_service_inputs jsonb NOT NULL,
    unit_price bigint NOT NULL,
    subtotal_amount bigint NOT NULL,
    discount_amount bigint NOT NULL,
    order_status text NOT NULL,
    fulfillment_mode text NOT NULL,
    is_preorder boolean NOT NULL,
    sla_deadline_at timestamptz,
    key_ids uuid[]
  ) ON COMMIT DROP;
  TRUNCATE TABLE _tmp_cart_items;

  -- Lock 2: products in deterministic UUID order & block duplicate product_id scalping
  FOR v_rec IN
    SELECT
      elem.ordinality::integer AS orig_idx,
      NULLIF(btrim(COALESCE(elem.val ->> 'product_id', elem.val ->> 'productId', '')), '') AS raw_pid,
      COALESCE(elem.val ->> 'quantity', '') AS raw_qty,
      left(btrim(COALESCE(elem.val ->> 'customer_note', elem.val ->> 'customerNote', '')), 500) AS clean_note,
      COALESCE(elem.val -> 'service_inputs', elem.val -> 'serviceInputs', '{}'::jsonb) AS raw_service_inputs
    FROM jsonb_array_elements(p_items) WITH ORDINALITY AS elem(val, ordinality)
    ORDER BY NULLIF(btrim(COALESCE(elem.val ->> 'product_id', elem.val ->> 'productId', '')), '') ASC, elem.ordinality ASC
  LOOP
    IF v_rec.raw_pid IS NULL
       OR v_rec.raw_pid !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN
      RAISE EXCEPTION 'INVALID_PRODUCT' USING ERRCODE = 'P0001';
    END IF;

    IF v_rec.raw_qty !~ '^[0-9]+$' THEN
      RAISE EXCEPTION 'INVALID_QUANTITY' USING ERRCODE = 'P0001';
    END IF;

    IF v_rec.raw_qty::integer < 1 OR v_rec.raw_qty::integer > 10 THEN
      RAISE EXCEPTION 'INVALID_QUANTITY' USING ERRCODE = 'P0001';
    END IF;

    IF EXISTS (SELECT 1 FROM _tmp_cart_items t WHERE t.product_id = v_rec.raw_pid::uuid) THEN
      RAISE EXCEPTION 'DUPLICATE_CART_PRODUCT' USING ERRCODE = 'P0001';
    END IF;

    SELECT *
    INTO v_product
    FROM public.products
    WHERE id = v_rec.raw_pid::uuid
    FOR UPDATE;

    IF NOT FOUND OR NOT v_product.is_visible OR NOT v_product.is_on_sale THEN
      RAISE EXCEPTION 'PRODUCT_UNAVAILABLE' USING ERRCODE = 'P0001';
    END IF;

    IF v_product.operational_status = 'maintenance' THEN
      RAISE EXCEPTION 'PRODUCT_MAINTENANCE' USING ERRCODE = 'P0001';
    END IF;

    IF v_product.product_mode IN ('free_link', 'free_direct') THEN
      RAISE EXCEPTION 'FREE_PRODUCT_NO_ORDER' USING ERRCODE = 'P0001';
    END IF;

    v_clean_service_inputs := public.validate_and_normalize_service_inputs(
      v_product.product_mode,
      v_product.service_fields,
      v_rec.raw_service_inputs
    );

    v_unit_price := public.resolve_effective_unit_price(
      v_product.price,
      v_product.flash_sale_price,
      v_product.flash_sale_ends_at,
      v_product.volume_tiers,
      v_rec.raw_qty::integer,
      v_now
    );
    v_item_subtotal := v_unit_price * v_rec.raw_qty::bigint;
    v_cart_subtotal := v_cart_subtotal + v_item_subtotal;

    INSERT INTO _tmp_cart_items (
      orig_idx,
      product_id,
      quantity,
      customer_note,
      raw_service_inputs,
      clean_service_inputs,
      unit_price,
      subtotal_amount,
      discount_amount,
      order_status,
      fulfillment_mode,
      is_preorder,
      sla_deadline_at,
      key_ids
    )
    VALUES (
      v_rec.orig_idx,
      v_product.id,
      v_rec.raw_qty::integer,
      v_rec.clean_note,
      v_rec.raw_service_inputs,
      v_clean_service_inputs,
      v_unit_price,
      v_item_subtotal,
      0,
      'pending_approval',
      'manual',
      false,
      NULL,
      NULL
    );
  END LOOP;

  SELECT COUNT(DISTINCT product_id)::integer
  INTO v_distinct_product_count
  FROM _tmp_cart_items;

  IF v_distinct_product_count <> v_item_count THEN
    RAISE EXCEPTION 'DUPLICATE_CART_PRODUCT' USING ERRCODE = 'P0001';
  END IF;

  -- Lock 3 (optional): coupons
  IF v_clean_coupon_code <> '' THEN
    SELECT *
    INTO v_coupon
    FROM public.coupons c
    WHERE upper(btrim(c.code)) = v_clean_coupon_code
    FOR UPDATE;

    IF NOT FOUND OR NOT v_coupon.is_active THEN
      RAISE EXCEPTION 'COUPON_INVALID' USING ERRCODE = 'P0001';
    END IF;

    IF v_coupon.starts_at IS NOT NULL AND v_now < v_coupon.starts_at THEN
      RAISE EXCEPTION 'COUPON_NOT_STARTED' USING ERRCODE = 'P0001';
    END IF;

    IF v_coupon.expires_at IS NOT NULL AND v_now > v_coupon.expires_at THEN
      RAISE EXCEPTION 'COUPON_EXPIRED' USING ERRCODE = 'P0001';
    END IF;

    SELECT
      COALESCE(SUM(t.subtotal_amount), 0)::bigint,
      COUNT(*)::integer
    INTO v_eligible_subtotal, v_qualifying_count
    FROM _tmp_cart_items t
    WHERE v_coupon.product_id IS NULL OR t.product_id = v_coupon.product_id;

    IF v_coupon.product_id IS NOT NULL AND v_qualifying_count = 0 THEN
      RAISE EXCEPTION 'COUPON_WRONG_PRODUCT' USING ERRCODE = 'P0001';
    END IF;

    IF v_eligible_subtotal < v_coupon.min_order_amount THEN
      RAISE EXCEPTION 'COUPON_MIN_ORDER_NOT_MET' USING ERRCODE = 'P0001';
    END IF;

    IF v_coupon.max_uses IS NOT NULL AND v_coupon.used_count >= v_coupon.max_uses THEN
      RAISE EXCEPTION 'COUPON_USAGE_LIMIT_REACHED' USING ERRCODE = 'P0001';
    END IF;

    SELECT COUNT(DISTINCT COALESCE(o.batch_code, o.id::text))::integer
    INTO v_user_coupon_uses
    FROM public.orders o
    WHERE o.user_id = p_buyer_id
      AND o.coupon_id = v_coupon.id
      AND o.status <> 'refunded';

    IF v_user_coupon_uses >= v_coupon.max_uses_per_user THEN
      RAISE EXCEPTION 'COUPON_USER_LIMIT_REACHED' USING ERRCODE = 'P0001';
    END IF;

    IF v_coupon.discount_type = 'percent' THEN
      v_raw_discount := (v_eligible_subtotal * v_coupon.discount_value) / 100;
      IF v_coupon.max_discount_amount IS NOT NULL
         AND v_raw_discount > v_coupon.max_discount_amount THEN
        v_raw_discount := v_coupon.max_discount_amount;
      END IF;
    ELSE
      v_raw_discount := v_coupon.discount_value;
    END IF;

    v_cart_discount := LEAST(v_eligible_subtotal, GREATEST(0::bigint, v_raw_discount));
    IF v_cart_discount > 0 THEN
      v_coupon_id := v_coupon.id;
      v_applied_coupon_code := upper(btrim(v_coupon.code));
    END IF;

    IF v_cart_discount > 0 AND v_eligible_subtotal > 0 THEN
      FOR v_rec IN
        SELECT orig_idx, subtotal_amount
        FROM _tmp_cart_items
        WHERE v_coupon.product_id IS NULL OR product_id = v_coupon.product_id
        ORDER BY orig_idx ASC
      LOOP
        v_qualifying_seen := v_qualifying_seen + 1;
        IF v_qualifying_seen = v_qualifying_count THEN
          v_item_discount := GREATEST(0::bigint, v_cart_discount - v_discount_allocated);
        ELSE
          v_item_discount := LEAST(
            v_rec.subtotal_amount,
            (v_rec.subtotal_amount * v_cart_discount) / v_eligible_subtotal
          );
          v_discount_allocated := v_discount_allocated + v_item_discount;
        END IF;

        UPDATE _tmp_cart_items
        SET discount_amount = v_item_discount
        WHERE orig_idx = v_rec.orig_idx;
      END LOOP;
    END IF;
  END IF;

  v_cart_total := GREATEST(0::bigint, v_cart_subtotal - v_cart_discount);

  IF p_expected_total_amount IS NOT NULL AND v_cart_total > p_expected_total_amount THEN
    RAISE EXCEPTION 'PRICE_CHANGED' USING ERRCODE = 'P0001';
  END IF;

  IF v_profile.balance < v_cart_total THEN
    RAISE EXCEPTION 'INSUFFICIENT_BALANCE' USING ERRCODE = 'P0001';
  END IF;

  -- Lock 4: product_keys (FIFO) + finite stock_limit atomic decrements
  FOR v_rec IN
    SELECT t.*, p.product_mode, p.allow_preorder, p.sla_hours, p.product_specs, p.stock_limit
    FROM _tmp_cart_items t
    JOIN public.products p ON p.id = t.product_id
    ORDER BY t.product_id ASC, t.orig_idx ASC
  LOOP
    v_key_ids := NULL;
    v_is_preorder := false;
    v_sla_deadline_at := NULL;
    v_uses_stock_limit :=
      (v_rec.product_mode = 'paid_auto' AND COALESCE(v_rec.product_specs ->> 'auto_delivery_kind', '') = 'fixed')
      OR v_rec.product_mode IN ('paid_manual', 'service');

    IF v_uses_stock_limit AND v_rec.stock_limit IS NOT NULL THEN
      UPDATE public.products
      SET stock_limit = stock_limit - v_rec.quantity
      WHERE id = v_rec.product_id
        AND stock_limit >= v_rec.quantity;

      IF NOT FOUND THEN
        RAISE EXCEPTION 'OUT_OF_STOCK' USING ERRCODE = 'P0001';
      END IF;
    END IF;

    IF v_rec.product_mode = 'paid_auto' THEN
      IF COALESCE(v_rec.product_specs ->> 'auto_delivery_kind', '') = 'fixed' THEN
        v_key_ids := NULL;
        v_order_status := 'completed';
        v_fulfillment_mode := 'auto';
        v_is_preorder := false;
      ELSE
        SELECT array_agg(k.id ORDER BY k.created_at ASC, k.seq ASC, k.id ASC)
        INTO v_key_ids
        FROM (
          SELECT pk.id, pk.created_at, pk.seq
          FROM public.product_keys pk
          WHERE pk.product_id = v_rec.product_id
            AND pk.status = 'available'
            AND NOT (pk.id = ANY(v_claimed_all_key_ids))
          ORDER BY pk.created_at ASC, pk.seq ASC, pk.id ASC
          LIMIT v_rec.quantity
          FOR UPDATE SKIP LOCKED
        ) k;

        IF v_key_ids IS NOT NULL AND COALESCE(array_length(v_key_ids, 1), 0) = v_rec.quantity THEN
          v_order_status := 'completed';
          v_fulfillment_mode := 'auto';
          v_claimed_all_key_ids := array_cat(v_claimed_all_key_ids, v_key_ids);
        ELSIF v_rec.allow_preorder = true THEN
          v_key_ids := NULL;
          v_order_status := 'pending_approval';
          v_fulfillment_mode := 'manual';
          v_is_preorder := true;
        ELSE
          RAISE EXCEPTION 'OUT_OF_STOCK' USING ERRCODE = 'P0001';
        END IF;
      END IF;
    ELSE
      v_order_status := 'pending_approval';
      v_fulfillment_mode := 'manual';
    END IF;

    IF v_order_status = 'pending_approval'
       AND v_rec.sla_hours IS NOT NULL
       AND v_rec.sla_hours > 0 THEN
      v_sla_deadline_at := v_now + make_interval(hours => v_rec.sla_hours);
    END IF;

    UPDATE _tmp_cart_items
    SET order_status = v_order_status,
        fulfillment_mode = v_fulfillment_mode,
        is_preorder = v_is_preorder,
        sla_deadline_at = v_sla_deadline_at,
        key_ids = v_key_ids
    WHERE orig_idx = v_rec.orig_idx;
  END LOOP;

  -- Lock 5: create batch orders + split cash/bonus ledger entries
  v_today_vn := to_char(v_now AT TIME ZONE 'Asia/Ho_Chi_Minh', 'YYYYMMDD');
  v_batch_code := 'CART-' || v_today_vn || '-' ||
    upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 6));
  v_running_balance := v_profile.balance;
  v_running_bonus := v_profile.bonus_balance;

  FOR v_rec IN
    SELECT t.*
    FROM _tmp_cart_items t
    ORDER BY t.orig_idx ASC
  LOOP
    SELECT *
    INTO v_product
    FROM public.products
    WHERE id = v_rec.product_id;

    v_item_total := GREATEST(0::bigint, v_rec.subtotal_amount - v_rec.discount_amount);
    v_bonus_used := LEAST(v_running_bonus, v_item_total);
    v_cash_used := v_item_total - v_bonus_used;
    v_running_bonus := v_running_bonus - v_bonus_used;

    -- Stamp coupon_id ONLY on items that actually received a discount (> 0)
    IF v_rec.discount_amount > 0 AND v_coupon_id IS NOT NULL THEN
      v_item_coupon_id := v_coupon_id;
      v_item_coupon_code := v_applied_coupon_code;
    ELSE
      v_item_coupon_id := NULL;
      v_item_coupon_code := NULL;
    END IF;

    v_item_delivery_note := CASE
      WHEN v_rec.order_status = 'completed'
           AND v_product.product_mode = 'paid_auto'
           AND COALESCE(v_product.product_specs ->> 'auto_delivery_kind', '') = 'fixed'
        THEN NULLIF(btrim(COALESCE(v_product.free_public_code, '')), '')
      ELSE NULL
    END;

    v_snapshot := jsonb_build_object(
      'id', v_product.id,
      'name', v_product.name,
      'slug', v_product.slug,
      'price', v_rec.unit_price,
      'base_price', v_product.price,
      'thumbnail_url', v_product.thumbnail_url,
      'product_mode', v_product.product_mode,
      'variant_label', NULLIF(btrim(v_product.variant_label), ''),
      'warranty_label', NULLIF(btrim(v_product.warranty_label), ''),
      'version_label', NULLIF(btrim(v_product.version_label), ''),
      'download_url', CASE
        WHEN v_rec.order_status = 'completed' THEN NULLIF(btrim(v_product.download_url), '')
        ELSE NULL
      END,
      'sla_hours', v_product.sla_hours,
      'sla_label', NULLIF(btrim(v_product.sla_label), ''),
      'is_preorder', v_rec.is_preorder,
      'batch_code', v_batch_code,
      'service_inputs', v_rec.clean_service_inputs,
      'subtotal_amount', v_rec.subtotal_amount,
      'discount_amount', v_rec.discount_amount,
      'coupon_code', v_item_coupon_code
    );

    v_attempt := 0;
    LOOP
      v_attempt := v_attempt + 1;
      v_order_code := 'HLOI-' || v_today_vn || '-' ||
        upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 6));

      BEGIN
        INSERT INTO public.orders (
          order_code,
          batch_code,
          user_id,
          product_id,
          quantity,
          unit_price,
          subtotal_amount,
          discount_amount,
          coupon_id,
          coupon_code,
          total_amount,
          cash_paid,
          bonus_paid,
          status,
          fulfillment_mode,
          customer_note,
          admin_delivery_note,
          approved_at,
          service_inputs,
          sla_deadline_at,
          is_preorder,
          idempotency_key,
          product_snapshot
        )
        VALUES (
          v_order_code,
          v_batch_code,
          p_buyer_id,
          v_product.id,
          v_rec.quantity,
          v_rec.unit_price,
          v_rec.subtotal_amount,
          v_rec.discount_amount,
          v_item_coupon_id,
          v_item_coupon_code,
          v_item_total,
          v_cash_used,
          v_bonus_used,
          v_rec.order_status,
          v_rec.fulfillment_mode,
          v_rec.customer_note,
          v_item_delivery_note,
          CASE WHEN v_rec.order_status = 'completed' THEN v_now ELSE NULL END,
          v_rec.clean_service_inputs,
          v_rec.sla_deadline_at,
          v_rec.is_preorder,
          p_idempotency_key || ':' || v_rec.orig_idx::text,
          v_snapshot
        )
        RETURNING id INTO v_order_id;

        EXIT;
      EXCEPTION
        WHEN unique_violation THEN
          IF v_attempt >= 5 THEN
            RAISE;
          END IF;
      END;
    END LOOP;

    IF v_first_order_code IS NULL THEN
      v_first_order_code := v_order_code;
    END IF;

    v_unit_cost := COALESCE(v_product.cost_price, 0);
    INSERT INTO public.order_costs (order_id, unit_cost, total_cost)
    VALUES (v_order_id, v_unit_cost, v_unit_cost * v_rec.quantity::bigint);

    IF v_rec.order_status = 'completed' THEN
      IF v_rec.key_ids IS NOT NULL THEN
        UPDATE public.product_keys
        SET status = 'sold',
            order_id = v_order_id,
            sold_to = p_buyer_id,
            sold_at = v_now,
            hwid_hash = NULL,
            hwid_bound_at = NULL
        WHERE id = ANY(v_rec.key_ids);
      END IF;

      UPDATE public.products
      SET sold_count = sold_count + v_rec.quantity
      WHERE id = v_product.id;
    END IF;

    v_balance_before := v_running_balance;
    v_running_balance := v_balance_before - v_item_total;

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
      p_buyer_id,
      'purchase',
      -v_item_total,
      v_balance_before,
      v_running_balance,
      v_order_id,
      '[' || v_batch_code || '] ' ||
        CASE
          WHEN v_rec.is_preorder THEN 'Đặt trước '
          WHEN v_product.product_mode = 'service' THEN 'Đặt dịch vụ '
          ELSE 'Mua '
        END ||
        v_product.name || ' (x' || v_rec.quantity || ') - ' || v_order_code ||
        COALESCE(' [Mã: ' || v_item_coupon_code || ']', ''),
      p_buyer_id
    );

    v_orders_out := v_orders_out || jsonb_build_array(
      jsonb_build_object(
        'order_id', v_order_id,
        'order_code', v_order_code,
        'product_id', v_product.id,
        'product_name', v_product.name,
        'status', v_rec.order_status,
        'quantity', v_rec.quantity,
        'unit_price', v_rec.unit_price,
        'subtotal_amount', v_rec.subtotal_amount,
        'discount_amount', v_rec.discount_amount,
        'total_amount', v_item_total,
        'is_preorder', v_rec.is_preorder,
        'sla_deadline_at', v_rec.sla_deadline_at
      )
    );
  END LOOP;

  UPDATE public.profiles
  SET balance = v_running_balance,
      bonus_balance = v_running_bonus
  WHERE id = p_buyer_id;

  IF v_coupon_id IS NOT NULL THEN
    UPDATE public.coupons
    SET used_count = used_count + 1
    WHERE id = v_coupon_id;
  END IF;

  INSERT INTO public.user_notifications (user_id, kind, title, body, href)
  VALUES (
    p_buyer_id,
    'order',
    'Thanh toán giỏ hàng ' || v_batch_code || ' (' || v_item_count || ' sản phẩm)',
    'Tổng thanh toán: ' || v_cart_total::text || ' ₫',
    CASE WHEN v_item_count = 1 AND v_first_order_code IS NOT NULL THEN '/orders/' || v_first_order_code ELSE '/orders' END
  );

  PERFORM public.prune_lean_free_tier_data(p_buyer_id);

  RETURN jsonb_build_object(
    'batch_code', v_batch_code,
    'coupon_code', v_applied_coupon_code,
    'orders', v_orders_out,
    'subtotal_amount', v_cart_subtotal,
    'discount_amount', v_cart_discount,
    'total_amount', v_cart_total,
    'balance_after', v_running_balance,
    'idempotent', false
  );
END;
$$;

REVOKE ALL ON FUNCTION public._execute_cart_for_user(uuid, jsonb, text, text, bigint)
  FROM PUBLIC, anon, authenticated, service_role;

DROP FUNCTION IF EXISTS public.checkout_cart(jsonb, text, text);

CREATE OR REPLACE FUNCTION public.checkout_cart(
  p_items jsonb,
  p_idempotency_key text,
  p_coupon_code text DEFAULT NULL,
  p_expected_total_amount bigint DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_user_id uuid := auth.uid();
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'UNAUTHORIZED' USING ERRCODE = 'P0001';
  END IF;

  RETURN public._execute_cart_for_user(
    v_user_id,
    p_items,
    p_idempotency_key,
    p_coupon_code,
    p_expected_total_amount
  );
END;
$$;

REVOKE ALL ON FUNCTION public.checkout_cart(jsonb, text, text, bigint) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.checkout_cart(jsonb, text, text, bigint) TO authenticated;

-- ---------------------------------------------------------------------------
-- 6. Canonical Lock Order & Anti-Self-Dealing on Order Fulfillment, Refunds,
--    Warranty Replacement, Key Readers & License/HWID Verification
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

  IF NOT public.is_admin() AND v_order.user_id = v_actor_id THEN
    RAISE EXCEPTION 'CANNOT_APPROVE_OWN_ORDER' USING ERRCODE = '42501';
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

  PERFORM public.prune_lean_free_tier_data(v_order.user_id);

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
  v_actor_id uuid := auth.uid();
  v_can_manage_keys boolean := false;
  v_order_user_id uuid;
  v_order_product_id uuid;
  v_order_qty integer;
  v_product public.products%ROWTYPE;
  v_order public.orders%ROWTYPE;
  v_clean_note text := left(btrim(COALESCE(p_delivery_note, '')), 4000);
  v_notif_preview text := '';
  v_raw_key text;
  v_trimmed_key text;
  v_clean_keys text[] := ARRAY[]::text[];
  v_supplied_count integer := 0;
  v_matched_key_ids uuid[] := ARRAY[]::uuid[];
  v_pulled_ids uuid[];
  v_pulled_count integer := 0;
  v_delivered_count integer := 0;
  v_existing_key_id uuid;
  v_now timestamptz := now();
BEGIN
  IF v_actor_id IS NULL OR NOT public.has_permission('manage_orders') THEN
    RAISE EXCEPTION 'FORBIDDEN' USING ERRCODE = '42501';
  END IF;

  v_can_manage_keys := public.has_permission('manage_keys');

  IF p_delivered_keys IS NOT NULL THEN
    FOREACH v_raw_key IN ARRAY p_delivered_keys
    LOOP
      v_trimmed_key := btrim(COALESCE(v_raw_key, ''));
      IF v_trimmed_key <> '' AND NOT (v_trimmed_key = ANY(v_clean_keys)) THEN
        v_clean_keys := array_append(v_clean_keys, v_trimmed_key);
      END IF;
    END LOOP;
  END IF;
  v_supplied_count := COALESCE(array_length(v_clean_keys, 1), 0);

  -- Phase 1: lightweight lookup before acquiring locks
  SELECT o.user_id, o.product_id, o.quantity
  INTO v_order_user_id, v_order_product_id, v_order_qty
  FROM public.orders o
  WHERE o.id = p_order_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'ORDER_NOT_FOUND' USING ERRCODE = 'P0001';
  END IF;

  IF NOT public.is_admin() AND v_order_user_id = v_actor_id THEN
    RAISE EXCEPTION 'CANNOT_APPROVE_OWN_ORDER' USING ERRCODE = '42501';
  END IF;

  IF v_supplied_count > v_order_qty THEN
    RAISE EXCEPTION 'INVALID_KEYS' USING ERRCODE = 'P0001';
  END IF;

  IF v_supplied_count > 0 AND v_supplied_count < v_order_qty AND v_clean_note = '' THEN
    RAISE EXCEPTION 'INSUFFICIENT_STOCK' USING ERRCODE = 'P0001';
  END IF;

  -- Canonical lock order: products -> product_keys -> orders
  SELECT *
  INTO v_product
  FROM public.products
  WHERE id = v_order_product_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'INVALID_PRODUCT' USING ERRCODE = 'P0001';
  END IF;

  IF v_supplied_count > 0 THEN
    -- Pre-lock any matching available warehouse keys in deterministic id order
    SELECT COALESCE(array_agg(k.id ORDER BY k.id ASC), ARRAY[]::uuid[])
    INTO v_matched_key_ids
    FROM (
      SELECT pk.id
      FROM public.product_keys pk
      WHERE pk.product_id = v_order_product_id
        AND pk.key_value = ANY(v_clean_keys)
        AND pk.status = 'available'
      ORDER BY pk.id ASC
      FOR UPDATE
    ) k;

    IF COALESCE(array_length(v_matched_key_ids, 1), 0) < v_supplied_count AND NOT v_can_manage_keys THEN
      RAISE EXCEPTION 'FORBIDDEN' USING ERRCODE = '42501';
    END IF;
  ELSE
    SELECT array_agg(k.id ORDER BY k.created_at ASC, k.seq ASC, k.id ASC)
    INTO v_pulled_ids
    FROM (
      SELECT pk.id, pk.created_at, pk.seq
      FROM public.product_keys pk
      WHERE pk.product_id = v_order_product_id
        AND pk.status = 'available'
      ORDER BY pk.created_at ASC, pk.seq ASC, pk.id ASC
      LIMIT v_order_qty
      FOR UPDATE SKIP LOCKED
    ) k;
    v_pulled_count := COALESCE(array_length(v_pulled_ids, 1), 0);
  END IF;

  SELECT *
  INTO v_order
  FROM public.orders
  WHERE id = p_order_id
  FOR UPDATE;

  IF v_order.status NOT IN ('pending_approval', 'in_progress') THEN
    RAISE EXCEPTION 'ORDER_NOT_PENDING' USING ERRCODE = 'P0001';
  END IF;

  IF v_supplied_count > 0 THEN
    FOREACH v_trimmed_key IN ARRAY v_clean_keys
    LOOP
      UPDATE public.product_keys
      SET status = 'sold',
          order_id = v_order.id,
          sold_to = v_order.user_id,
          sold_at = v_now,
          hwid_hash = NULL,
          hwid_bound_at = NULL
      WHERE product_id = v_order.product_id
        AND key_value = v_trimmed_key
        AND status = 'available'
      RETURNING id INTO v_existing_key_id;

      IF NOT FOUND THEN
        IF NOT v_can_manage_keys THEN
          RAISE EXCEPTION 'FORBIDDEN' USING ERRCODE = '42501';
        END IF;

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
    IF v_pulled_count = v_order.quantity THEN
      UPDATE public.product_keys
      SET status = 'sold',
          order_id = v_order.id,
          sold_to = v_order.user_id,
          sold_at = v_now,
          hwid_hash = NULL,
          hwid_bound_at = NULL
      WHERE id = ANY(v_pulled_ids);

      v_delivered_count := v_pulled_count;
    ELSIF v_clean_note = '' THEN
      IF v_pulled_count > 0 THEN
        RAISE EXCEPTION 'INSUFFICIENT_STOCK' USING ERRCODE = 'P0001';
      ELSE
        RAISE EXCEPTION 'EMPTY_DELIVERY_CONTENT' USING ERRCODE = 'P0001';
      END IF;
    END IF;
  END IF;

  UPDATE public.orders
  SET status = 'completed',
      admin_delivery_note = NULLIF(v_clean_note, ''),
      approved_at = v_now,
      approved_by = v_actor_id,
      product_snapshot = COALESCE(v_order.product_snapshot, '{}'::jsonb) || CASE
        WHEN NULLIF(btrim(v_product.download_url), '') IS NOT NULL
          THEN jsonb_build_object('download_url', btrim(v_product.download_url))
        ELSE '{}'::jsonb
      END
  WHERE id = v_order.id;

  UPDATE public.products
  SET sold_count = sold_count + v_order.quantity
  WHERE id = v_order.product_id;

  v_notif_preview := left(
    btrim(
      regexp_replace(
        v_clean_note,
        E'\\n?\\[\\[HLOI_ATTACHMENTS_V1:\\{.*\\}\\]\\]\\s*$',
        ''
      )
    ),
    160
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
    'admin_approve_manual_order',
    'order',
    v_order.id::text,
    jsonb_build_object('status', v_order.status),
    jsonb_build_object(
      'status', 'completed',
      'delivered_keys_count', v_delivered_count,
      'has_delivery_note', v_clean_note <> ''
    ),
    COALESCE(NULLIF(v_notif_preview, ''), 'Admin duyệt và giao đơn hàng thủ công')
  );

  INSERT INTO public.user_notifications (user_id, kind, title, body, href)
  VALUES (
    v_order.user_id,
    'order',
    'Đơn hàng ' || v_order.order_code || ' đã hoàn tất',
    COALESCE(
      NULLIF(v_notif_preview, ''),
      CASE
        WHEN v_clean_note LIKE '%[[HLOI_ATTACHMENTS_V1:%'
          THEN 'Admin đã bàn giao ảnh / tệp kết quả — bấm vào đơn để xem & tải về.'
        ELSE 'Kết quả / Key của bạn đã sẵn sàng trong hóa đơn.'
      END
    ),
    '/orders/' || v_order.order_code
  );

  PERFORM public.prune_lean_free_tier_data(v_order.user_id);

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
  v_is_owner_admin boolean := false;
  v_order_user_id uuid;
  v_order_product_id uuid;
  v_order_coupon_id uuid;
  v_profile public.profiles%ROWTYPE;
  v_order public.orders%ROWTYPE;
  v_balance_before bigint;
  v_balance_after bigint;
  v_bonus_after bigint;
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
  v_bonus_after := LEAST(
    v_balance_after,
    v_profile.bonus_balance + COALESCE(v_order.bonus_paid, 0)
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

  -- Archive prior delivery note in immutable audit log and scrub from refunded order row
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
  v_bonus_after bigint;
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
  v_bonus_after := LEAST(
    v_balance_after,
    v_profile.bonus_balance + COALESCE(v_order.bonus_paid, 0)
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
  v_order_user_id uuid;
  v_order_product_id uuid;
  v_pre_status text;
  v_order public.orders%ROWTYPE;
  v_old_key public.product_keys%ROWTYPE;
  v_new_key public.product_keys%ROWTYPE;
  v_clean_reason text := left(btrim(COALESCE(p_reason, '')), 500);
  v_now timestamptz := now();
BEGIN
  IF v_actor_id IS NULL OR NOT public.has_permission('manage_orders') THEN
    RAISE EXCEPTION 'FORBIDDEN' USING ERRCODE = '42501';
  END IF;

  -- Phase 1: lightweight lookup before locking
  SELECT o.user_id, o.product_id, o.status
  INTO v_order_user_id, v_order_product_id, v_pre_status
  FROM public.orders o
  WHERE o.id = p_order_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'ORDER_NOT_FOUND' USING ERRCODE = 'P0001';
  END IF;

  IF NOT public.is_admin() AND v_order_user_id = v_actor_id THEN
    RAISE EXCEPTION 'CANNOT_REFUND_OWN_ORDER' USING ERRCODE = '42501';
  END IF;

  IF v_pre_status <> 'completed' THEN
    RAISE EXCEPTION 'ORDER_NOT_COMPLETED' USING ERRCODE = 'P0001';
  END IF;

  -- Canonical lock order: products -> product_keys -> orders
  PERFORM p.id
  FROM public.products p
  WHERE p.id = v_order_product_id
  FOR UPDATE;

  SELECT *
  INTO v_old_key
  FROM public.product_keys
  WHERE id = p_old_key_id
    AND order_id = p_order_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'ORDER_NOT_FOUND' USING ERRCODE = 'P0001';
  END IF;

  IF v_old_key.status <> 'sold' THEN
    RAISE EXCEPTION 'KEY_ALREADY_REVOKED' USING ERRCODE = 'P0001';
  END IF;

  SELECT *
  INTO v_new_key
  FROM public.product_keys
  WHERE product_id = v_order_product_id
    AND status = 'available'
  ORDER BY created_at ASC, seq ASC, id ASC
  LIMIT 1
  FOR UPDATE SKIP LOCKED;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'OUT_OF_STOCK' USING ERRCODE = 'P0001';
  END IF;

  SELECT *
  INTO v_order
  FROM public.orders
  WHERE id = p_order_id
  FOR UPDATE;

  IF v_order.status <> 'completed' THEN
    RAISE EXCEPTION 'ORDER_NOT_COMPLETED' USING ERRCODE = 'P0001';
  END IF;

  UPDATE public.product_keys
  SET status = 'revoked',
      revoked_at = v_now,
      hwid_hash = NULL,
      hwid_bound_at = NULL
  WHERE id = v_old_key.id;

  UPDATE public.product_keys
  SET status = 'sold',
      order_id = v_order.id,
      sold_to = v_order.user_id,
      sold_at = v_now,
      hwid_hash = NULL,
      hwid_bound_at = NULL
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
    pk.revoked_at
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
    pk.revoked_at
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
DECLARE
  v_len integer;
BEGIN
  IF auth.uid() IS NULL OR NOT public.has_permission('manage_users') THEN
    RAISE EXCEPTION 'FORBIDDEN' USING ERRCODE = '42501';
  END IF;

  v_len := COALESCE(array_length(p_user_ids, 1), 0);
  IF p_user_ids IS NULL OR v_len = 0 THEN
    RETURN;
  END IF;

  IF v_len > 100 THEN
    RAISE EXCEPTION 'TOO_MANY_ITEMS' USING ERRCODE = 'P0001';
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

-- Service-role license verification & HWID binding + Member HWID self-reset (7-day cooldown)
CREATE OR REPLACE FUNCTION public.verify_license_key(
  p_key_value text,
  p_hwid_hash text DEFAULT NULL,
  p_product_slug text DEFAULT NULL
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
    AND (v_clean_slug IS NULL OR lower(p.slug) = v_clean_slug)
  ORDER BY (pk.status = 'sold') DESC, pk.sold_at DESC NULLS LAST
  LIMIT 1
  FOR UPDATE OF pk;

  IF NOT FOUND OR v_key.status <> 'sold' OR v_key.order_id IS NULL THEN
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

  IF v_clean_hwid IS NOT NULL THEN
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
    'hwid_bound', v_key.hwid_hash IS NOT NULL,
    'sold_at', v_key.sold_at
  );
END;
$$;

REVOKE ALL ON FUNCTION public.verify_license_key(text, text, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.verify_license_key(text, text, text) TO service_role;

CREATE OR REPLACE FUNCTION public.member_reset_order_key_hwid(
  p_order_id uuid,
  p_key_id uuid
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_user_id uuid := auth.uid();
  v_order public.orders%ROWTYPE;
  v_key public.product_keys%ROWTYPE;
  v_now timestamptz := now();
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'UNAUTHORIZED' USING ERRCODE = 'P0001';
  END IF;

  SELECT *
  INTO v_order
  FROM public.orders
  WHERE id = p_order_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'ORDER_NOT_FOUND' USING ERRCODE = 'P0001';
  END IF;

  IF v_order.user_id <> v_user_id THEN
    RAISE EXCEPTION 'FORBIDDEN' USING ERRCODE = '42501';
  END IF;

  IF v_order.status <> 'completed' THEN
    RAISE EXCEPTION 'ORDER_NOT_COMPLETED' USING ERRCODE = 'P0001';
  END IF;

  SELECT *
  INTO v_key
  FROM public.product_keys
  WHERE id = p_key_id
    AND order_id = p_order_id
    AND status = 'sold'
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'ORDER_NOT_FOUND' USING ERRCODE = 'P0001';
  END IF;

  IF (v_key.hwid_last_reset_at IS NOT NULL AND v_now < v_key.hwid_last_reset_at + interval '7 days')
     OR EXISTS (
       SELECT 1
       FROM public.admin_audit_logs al
       WHERE al.target_type = 'license_hwid'
         AND al.target_id = v_key.id::text
         AND al.action = 'license_reset_hwid'
         AND al.created_at > v_now - interval '7 days'
     ) THEN
    RAISE EXCEPTION 'HWID_RESET_COOLDOWN' USING ERRCODE = 'P0001';
  END IF;

  UPDATE public.product_keys
  SET hwid_hash = NULL,
      hwid_bound_at = NULL,
      hwid_reset_count = hwid_reset_count + 1,
      hwid_last_reset_at = v_now
  WHERE id = v_key.id;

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
    'license_reset_hwid',
    'license_hwid',
    v_key.id::text,
    CASE
      WHEN v_key.hwid_hash IS NOT NULL THEN jsonb_build_object('hwid_hash', v_key.hwid_hash)
      ELSE NULL
    END,
    jsonb_build_object(
      'order_id', p_order_id,
      'hwid_reset_count', v_key.hwid_reset_count + 1
    ),
    'Khách hàng tự đặt lại khóa thiết bị (HWID) cho đơn ' || v_order.order_code
  );

  RETURN jsonb_build_object(
    'key_id', v_key.id,
    'order_id', p_order_id,
    'hwid_reset_count', v_key.hwid_reset_count + 1,
    'next_reset_available_at', v_now + interval '7 days'
  );
END;
$$;

REVOKE ALL ON FUNCTION public.member_reset_order_key_hwid(uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.member_reset_order_key_hwid(uuid, uuid) TO authenticated;

-- ---------------------------------------------------------------------------
-- 7. Wallet Adjustments, Withdrawals, DB-First Deposits, `checkout_intent`,
--    Webhooks, Unmatched Transfers Inbox & Sargable Dashboard Metrics
-- ---------------------------------------------------------------------------

DROP FUNCTION IF EXISTS public.admin_adjust_balance(uuid, bigint, text);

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
    v_bonus_after := LEAST(v_balance_after, GREATEST(0::bigint, v_profile.bonus_balance + p_amount));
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
  v_tx record;
  v_seq_bonus bigint := 0;
  v_real_deposited bigint := 0;
  v_net_withdrawn bigint := 0;
  v_refund_bonus bigint := 0;
  v_effective_bonus bigint := 0;
  v_deposit_cap bigint := 0;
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

  -- Dual guard: (1) profiles.bonus_balance bucket + (2) sequential ledger watermark & real deposit ceiling
  FOR v_tx IN
    SELECT wt.type, wt.amount, wt.reference_id
    FROM public.wallet_transactions wt
    WHERE wt.user_id = v_user_id
    ORDER BY wt.seq ASC
  LOOP
    IF v_tx.type = 'deposit' THEN
      v_real_deposited := v_real_deposited + v_tx.amount;
    ELSIF v_tx.type = 'admin_credit' THEN
      v_seq_bonus := v_seq_bonus + v_tx.amount;
    ELSIF v_tx.type IN ('admin_debit', 'purchase') THEN
      v_seq_bonus := GREATEST(0::bigint, v_seq_bonus + v_tx.amount);
    ELSIF v_tx.type = 'refund' AND v_tx.reference_id IS NOT NULL THEN
      SELECT COALESCE(o.bonus_paid, 0)
      INTO v_refund_bonus
      FROM public.orders o
      WHERE o.id = v_tx.reference_id;
      v_seq_bonus := v_seq_bonus + COALESCE(v_refund_bonus, 0);
    ELSIF v_tx.type = 'withdrawal' THEN
      v_net_withdrawn := v_net_withdrawn + (-v_tx.amount);
    ELSIF v_tx.type = 'withdrawal_refund' THEN
      v_net_withdrawn := GREATEST(0::bigint, v_net_withdrawn - v_tx.amount);
    END IF;
  END LOOP;

  v_effective_bonus := GREATEST(v_profile.bonus_balance, v_seq_bonus);
  v_deposit_cap := GREATEST(0::bigint, v_real_deposited - v_net_withdrawn);
  v_withdrawable := LEAST(
    GREATEST(0::bigint, v_profile.balance - v_effective_bonus),
    v_deposit_cap
  );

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
    'Đã gửi yêu cầu rút ' || p_amount::text || ' ₫ (' || v_req.request_code || ')',
    'Số dư đã được tạm giữ an toàn chờ Admin chuyển khoản về ' || v_clean_bank || '.',
    '/deposit'
  );

  PERFORM public.prune_lean_free_tier_data(v_user_id);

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

CREATE OR REPLACE FUNCTION public.cancel_my_withdrawal_request(
  p_request_id uuid
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_user_id uuid := auth.uid();
  v_profile public.profiles%ROWTYPE;
  v_req public.withdrawal_requests%ROWTYPE;
  v_balance_before bigint;
  v_balance_after bigint;
  v_now timestamptz := now();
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

  SELECT *
  INTO v_req
  FROM public.withdrawal_requests
  WHERE id = p_request_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'WITHDRAWAL_NOT_FOUND' USING ERRCODE = 'P0001';
  END IF;

  IF v_req.user_id <> v_user_id THEN
    RAISE EXCEPTION 'FORBIDDEN' USING ERRCODE = '42501';
  END IF;

  IF v_req.status <> 'pending' THEN
    RAISE EXCEPTION 'WITHDRAWAL_NOT_PENDING' USING ERRCODE = 'P0001';
  END IF;

  v_balance_before := v_profile.balance;
  v_balance_after := v_balance_before + v_req.amount;

  UPDATE public.withdrawal_requests
  SET status = 'cancelled',
      admin_note = 'Thành viên tự hủy yêu cầu rút tiền',
      reviewed_at = v_now
  WHERE id = v_req.id;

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
    'withdrawal_refund',
    v_req.amount,
    v_balance_before,
    v_balance_after,
    v_req.id,
    'Hoàn ví do hủy yêu cầu rút tiền ' || v_req.request_code,
    v_user_id
  );

  RETURN jsonb_build_object(
    'withdrawal_id', v_req.id,
    'request_code', v_req.request_code,
    'status', 'cancelled',
    'balance_after', v_balance_after
  );
END;
$$;

REVOKE ALL ON FUNCTION public.cancel_my_withdrawal_request(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.cancel_my_withdrawal_request(uuid) TO authenticated;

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
    RAISE EXCEPTION 'INVALID_WITHDRAWAL_ACTION' USING ERRCODE = 'P0001';
  END IF;

  IF v_clean_action = 'reject' AND char_length(v_clean_note) < 5 THEN
    RAISE EXCEPTION 'EMPTY_REASON' USING ERRCODE = 'P0001';
  END IF;

  SELECT wr.user_id
  INTO v_req_user_id
  FROM public.withdrawal_requests wr
  WHERE wr.id = p_request_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'WITHDRAWAL_NOT_FOUND' USING ERRCODE = 'P0001';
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

-- Internal helpers for Tiered Top-Up Bonus & Safe Savepoint `checkout_intent` Auto-Fulfillment
CREATE OR REPLACE FUNCTION public._apply_topup_bonus_if_configured(
  p_user_id uuid,
  p_deposit_id uuid,
  p_deposit_amount bigint
)
RETURNS bigint
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_tiers jsonb;
  v_bonus_pct integer := 0;
  v_bonus_amount bigint := 0;
  v_profile public.profiles%ROWTYPE;
  v_balance_before bigint;
  v_balance_after bigint;
BEGIN
  SELECT s.data -> 'topup_bonus_tiers'
  INTO v_tiers
  FROM public.site_settings s
  WHERE s.id = 1;

  IF v_tiers IS NULL OR jsonb_typeof(v_tiers) <> 'array' THEN
    RETURN 0;
  END IF;

  SELECT COALESCE(MAX((elem ->> 'bonus_percent')::integer), 0)
  INTO v_bonus_pct
  FROM jsonb_array_elements(v_tiers) AS elem
  WHERE jsonb_typeof(elem) = 'object'
    AND COALESCE(elem ->> 'min_amount', '') ~ '^[0-9]+$'
    AND COALESCE(elem ->> 'bonus_percent', '') ~ '^[0-9]+$'
    AND (elem ->> 'min_amount')::bigint <= p_deposit_amount
    AND (elem ->> 'bonus_percent')::integer BETWEEN 1 AND 100;

  IF v_bonus_pct <= 0 THEN
    RETURN 0;
  END IF;

  v_bonus_amount := (p_deposit_amount * v_bonus_pct::bigint) / 100;
  IF v_bonus_amount <= 0 THEN
    RETURN 0;
  END IF;

  SELECT *
  INTO v_profile
  FROM public.profiles
  WHERE id = p_user_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN 0;
  END IF;

  v_balance_before := v_profile.balance;
  v_balance_after := v_balance_before + v_bonus_amount;

  UPDATE public.profiles
  SET balance = v_balance_after,
      bonus_balance = LEAST(v_balance_after, bonus_balance + v_bonus_amount)
  WHERE id = p_user_id;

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
    p_user_id,
    'admin_credit',
    v_bonus_amount,
    v_balance_before,
    v_balance_after,
    p_deposit_id,
    'Thưởng nạp ví +' || v_bonus_pct::text || '% (chỉ dùng mua hàng)',
    NULL
  );

  RETURN v_bonus_amount;
END;
$$;

REVOKE ALL ON FUNCTION public._apply_topup_bonus_if_configured(uuid, uuid, bigint)
  FROM PUBLIC, anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION public._try_fulfill_deposit_checkout_intent(
  p_deposit_id uuid
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_dep public.deposits%ROWTYPE;
  v_intent jsonb;
  v_kind text;
  v_idem text;
  v_res jsonb;
  v_expected bigint := NULL;
BEGIN
  SELECT *
  INTO v_dep
  FROM public.deposits
  WHERE id = p_deposit_id;

  IF NOT FOUND
     OR v_dep.status <> 'paid'
     OR v_dep.checkout_intent IS NULL
     OR jsonb_typeof(v_dep.checkout_intent) <> 'object'
     OR v_dep.fulfilled_order_id IS NOT NULL
     OR v_dep.fulfilled_batch_code IS NOT NULL THEN
    RETURN jsonb_build_object('attempted', false);
  END IF;

  v_intent := v_dep.checkout_intent;
  v_kind := lower(btrim(COALESCE(v_intent ->> 'kind', 'single')));
  v_idem := 'dep-intent-' || v_dep.id::text;

  IF COALESCE(v_intent ->> 'expected_total_amount', v_intent ->> 'expectedTotalAmount', '') ~ '^[0-9]+$' THEN
    v_expected := COALESCE(v_intent ->> 'expected_total_amount', v_intent ->> 'expectedTotalAmount')::bigint;
  END IF;

  BEGIN
    IF v_kind = 'cart' AND jsonb_typeof(v_intent -> 'items') = 'array' THEN
      v_res := public._execute_cart_for_user(
        v_dep.user_id,
        v_intent -> 'items',
        v_idem,
        NULLIF(btrim(COALESCE(v_intent ->> 'coupon_code', v_intent ->> 'couponCode', '')), ''),
        v_expected
      );

      UPDATE public.deposits
      SET fulfilled_batch_code = v_res ->> 'batch_code'
      WHERE id = v_dep.id;

      RETURN jsonb_build_object(
        'attempted', true,
        'fulfilled', true,
        'kind', 'cart',
        'batch_code', v_res ->> 'batch_code',
        'result', v_res
      );
    ELSIF COALESCE(v_intent ->> 'product_id', v_intent ->> 'productId', '') ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN
      v_res := public._execute_purchase_for_user(
        v_dep.user_id,
        COALESCE(v_intent ->> 'product_id', v_intent ->> 'productId')::uuid,
        GREATEST(1, LEAST(10, COALESCE(NULLIF(regexp_replace(COALESCE(v_intent ->> 'quantity', '1'), '[^0-9]', '', 'g'), '')::integer, 1))),
        v_idem,
        COALESCE(v_intent ->> 'customer_note', v_intent ->> 'customerNote', ''),
        NULLIF(btrim(COALESCE(v_intent ->> 'coupon_code', v_intent ->> 'couponCode', '')), ''),
        CASE
          WHEN jsonb_typeof(COALESCE(v_intent -> 'service_inputs', v_intent -> 'serviceInputs')) = 'object'
            THEN COALESCE(v_intent -> 'service_inputs', v_intent -> 'serviceInputs')
          ELSE '{}'::jsonb
        END,
        v_expected
      );

      UPDATE public.deposits
      SET fulfilled_order_id = NULLIF(v_res ->> 'order_id', '')::uuid
      WHERE id = v_dep.id;

      RETURN jsonb_build_object(
        'attempted', true,
        'fulfilled', true,
        'kind', 'single',
        'order_id', v_res ->> 'order_id',
        'order_code', v_res ->> 'order_code',
        'result', v_res
      );
    END IF;

    RETURN jsonb_build_object('attempted', false);
  EXCEPTION
    WHEN OTHERS THEN
      -- Subtransaction rolled back safely; deposit funds stay 100% intact in user's wallet!
      INSERT INTO public.user_notifications (user_id, kind, title, body, href)
      VALUES (
        v_dep.user_id,
        'deposit',
        'Đã cộng ví an toàn — đơn tự động kèm theo chưa thể chốt',
        'Số tiền nạp đã nằm nguyên trong Ví của bạn (sản phẩm đặt kèm vừa hết hàng, đổi giá hoặc thiếu số dư).',
        '/orders'
      );

      RETURN jsonb_build_object(
        'attempted', true,
        'fulfilled', false,
        'error_code', SQLERRM
      );
  END;
END;
$$;

REVOKE ALL ON FUNCTION public._try_fulfill_deposit_checkout_intent(uuid)
  FROM PUBLIC, anon, authenticated, service_role;

DROP FUNCTION IF EXISTS public.create_manual_deposit_request(bigint, text);

CREATE OR REPLACE FUNCTION public.create_manual_deposit_request(
  p_amount bigint,
  p_user_note text DEFAULT '',
  p_checkout_intent jsonb DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_user_id uuid := auth.uid();
  v_profile public.profiles%ROWTYPE;
  v_pending_count integer;
  v_settings_data jsonb;
  v_min_amount bigint := 10000;
  v_max_amount bigint := 10000000;
  v_min_text text;
  v_max_text text;
  v_clean_intent jsonb := NULL;
  v_now timestamptz := now();
  v_today_vn text;
  v_app_trans_id text;
  v_transfer_note text := '';
  v_rand_num bigint;
  v_attempt integer := 0;
  v_inserted public.deposits%ROWTYPE;
BEGIN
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
      v_min_amount := GREATEST(10000, ((v_min_text::bigint + 9999) / 10000) * 10000);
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

  IF p_checkout_intent IS NOT NULL THEN
    IF jsonb_typeof(p_checkout_intent) <> 'object' OR octet_length(p_checkout_intent::text) > 8192 THEN
      RAISE EXCEPTION 'INVALID_AMOUNT' USING ERRCODE = 'P0001';
    END IF;
    v_clean_intent := p_checkout_intent;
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

  -- Server-only CSPRNG `HLM` + 9 digits with unique retry (never trusts client p_user_note)
  LOOP
    v_attempt := v_attempt + 1;
    v_app_trans_id := 'MANUAL_' || v_today_vn || '_' ||
      upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 8));
    v_rand_num :=
      (abs(('x' || substr(replace(gen_random_uuid()::text, '-', ''), 1, 8))::bit(32)::integer::bigint) % 900000000)
      + 100000000;
    v_transfer_note := 'HLM' || v_rand_num::text;

    IF EXISTS (
      SELECT 1
      FROM public.deposits d
      WHERE d.transfer_note = v_transfer_note
    ) AND v_attempt < 10 THEN
      CONTINUE;
    END IF;

    BEGIN
      INSERT INTO public.deposits (
        user_id,
        provider,
        amount,
        requested_amount,
        status,
        app_trans_id,
        transfer_note,
        user_note,
        checkout_intent,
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
        v_clean_intent,
        v_now + interval '24 hours'
      )
      RETURNING *
      INTO v_inserted;

      EXIT;
    EXCEPTION
      WHEN unique_violation THEN
        IF v_attempt >= 10 THEN
          RAISE;
        END IF;
    END;
  END LOOP;

  INSERT INTO public.user_notifications (user_id, kind, title, body, href)
  VALUES (
    v_user_id,
    'deposit',
    'Đã tạo lệnh nạp ' || p_amount::text || ' ₫ (' || v_transfer_note || ')',
    'Nội dung chuyển khoản: ' || v_transfer_note || ' — Quét VietQR để được cộng ví nhanh chóng.',
    '/deposit'
  );

  PERFORM public.prune_lean_free_tier_data(v_user_id);

  RETURN to_jsonb(v_inserted);
END;
$$;

REVOKE ALL ON FUNCTION public.create_manual_deposit_request(bigint, text, jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.create_manual_deposit_request(bigint, text, jsonb) TO authenticated;

CREATE OR REPLACE FUNCTION public.confirm_manual_deposit_transferred(
  p_deposit_id uuid
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_user_id uuid := auth.uid();
  v_dep public.deposits%ROWTYPE;
  v_now timestamptz := now();
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'UNAUTHORIZED' USING ERRCODE = '42501';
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

  IF v_dep.status = 'paid' THEN
    RETURN jsonb_build_object(
      'deposit_id', v_dep.id,
      'status', 'paid',
      'already_paid', true,
      'user_confirmed_at', COALESCE(v_dep.user_confirmed_at, v_dep.paid_at)
    );
  END IF;

  IF v_dep.status <> 'pending' THEN
    RAISE EXCEPTION 'DEPOSIT_NOT_PAYABLE' USING ERRCODE = 'P0001';
  END IF;

  UPDATE public.deposits
  SET user_confirmed_at = COALESCE(user_confirmed_at, v_now)
  WHERE id = v_dep.id
  RETURNING * INTO v_dep;

  RETURN jsonb_build_object(
    'deposit_id', v_dep.id,
    'transfer_note', v_dep.transfer_note,
    'amount', v_dep.amount,
    'status', v_dep.status,
    'already_paid', false,
    'user_confirmed_at', v_dep.user_confirmed_at
  );
END;
$$;

REVOKE ALL ON FUNCTION public.confirm_manual_deposit_transferred(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.confirm_manual_deposit_transferred(uuid) TO authenticated;

-- Atomic service-role ZaloPay deposit creation with row lock on profiles
CREATE OR REPLACE FUNCTION public.create_zalopay_deposit_request(
  p_user_id uuid,
  p_amount bigint,
  p_app_trans_id text,
  p_ttl_seconds integer DEFAULT 900,
  p_grace_seconds integer DEFAULT 300,
  p_checkout_intent jsonb DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_profile public.profiles%ROWTYPE;
  v_pending_count integer := 0;
  v_now timestamptz := now();
  v_stale_cutoff timestamptz;
  v_inserted public.deposits%ROWTYPE;
BEGIN
  IF current_user IN ('authenticated', 'anon') THEN
    RAISE EXCEPTION 'FORBIDDEN' USING ERRCODE = '42501';
  END IF;

  IF p_amount IS NULL OR p_amount < 10000 OR (p_amount % 10000) <> 0 THEN
    RAISE EXCEPTION 'INVALID_AMOUNT_DENOMINATION' USING ERRCODE = 'P0001';
  END IF;

  SELECT *
  INTO v_profile
  FROM public.profiles
  WHERE id = p_user_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'USER_NOT_FOUND' USING ERRCODE = 'P0001';
  END IF;

  IF v_profile.is_banned THEN
    RAISE EXCEPTION 'ACCOUNT_BANNED' USING ERRCODE = 'P0001';
  END IF;

  v_stale_cutoff := v_now - make_interval(secs => GREATEST(0, COALESCE(p_grace_seconds, 300)));

  UPDATE public.deposits
  SET status = 'expired'
  WHERE user_id = p_user_id
    AND status = 'pending'
    AND expires_at < v_stale_cutoff;

  SELECT COUNT(*)::integer
  INTO v_pending_count
  FROM public.deposits d
  WHERE d.user_id = p_user_id
    AND d.status = 'pending';

  IF v_pending_count >= 3 THEN
    RAISE EXCEPTION 'TOO_MANY_PENDING_DEPOSITS' USING ERRCODE = 'P0001';
  END IF;

  INSERT INTO public.deposits (
    user_id,
    provider,
    amount,
    requested_amount,
    status,
    app_trans_id,
    checkout_intent,
    expires_at
  )
  VALUES (
    p_user_id,
    'zalopay',
    p_amount,
    p_amount,
    'pending',
    btrim(p_app_trans_id),
    CASE WHEN p_checkout_intent IS NOT NULL AND jsonb_typeof(p_checkout_intent) = 'object' THEN p_checkout_intent ELSE NULL END,
    v_now + make_interval(secs => GREATEST(60, COALESCE(p_ttl_seconds, 900)))
  )
  RETURNING * INTO v_inserted;

  RETURN to_jsonb(v_inserted);
END;
$$;

REVOKE ALL ON FUNCTION public.create_zalopay_deposit_request(uuid, bigint, text, integer, integer, jsonb)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.create_zalopay_deposit_request(uuid, bigint, text, integer, integer, jsonb)
  TO service_role;

CREATE OR REPLACE FUNCTION public.admin_approve_manual_deposit(
  p_deposit_id uuid,
  p_note text DEFAULT ''
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_actor_id uuid := auth.uid();
  v_is_owner_admin boolean := false;
  v_deposit_user_id uuid;
  v_profile public.profiles%ROWTYPE;
  v_deposit public.deposits%ROWTYPE;
  v_balance_before bigint;
  v_balance_after bigint;
  v_bonus_credited bigint := 0;
  v_intent_outcome jsonb := NULL;
  v_clean_note text := left(btrim(COALESCE(p_note, '')), 500);
  v_now timestamptz := now();
BEGIN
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

  IF NOT v_is_owner_admin AND v_deposit.provider <> 'manual_bank' THEN
    RAISE EXCEPTION 'DEPOSIT_NOT_PAYABLE' USING ERRCODE = 'P0001';
  END IF;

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

  v_bonus_credited := public._apply_topup_bonus_if_configured(v_profile.id, v_deposit.id, v_deposit.amount);
  v_intent_outcome := public._try_fulfill_deposit_checkout_intent(v_deposit.id);

  SELECT balance INTO v_balance_after FROM public.profiles WHERE id = v_profile.id;
  PERFORM public.prune_lean_free_tier_data(v_profile.id);

  RETURN jsonb_build_object(
    'already_paid', false,
    'deposit_id', v_deposit.id,
    'user_id', v_profile.id,
    'status', 'paid',
    'amount', v_deposit.amount,
    'bonus_credited', v_bonus_credited,
    'balance_after', v_balance_after,
    'checkout_intent_outcome', v_intent_outcome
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
  v_actor_id uuid := auth.uid();
  v_is_owner_admin boolean := false;
  v_clean_reason text := left(btrim(COALESCE(p_reason, '')), 500);
  v_deposit public.deposits%ROWTYPE;
  v_now timestamptz := now();
BEGIN
  IF v_actor_id IS NULL OR NOT public.has_permission('manage_deposits') THEN
    RAISE EXCEPTION 'FORBIDDEN' USING ERRCODE = '42501';
  END IF;

  v_is_owner_admin := public.is_admin();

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

  IF NOT v_is_owner_admin AND v_deposit.provider <> 'manual_bank' THEN
    RAISE EXCEPTION 'DEPOSIT_NOT_PAYABLE' USING ERRCODE = 'P0001';
  END IF;

  IF NOT v_is_owner_admin AND v_deposit.user_id = v_actor_id THEN
    RAISE EXCEPTION 'CANNOT_APPROVE_OWN_DEPOSIT' USING ERRCODE = '42501';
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

CREATE OR REPLACE FUNCTION public.credit_wallet_from_bank_webhook(
  p_app_trans_id text,
  p_bank_ref text,
  p_amount bigint,
  p_raw_webhook jsonb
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
  v_bonus_credited bigint := 0;
  v_intent_outcome jsonb := NULL;
  v_clean_ref text := left(btrim(COALESCE(p_bank_ref, '')), 120);
  v_requested_amount bigint;
  v_diff bigint := 0;
  v_diff_note text := NULL;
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

  -- Allow crediting pending OR recently expired (<= 48h) manual_bank deposits;
  -- cancelled/failed or older expired go to unmatched_bank_transfers inbox!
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

  -- Enforce >= 10,000 VND and 10k denomination for automatic wallet credit;
  -- sub-10k or odd amounts raise AMOUNT_MISMATCH so webhook route parks them in unmatched_bank_transfers!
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
    actor_id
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
  v_bonus_credited bigint := 0;
  v_intent_outcome jsonb := NULL;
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
    'balance_after', v_balance_after,
    'checkout_intent_outcome', v_intent_outcome
  );
END;
$$;

REVOKE ALL ON FUNCTION public.credit_wallet_from_zalopay(text, text, bigint, jsonb)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.credit_wallet_from_zalopay(text, text, bigint, jsonb)
  TO service_role;

-- Service-role recorder & Admin 1-click resolver for `unmatched_bank_transfers`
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
SET search_path = ''
AS $$
DECLARE
  v_clean_provider text := lower(btrim(COALESCE(p_provider, 'manual')));
  v_clean_ref text := left(btrim(COALESCE(p_bank_ref, '')), 160);
  v_row public.unmatched_bank_transfers%ROWTYPE;
BEGIN
  IF current_user IN ('authenticated', 'anon') THEN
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

CREATE OR REPLACE FUNCTION public.admin_resolve_unmatched_transfer(
  p_transfer_id uuid,
  p_action text,
  p_target_user_id uuid DEFAULT NULL,
  p_deposit_id uuid DEFAULT NULL,
  p_note text DEFAULT ''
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
  v_resolved_user_id uuid;
  v_profile public.profiles%ROWTYPE;
  v_deposit public.deposits%ROWTYPE;
  v_has_deposit boolean := false;
  v_deposit_id uuid;
  v_balance_before bigint;
  v_balance_after bigint;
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

  v_resolved_user_id := COALESCE(p_target_user_id, v_transfer.matched_user_id);
  IF v_resolved_user_id IS NULL AND COALESCE(p_deposit_id, v_transfer.matched_deposit_id) IS NOT NULL THEN
    SELECT d.user_id
    INTO v_resolved_user_id
    FROM public.deposits d
    WHERE d.id = COALESCE(p_deposit_id, v_transfer.matched_deposit_id);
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

  IF COALESCE(p_deposit_id, v_transfer.matched_deposit_id) IS NOT NULL THEN
    SELECT *
    INTO v_deposit
    FROM public.deposits
    WHERE id = COALESCE(p_deposit_id, v_transfer.matched_deposit_id)
      AND user_id = v_resolved_user_id
    FOR UPDATE;
    v_has_deposit := FOUND;
    IF v_has_deposit AND v_deposit.status = 'paid' THEN
      RAISE EXCEPTION 'DEPOSIT_NOT_PAYABLE' USING ERRCODE = 'P0001';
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

  PERFORM public._try_fulfill_deposit_checkout_intent(v_deposit_id);
  SELECT balance INTO v_balance_after FROM public.profiles WHERE id = v_profile.id;
  PERFORM public.prune_lean_free_tier_data(v_profile.id);

  RETURN jsonb_build_object(
    'transfer_id', v_transfer.id,
    'deposit_id', v_deposit_id,
    'user_id', v_profile.id,
    'status', 'resolved',
    'amount', v_transfer.amount,
    'balance_after', v_balance_after
  );
END;
$$;

REVOKE ALL ON FUNCTION public.admin_resolve_unmatched_transfer(uuid, text, uuid, uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_resolve_unmatched_transfer(uuid, text, uuid, uuid, text) TO authenticated;

-- Optimized single-CTE, sargable, Owner-gated financial KPIs in `get_admin_dashboard_metrics`
CREATE OR REPLACE FUNCTION public.get_admin_dashboard_metrics()
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_is_service boolean := COALESCE(auth.jwt() ->> 'role', '') = 'service_role';
  v_is_owner boolean := false;
  v_now timestamptz := now();
  v_today_vn date := (v_now AT TIME ZONE 'Asia/Ho_Chi_Minh')::date;
  v_window_start_utc timestamptz := ((date_trunc('day', v_now AT TIME ZONE 'Asia/Ho_Chi_Minh') - interval '13 days') AT TIME ZONE 'Asia/Ho_Chi_Minh');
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
  v_unmatched_transfers_count bigint := 0;
  v_active_products_count bigint := 0;
  v_out_of_stock_products_count bigint := 0;
  v_low_stock_products_count bigint := 0;
  v_registered_users_count bigint := 0;
  v_banned_users_count bigint := 0;
  v_daily_series jsonb := '[]'::jsonb;
BEGIN
  IF NOT v_is_service
     AND (
       auth.uid() IS NOT NULL
       OR COALESCE(auth.jwt() ->> 'role', '') IN ('anon', 'authenticated')
     )
     AND NOT public.is_staff_or_admin() THEN
    RAISE EXCEPTION 'FORBIDDEN' USING ERRCODE = '42501';
  END IF;

  v_is_owner := v_is_service OR public.is_admin() OR (auth.uid() IS NULL AND COALESCE(auth.jwt() ->> 'role', '') = '');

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

  IF v_is_owner THEN
    SELECT COALESCE(SUM(oc.total_cost), 0)::bigint
    INTO v_total_cost
    FROM public.order_costs oc
    JOIN public.orders o ON o.id = oc.order_id
    WHERE o.status IN ('completed', 'pending_approval', 'in_progress');

    v_net_profit := v_total_revenue - v_total_cost;
  ELSE
    v_total_revenue := 0;
    v_total_cost := 0;
    v_net_profit := 0;
  END IF;

  SELECT
    CASE WHEN v_is_owner THEN COALESCE(SUM(CASE WHEN status = 'paid' THEN amount ELSE 0 END), 0)::bigint ELSE 0::bigint END,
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

  SELECT COUNT(*)::bigint
  INTO v_unmatched_transfers_count
  FROM public.unmatched_bank_transfers
  WHERE status = 'unmatched';

  -- Single CTE index-only aggregation of available keys (zero per-row function calls)
  WITH key_counts AS (
    SELECT
      pk.product_id,
      COUNT(*)::integer AS avail
    FROM public.product_keys pk
    WHERE pk.status = 'available'
    GROUP BY pk.product_id
  )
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
            AND COALESCE(kc.avail, 0) = 0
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
            AND COALESCE(kc.avail, 0) <= p.low_stock_threshold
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
  FROM public.products p
  LEFT JOIN key_counts kc ON kc.product_id = p.id;

  SELECT
    COUNT(*)::bigint,
    COUNT(*) FILTER (WHERE is_banned)::bigint
  INTO
    v_registered_users_count,
    v_banned_users_count
  FROM public.profiles;

  IF v_is_owner THEN
    WITH days AS (
      SELECT gs::date AS day_vn
      FROM generate_series(
        v_today_vn - 13,
        v_today_vn,
        interval '1 day'
      ) AS gs
    ),
    daily_orders AS (
      SELECT
        (o.created_at AT TIME ZONE 'Asia/Ho_Chi_Minh')::date AS day_vn,
        COALESCE(SUM(o.total_amount), 0)::bigint AS revenue
      FROM public.orders o
      WHERE o.status IN ('completed', 'pending_approval', 'in_progress')
        AND o.created_at >= v_window_start_utc
      GROUP BY 1
    ),
    daily_deposits AS (
      SELECT
        (d.created_at AT TIME ZONE 'Asia/Ho_Chi_Minh')::date AS day_vn,
        COALESCE(SUM(d.amount), 0)::bigint AS deposits
      FROM public.deposits d
      WHERE d.status = 'paid'
        AND d.created_at >= v_window_start_utc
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
  END IF;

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
    'unmatched_transfers_count', v_unmatched_transfers_count,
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
