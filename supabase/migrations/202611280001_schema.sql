-- HLoi Mods — Migration 0001: Core Schema (12 Tables, Triggers, Indexes, Helpers & Views)
-- Conventions:
--   Money: BIGINT VND (integer, no decimals)
--   Time: TIMESTAMPTZ
--   IDs: UUID DEFAULT gen_random_uuid()

-- ---------------------------------------------------------------------------
-- 0. Shared trigger functions
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  NEW.updated_at := now();
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.prevent_append_only_mutation()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  RAISE EXCEPTION 'APPEND_ONLY_TABLE: % does not allow %', TG_TABLE_NAME, TG_OP
    USING ERRCODE = '42501';
END;
$$;

-- ---------------------------------------------------------------------------
-- 1. profiles
-- ---------------------------------------------------------------------------

CREATE TABLE public.profiles (
  id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  email text NOT NULL,
  full_name text NOT NULL DEFAULT '',
  avatar_url text,
  role text NOT NULL DEFAULT 'member' CHECK (role IN ('member', 'staff', 'admin')),
  staff_permissions jsonb NOT NULL DEFAULT '{}'::jsonb,
  balance bigint NOT NULL DEFAULT 0 CHECK (balance >= 0),
  is_banned boolean NOT NULL DEFAULT false,
  banned_reason text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX idx_profiles_role ON public.profiles(role);
CREATE INDEX idx_profiles_email ON public.profiles(email);
CREATE INDEX idx_profiles_is_banned ON public.profiles(is_banned);
CREATE INDEX idx_profiles_created_at ON public.profiles(created_at DESC);

CREATE TRIGGER trg_profiles_updated_at
  BEFORE UPDATE ON public.profiles
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  INSERT INTO public.profiles (id, email, full_name, avatar_url, role)
  VALUES (
    NEW.id,
    COALESCE(NEW.email, ''),
    COALESCE(NEW.raw_user_meta_data ->> 'full_name', ''),
    NULLIF(NEW.raw_user_meta_data ->> 'avatar_url', ''),
    'member'
  )
  ON CONFLICT (id) DO NOTHING;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW
  EXECUTE FUNCTION public.handle_new_user();

CREATE OR REPLACE FUNCTION public.protect_profile_sensitive_columns()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  IF current_user IN ('authenticated', 'anon') THEN
    IF NEW.id IS DISTINCT FROM OLD.id
       OR NEW.email IS DISTINCT FROM OLD.email
       OR NEW.role IS DISTINCT FROM OLD.role
       OR NEW.staff_permissions IS DISTINCT FROM OLD.staff_permissions
       OR NEW.balance IS DISTINCT FROM OLD.balance
       OR NEW.is_banned IS DISTINCT FROM OLD.is_banned
       OR NEW.banned_reason IS DISTINCT FROM OLD.banned_reason THEN
      RAISE EXCEPTION 'FORBIDDEN_PROFILE_COLUMN_UPDATE'
        USING ERRCODE = '42501';
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

CREATE TRIGGER trg_profiles_protect_sensitive
  BEFORE UPDATE ON public.profiles
  FOR EACH ROW
  EXECUTE FUNCTION public.protect_profile_sensitive_columns();

-- ---------------------------------------------------------------------------
-- 2. categories
-- ---------------------------------------------------------------------------

CREATE TABLE public.categories (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  slug text NOT NULL UNIQUE,
  description text,
  sort_order integer NOT NULL DEFAULT 0,
  is_visible boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX idx_categories_sort_order ON public.categories(sort_order);
CREATE INDEX idx_categories_is_visible ON public.categories(is_visible);

CREATE TRIGGER trg_categories_updated_at
  BEFORE UPDATE ON public.categories
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

-- ---------------------------------------------------------------------------
-- 3. products
-- ---------------------------------------------------------------------------

CREATE TABLE public.products (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  category_id uuid REFERENCES public.categories(id) ON DELETE SET NULL,
  name text NOT NULL,
  slug text NOT NULL UNIQUE,
  short_description text NOT NULL DEFAULT '',
  description text NOT NULL DEFAULT '',
  price bigint NOT NULL CHECK (price >= 0),
  original_price bigint CHECK (original_price IS NULL OR original_price >= 0),
  thumbnail_url text,
  gallery_urls jsonb NOT NULL DEFAULT '[]'::jsonb,
  badge_text text,
  is_featured boolean NOT NULL DEFAULT false,
  is_visible boolean NOT NULL DEFAULT true,
  is_on_sale boolean NOT NULL DEFAULT true,
  is_demo boolean NOT NULL DEFAULT false,
  sort_order integer NOT NULL DEFAULT 0,
  sold_count integer NOT NULL DEFAULT 0 CHECK (sold_count >= 0),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX idx_products_category_id ON public.products(category_id);
CREATE INDEX idx_products_is_visible ON public.products(is_visible);
CREATE INDEX idx_products_is_featured ON public.products(is_featured);
CREATE INDEX idx_products_is_on_sale ON public.products(is_on_sale);
CREATE INDEX idx_products_sort_order ON public.products(sort_order);
CREATE INDEX idx_products_created_at ON public.products(created_at DESC);

CREATE TRIGGER trg_products_updated_at
  BEFORE UPDATE ON public.products
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

-- ---------------------------------------------------------------------------
-- 4. product_keys
-- ---------------------------------------------------------------------------

CREATE TABLE public.product_keys (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  product_id uuid NOT NULL REFERENCES public.products(id) ON DELETE CASCADE,
  key_value text NOT NULL,
  status text NOT NULL DEFAULT 'available' CHECK (status IN ('available', 'sold', 'revoked')),
  order_id uuid,
  sold_to uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  sold_at timestamptz,
  revoked_at timestamptz,
  created_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT uq_product_keys_product_key UNIQUE (product_id, key_value)
);

CREATE INDEX idx_product_keys_product_status ON public.product_keys(product_id, status);
CREATE INDEX idx_product_keys_order_id ON public.product_keys(order_id);
CREATE INDEX idx_product_keys_sold_to ON public.product_keys(sold_to);
CREATE INDEX idx_product_keys_created_by ON public.product_keys(created_by);
CREATE INDEX idx_product_keys_status ON public.product_keys(status);
CREATE INDEX idx_product_keys_created_at ON public.product_keys(created_at DESC);

CREATE TRIGGER trg_product_keys_updated_at
  BEFORE UPDATE ON public.product_keys
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

-- ---------------------------------------------------------------------------
-- 5. orders
-- ---------------------------------------------------------------------------

CREATE TABLE public.orders (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  order_code text NOT NULL UNIQUE,
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  product_id uuid NOT NULL REFERENCES public.products(id) ON DELETE RESTRICT,
  quantity integer NOT NULL CHECK (quantity > 0),
  unit_price bigint NOT NULL CHECK (unit_price >= 0),
  total_amount bigint NOT NULL CHECK (total_amount >= 0),
  status text NOT NULL DEFAULT 'completed' CHECK (status IN ('completed', 'refunded')),
  idempotency_key text NOT NULL UNIQUE,
  product_snapshot jsonb NOT NULL DEFAULT '{}'::jsonb,
  refund_reason text,
  refunded_at timestamptz,
  refunded_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.product_keys
  ADD CONSTRAINT fk_product_keys_order_id
  FOREIGN KEY (order_id) REFERENCES public.orders(id) ON DELETE SET NULL;

CREATE INDEX idx_orders_user_id ON public.orders(user_id);
CREATE INDEX idx_orders_product_id ON public.orders(product_id);
CREATE INDEX idx_orders_refunded_by ON public.orders(refunded_by);
CREATE INDEX idx_orders_status ON public.orders(status);
CREATE INDEX idx_orders_created_at ON public.orders(created_at DESC);

CREATE TRIGGER trg_orders_updated_at
  BEFORE UPDATE ON public.orders
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

-- ---------------------------------------------------------------------------
-- 6. deposits
-- ---------------------------------------------------------------------------

CREATE TABLE public.deposits (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  provider text NOT NULL DEFAULT 'zalopay',
  amount bigint NOT NULL CHECK (amount > 0),
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'paid', 'expired', 'failed', 'cancelled')),
  app_trans_id text NOT NULL UNIQUE,
  zp_trans_id text,
  order_url text,
  qr_code text,
  raw_callback jsonb,
  error_note text,
  expires_at timestamptz NOT NULL,
  paid_at timestamptz,
  last_queried_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX idx_deposits_user_id ON public.deposits(user_id);
CREATE INDEX idx_deposits_status ON public.deposits(status);
CREATE INDEX idx_deposits_user_status ON public.deposits(user_id, status);
CREATE INDEX idx_deposits_created_at ON public.deposits(created_at DESC);

CREATE TRIGGER trg_deposits_updated_at
  BEFORE UPDATE ON public.deposits
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

-- ---------------------------------------------------------------------------
-- 7. wallet_transactions (Append-only ledger)
-- ---------------------------------------------------------------------------

CREATE TABLE public.wallet_transactions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  seq bigint GENERATED ALWAYS AS IDENTITY NOT NULL,
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  type text NOT NULL CHECK (type IN ('deposit', 'purchase', 'refund', 'admin_credit', 'admin_debit')),
  amount bigint NOT NULL,
  balance_before bigint NOT NULL CHECK (balance_before >= 0),
  balance_after bigint NOT NULL CHECK (balance_after >= 0),
  reference_id uuid,
  note text NOT NULL DEFAULT '',
  actor_id uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT chk_wallet_tx_balance_math CHECK (balance_after = balance_before + amount),
  CONSTRAINT chk_wallet_tx_sign CHECK (
    (type IN ('deposit', 'admin_credit') AND amount > 0)
    OR (type = 'refund' AND amount >= 0)
    OR (type = 'purchase' AND amount <= 0)
    OR (type = 'admin_debit' AND amount < 0)
  )
);

CREATE UNIQUE INDEX uq_wallet_tx_deposit_purchase
  ON public.wallet_transactions(type, reference_id)
  WHERE type IN ('deposit', 'purchase') AND reference_id IS NOT NULL;

CREATE UNIQUE INDEX uq_wallet_tx_refund
  ON public.wallet_transactions(type, reference_id)
  WHERE type = 'refund' AND reference_id IS NOT NULL;

CREATE INDEX idx_wallet_tx_user_id ON public.wallet_transactions(user_id);
CREATE INDEX idx_wallet_tx_user_seq ON public.wallet_transactions(user_id, seq);
CREATE INDEX idx_wallet_tx_actor_id ON public.wallet_transactions(actor_id);
CREATE INDEX idx_wallet_tx_reference_id ON public.wallet_transactions(reference_id);
CREATE INDEX idx_wallet_tx_type ON public.wallet_transactions(type);
CREATE INDEX idx_wallet_tx_created_at ON public.wallet_transactions(created_at DESC);

CREATE TRIGGER trg_wallet_transactions_append_only
  BEFORE UPDATE OR DELETE ON public.wallet_transactions
  FOR EACH ROW
  EXECUTE FUNCTION public.prevent_append_only_mutation();

REVOKE UPDATE, DELETE ON public.wallet_transactions FROM PUBLIC, anon, authenticated;

-- ---------------------------------------------------------------------------
-- 8. reviews
-- ---------------------------------------------------------------------------

CREATE TABLE public.reviews (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  product_id uuid NOT NULL REFERENCES public.products(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  order_id uuid NOT NULL REFERENCES public.orders(id) ON DELETE CASCADE,
  rating integer NOT NULL CHECK (rating BETWEEN 1 AND 5),
  comment text NOT NULL DEFAULT '',
  is_visible boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT uq_reviews_product_user UNIQUE (product_id, user_id)
);

CREATE INDEX idx_reviews_product_id ON public.reviews(product_id);
CREATE INDEX idx_reviews_user_id ON public.reviews(user_id);
CREATE INDEX idx_reviews_order_id ON public.reviews(order_id);
CREATE INDEX idx_reviews_is_visible ON public.reviews(is_visible);
CREATE INDEX idx_reviews_created_at ON public.reviews(created_at DESC);

CREATE TRIGGER trg_reviews_updated_at
  BEFORE UPDATE ON public.reviews
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

-- ---------------------------------------------------------------------------
-- 9. site_settings (Singleton row id = 1)
-- ---------------------------------------------------------------------------

CREATE TABLE public.site_settings (
  id integer PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  data jsonb NOT NULL DEFAULT '{}'::jsonb,
  updated_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX idx_site_settings_updated_by ON public.site_settings(updated_by);

CREATE TRIGGER trg_site_settings_updated_at
  BEFORE UPDATE ON public.site_settings
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

-- ---------------------------------------------------------------------------
-- 10. music_tracks
-- ---------------------------------------------------------------------------

CREATE TABLE public.music_tracks (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  title text NOT NULL,
  artist text NOT NULL DEFAULT '',
  audio_url text NOT NULL,
  cover_url text,
  sort_order integer NOT NULL DEFAULT 0,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX idx_music_tracks_is_active ON public.music_tracks(is_active);
CREATE INDEX idx_music_tracks_sort_order ON public.music_tracks(sort_order);
CREATE INDEX idx_music_tracks_created_at ON public.music_tracks(created_at DESC);

CREATE TRIGGER trg_music_tracks_updated_at
  BEFORE UPDATE ON public.music_tracks
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

-- ---------------------------------------------------------------------------
-- 11. admin_audit_logs (Append-only)
-- ---------------------------------------------------------------------------

CREATE TABLE public.admin_audit_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  actor_id uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  action text NOT NULL,
  target_type text NOT NULL,
  target_id text,
  old_data jsonb,
  new_data jsonb,
  reason text,
  ip_address text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX idx_audit_logs_actor_id ON public.admin_audit_logs(actor_id);
CREATE INDEX idx_audit_logs_action ON public.admin_audit_logs(action);
CREATE INDEX idx_audit_logs_target_type ON public.admin_audit_logs(target_type);
CREATE INDEX idx_audit_logs_created_at ON public.admin_audit_logs(created_at DESC);

CREATE TRIGGER trg_admin_audit_logs_append_only
  BEFORE UPDATE OR DELETE ON public.admin_audit_logs
  FOR EACH ROW
  EXECUTE FUNCTION public.prevent_append_only_mutation();

REVOKE UPDATE, DELETE ON public.admin_audit_logs FROM PUBLIC, anon, authenticated;

-- ---------------------------------------------------------------------------
-- 12. rate_limits
-- ---------------------------------------------------------------------------

CREATE TABLE public.rate_limits (
  key text PRIMARY KEY,
  window_start timestamptz NOT NULL DEFAULT now(),
  count integer NOT NULL DEFAULT 1 CHECK (count >= 0)
);

CREATE INDEX idx_rate_limits_window_start ON public.rate_limits(window_start);

-- ---------------------------------------------------------------------------
-- Views & Narrow Stock Helper
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.count_available_keys(p_product_id uuid)
RETURNS integer
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT COUNT(*)::integer
  FROM public.product_keys
  WHERE product_id = p_product_id
    AND status = 'available';
$$;

REVOKE ALL ON FUNCTION public.count_available_keys(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.count_available_keys(uuid) TO anon, authenticated, service_role;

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
  public.count_available_keys(p.id) AS available_keys,
  (p.is_on_sale AND public.count_available_keys(p.id) >= 1) AS in_stock,
  p.created_at,
  p.updated_at
FROM public.products p;

GRANT SELECT ON public.products_public TO anon, authenticated, service_role;

CREATE OR REPLACE VIEW public.wallet_integrity
WITH (security_invoker = true)
AS
WITH ledger_agg AS (
  SELECT
    wt.user_id,
    COALESCE(SUM(wt.amount), 0)::bigint AS ledger_balance,
    BOOL_OR(
      wt.balance_after <> wt.balance_before + wt.amount
      OR wt.balance_before <> prev_after
    ) AS has_chain_break
  FROM (
    SELECT
      w.*,
      COALESCE(
        LAG(w.balance_after) OVER (PARTITION BY w.user_id ORDER BY w.seq ASC),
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
  COALESCE(la.ledger_balance, 0)::bigint AS ledger_balance,
  (p.balance - COALESCE(la.ledger_balance, 0))::bigint AS discrepancy,
  COALESCE(la.has_chain_break, false) AS has_chain_break
FROM public.profiles p
LEFT JOIN ledger_agg la ON la.user_id = p.id
WHERE (
  current_user IN ('postgres', 'service_role')
  OR EXISTS (
    SELECT 1
    FROM public.profiles me
    WHERE me.id = auth.uid()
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
  OR p.balance IS DISTINCT FROM COALESCE(la.ledger_balance, 0)
  OR COALESCE(la.has_chain_break, false) = true
);

REVOKE ALL ON public.wallet_integrity FROM PUBLIC, anon;
GRANT SELECT ON public.wallet_integrity TO authenticated, service_role;
