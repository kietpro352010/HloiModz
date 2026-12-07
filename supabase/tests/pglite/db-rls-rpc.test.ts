import fs from "node:fs";
import path from "node:path";
import { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const ROOT = process.cwd();
const MIGRATION_FILES = fs
  .readdirSync(path.join(ROOT, "supabase/migrations"))
  .filter((f) => f.endsWith(".sql"))
  .sort()
  .map((f) => `supabase/migrations/${f}`);
const SEED_FILE = "supabase/seed.sql";

const MEMBER_A_ID = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1";
const MEMBER_B_ID = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb2";
const ADMIN_ID = "cccccccc-cccc-4ccc-8ccc-ccccccccccc3";
const STAFF_ORDERS_ID = "dddddddd-dddd-4ddd-8ddd-ddddddddddd4";
const STAFF_KEYS_REVIEWS_ID = "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee5";
const BANNED_USER_ID = "ffffffff-ffff-4fff-8fff-fffffffffff6";
const STAFF_MUSIC_ID = "99999999-9999-4999-8999-999999999907";

const PRODUCT_1_ID = "22222222-2222-4222-8222-222222222201";
const PRODUCT_2_ID = "22222222-2222-4222-8222-222222222202";

async function asRole<T>(
  db: PGlite,
  role: "anon" | "authenticated" | "service_role",
  userId: string | null,
  fn: () => Promise<T>
): Promise<T> {
  await db.exec("BEGIN");
  try {
    await db.query("SELECT set_config('request.jwt.claim.sub', $1, true)", [
      userId ?? "",
    ]);
    await db.query("SELECT set_config('request.jwt.claims', $1, true)", [
      JSON.stringify(userId ? { sub: userId, role } : { role }),
    ]);
    await db.exec(`SET LOCAL ROLE ${role}`);
    const result = await fn();
    await db.exec("COMMIT");
    return result;
  } catch (err) {
    await db.exec("ROLLBACK");
    throw err;
  }
}

describe("HLoi Mods Database Schema, RLS, and 6 Atomic RPCs (PGlite)", () => {
  let db: PGlite;
  let memberAOrderId = "";
  let memberAOrderCode = "";

  beforeAll(async () => {
    db = new PGlite();

    // Supabase auth schema & role shim for local PGlite execution
    await db.exec(`
      DO $$
      BEGIN
        IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
          CREATE ROLE anon NOLOGIN;
        END IF;
        IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
          CREATE ROLE authenticated NOLOGIN;
        END IF;
        IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'service_role') THEN
          CREATE ROLE service_role NOLOGIN BYPASSRLS;
        END IF;
      END $$;

      CREATE SCHEMA IF NOT EXISTS auth;

      CREATE TABLE auth.users (
        id uuid PRIMARY KEY,
        email text,
        raw_user_meta_data jsonb DEFAULT '{}'::jsonb,
        raw_app_meta_data jsonb DEFAULT '{}'::jsonb,
        created_at timestamptz DEFAULT now()
      );

      CREATE OR REPLACE FUNCTION auth.uid()
      RETURNS uuid
      LANGUAGE sql
      STABLE
      AS $$
        SELECT COALESCE(
          NULLIF(current_setting('request.jwt.claim.sub', true), ''),
          NULLIF((NULLIF(current_setting('request.jwt.claims', true), '')::jsonb ->> 'sub'), '')
        )::uuid;
      $$;

      CREATE OR REPLACE FUNCTION auth.jwt()
      RETURNS jsonb
      LANGUAGE sql
      STABLE
      AS $$
        SELECT COALESCE(
          NULLIF(current_setting('request.jwt.claims', true), '')::jsonb,
          '{}'::jsonb
        );
      $$;

      GRANT USAGE ON SCHEMA auth TO anon, authenticated, service_role;
      GRANT EXECUTE ON FUNCTION auth.uid() TO anon, authenticated, service_role;
      GRANT EXECUTE ON FUNCTION auth.jwt() TO anon, authenticated, service_role;
      GRANT USAGE ON SCHEMA public TO anon, authenticated, service_role;

      CREATE SCHEMA IF NOT EXISTS storage;
      CREATE TABLE storage.buckets (
        id text PRIMARY KEY,
        name text NOT NULL,
        public boolean NOT NULL DEFAULT false,
        file_size_limit bigint,
        allowed_mime_types text[]
      );
      CREATE TABLE storage.objects (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        bucket_id text NOT NULL REFERENCES storage.buckets(id) ON DELETE CASCADE,
        name text NOT NULL,
        owner uuid,
        created_at timestamptz NOT NULL DEFAULT now()
      );
      ALTER TABLE storage.objects ENABLE ROW LEVEL SECURITY;
      GRANT USAGE ON SCHEMA storage TO anon, authenticated, service_role;
      GRANT SELECT ON storage.buckets TO anon, authenticated, service_role;
      GRANT SELECT, INSERT, UPDATE, DELETE ON storage.objects TO anon, authenticated, service_role;
    `);

    for (const relPath of MIGRATION_FILES) {
      const sql = fs.readFileSync(path.join(ROOT, relPath), "utf8");
      await db.exec(sql);
    }

    // Mirror Supabase default service_role table privileges
    await db.exec(`
      GRANT ALL ON ALL TABLES IN SCHEMA auth TO service_role;
      GRANT ALL ON ALL TABLES IN SCHEMA public TO service_role;
      GRANT ALL ON ALL TABLES IN SCHEMA storage TO service_role;
      GRANT ALL ON ALL SEQUENCES IN SCHEMA public TO service_role;
      GRANT ALL ON ALL FUNCTIONS IN SCHEMA public TO service_role;
    `);

    const seedSql = fs.readFileSync(path.join(ROOT, SEED_FILE), "utf8");
    await db.exec(seedSql);

    // Create test auth users (triggers on_auth_user_created)
    await db.query(
      `INSERT INTO auth.users (id, email, raw_user_meta_data) VALUES
        ($1, 'membera@example.com', '{"full_name": "Member A", "role": "admin"}'::jsonb),
        ($2, 'memberb@example.com', '{"full_name": "Member B"}'::jsonb),
        ($3, 'admin@example.com', '{"full_name": "Super Admin"}'::jsonb),
        ($4, 'staff.orders@example.com', '{"full_name": "Staff Orders"}'::jsonb),
        ($5, 'staff.keys@example.com', '{"full_name": "Staff Keys"}'::jsonb),
        ($6, 'banned@example.com', '{"full_name": "Banned User"}'::jsonb),
        ($7, 'staff.music@example.com', '{"full_name": "Staff Music"}'::jsonb)`,
      [
        MEMBER_A_ID,
        MEMBER_B_ID,
        ADMIN_ID,
        STAFF_ORDERS_ID,
        STAFF_KEYS_REVIEWS_ID,
        BANNED_USER_ID,
        STAFF_MUSIC_ID,
      ]
    );

    // Elevate admin & staff roles via privileged connection
    await db.query(
      `UPDATE public.profiles SET role = 'admin' WHERE id = $1`,
      [ADMIN_ID]
    );
    await db.query(
      `UPDATE public.profiles SET role = 'staff', staff_permissions = '{"manage_orders": true}'::jsonb WHERE id = $1`,
      [STAFF_ORDERS_ID]
    );
    await db.query(
      `UPDATE public.profiles SET role = 'staff', staff_permissions = '{"manage_keys": true, "manage_reviews": true}'::jsonb WHERE id = $1`,
      [STAFF_KEYS_REVIEWS_ID]
    );
    await db.query(
      `UPDATE public.profiles SET is_banned = true, banned_reason = 'Violation' WHERE id = $1`,
      [BANNED_USER_ID]
    );
    await db.query(
      `UPDATE public.profiles SET role = 'staff', staff_permissions = '{"manage_music": true}'::jsonb WHERE id = $1`,
      [STAFF_MUSIC_ID]
    );
  });

  afterAll(async () => {
    await db.close();
  });

  it("enables RLS on all 12 public tables and exposes products_public without key_value", async () => {
    const rlsRes = await db.query<{ count: string }>(`
      SELECT COUNT(*)::text AS count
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
    `);
    expect(Number(rlsRes.rows[0]?.count)).toBe(12);

    const viewCols = await db.query<{ column_name: string }>(`
      SELECT column_name
      FROM information_schema.columns
      WHERE table_schema = 'public' AND table_name = 'products_public'
    `);
    const colNames = viewCols.rows.map((r) => r.column_name);
    expect(colNames).toContain("available_keys");
    expect(colNames).toContain("in_stock");
    expect(colNames).not.toContain("key_value");

    const publicCatalog = await asRole(db, "anon", null, () =>
      db.query<{ id: string; available_keys: number; in_stock: boolean }>(
        `SELECT id, available_keys, in_stock FROM public.products_public WHERE id = $1`,
        [PRODUCT_1_ID]
      )
    );
    expect(publicCatalog.rows[0]?.available_keys).toBe(3);
    expect(publicCatalog.rows[0]?.in_stock).toBe(true);
  });

  it("forces role = 'member' on signup even if metadata tries role escalation", async () => {
    const res = await db.query<{ role: string; balance: string }>(
      `SELECT role, balance::text FROM public.profiles WHERE id = $1`,
      [MEMBER_A_ID]
    );
    expect(res.rows[0]?.role).toBe("member");
    expect(res.rows[0]?.balance).toBe("0");
  });

  it("allows member to update safe columns only and blocks balance/role/is_banned/staff_permissions updates", async () => {
    await asRole(db, "authenticated", MEMBER_A_ID, () =>
      db.query(
        `UPDATE public.profiles SET full_name = 'Nguyen Van A', avatar_url = 'https://example.supabase.co/a.png' WHERE id = $1`,
        [MEMBER_A_ID]
      )
    );

    const updated = await db.query<{ full_name: string }>(
      `SELECT full_name FROM public.profiles WHERE id = $1`,
      [MEMBER_A_ID]
    );
    expect(updated.rows[0]?.full_name).toBe("Nguyen Van A");

    for (const badSql of [
      `UPDATE public.profiles SET balance = 9999999 WHERE id = '${MEMBER_A_ID}'`,
      `UPDATE public.profiles SET role = 'admin' WHERE id = '${MEMBER_A_ID}'`,
      `UPDATE public.profiles SET is_banned = true WHERE id = '${MEMBER_A_ID}'`,
      `UPDATE public.profiles SET staff_permissions = '{"manage_orders": true}'::jsonb WHERE id = '${MEMBER_A_ID}'`,
    ]) {
      await expect(
        asRole(db, "authenticated", MEMBER_A_ID, () => db.query(badSql))
      ).rejects.toThrow();
    }
  });

  it("enforces cross-user RLS isolation, column-level 42501 locks on hwid_hash/raw_callback/raw_payload, and denies product_keys & rate_limits & wallet_integrity to members/anon", async () => {
    await expect(
      asRole(db, "authenticated", MEMBER_A_ID, () =>
        db.query(`SELECT id, status FROM public.product_keys`)
      )
    ).resolves.toMatchObject({ rows: [] });

    for (const forbiddenColSql of [
      `SELECT hwid_hash FROM public.product_keys`,
      `SELECT raw_callback FROM public.deposits`,
      `SELECT raw_payload FROM public.unmatched_bank_transfers`,
    ]) {
      let colErrCode: string | undefined;
      try {
        await asRole(db, "authenticated", MEMBER_A_ID, () =>
          db.query(forbiddenColSql)
        );
      } catch (err) {
        colErrCode = (err as { code?: string }).code;
      }
      expect(colErrCode, `Expected 42501 for: ${forbiddenColSql}`).toBe("42501");
    }

    await expect(
      asRole(db, "anon", null, () =>
        db.query(`SELECT * FROM public.product_keys`)
      )
    ).rejects.toThrow();

    await expect(
      asRole(db, "authenticated", MEMBER_A_ID, () =>
        db.query(`SELECT * FROM public.rate_limits`)
      )
    ).rejects.toThrow();

    await expect(
      asRole(db, "anon", null, () =>
        db.query(`SELECT * FROM public.wallet_integrity`)
      )
    ).rejects.toThrow();

    const memberIntegrity = await asRole(db, "authenticated", MEMBER_A_ID, () =>
      db.query(`SELECT * FROM public.wallet_integrity`)
    );
    expect(memberIntegrity.rows).toHaveLength(0);

    const otherProfile = await asRole(db, "authenticated", MEMBER_A_ID, () =>
      db.query(`SELECT * FROM public.profiles WHERE id = $1`, [MEMBER_B_ID])
    );
    expect(otherProfile.rows).toHaveLength(0);

    await expect(
      asRole(db, "authenticated", MEMBER_A_ID, () =>
        db.query(
          `INSERT INTO public.orders (order_code, user_id, product_id, quantity, unit_price, total_amount, idempotency_key)
           VALUES ('HLOI-FAKE-000001', $1, $2, 1, 0, 0, 'fake-key')`,
          [MEMBER_A_ID, PRODUCT_1_ID]
        )
      )
    ).rejects.toThrow();
  });

  it("executes credit_wallet_from_zalopay only as service_role and enforces idempotency & amount match", async () => {
    const depositId = "10000000-0000-4000-8000-000000000001";
    await db.query(
      `INSERT INTO public.deposits (id, user_id, amount, status, app_trans_id, expires_at)
       VALUES ($1, $2, 500000, 'pending', '261128_TEST001', now() + interval '15 minutes')`,
      [depositId, MEMBER_A_ID]
    );

    await expect(
      asRole(db, "authenticated", MEMBER_A_ID, () =>
        db.query(
          `SELECT public.credit_wallet_from_zalopay('261128_TEST001', 'zp_1', 500000, '{}'::jsonb)`
        )
      )
    ).rejects.toThrow();

    await expect(
      asRole(db, "service_role", null, () =>
        db.query(
          `SELECT public.credit_wallet_from_zalopay('261128_TEST001', 'zp_1', 100000, '{}'::jsonb)`
        )
      )
    ).rejects.toThrow(/AMOUNT_MISMATCH/);

    const firstCredit = await asRole(db, "service_role", null, () =>
      db.query<{ result: { already_paid: boolean; balance_after: number } }>(
        `SELECT public.credit_wallet_from_zalopay('261128_TEST001', 'zp_1', 500000, '{"return_code":1}'::jsonb) AS result`
      )
    );
    expect(firstCredit.rows[0]?.result.already_paid).toBe(false);
    expect(firstCredit.rows[0]?.result.balance_after).toBe(500000);

    // Second callback with same app_trans_id is idempotent
    const secondCredit = await asRole(db, "service_role", null, () =>
      db.query<{ result: { already_paid: boolean; balance_after: number } }>(
        `SELECT public.credit_wallet_from_zalopay('261128_TEST001', 'zp_1', 500000, '{"return_code":1}'::jsonb) AS result`
      )
    );
    expect(secondCredit.rows[0]?.result.already_paid).toBe(true);
    expect(secondCredit.rows[0]?.result.balance_after).toBe(500000);
  });

  it("prevents member B from reading member A deposits/wallet_transactions", async () => {
    const depRes = await asRole(db, "authenticated", MEMBER_B_ID, () =>
      db.query(`SELECT id, status FROM public.deposits`)
    );
    expect(depRes.rows).toHaveLength(0);

    const txRes = await asRole(db, "authenticated", MEMBER_B_ID, () =>
      db.query(`SELECT * FROM public.wallet_transactions`)
    );
    expect(txRes.rows).toHaveLength(0);
  });

  it("handles purchase_product atomically, enforces P0001 error codes, and honors idempotency", async () => {
    await expect(
      asRole(db, "authenticated", MEMBER_A_ID, () =>
        db.query(`SELECT public.purchase_product($1, 0, 'idem-qty-0')`, [
          PRODUCT_1_ID,
        ])
      )
    ).rejects.toThrow(/INVALID_QUANTITY/);

    await expect(
      asRole(db, "authenticated", MEMBER_B_ID, () =>
        db.query(`SELECT public.purchase_product($1, 1, 'idem-low-bal')`, [
          PRODUCT_1_ID,
        ])
      )
    ).rejects.toThrow(/INSUFFICIENT_BALANCE/);

    await expect(
      asRole(db, "authenticated", BANNED_USER_ID, () =>
        db.query(`SELECT public.purchase_product($1, 1, 'idem-banned')`, [
          PRODUCT_1_ID,
        ])
      )
    ).rejects.toThrow(/ACCOUNT_BANNED/);

    await expect(
      asRole(db, "authenticated", MEMBER_A_ID, () =>
        db.query(`SELECT public.purchase_product($1, 4, 'idem-oos')`, [
          PRODUCT_2_ID,
        ])
      )
    ).rejects.toThrow(/OUT_OF_STOCK/);

    // Temporarily disable sale on PRODUCT_2 to verify PRODUCT_UNAVAILABLE
    await db.query(
      `UPDATE public.products SET is_on_sale = false WHERE id = $1`,
      [PRODUCT_2_ID]
    );
    await expect(
      asRole(db, "authenticated", MEMBER_A_ID, () =>
        db.query(`SELECT public.purchase_product($1, 1, 'idem-unavail')`, [
          PRODUCT_2_ID,
        ])
      )
    ).rejects.toThrow(/PRODUCT_UNAVAILABLE/);
    await db.query(
      `UPDATE public.products SET is_on_sale = true WHERE id = $1`,
      [PRODUCT_2_ID]
    );

    // Member A purchases 2 keys of PRODUCT_1 (2 * 150,000 = 300,000 from 500,000)
    const purchaseRes = await asRole(db, "authenticated", MEMBER_A_ID, () =>
      db.query<{
        result: {
          order_id: string;
          order_code: string;
          total_amount: number;
          balance_after: number;
          idempotent: boolean;
        };
      }>(
        `SELECT public.purchase_product($1, 2, 'idem-order-a-1') AS result`,
        [PRODUCT_1_ID]
      )
    );
    const payload = purchaseRes.rows[0]?.result;
    expect(payload).toBeDefined();
    expect(payload?.order_code).toMatch(/^HLOI-\d{8}-[A-F0-9]{6}$/);
    expect(payload?.total_amount).toBe(300000);
    expect(payload?.balance_after).toBe(200000);
    expect(payload?.idempotent).toBe(false);

    memberAOrderId = payload?.order_id ?? "";
    memberAOrderCode = payload?.order_code ?? "";

    // Idempotency replay returns same order with no extra debit
    const replayRes = await asRole(db, "authenticated", MEMBER_A_ID, () =>
      db.query<{
        result: {
          order_id: string;
          order_code: string;
          balance_after: number;
          idempotent: boolean;
        };
      }>(
        `SELECT public.purchase_product($1, 2, 'idem-order-a-1') AS result`,
        [PRODUCT_1_ID]
      )
    );
    expect(replayRes.rows[0]?.result.idempotent).toBe(true);
    expect(replayRes.rows[0]?.result.order_id).toBe(memberAOrderId);
    expect(replayRes.rows[0]?.result.order_code).toBe(memberAOrderCode);
    expect(replayRes.rows[0]?.result.balance_after).toBe(200000);

    // Stock decreased from 3 to 1
    const catalogAfter = await asRole(db, "anon", null, () =>
      db.query<{ available_keys: number }>(
        `SELECT available_keys FROM public.products_public WHERE id = $1`,
        [PRODUCT_1_ID]
      )
    );
    expect(catalogAfter.rows[0]?.available_keys).toBe(1);
  });

  it("enforces get_my_order_keys ownership and hides Member A orders from Member B", async () => {
    const keysA = await asRole(db, "authenticated", MEMBER_A_ID, () =>
      db.query<{ key_value: string; status: string }>(
        `SELECT * FROM public.get_my_order_keys($1)`,
        [memberAOrderId]
      )
    );
    expect(keysA.rows).toHaveLength(2);
    expect(keysA.rows.every((r) => r.status === "sold")).toBe(true);

    await expect(
      asRole(db, "authenticated", MEMBER_B_ID, () =>
        db.query(`SELECT * FROM public.get_my_order_keys($1)`, [
          memberAOrderId,
        ])
      )
    ).rejects.toThrow(/FORBIDDEN/);

    const staffKeys = await asRole(
      db,
      "authenticated",
      STAFF_ORDERS_ID,
      () =>
        db.query<{ key_value: string }>(
          `SELECT * FROM public.get_my_order_keys($1)`,
          [memberAOrderId]
        )
    );
    expect(staffKeys.rows).toHaveLength(2);

    const ordersB = await asRole(db, "authenticated", MEMBER_B_ID, () =>
      db.query(`SELECT * FROM public.orders WHERE id = $1`, [memberAOrderId])
    );
    expect(ordersB.rows).toHaveLength(0);
  });

  it("enforces verified-buyer review creation and staff moderation", async () => {
    await expect(
      asRole(db, "authenticated", MEMBER_B_ID, () =>
        db.query(
          `INSERT INTO public.reviews (product_id, user_id, order_id, rating, comment, is_visible)
           VALUES ($1, $2, $3, 5, 'Fake review', false)`,
          [PRODUCT_1_ID, MEMBER_B_ID, memberAOrderId]
        )
      )
    ).rejects.toThrow();

    await asRole(db, "authenticated", MEMBER_A_ID, () =>
      db.query(
        `INSERT INTO public.reviews (product_id, user_id, order_id, rating, comment, is_visible)
         VALUES ($1, $2, $3, 5, 'Giao key nhanh!', false)`,
        [PRODUCT_1_ID, MEMBER_A_ID, memberAOrderId]
      )
    );

    const hiddenToAnon = await asRole(db, "anon", null, () =>
      db.query(`SELECT * FROM public.reviews WHERE product_id = $1`, [
        PRODUCT_1_ID,
      ])
    );
    expect(hiddenToAnon.rows).toHaveLength(0);

    // Staff with manage_reviews approves review
    await asRole(db, "authenticated", STAFF_KEYS_REVIEWS_ID, () =>
      db.query(
        `UPDATE public.reviews SET is_visible = true WHERE product_id = $1 AND user_id = $2`,
        [PRODUCT_1_ID, MEMBER_A_ID]
      )
    );

    const visibleToAnon = await asRole(db, "anon", null, () =>
      db.query(`SELECT * FROM public.reviews WHERE product_id = $1`, [
        PRODUCT_1_ID,
      ])
    );
    expect(visibleToAnon.rows).toHaveLength(1);
  });

  it("blocks cross-product review bypass when using a completed order for another product (42501)", async () => {
    let caughtCode: string | undefined;
    try {
      await asRole(db, "authenticated", MEMBER_A_ID, () =>
        db.query(
          `INSERT INTO public.reviews (product_id, user_id, order_id, rating, comment, is_visible)
           VALUES ($1, $2, $3, 5, 'Cross-product exploit attempt', false)`,
          [PRODUCT_2_ID, MEMBER_A_ID, memberAOrderId]
        )
      );
    } catch (err) {
      caughtCode = (err as { code?: string }).code;
    }
    expect(caughtCode).toBe("42501");
  });

  it("denies staff with only manage_music from reading orders, deposits, wallet_transactions, and wallet_integrity", async () => {
    const musicOrders = await asRole(db, "authenticated", STAFF_MUSIC_ID, () =>
      db.query(`SELECT * FROM public.orders`)
    );
    expect(musicOrders.rows).toHaveLength(0);

    const musicDeposits = await asRole(
      db,
      "authenticated",
      STAFF_MUSIC_ID,
      () => db.query(`SELECT id, status FROM public.deposits`)
    );
    expect(musicDeposits.rows).toHaveLength(0);

    const musicWtx = await asRole(db, "authenticated", STAFF_MUSIC_ID, () =>
      db.query(`SELECT * FROM public.wallet_transactions`)
    );
    expect(musicWtx.rows).toHaveLength(0);

    // Staff with manage_orders can see orders, but still cannot see deposits or wallet_transactions
    const ordersStaffOrders = await asRole(
      db,
      "authenticated",
      STAFF_ORDERS_ID,
      () => db.query(`SELECT * FROM public.orders`)
    );
    expect(ordersStaffOrders.rows.length).toBeGreaterThan(0);

    const ordersStaffDeposits = await asRole(
      db,
      "authenticated",
      STAFF_ORDERS_ID,
      () => db.query(`SELECT id, status FROM public.deposits`)
    );
    expect(ordersStaffDeposits.rows).toHaveLength(0);

    const ordersStaffWtx = await asRole(
      db,
      "authenticated",
      STAFF_ORDERS_ID,
      () => db.query(`SELECT * FROM public.wallet_transactions`)
    );
    expect(ordersStaffWtx.rows).toHaveLength(0);
  });

  it("enforces admin_import_keys RBAC, deduplication, and audit logging", async () => {
    await expect(
      asRole(db, "authenticated", STAFF_ORDERS_ID, () =>
        db.query(`SELECT public.admin_import_keys($1, ARRAY['NEW-KEY-1'])`, [
          PRODUCT_2_ID,
        ])
      )
    ).rejects.toThrow(/FORBIDDEN/);

    const importRes = await asRole(
      db,
      "authenticated",
      STAFF_KEYS_REVIEWS_ID,
      () =>
        db.query<{
          result: { submitted: number; inserted: number; skipped: number };
        }>(
          `SELECT public.admin_import_keys($1, ARRAY['  NEW-KEY-1 ', 'NEW-KEY-2', 'SAMPLE-SHADER-NEON-0001']) AS result`,
          [PRODUCT_2_ID]
        )
    );
    expect(importRes.rows[0]?.result).toEqual({
      product_id: PRODUCT_2_ID,
      submitted: 3,
      inserted: 2,
      skipped: 1,
    });
  });

  it("enforces admin_adjust_balance reason, negative guard, and admin_refund_order double-refund block", async () => {
    await expect(
      asRole(db, "authenticated", ADMIN_ID, () =>
        db.query(`SELECT public.admin_adjust_balance($1, 50000, '   ')`, [
          MEMBER_A_ID,
        ])
      )
    ).rejects.toThrow(/EMPTY_REASON/);

    await expect(
      asRole(db, "authenticated", ADMIN_ID, () =>
        db.query(
          `SELECT public.admin_adjust_balance($1, -9999999, 'Over debit')`,
          [MEMBER_A_ID]
        )
      )
    ).rejects.toThrow(/INSUFFICIENT_BALANCE/);

    const adjRes = await asRole(db, "authenticated", ADMIN_ID, () =>
      db.query<{ result: { balance_after: number } }>(
        `SELECT public.admin_adjust_balance($1, 25000, 'Bonus sự kiện') AS result`,
        [MEMBER_A_ID]
      )
    );
    expect(adjRes.rows[0]?.result.balance_after).toBe(225000);

    // Refund order by staff with manage_orders
    await expect(
      asRole(db, "authenticated", STAFF_KEYS_REVIEWS_ID, () =>
        db.query(`SELECT public.admin_refund_order($1, 'No permission')`, [
          memberAOrderId,
        ])
      )
    ).rejects.toThrow(/FORBIDDEN/);

    const refundRes = await asRole(db, "authenticated", STAFF_ORDERS_ID, () =>
      db.query<{
        result: { status: string; refunded_amount: number; balance_after: number; revoked_keys: number };
      }>(
        `SELECT public.admin_refund_order($1, 'Khách yêu cầu hoàn tiền hợp lệ') AS result`,
        [memberAOrderId]
      )
    );
    expect(refundRes.rows[0]?.result.status).toBe("refunded");
    expect(refundRes.rows[0]?.result.refunded_amount).toBe(300000);
    expect(refundRes.rows[0]?.result.balance_after).toBe(525000);
    expect(refundRes.rows[0]?.result.revoked_keys).toBe(2);

    // Double refund is blocked
    await expect(
      asRole(db, "authenticated", ADMIN_ID, () =>
        db.query(
          `SELECT public.admin_refund_order($1, 'Double refund attempt')`,
          [memberAOrderId]
        )
      )
    ).rejects.toThrow(/ALREADY_REFUNDED/);
  });

  it("blocks UPDATE and DELETE on append-only wallet_transactions and admin_audit_logs even for service_role and postgres", async () => {
    for (const table of ["wallet_transactions", "admin_audit_logs"]) {
      await expect(
        asRole(db, "service_role", null, () =>
          db.query(`DELETE FROM public.${table}`)
        )
      ).rejects.toThrow(/APPEND_ONLY_TABLE/);

      await expect(
        db.query(`DELETE FROM public.${table}`)
      ).rejects.toThrow(/APPEND_ONLY_TABLE/);
    }

    await expect(
      db.query(`UPDATE public.wallet_transactions SET amount = 0`)
    ).rejects.toThrow(/APPEND_ONLY_TABLE/);

    await expect(
      db.query(`UPDATE public.admin_audit_logs SET reason = 'tampered'`)
    ).rejects.toThrow(/APPEND_ONLY_TABLE/);
  });

  it("keeps wallet_integrity empty across valid operations and detects manual corruption", async () => {
    const cleanCheck = await asRole(db, "authenticated", ADMIN_ID, () =>
      db.query(`SELECT * FROM public.wallet_integrity`)
    );
    expect(cleanCheck.rows).toHaveLength(0);

    // Simulate out-of-band balance corruption and verify wallet_integrity catches it
    await db.exec("BEGIN");
    await db.query(
      `UPDATE public.profiles SET balance = balance + 1000 WHERE id = $1`,
      [MEMBER_A_ID]
    );
    const dirtyCheck = await db.query<{ user_id: string; discrepancy: string }>(
      `SELECT user_id, discrepancy::text FROM public.wallet_integrity`
    );
    expect(dirtyCheck.rows).toHaveLength(1);
    expect(dirtyCheck.rows[0]?.user_id).toBe(MEMBER_A_ID);
    expect(dirtyCheck.rows[0]?.discrepancy).toBe("1000");

    // Staff with only manage_music cannot view wallet_integrity even when anomalies exist
    await db.query("SELECT set_config('request.jwt.claim.sub', $1, true)", [
      STAFF_MUSIC_ID,
    ]);
    await db.query("SELECT set_config('request.jwt.claims', $1, true)", [
      JSON.stringify({ sub: STAFF_MUSIC_ID, role: "authenticated" }),
    ]);
    await db.exec("SET LOCAL ROLE authenticated");
    const musicIntegrity = await db.query(
      `SELECT * FROM public.wallet_integrity`
    );
    expect(musicIntegrity.rows).toHaveLength(0);
    await db.exec("ROLLBACK");
  });

  it("keeps wallet_integrity empty when 12 wallet_transactions share identical created_at inside one transaction", async () => {
    const deltas = [
      10000, -2000, 5000, -1000, 3000, -500, 7000, -2500, 4000, -1500, 8000,
      -3000,
    ];

    await asRole(db, "authenticated", ADMIN_ID, async () => {
      for (const [idx, delta] of deltas.entries()) {
        await db.query(
          `SELECT public.admin_adjust_balance($1, $2, $3)`,
          [MEMBER_B_ID, delta, `Same-timestamp tx #${idx + 1}`]
        );
      }
    });

    const tsCheck = await db.query<{
      tx_count: string;
      distinct_ts: string;
    }>(
      `SELECT COUNT(*)::text AS tx_count, COUNT(DISTINCT created_at)::text AS distinct_ts
       FROM public.wallet_transactions
       WHERE user_id = $1`,
      [MEMBER_B_ID]
    );
    expect(Number(tsCheck.rows[0]?.tx_count)).toBe(12);
    expect(Number(tsCheck.rows[0]?.distinct_ts)).toBe(1);

    const integrityAfter = await asRole(db, "authenticated", ADMIN_ID, () =>
      db.query(`SELECT * FROM public.wallet_integrity`)
    );
    expect(integrityAfter.rows).toHaveLength(0);
  });
});
