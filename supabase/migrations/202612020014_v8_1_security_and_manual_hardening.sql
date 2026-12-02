-- ===========================================================================
-- Migration: 202612020014_v8_1_security_and_manual_hardening.sql
-- Purpose  : v8.1 — Harden bootstrap_default_admin_account (single-admin lock +
--            caller role guard) and allow manage_settings staff to upload
--            branding/bank QR assets in storage bucket public-media.
-- ===========================================================================

-- ---------------------------------------------------------------------------
-- 1. Harden bootstrap_default_admin_account (service_role + zero existing admins)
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
  IF current_user IN ('authenticated', 'anon') THEN
    RAISE EXCEPTION 'FORBIDDEN' USING ERRCODE = '42501';
  END IF;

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

  IF EXISTS (
    SELECT 1
    FROM public.profiles p
    WHERE p.role = 'admin'
      AND p.id <> p_user_id
  ) THEN
    RAISE EXCEPTION 'ADMIN_ALREADY_EXISTS' USING ERRCODE = '42501';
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

-- ---------------------------------------------------------------------------
-- 2. Allow manage_settings staff to manage brand/QR assets in public-media
-- ---------------------------------------------------------------------------

DO $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM information_schema.tables
    WHERE table_schema = 'storage'
      AND table_name = 'objects'
  ) THEN
    EXECUTE $sql$
      DROP POLICY IF EXISTS "public_media_insert_staff" ON storage.objects;
      CREATE POLICY "public_media_insert_staff"
        ON storage.objects FOR INSERT
        TO authenticated
        WITH CHECK (
          bucket_id = 'public-media'
          AND (
            public.has_permission('manage_products')
            OR public.has_permission('manage_theme')
            OR public.has_permission('manage_settings')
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
            OR public.has_permission('manage_settings')
          )
        )
        WITH CHECK (
          bucket_id = 'public-media'
          AND (
            public.has_permission('manage_products')
            OR public.has_permission('manage_theme')
            OR public.has_permission('manage_settings')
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
            OR public.has_permission('manage_settings')
          )
        );
    $sql$;
  END IF;
END
$$;
