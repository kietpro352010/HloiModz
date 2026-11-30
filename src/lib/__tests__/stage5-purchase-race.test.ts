import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { PGlite } from "@electric-sql/pglite";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const revalidatePathMock = vi.fn();
vi.mock("next/cache", () => ({
  revalidatePath: (...args: unknown[]) => revalidatePathMock(...args),
}));

import { purchaseProductAction } from "@/app/(store)/store/[slug]/purchase-actions";
import * as authGuards from "@/lib/auth/guards";
import * as supabaseAdmin from "@/lib/supabase/admin";
import * as supabaseServer from "@/lib/supabase/server";
import type { Profile } from "@/lib/supabase/types";
import * as rateLimit from "@/lib/utils/rate-limit";
import {
  MAX_PURCHASE_QUANTITY,
  ORDER_STATUS_LABELS,
  ORDER_STATUS_VALUES,
  parseProductSnapshot,
  purchaseProductSchema,
} from "@/lib/validation/order";

const PRODUCT_ID = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1";
const ADMIN_ID = "00000000-0000-4000-8000-000000000001";
const USER_A_ID = "11111111-1111-4111-8111-111111111111";
const USER_B_ID = "22222222-2222-4222-8222-222222222222";
const USER_C_ID = "33333333-3333-4333-8333-333333333333";
const USER_D_ID = "44444444-4444-4444-8444-444444444444";
const USER_E_ID = "55555555-5555-4555-8555-555555555555";

interface PurchaseRpcJson {
  order_id: string;
  order_code: string;
  status: "completed" | "refunded";
  quantity: number;
  unit_price: number;
  total_amount: number;
  balance_after: number;
  idempotent: boolean;
}

function makeProfile(overrides: Partial<Profile> = {}): Profile {
  return {
    id: USER_A_ID,
    username: "buyer_test",
    email: "buyer@hloimods.test",
    full_name: "Buyer Test",
    avatar_url: null,
    role: "member",
    staff_permissions: {},
    balance: 500_000,
    is_banned: false,
    banned_reason: null,
    created_at: "2026-11-28T00:00:00.000Z",
    updated_at: "2026-11-28T00:00:00.000Z",
    ...overrides,
  };
}

async function setupPGliteSchema(): Promise<PGlite> {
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
  `);

  for (const relPath of [
    "supabase/migrations/202611280001_schema.sql",
    "supabase/migrations/202611280002_helpers_and_rpcs.sql",
    "supabase/migrations/202611280003_rls_and_storage.sql",
    "supabase/migrations/202611280004_stage5_stage6_rpcs.sql",
    "supabase/migrations/202611290005_v3_optimizations.sql",
    "supabase/migrations/202611290006_v4_manual_and_free_modes.sql",
    "supabase/migrations/202611290007_v4_1_security_and_admin_ux.sql",
    "supabase/migrations/202611290008_v4_2_username_auth_and_default_admin.sql",
  ]) {
    const sql = fs.readFileSync(path.join(process.cwd(), relPath), "utf8");
    await db.exec(sql);
  }

  await db.exec(`
    GRANT ALL ON ALL TABLES IN SCHEMA public TO service_role;
    GRANT ALL ON ALL SEQUENCES IN SCHEMA public TO service_role;
    GRANT ALL ON ALL FUNCTIONS IN SCHEMA public TO service_role;
  `);

  return db;
}

/**
 * Serialized promise mutex for single-connection PGlite WASM.
 * Mirrors PostgreSQL FOR UPDATE row serialization without colliding BEGIN statements on one socket.
 */
function createPGliteRunner(db: PGlite) {
  let queue: Promise<void> = Promise.resolve();

  function runExclusive<T>(fn: () => Promise<T>): Promise<T> {
    const task = queue.then(fn, fn);
    queue = task.then(
      () => undefined,
      () => undefined
    );
    return task;
  }

  async function asRole<T>(
    role: "anon" | "authenticated" | "service_role",
    userId: string | null,
    fn: () => Promise<T>
  ): Promise<T> {
    return runExclusive(async () => {
      await db.exec("BEGIN");
      try {
        if (userId) {
          await db.query(
            `SELECT set_config('request.jwt.claim.sub', $1, true), set_config('request.jwt.claims', $2, true)`,
            [userId, JSON.stringify({ sub: userId, role })]
          );
        } else {
          await db.query(
            `SELECT set_config('request.jwt.claim.sub', '', true), set_config('request.jwt.claims', '{}', true)`
          );
        }
        await db.exec(`SET LOCAL ROLE ${role}`);
        const result = await fn();
        await db.exec("COMMIT");
        return result;
      } catch (err) {
        await db.exec("ROLLBACK");
        throw err;
      }
    });
  }

  return { asRole };
}

async function seedUserWithBalance(
  db: PGlite,
  runner: ReturnType<typeof createPGliteRunner>,
  userId: string,
  email: string,
  balance: number,
  role: "member" | "admin" = "member"
): Promise<void> {
  await db.query(`INSERT INTO auth.users (id, email) VALUES ($1, $2)`, [
    userId,
    email,
  ]);
  if (role === "admin") {
    await db.query(`UPDATE public.profiles SET role = 'admin' WHERE id = $1`, [
      userId,
    ]);
  }
  if (balance > 0) {
    const depositId = crypto.randomUUID();
    const appTransId = `261129_${depositId.replace(/-/g, "").slice(0, 16)}`;
    await db.query(
      `INSERT INTO public.deposits (id, user_id, amount, status, app_trans_id, expires_at)
       VALUES ($1, $2, $3, 'pending', $4, now() + interval '15 minutes')`,
      [depositId, userId, balance, appTransId]
    );
    await runner.asRole("service_role", null, async () => {
      await db.query(
        `SELECT public.credit_wallet_from_zalopay($1, $2, $3, '{}'::jsonb)`,
        [appTransId, `zp_${depositId.slice(0, 10)}`, balance]
      );
    });
  }
}

async function seedProductWithKeys(
  db: PGlite,
  productId: string,
  price: number,
  keyCount: number
): Promise<void> {
  await db.query(
    `INSERT INTO public.products (id, name, slug, price, is_visible, is_on_sale)
     VALUES ($1, 'HLoi Pro Key', 'hloi-pro-key', $2, true, true)`,
    [productId, price]
  );

  for (let i = 1; i <= keyCount; i += 1) {
    await db.query(
      `INSERT INTO public.product_keys (product_id, key_value, status)
       VALUES ($1, $2, 'available')`,
      [productId, `HLOI-KEY-${String(i).padStart(4, "0")}-${crypto.randomUUID().slice(0, 6).toUpperCase()}`]
    );
  }
}

async function callPurchaseRpc(
  runner: ReturnType<typeof createPGliteRunner>,
  db: PGlite,
  userId: string,
  productId: string,
  quantity: number,
  idempotencyKey: string
): Promise<PurchaseRpcJson> {
  return runner.asRole("authenticated", userId, async () => {
    const res = await db.query<{ result: PurchaseRpcJson }>(
      `SELECT public.purchase_product($1, $2, $3) AS result`,
      [productId, quantity, idempotencyKey]
    );
    return res.rows[0]!.result;
  });
}

describe("Stage 5 — Atomic Purchase RPC, 20x Concurrency Race & Server Action", () => {
  afterEach(() => {
    vi.restoreAllMocks();
    revalidatePathMock.mockReset();
  });

  describe("Order Validation Schema & Snapshot Helper", () => {
    it("exports status labels, max quantity 10, and validates purchase input bounds", () => {
      expect(ORDER_STATUS_VALUES).toEqual([
        "pending_approval",
        "in_progress",
        "completed",
        "refunded",
      ]);
      expect(ORDER_STATUS_LABELS.pending_approval).toBeTruthy();
      expect(ORDER_STATUS_LABELS.in_progress).toBeTruthy();
      expect(ORDER_STATUS_LABELS.completed).toBeTruthy();
      expect(ORDER_STATUS_LABELS.refunded).toBeTruthy();
      expect(MAX_PURCHASE_QUANTITY).toBe(10);

      expect(
        purchaseProductSchema.safeParse({
          productId: PRODUCT_ID,
          quantity: 1,
          idempotencyKey: "12345678",
        }).success
      ).toBe(true);

      expect(
        purchaseProductSchema.safeParse({
          productId: PRODUCT_ID,
          quantity: 10,
          idempotencyKey: crypto.randomUUID(),
        }).success
      ).toBe(true);

      expect(
        purchaseProductSchema.safeParse({
          productId: PRODUCT_ID,
          quantity: 11,
          idempotencyKey: crypto.randomUUID(),
        }).success
      ).toBe(false);

      expect(
        purchaseProductSchema.safeParse({
          productId: PRODUCT_ID,
          quantity: 0,
          idempotencyKey: crypto.randomUUID(),
        }).success
      ).toBe(false);

      expect(
        purchaseProductSchema.safeParse({
          productId: "not-a-uuid",
          quantity: 1,
          idempotencyKey: crypto.randomUUID(),
        }).success
      ).toBe(false);

      expect(
        purchaseProductSchema.safeParse({
          productId: PRODUCT_ID,
          quantity: 1,
          idempotencyKey: "short",
        }).success
      ).toBe(false);

      expect(
        parseProductSnapshot({
          id: PRODUCT_ID,
          name: "HLoi Mod VIP",
          slug: "hloi-mod-vip",
          price: 150_000,
          thumbnail_url: null,
        })
      ).toEqual({
        id: PRODUCT_ID,
        name: "HLoi Mod VIP",
        slug: "hloi-mod-vip",
        price: 150_000,
        base_price: null,
        thumbnail_url: null,
        variant_label: null,
        warranty_label: null,
        version_label: null,
        download_url: null,
        sla_hours: null,
        sla_label: null,
        is_preorder: false,
        batch_code: null,
        service_inputs: {},
        subtotal_amount: null,
        discount_amount: null,
        coupon_code: null,
      });
    });
  });

  describe("PGlite 20-Request Concurrency Race & RPC Hardening", () => {
    it(
      "20-request balance race: 150,000 VND for 150,000 VND product -> exactly 1 order, 19 INSUFFICIENT_BALANCE, balance === 0, 0 duplicate keys, 0 wallet_integrity rows",
      async () => {
        const db = await setupPGliteSchema();
        const runner = createPGliteRunner(db);

        try {
          await seedUserWithBalance(
            db,
            runner,
            USER_A_ID,
            "race-balance@hloimods.test",
            150_000
          );
          await seedProductWithKeys(db, PRODUCT_ID, 150_000, 25);

          const results = await Promise.allSettled(
            Array.from({ length: 20 }, (_, i) =>
              callPurchaseRpc(
                runner,
                db,
                USER_A_ID,
                PRODUCT_ID,
                1,
                `race-bal-${String(i).padStart(2, "0")}-${crypto.randomUUID()}`
              )
            )
          );

          const fulfilled = results.filter(
            (r): r is PromiseFulfilledResult<PurchaseRpcJson> =>
              r.status === "fulfilled"
          );
          const rejected = results.filter(
            (r): r is PromiseRejectedResult => r.status === "rejected"
          );

          expect(fulfilled).toHaveLength(1);
          expect(rejected).toHaveLength(19);
          expect(fulfilled[0]?.value.status).toBe("completed");
          expect(fulfilled[0]?.value.balance_after).toBe(0);
          expect(fulfilled[0]?.value.idempotent).toBe(false);

          for (const fail of rejected) {
            expect(String(fail.reason)).toContain("INSUFFICIENT_BALANCE");
          }

          const profileRes = await db.query<{ balance: string }>(
            `SELECT balance::text FROM public.profiles WHERE id = $1`,
            [USER_A_ID]
          );
          expect(Number(profileRes.rows[0]?.balance)).toBe(0);

          const ordersRes = await db.query<{ count: string }>(
            `SELECT COUNT(*)::text AS count FROM public.orders WHERE user_id = $1`,
            [USER_A_ID]
          );
          expect(Number(ordersRes.rows[0]?.count)).toBe(1);

          const keysRes = await db.query<{
            sold_count: string;
            available_count: string;
            distinct_sold_orders: string;
          }>(
            `SELECT
               COUNT(*) FILTER (WHERE status = 'sold')::text AS sold_count,
               COUNT(*) FILTER (WHERE status = 'available')::text AS available_count,
               COUNT(DISTINCT order_id) FILTER (WHERE status = 'sold')::text AS distinct_sold_orders
             FROM public.product_keys
             WHERE product_id = $1`,
            [PRODUCT_ID]
          );
          expect(Number(keysRes.rows[0]?.sold_count)).toBe(1);
          expect(Number(keysRes.rows[0]?.available_count)).toBe(24);
          expect(Number(keysRes.rows[0]?.distinct_sold_orders)).toBe(1);

          const integrityRes = await db.query(
            `SELECT * FROM public.wallet_integrity`
          );
          expect(integrityRes.rows).toHaveLength(0);
        } finally {
          await db.close();
        }
      },
      15_000
    );

    it(
      "20-request stock race: 5 users × 4 requests for 1 available key -> exactly 1 order, 19 OUT_OF_STOCK, 0 available keys, 0 duplicate keys, 0 wallet_integrity rows",
      async () => {
        const db = await setupPGliteSchema();
        const runner = createPGliteRunner(db);
        const userIds = [
          USER_A_ID,
          USER_B_ID,
          USER_C_ID,
          USER_D_ID,
          USER_E_ID,
        ];

        try {
          for (let i = 0; i < userIds.length; i += 1) {
            await seedUserWithBalance(
              db,
              runner,
              userIds[i]!,
              `stock-user-${i + 1}@hloimods.test`,
              1_000_000
            );
          }
          await seedProductWithKeys(db, PRODUCT_ID, 150_000, 1);

          const requests = userIds.flatMap((uid, uIdx) =>
            Array.from({ length: 4 }, (_, rIdx) =>
              callPurchaseRpc(
                runner,
                db,
                uid,
                PRODUCT_ID,
                1,
                `race-stock-u${uIdx}-r${rIdx}-${crypto.randomUUID()}`
              )
            )
          );
          expect(requests).toHaveLength(20);

          const results = await Promise.allSettled(requests);
          const fulfilled = results.filter(
            (r): r is PromiseFulfilledResult<PurchaseRpcJson> =>
              r.status === "fulfilled"
          );
          const rejected = results.filter(
            (r): r is PromiseRejectedResult => r.status === "rejected"
          );

          expect(fulfilled).toHaveLength(1);
          expect(rejected).toHaveLength(19);
          for (const fail of rejected) {
            expect(String(fail.reason)).toContain("OUT_OF_STOCK");
          }

          const availRes = await db.query<{ avail: number }>(
            `SELECT public.count_available_keys($1) AS avail`,
            [PRODUCT_ID]
          );
          expect(availRes.rows[0]?.avail).toBe(0);

          const orderCountRes = await db.query<{
            order_count: string;
            sold_keys: string;
          }>(
            `SELECT
               (SELECT COUNT(*) FROM public.orders WHERE product_id = $1)::text AS order_count,
               (SELECT COUNT(*) FROM public.product_keys WHERE product_id = $1 AND status = 'sold')::text AS sold_keys`,
            [PRODUCT_ID]
          );
          expect(Number(orderCountRes.rows[0]?.order_count)).toBe(1);
          expect(Number(orderCountRes.rows[0]?.sold_keys)).toBe(1);

          const productRes = await db.query<{ sold_count: number }>(
            `SELECT sold_count FROM public.products WHERE id = $1`,
            [PRODUCT_ID]
          );
          expect(productRes.rows[0]?.sold_count).toBe(1);

          const integrityRes = await db.query(
            `SELECT * FROM public.wallet_integrity`
          );
          expect(integrityRes.rows).toHaveLength(0);
        } finally {
          await db.close();
        }
      },
      15_000
    );

    it("enforces idempotency replay (same user returns idempotent: true & single debit) and rejects cross-user key reuse", async () => {
      const db = await setupPGliteSchema();
      const runner = createPGliteRunner(db);

      try {
        await seedUserWithBalance(
          db,
          runner,
          USER_A_ID,
          "idem-a@hloimods.test",
          500_000
        );
        await seedUserWithBalance(
          db,
          runner,
          USER_B_ID,
          "idem-b@hloimods.test",
          500_000
        );
        await seedProductWithKeys(db, PRODUCT_ID, 100_000, 5);

        const sharedKey = "idem-replay-key-0001";

        const first = await callPurchaseRpc(
          runner,
          db,
          USER_A_ID,
          PRODUCT_ID,
          2,
          sharedKey
        );
        expect(first.idempotent).toBe(false);
        expect(first.quantity).toBe(2);
        expect(first.total_amount).toBe(200_000);
        expect(first.balance_after).toBe(300_000);

        const replay = await callPurchaseRpc(
          runner,
          db,
          USER_A_ID,
          PRODUCT_ID,
          2,
          sharedKey
        );
        expect(replay.idempotent).toBe(true);
        expect(replay.order_id).toBe(first.order_id);
        expect(replay.order_code).toBe(first.order_code);
        expect(replay.balance_after).toBe(300_000);

        // Single order & single purchase debit
        const counts = await db.query<{
          orders_cnt: string;
          purchase_tx_cnt: string;
          sold_keys_cnt: string;
        }>(
          `SELECT
             (SELECT COUNT(*) FROM public.orders WHERE user_id = $1)::text AS orders_cnt,
             (SELECT COUNT(*) FROM public.wallet_transactions WHERE user_id = $1 AND type = 'purchase')::text AS purchase_tx_cnt,
             (SELECT COUNT(*) FROM public.product_keys WHERE order_id = $2 AND status = 'sold')::text AS sold_keys_cnt`,
          [USER_A_ID, first.order_id]
        );
        expect(Number(counts.rows[0]?.orders_cnt)).toBe(1);
        expect(Number(counts.rows[0]?.purchase_tx_cnt)).toBe(1);
        expect(Number(counts.rows[0]?.sold_keys_cnt)).toBe(2);

        // Cross-user reuse of the same idempotencyKey fails with INVALID_IDEMPOTENCY_KEY
        await expect(
          callPurchaseRpc(runner, db, USER_B_ID, PRODUCT_ID, 1, sharedKey)
        ).rejects.toThrow("INVALID_IDEMPOTENCY_KEY");

        const integrityRes = await db.query(
          `SELECT * FROM public.wallet_integrity`
        );
        expect(integrityRes.rows).toHaveLength(0);
      } finally {
        await db.close();
      }
    });

    it("rejects quantity = 11 with INVALID_QUANTITY and hides keys from buyer after admin_refund_order", async () => {
      const db = await setupPGliteSchema();
      const runner = createPGliteRunner(db);

      try {
        await seedUserWithBalance(
          db,
          runner,
          ADMIN_ID,
          "admin@hloimods.test",
          0,
          "admin"
        );
        await seedUserWithBalance(
          db,
          runner,
          USER_A_ID,
          "buyer-bounds@hloimods.test",
          2_000_000
        );
        await seedProductWithKeys(db, PRODUCT_ID, 100_000, 15);

        await expect(
          callPurchaseRpc(
            runner,
            db,
            USER_A_ID,
            PRODUCT_ID,
            11,
            "bounds-qty-11-key-01"
          )
        ).rejects.toThrow("INVALID_QUANTITY");

        const order = await callPurchaseRpc(
          runner,
          db,
          USER_A_ID,
          PRODUCT_ID,
          2,
          "valid-order-refund-01"
        );

        const keysBeforeRefund = await runner.asRole(
          "authenticated",
          USER_A_ID,
          async () => {
            const res = await db.query<{ key_id: string; key_value: string }>(
              `SELECT key_id, key_value FROM public.get_my_order_keys($1)`,
              [order.order_id]
            );
            return res.rows;
          }
        );
        expect(keysBeforeRefund).toHaveLength(2);

        await runner.asRole("authenticated", ADMIN_ID, async () => {
          await db.query(
            `SELECT public.admin_refund_order($1, $2, true)`,
            [order.order_id, "Key lỗi kỹ thuật cần hoàn tiền đầy đủ"]
          );
        });

        await expect(
          runner.asRole("authenticated", USER_A_ID, async () => {
            await db.query(
              `SELECT * FROM public.get_my_order_keys($1)`,
              [order.order_id]
            );
          })
        ).rejects.toThrow("ALREADY_REFUNDED");

        const balanceAfterRefund = await db.query<{ balance: string }>(
          `SELECT balance::text FROM public.profiles WHERE id = $1`,
          [USER_A_ID]
        );
        expect(Number(balanceAfterRefund.rows[0]?.balance)).toBe(2_000_000);

        const integrityRes = await db.query(
          `SELECT * FROM public.wallet_integrity`
        );
        expect(integrityRes.rows).toHaveLength(0);
      } finally {
        await db.close();
      }
    });
  });

  describe("purchaseProductAction Server Action", () => {
    it("rejects quantity: 11, handles rate-limit denial, uses user session client (never admin), and maps INSUFFICIENT_BALANCE", async () => {
      const adminAlertsMod = await import("@/lib/notifications/admin-alerts");
      vi.spyOn(adminAlertsMod, "dispatchAdminAlert").mockResolvedValue(
        undefined
      );
      const adminSpy = vi.spyOn(supabaseAdmin, "tryCreateAdminClient");

      vi.spyOn(authGuards, "requireUser").mockResolvedValue({
        userId: USER_A_ID,
        username: "buyer_user",
        email: "buyer@hloimods.test",
        profile: makeProfile(),
      });
      const rateLimitSpy = vi
        .spyOn(rateLimit, "checkRateLimit")
        .mockResolvedValue({
          allowed: true,
          remaining: 9,
          resetAt: new Date(),
          source: "unconfigured",
        });

      const rpcMock = vi.fn();
      vi.spyOn(supabaseServer, "tryCreateClient").mockResolvedValue({
        rpc: rpcMock,
      } as never);

      // 1) Rejects quantity: 11 before touching RPC
      const invalidQtyRes = await purchaseProductAction({
        productId: PRODUCT_ID,
        productSlug: "hloi-pro-key",
        quantity: 11,
        idempotencyKey: "valid-idempotency-key-01",
      });
      expect(invalidQtyRes.ok).toBe(false);
      expect(rpcMock).not.toHaveBeenCalled();

      // 2) Enforces rate-limit denial
      rateLimitSpy.mockResolvedValueOnce({
        allowed: false,
        remaining: 0,
        resetAt: new Date(),
        source: "postgres",
      });
      const rateLimitedRes = await purchaseProductAction({
        productId: PRODUCT_ID,
        productSlug: "hloi-pro-key",
        quantity: 1,
        idempotencyKey: "valid-idempotency-key-02",
      });
      expect(rateLimitedRes.ok).toBe(false);
      if (!rateLimitedRes.ok) {
        expect(rateLimitedRes.error).toContain("quá nhanh");
      }
      expect(rpcMock).not.toHaveBeenCalled();

      // 3) Maps INSUFFICIENT_BALANCE to Vietnamese error
      rpcMock.mockResolvedValueOnce({
        data: null,
        error: { message: "INSUFFICIENT_BALANCE", code: "P0001" },
      });
      const insufficientRes = await purchaseProductAction({
        productId: PRODUCT_ID,
        productSlug: "hloi-pro-key",
        quantity: 1,
        idempotencyKey: "valid-idempotency-key-03",
      });
      expect(insufficientRes).toEqual({
        ok: false,
        error: "Số dư ví không đủ để thực hiện giao dịch này.",
      });
      expect(rpcMock).toHaveBeenCalledWith("purchase_product", {
        p_product_id: PRODUCT_ID,
        p_quantity: 1,
        p_idempotency_key: "valid-idempotency-key-03",
      });

      // 4) Success returns typed data and revalidates store + member paths
      const generatedOrderId = crypto.randomUUID();
      rpcMock.mockResolvedValueOnce({
        data: {
          order_id: generatedOrderId,
          order_code: "HLOI-20261129-ABC123",
          status: "completed",
          quantity: 2,
          unit_price: 150_000,
          total_amount: 300_000,
          balance_after: 200_000,
          idempotent: false,
        },
        error: null,
      });

      const okRes = await purchaseProductAction({
        productId: PRODUCT_ID,
        productSlug: "hloi-pro-key",
        quantity: 2,
        idempotencyKey: "valid-idempotency-key-04",
      });

      expect(okRes).toEqual({
        ok: true,
        data: {
          orderId: generatedOrderId,
          orderCode: "HLOI-20261129-ABC123",
          status: "completed",
          quantity: 2,
          unitPrice: 150_000,
          subtotalAmount: 300_000,
          discountAmount: 0,
          couponCode: null,
          totalAmount: 300_000,
          balanceAfter: 200_000,
          isPreorder: false,
          slaDeadlineAt: null,
          idempotent: false,
        },
      });
      expect(revalidatePathMock).toHaveBeenCalledWith("/orders");
      expect(revalidatePathMock).toHaveBeenCalledWith("/store");
      expect(revalidatePathMock).toHaveBeenCalledWith("/transactions");
      expect(revalidatePathMock).toHaveBeenCalledWith("/store/hloi-pro-key");
      expect(adminSpy).not.toHaveBeenCalled();
    });
  });
});
