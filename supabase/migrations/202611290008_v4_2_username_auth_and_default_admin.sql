-- HLoi Mods — Migration 0008: Unique Username Auth (No Gmail Required) & Default Admin Bootstrap RPC

-- ---------------------------------------------------------------------------
-- 1. Add unique username column to public.profiles & backfill safely
-- ---------------------------------------------------------------------------

ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS username text;

WITH candidates AS (
  SELECT
    id,
    CASE
      WHEN length(regexp_replace(lower(split_part(email, '@', 1)), '[^a-z0-9_]', '', 'g')) >= 3
        THEN left(regexp_replace(lower(split_part(email, '@', 1)), '[^a-z0-9_]', '', 'g'), 32)
      ELSE 'user_' || substring(replace(id::text, '-', ''), 1, 10)
    END AS base_username,
    created_at
  FROM public.profiles
  WHERE username IS NULL
),
ranked AS (
  SELECT
    id,
    base_username,
    ROW_NUMBER() OVER (PARTITION BY base_username ORDER BY created_at ASC, id ASC) AS rn
  FROM candidates
)
UPDATE public.profiles p
SET username = CASE
  WHEN r.rn = 1 AND NOT EXISTS (
    SELECT 1
    FROM public.profiles other
    WHERE other.id <> p.id
      AND lower(other.username) = lower(r.base_username)
  ) THEN r.base_username
  ELSE left(r.base_username, 25) || '_' || substring(replace(p.id::text, '-', ''), 1, 6)
END
FROM ranked r
WHERE p.id = r.id;

ALTER TABLE public.profiles
  ALTER COLUMN username SET NOT NULL;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conrelid = 'public.profiles'::regclass
      AND conname = 'chk_profiles_username_format'
  ) THEN
    ALTER TABLE public.profiles
      ADD CONSTRAINT chk_profiles_username_format
      CHECK (username ~ '^[a-z0-9_]{3,32}$');
  END IF;
END $$;

CREATE UNIQUE INDEX IF NOT EXISTS idx_profiles_username_lower_unique
  ON public.profiles (lower(username));

-- ---------------------------------------------------------------------------
-- 2. Sync handle_new_user() & protect_profile_sensitive_columns() with username
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_raw_username text;
  v_clean text;
  v_full_name text;
BEGIN
  v_raw_username := COALESCE(
    NULLIF(btrim(NEW.raw_user_meta_data ->> 'username'), ''),
    split_part(COALESCE(NEW.email, ''), '@', 1)
  );
  v_clean := regexp_replace(lower(v_raw_username), '[^a-z0-9_]', '', 'g');

  IF length(v_clean) < 3 THEN
    v_clean := 'user_' || substring(replace(NEW.id::text, '-', ''), 1, 8);
  END IF;

  v_clean := left(v_clean, 32);

  IF EXISTS (
    SELECT 1
    FROM public.profiles p
    WHERE lower(p.username) = v_clean
      AND p.id <> NEW.id
  ) THEN
    v_clean := left(v_clean, 25) || '_' || substring(replace(NEW.id::text, '-', ''), 1, 6);
  END IF;

  v_full_name := COALESCE(
    NULLIF(btrim(NEW.raw_user_meta_data ->> 'full_name'), ''),
    v_clean
  );

  INSERT INTO public.profiles (id, username, email, full_name, avatar_url, role)
  VALUES (
    NEW.id,
    v_clean,
    COALESCE(NEW.email, ''),
    v_full_name,
    NULLIF(NEW.raw_user_meta_data ->> 'avatar_url', ''),
    'member'
  )
  ON CONFLICT (id) DO NOTHING;

  RETURN NEW;
END;
$$;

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
       OR NEW.is_banned IS DISTINCT FROM OLD.is_banned
       OR NEW.banned_reason IS DISTINCT FROM OLD.banned_reason THEN
      RAISE EXCEPTION 'FORBIDDEN_PROFILE_COLUMN_UPDATE'
        USING ERRCODE = '42501';
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

-- ---------------------------------------------------------------------------
-- 3. Service-role-only default 'admin' account promotion RPC
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.bootstrap_default_admin_account(p_user_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_target public.profiles%ROWTYPE;
BEGIN
  PERFORM pg_advisory_xact_lock(hashtext('hloi_bootstrap_default_admin'));

  SELECT *
  INTO v_target
  FROM public.profiles
  WHERE id = p_user_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'USER_NOT_FOUND' USING ERRCODE = 'P0002';
  END IF;

  IF lower(v_target.username) <> 'admin' THEN
    RAISE EXCEPTION 'INVALID_DEFAULT_ADMIN' USING ERRCODE = '42501';
  END IF;

  IF v_target.role = 'admin' THEN
    RETURN jsonb_build_object(
      'promoted', false,
      'already_admin', true,
      'user_id', p_user_id
    );
  END IF;

  UPDATE public.profiles
  SET role = 'admin',
      staff_permissions = '{}'::jsonb
  WHERE id = p_user_id;

  INSERT INTO public.admin_audit_logs (
    actor_id, action, target_type, target_id, old_data, new_data
  ) VALUES (
    p_user_id,
    'bootstrap_default_admin_account',
    'profile',
    p_user_id,
    jsonb_build_object('role', v_target.role, 'username', v_target.username),
    jsonb_build_object('role', 'admin', 'username', v_target.username)
  );

  RETURN jsonb_build_object(
    'promoted', true,
    'already_admin', false,
    'user_id', p_user_id
  );
END;
$$;

REVOKE ALL ON FUNCTION public.bootstrap_default_admin_account(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.bootstrap_default_admin_account(uuid) TO service_role;
