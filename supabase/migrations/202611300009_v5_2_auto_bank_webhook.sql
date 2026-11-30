-- =============================================================================
-- HLoi Mods — Stage v5.2 Auto-Bank Webhook (SePay & Casso) Atomic Credit
-- Migration: 202611300009_v5_2_auto_bank_webhook.sql
-- =============================================================================

CREATE INDEX IF NOT EXISTS idx_deposits_pending_transfer_note
  ON public.deposits(transfer_note)
  WHERE status = 'pending' AND transfer_note IS NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS idx_deposits_paid_bank_ref_unique
  ON public.deposits(zp_trans_id)
  WHERE status = 'paid' AND zp_trans_id IS NOT NULL AND provider = 'manual_bank';

-- ---------------------------------------------------------------------------
-- RPC: credit_wallet_from_bank_webhook (service_role ONLY)
-- Atomically verifies pending bank deposit, deduplicates bank transaction ref,
-- credits user wallet balance, appends immutable ledger & writes audit log.
-- ---------------------------------------------------------------------------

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
  v_clean_ref text := left(btrim(COALESCE(p_bank_ref, '')), 120);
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

  -- Lock 1: profiles -> Lock 2: deposits (strict deadlock prevention order)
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

  IF v_deposit.status <> 'pending' THEN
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
      zp_trans_id = COALESCE(NULLIF(v_clean_ref, ''), zp_trans_id),
      raw_callback = COALESCE(p_raw_webhook, raw_callback),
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
    'Nạp ví Ngân hàng tự động (' ||
      COALESCE(NULLIF(v_deposit.transfer_note, ''), p_app_trans_id) || ')',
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
    jsonb_build_object('status', v_deposit.status, 'balance', v_balance_before),
    jsonb_build_object(
      'status', 'paid',
      'amount', p_amount,
      'balance', v_balance_after,
      'bank_ref', NULLIF(v_clean_ref, '')
    ),
    'Tự động xác nhận biến động số dư ngân hàng qua Webhook (' ||
      COALESCE(NULLIF(v_clean_ref, ''), p_app_trans_id) || ')'
  );

  RETURN jsonb_build_object(
    'already_paid', false,
    'deposit_id', v_deposit.id,
    'user_id', v_profile.id,
    'amount', p_amount,
    'balance_after', v_balance_after
  );
END;
$$;

REVOKE ALL ON FUNCTION public.credit_wallet_from_bank_webhook(text, text, bigint, jsonb)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.credit_wallet_from_bank_webhook(text, text, bigint, jsonb)
  TO service_role;
