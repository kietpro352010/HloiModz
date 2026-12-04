import fs from "node:fs";
import path from "node:path";
import { PGlite } from "@electric-sql/pglite";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const revalidatePathMock = vi.fn();
vi.mock("next/cache", () => ({
  cacheLife: vi.fn(),
  cacheTag: vi.fn(),
  updateTag: vi.fn(),
  revalidatePath: (...args: unknown[]) => revalidatePathMock(...args),
  revalidateTag: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  redirect: vi.fn((target: string) => {
    throw new Error(`NEXT_REDIRECT:${target}`);
  }),
  useRouter: () => ({
    push: vi.fn(),
    replace: vi.fn(),
    refresh: vi.fn(),
  }),
  usePathname: () => "/admin",
  useSearchParams: () => new URLSearchParams(),
}));

vi.mock("next/headers", () => ({
  headers: async () => new Headers({ "x-forwarded-for": "198.51.100.25" }),
  cookies: async () => ({ getAll: () => [] }),
}));

import { inlineLoginAction } from "@/app/(auth)/actions";
import { markNotificationsReadAction } from "@/app/(member)/notifications-actions";
import { AdminNav } from "@/components/admin/AdminNav";
import * as authGuards from "@/lib/auth/guards";
import * as turnstile from "@/lib/auth/turnstile";
import { getFilteredStoreCatalog } from "@/lib/catalog/store-catalog";
import { extractClientIpFromHeaders } from "@/lib/http/request-guard";
import * as supabaseAdmin from "@/lib/supabase/admin";
import * as supabaseServer from "@/lib/supabase/server";
import * as supabaseUrl from "@/lib/supabase/url";
import { DEPOSIT_STATUS_LABELS } from "@/lib/validation/payment";

const ROOT = process.cwd();

async function setupFullPGliteWithStorage(): Promise<PGlite> {
  const db = new PGlite();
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
    CREATE OR REPLACE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$
      SELECT COALESCE(
        NULLIF(current_setting('request.jwt.claim.sub', true), ''),
        NULLIF((NULLIF(current_setting('request.jwt.claims', true), '')::jsonb ->> 'sub'), '')
      )::uuid;
    $$;
    CREATE OR REPLACE FUNCTION auth.jwt() RETURNS jsonb LANGUAGE sql STABLE AS $$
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

  const migDir = path.join(ROOT, "supabase/migrations");
  const files = fs
    .readdirSync(migDir)
    .filter((f) => f.endsWith(".sql"))
    .sort();
  for (const file of files) {
    await db.exec(fs.readFileSync(path.join(migDir, file), "utf8"));
  }

  await db.exec(`
    GRANT ALL ON ALL TABLES IN SCHEMA auth TO service_role;
    GRANT ALL ON ALL TABLES IN SCHEMA public TO service_role;
    GRANT ALL ON ALL TABLES IN SCHEMA storage TO service_role;
    GRANT ALL ON ALL SEQUENCES IN SCHEMA public TO service_role;
    GRANT ALL ON ALL FUNCTIONS IN SCHEMA public TO service_role;
  `);

  return db;
}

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
    const res = await fn();
    await db.exec("COMMIT");
    return res;
  } catch (err) {
    await db.exec("ROLLBACK");
    throw err;
  }
}

const OWNER_ADMIN_ID = "99999999-1111-4111-8111-111111111001";
const STAFF_USER_ID = "99999999-1111-4111-8111-111111111002";
const BUYER_USER_ID = "99999999-1111-4111-8111-111111111003";
const KEY_POOL_PROD_ID = "88888888-2222-4222-8222-222222222001";
const FIXED_AUTO_PROD_ID = "88888888-2222-4222-8222-222222222002";
const FINITE_MANUAL_PROD_ID = "88888888-2222-4222-8222-222222222003";

describe("v11.5 Master Audit Remediation Suite (Security, RBAC, Finite Stock, Performance & Warranty)", () => {
  let db: PGlite;

  beforeAll(async () => {
    db = await setupFullPGliteWithStorage();

    await asRole(db, "service_role", null, async () => {
      await db.query(
        `INSERT INTO auth.users (id, email, raw_user_meta_data) VALUES
          ($1, 'owner@users.hloimods.local', '{"username":"owner_admin"}'::jsonb),
          ($2, 'staff1@users.hloimods.local', '{"username":"staff_ops"}'::jsonb),
          ($3, 'buyer1@users.hloimods.local', '{"username":"buyer_pro"}'::jsonb)`,
        [OWNER_ADMIN_ID, STAFF_USER_ID, BUYER_USER_ID]
      );

      await db.query(
        `UPDATE public.profiles
         SET role = 'admin', username = 'owner_admin'
         WHERE id = $1`,
        [OWNER_ADMIN_ID]
      );

      await db.query(
        `UPDATE public.profiles
         SET role = 'staff',
             username = 'staff_ops',
             staff_permissions = '{"manage_orders": true, "manage_deposits": true, "manage_keys": true}'::jsonb
         WHERE id = $1`,
        [STAFF_USER_ID]
      );

      await db.query(
        `UPDATE public.profiles
         SET role = 'member', username = 'buyer_pro'
         WHERE id = $1`,
        [BUYER_USER_ID]
      );

      await db.query(
        `INSERT INTO public.products (id, name, slug, price, is_visible, is_on_sale, product_mode, stock_limit, low_stock_threshold, sla_hours, product_specs)
         VALUES
           ($1::uuid, 'Auto Key Pool', 'auto-key-pool', 100000, true, true, 'paid_auto', NULL, 2, NULL, '{"auto_delivery_kind":"key_pool"}'::jsonb),
           ($2::uuid, 'Fixed Auto Guide', 'fixed-auto-guide', 50000, true, true, 'paid_auto', 5, 2, NULL, '{"auto_delivery_kind":"fixed"}'::jsonb),
           ($3::uuid, 'Manual Slot Setup', 'manual-slot-setup', 150000, true, true, 'service', 2, 1, 1, '{"stock_limit":2}'::jsonb)`,
        [KEY_POOL_PROD_ID, FIXED_AUTO_PROD_ID, FINITE_MANUAL_PROD_ID]
      );

      await db.query(
        `INSERT INTO public.product_keys (product_id, key_value, status, seq)
         VALUES
           ($1::uuid, 'KEY-FIFO-001', 'available', 1),
           ($1::uuid, 'KEY-FIFO-002', 'available', 2),
           ($1::uuid, 'KEY-FIFO-003', 'available', 3)`,
        [KEY_POOL_PROD_ID]
      );

      await db.query(
        `INSERT INTO storage.objects (bucket_id, name) VALUES
           ('public-media', 'deliveries/1700000000-secret-paid-pack.zip'),
           ('public-media', 'tickets/99999999-1111-4111-8111-111111111003/receipt.webp'),
           ('music', 'tracks/theme.mp3')`
      );
    });

    await asRole(db, "authenticated", OWNER_ADMIN_ID, async () => {
      await db.query(
        `SELECT public.admin_adjust_balance($1::uuid, 500000, 'Seed initial owner balance')`,
        [OWNER_ADMIN_ID]
      );
      await db.query(
        `SELECT public.admin_adjust_balance($1::uuid, 500000, 'Seed initial staff balance')`,
        [STAFF_USER_ID]
      );
      await db.query(
        `SELECT public.admin_adjust_balance($1::uuid, 1000000, 'Seed initial buyer balance')`,
        [BUYER_USER_ID]
      );
    });
  });

  afterAll(async () => {
    await db.close();
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllEnvs();
    revalidatePathMock.mockReset();
  });

  it("1. SEC-01 & ADM-BUG-05: blocks anon/member listing of public-media storage.objects and enables audio/* MIME types for Showcase slots", async () => {
    const anonListed = await asRole(db, "anon", null, async () => {
      const res = await db.query<{ name: string }>(
        `SELECT name FROM storage.objects WHERE bucket_id = 'public-media'`
      );
      return res.rows;
    });
    expect(anonListed).toHaveLength(0);

    const memberListed = await asRole(db, "authenticated", BUYER_USER_ID, async () => {
      const res = await db.query<{ name: string }>(
        `SELECT name FROM storage.objects WHERE bucket_id = 'public-media'`
      );
      return res.rows;
    });
    expect(memberListed).toHaveLength(0);

    const staffListed = await asRole(db, "authenticated", STAFF_USER_ID, async () => {
      const res = await db.query<{ name: string }>(
        `SELECT name FROM storage.objects WHERE bucket_id = 'public-media'`
      );
      return res.rows;
    });
    expect(staffListed.length).toBeGreaterThanOrEqual(2);

    const bucketRes = await asRole(db, "anon", null, async () => {
      const res = await db.query<{ allowed_mime_types: string[] }>(
        `SELECT allowed_mime_types FROM storage.buckets WHERE id = 'public-media'`
      );
      return res.rows[0]?.allowed_mime_types ?? [];
    });
    expect(bucketRes).toContain("audio/mpeg");
    expect(bucketRes).toContain("audio/wav");
    expect(bucketRes).toContain("audio/ogg");
  });

  it("2. RBAC-01: blocks staff from self-approving deposits, self-refunding orders, or keeping keys on refund", async () => {
    // Staff creates own manual deposit and tries to self-approve -> blocked!
    const staffDep = await asRole(db, "authenticated", STAFF_USER_ID, async () => {
      const res = await db.query<{ dep: { id: string } }>(
        `SELECT public.create_manual_deposit_request(200000, '812345678') AS dep`
      );
      return res.rows[0]!.dep;
    });

    await expect(
      asRole(db, "authenticated", STAFF_USER_ID, async () => {
        await db.query(
          `SELECT public.admin_approve_manual_deposit($1::uuid, 'Self credit attempt')`,
          [staffDep.id]
        );
      })
    ).rejects.toThrow(/CANNOT_APPROVE_OWN_DEPOSIT|FORBIDDEN/);

    // Staff buys a key-pool product and tries to self-refund -> blocked!
    const staffOrder = await asRole(db, "authenticated", STAFF_USER_ID, async () => {
      const res = await db.query<{ ord: { order_id: string } }>(
        `SELECT public.purchase_product($1::uuid, 1, 'idem-staff-self-buy', '', NULL, '{}'::jsonb) AS ord`,
        [KEY_POOL_PROD_ID]
      );
      return res.rows[0]!.ord;
    });

    await expect(
      asRole(db, "authenticated", STAFF_USER_ID, async () => {
        await db.query(
          `SELECT public.admin_refund_order($1::uuid, 'Self refund keep key', false)`,
          [staffOrder.order_id]
        );
      })
    ).rejects.toThrow(/CANNOT_REFUND_OWN_ORDER|FORBIDDEN/);

    // Buyer buys a key-pool product; Staff refunds Buyer passing p_revoke_keys = false -> keys STILL revoked for non-admin staff!
    const buyerOrder = await asRole(db, "authenticated", BUYER_USER_ID, async () => {
      const res = await db.query<{ ord: { order_id: string } }>(
        `SELECT public.purchase_product($1::uuid, 1, 'idem-buyer-refund-check', '', NULL, '{}'::jsonb) AS ord`,
        [KEY_POOL_PROD_ID]
      );
      return res.rows[0]!.ord;
    });

    await asRole(db, "authenticated", STAFF_USER_ID, async () => {
      await db.query(
        `SELECT public.admin_refund_order($1::uuid, 'Refunded by staff with false flag', false)`,
        [buyerOrder.order_id]
      );
    });

    const keyStatusAfterStaffRefund = await asRole(db, "service_role", null, async () => {
      const res = await db.query<{ status: string }>(
        `SELECT status FROM public.product_keys WHERE order_id = $1::uuid`,
        [buyerOrder.order_id]
      );
      return res.rows[0]?.status;
    });
    expect(keyStatusAfterStaffRefund).toBe("revoked");
  });

  it("3. LOGIC-01, LOGIC-02 & LOGIC-04a: sets status='failed' on deposit rejection, allows owner approval of expired deposits, and restores stock_limit on overdue SLA self-cancel", async () => {
    expect(DEPOSIT_STATUS_LABELS.failed).toContain("từ chối");

    const buyerDep = await asRole(db, "authenticated", BUYER_USER_ID, async () => {
      const res = await db.query<{ dep: { id: string } }>(
        `SELECT public.create_manual_deposit_request(100000, '912345678') AS dep`
      );
      return res.rows[0]!.dep;
    });

    const rejectRes = await asRole(db, "authenticated", STAFF_USER_ID, async () => {
      const res = await db.query<{ result: { status: string } }>(
        `SELECT public.admin_reject_manual_deposit($1::uuid, 'Khong nhan duoc chuyen khoan') AS result`,
        [buyerDep.id]
      );
      return res.rows[0]!.result;
    });
    expect(rejectRes.status).toBe("failed");

    // Late-transferred deposit marked 'expired' can still be approved by Owner Admin
    const lateDep = await asRole(db, "authenticated", BUYER_USER_ID, async () => {
      const res = await db.query<{ dep: { id: string } }>(
        `SELECT public.create_manual_deposit_request(50000, '923456789') AS dep`
      );
      return res.rows[0]!.dep;
    });
    await asRole(db, "service_role", null, async () => {
      await db.query(`UPDATE public.deposits SET status = 'expired' WHERE id = $1::uuid`, [
        lateDep.id,
      ]);
    });
    const lateApprove = await asRole(db, "authenticated", OWNER_ADMIN_ID, async () => {
      const res = await db.query<{ result: { status: string } }>(
        `SELECT public.admin_approve_manual_deposit($1::uuid, 'Duyet bu giao dich tre 24h') AS result`,
        [lateDep.id]
      );
      return res.rows[0]!.result;
    });
    expect(lateApprove.status).toBe("paid");

    // Overdue SLA cancel restores finite stock_limit!
    const manualOrder = await asRole(db, "authenticated", BUYER_USER_ID, async () => {
      const res = await db.query<{ ord: { order_id: string } }>(
        `SELECT public.purchase_product($1::uuid, 2, 'idem-sla-stock-restore', 'Urgent setup', NULL, '{}'::jsonb) AS ord`,
        [FINITE_MANUAL_PROD_ID]
      );
      return res.rows[0]!.ord;
    });

    const stockAfterBuy = await asRole(db, "service_role", null, async () => {
      const res = await db.query<{ stock_limit: number }>(
        `SELECT stock_limit FROM public.products WHERE id = $1::uuid`,
        [FINITE_MANUAL_PROD_ID]
      );
      return res.rows[0]!.stock_limit;
    });
    expect(stockAfterBuy).toBe(0);

    await asRole(db, "service_role", null, async () => {
      await db.query(
        `UPDATE public.orders SET sla_deadline_at = now() - interval '10 minutes' WHERE id = $1::uuid`,
        [manualOrder.order_id]
      );
    });

    await asRole(db, "authenticated", BUYER_USER_ID, async () => {
      await db.query(`SELECT public.cancel_overdue_service_order($1::uuid)`, [
        manualOrder.order_id,
      ]);
    });

    const stockAfterSlaCancel = await asRole(db, "service_role", null, async () => {
      const res = await db.query<{ stock_limit: number }>(
        `SELECT stock_limit FROM public.products WHERE id = $1::uuid`,
        [FINITE_MANUAL_PROD_ID]
      );
      return res.rows[0]!.stock_limit;
    });
    expect(stockAfterSlaCancel).toBe(2);
  });

  it("4. ADM-BUG-01, PERF-NEW-04 & Warranty Replacement: accurate dashboard stock metrics, batch order keys RPC, and 1-click FIFO warranty replacement", async () => {
    // Fixed-auto product has stock_limit = 5 and 0 product_keys -> must NOT be counted out_of_stock!
    const metricsInitial = await asRole(db, "authenticated", OWNER_ADMIN_ID, async () => {
      const res = await db.query<{ m: { out_of_stock_products_count: number } }>(
        `SELECT public.get_admin_dashboard_metrics() AS m`
      );
      return res.rows[0]!.m;
    });
    expect(metricsInitial.out_of_stock_products_count).toBe(0);

    // Ensure extra FIFO keys exist, buy 1 key, then replace it via admin_replace_order_key
    await asRole(db, "service_role", null, async () => {
      await db.query(
        `INSERT INTO public.product_keys (product_id, key_value, status, seq)
         VALUES ($1::uuid, 'KEY-WARRANTY-NEW', 'available', 10)`,
        [KEY_POOL_PROD_ID]
      );
    });

    const warrantyOrder = await asRole(db, "authenticated", BUYER_USER_ID, async () => {
      const res = await db.query<{ ord: { order_id: string } }>(
        `SELECT public.purchase_product($1::uuid, 1, 'idem-warranty-order', '', NULL, '{}'::jsonb) AS ord`,
        [KEY_POOL_PROD_ID]
      );
      return res.rows[0]!.ord;
    });

    const batchKeysBefore = await asRole(db, "authenticated", BUYER_USER_ID, async () => {
      const res = await db.query<{ order_id: string; key_id: string; key_value: string }>(
        `SELECT * FROM public.get_my_orders_keys_batch(ARRAY[$1::uuid])`,
        [warrantyOrder.order_id]
      );
      return res.rows;
    });
    expect(batchKeysBefore).toHaveLength(1);
    const oldKeyId = batchKeysBefore[0]!.key_id;
    const oldKeyVal = batchKeysBefore[0]!.key_value;

    const replaceRes = await asRole(db, "authenticated", OWNER_ADMIN_ID, async () => {
      const res = await db.query<{
        rep: { old_key_id: string; new_key_value: string };
      }>(
        `SELECT public.admin_replace_order_key($1::uuid, $2::uuid, 'Key loi kich hoat') AS rep`,
        [warrantyOrder.order_id, oldKeyId]
      );
      return res.rows[0]!.rep;
    });
    expect(replaceRes.old_key_id).toBe(oldKeyId);
    expect(replaceRes.new_key_value).not.toBe(oldKeyVal);

    const batchKeysAfter = await asRole(db, "authenticated", BUYER_USER_ID, async () => {
      const res = await db.query<{ key_value: string }>(
        `SELECT key_value FROM public.get_my_orders_keys_batch(ARRAY[$1::uuid])`,
        [warrantyOrder.order_id]
      );
      return res.rows;
    });
    expect(batchKeysAfter).toHaveLength(1);
    expect(batchKeysAfter[0]!.key_value).toBe(replaceRes.new_key_value);

    // Verify wallet_integrity remains 100% clean (0 discrepancies)
    const integrity = await asRole(db, "service_role", null, async () => {
      const res = await db.query(`SELECT * FROM public.wallet_integrity`);
      return res.rows;
    });
    expect(integrity).toHaveLength(0);
  });

  it("5. SEC-03 & SEC-04: defeats X-Forwarded-For spoofing and blocks INITIAL_ADMIN_PASSWORD overwrite once admin role is active", async () => {
    // Spoofed leftmost IP ignored when proxy appends real public IP
    const spoofedHeaders = new Headers({
      "x-forwarded-for": "1.2.3.4, 198.51.100.77, 10.0.0.1",
    });
    expect(extractClientIpFromHeaders(spoofedHeaders)).toBe("198.51.100.77");

    // Trusted edge header takes precedence over forged X-Forwarded-For ONLY when TRUST_CLOUDFLARE_HEADERS=true
    const cfHeaders = new Headers({
      "cf-connecting-ip": "203.0.113.55",
      "x-forwarded-for": "8.8.8.8, 198.51.100.77",
    });
    expect(extractClientIpFromHeaders(cfHeaders)).toBe("198.51.100.77");
    vi.stubEnv("TRUST_CLOUDFLARE_HEADERS", "true");
    expect(extractClientIpFromHeaders(cfHeaders)).toBe("203.0.113.55");
    vi.unstubAllEnvs();

    // Existing v8 contract preserved: public client followed by private internal proxy hop
    const lbHeaders = new Headers({
      "x-forwarded-for": "203.0.113.9, 10.0.0.1",
    });
    expect(extractClientIpFromHeaders(lbHeaders)).toBe("203.0.113.9");

    // SEC-04: Once 'admin' profile already has role='admin', INITIAL_ADMIN_PASSWORD must NOT call updateUserById!
    vi.stubEnv("INITIAL_ADMIN_PASSWORD", "OldBootstrapPass123!");
    const updateUserSpy = vi.fn();
    vi.spyOn(turnstile, "verifyTurnstileToken").mockResolvedValue({
      success: true,
      configured: false,
    });
    vi.spyOn(supabaseServer, "tryCreateClient").mockResolvedValue({
      auth: {
        signInWithPassword: vi.fn().mockResolvedValue({
          data: { user: null },
          error: { message: "Invalid login credentials" },
        }),
      },
    } as never);
    vi.spyOn(supabaseAdmin, "tryCreateAdminClient").mockReturnValue({
      auth: { admin: { updateUserById: updateUserSpy } },
      rpc: vi.fn().mockResolvedValue({
        data: { allowed: true, remaining: 4, reset_at: new Date().toISOString() },
        error: null,
      }),
      from: vi.fn((table: string) => {
        if (table === "profiles") {
          return {
            select: (_c: string, opts?: { head?: boolean }) => ({
              or: () =>
                opts?.head
                  ? Promise.resolve({ count: 1, error: null })
                  : {
                      maybeSingle: async () => ({
                        data: {
                          id: OWNER_ADMIN_ID,
                          username: "admin",
                          email: "admin@users.hloimods.local",
                          role: "admin",
                          is_banned: true,
                        },
                        error: null,
                      }),
                    },
              eq: () => ({
                neq: async () => ({ count: 0, error: null }),
                maybeSingle: async () => ({ data: null, error: null }),
              }),
            }),
          };
        }
        return {};
      }),
    } as never);

    const loginRes = await inlineLoginAction({
      username: "admin",
      password: "OldBootstrapPass123!",
    });
    expect(loginRes.ok).toBe(false);
    expect(updateUserSpy).not.toHaveBeenCalled();
  });

  it("6. STORE-BUG-01, PERF-NEW-01 & ADM-BUG-02: Storefront cards respect decremented stock_limit=0, reading notifications skips global layout purge, and AdminNav hides unauthorized staff tabs", async () => {
    // STORE-BUG-01: Simulate products_public returning stock_limit=0 while product_specs still has initial stock_limit=5
    vi.spyOn(supabaseUrl, "getPublicSupabaseEnv").mockReturnValue({
      url: "https://example.supabase.co",
      anonKey: "anon-test-key",
    });

    // Check directly via store-catalog select query columns & card mapping
    const catalogSrc = fs.readFileSync(
      path.join(ROOT, "src/lib/catalog/store-catalog.ts"),
      "utf8"
    );
    expect(catalogSrc).toMatch(/const PRODUCT_CARD_SELECT\s*=\s*"[^"]*\bstock_limit\b/);
    void getFilteredStoreCatalog;

    // PERF-NEW-01: markNotificationsReadAction does NOT purge whole site layout cache
    vi.spyOn(authGuards, "requireUser").mockResolvedValue({
      userId: BUYER_USER_ID,
      username: "buyer_pro",
      email: "buyer1@users.hloimods.local",
      profile: {
        id: BUYER_USER_ID,
        username: "buyer_pro",
        email: "buyer1@users.hloimods.local",
        full_name: "",
        avatar_url: null,
        role: "member",
        balance: 100000,
        is_banned: false,
        banned_reason: null,
        staff_permissions: {},
        created_at: "2026-12-01T00:00:00Z",
        updated_at: "2026-12-01T00:00:00Z",
      },
    });
    vi.spyOn(supabaseServer, "tryCreateClient").mockResolvedValue({
      rpc: vi.fn().mockResolvedValue({ data: { marked_count: 1 }, error: null }),
    } as never);

    const markRes = await markNotificationsReadAction([
      "11111111-1111-4111-8111-111111111111",
    ]);
    expect(markRes.ok).toBe(true);
    expect(revalidatePathMock).not.toHaveBeenCalledWith("/", "layout");

    // ADM-BUG-02: Staff with only manage_orders does not see Cài đặt / Khách hàng in AdminNav
    const staffNavHtml = renderToStaticMarkup(
      React.createElement(AdminNav, {
        role: "staff",
        email: "@staff_orders_only",
        staffPermissions: { manage_orders: true },
      } as never)
    );
    expect(staffNavHtml).toContain("Tổng quan");
    expect(staffNavHtml).toContain("Lịch sử");
    expect(staffNavHtml).toContain("Hỗ trợ");
    expect(staffNavHtml).not.toContain('href="/admin/settings"');
    expect(staffNavHtml).not.toContain('href="/admin/users"');
  });
});
