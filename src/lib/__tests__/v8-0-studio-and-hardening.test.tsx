import fs from "node:fs";
import path from "node:path";
import { PGlite } from "@electric-sql/pglite";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

vi.mock("next/cache", () => ({
  cacheLife: vi.fn(),
  cacheTag: vi.fn(),
  updateTag: vi.fn(),
  revalidatePath: vi.fn(),
}));

import { GET as getHealthRoute } from "@/app/api/health/route";
import { GET as getLlmsFullRoute } from "@/app/llms-full.txt/route";
import { GET as getOgImageRoute } from "@/app/opengraph-image/route";
import { ConfettiBurst } from "@/components/motion/ConfettiBurst";
import {
  AnimatedMetricValue,
  AppMotionProvider,
  GlidingPillIndicator,
  TactileCopyIcon,
} from "@/components/motion/MotionPrimitives";
import { HeroWorkflowVideoPanel } from "@/components/store/HeroLivePreview";
import { HeroShowcase } from "@/components/store/HeroShowcase";
import { isBypassedProxyPath } from "@/lib/auth/routes";
import {
  extractClientIpFromHeaders,
  readBoundedJsonBody,
} from "@/lib/http/request-guard";
import * as adminAlerts from "@/lib/notifications/admin-alerts";
import { finalizeCheckoutSideEffects } from "@/lib/orders/post-checkout";
import * as adminSupabase from "@/lib/supabase/admin";
import {
  DEFAULT_SITE_SETTINGS,
  HeroSettingsSchema,
  SiteSettingsSchema,
} from "@/lib/validation/settings";

const ROOT = process.cwd();
const MIGRATION_FILES = [
  "supabase/migrations/202611280001_schema.sql",
  "supabase/migrations/202611280002_helpers_and_rpcs.sql",
  "supabase/migrations/202611280003_rls_and_storage.sql",
  "supabase/migrations/202611280004_stage5_stage6_rpcs.sql",
  "supabase/migrations/202611290005_v3_optimizations.sql",
  "supabase/migrations/202611290006_v4_manual_and_free_modes.sql",
  "supabase/migrations/202611290007_v4_1_security_and_admin_ux.sql",
  "supabase/migrations/202611290008_v4_2_username_auth_and_default_admin.sql",
  "supabase/migrations/202611300009_v5_2_auto_bank_webhook.sql",
  "supabase/migrations/202611300010_v6_0_coupons_tickets_variants_status.sql",
  "supabase/migrations/202611300011_v7_0_mini_store_commerce.sql",
  "supabase/migrations/202612010012_v7_3_audit_fixes.sql",
  "supabase/migrations/202612020013_v8_0_hardening.sql",
  "supabase/migrations/202612020014_v8_1_security_and_manual_hardening.sql",
  "supabase/migrations/202612020015_v10_0_product_specs_and_ux.sql",
  "supabase/migrations/202612030016_v11_0_user_ux_leaderboard_and_wallet.sql",
];

const MEMBER_ID = "aaaa8000-1111-4111-8111-111111118001";
const ADMIN_ID = "cccc8000-3333-4333-8333-333333338003";
const PREORDER_PROD_ID = "80000000-0000-4000-8000-000000000001";

async function setupV8PGlite(): Promise<PGlite> {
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

  for (const relPath of MIGRATION_FILES) {
    const sql = fs.readFileSync(path.join(ROOT, relPath), "utf8");
    await db.exec(sql);
  }

  await db.exec(`
    GRANT ALL ON ALL TABLES IN SCHEMA auth TO service_role;
    GRANT ALL ON ALL TABLES IN SCHEMA public TO service_role;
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
    const result = await fn();
    await db.exec("COMMIT");
    return result;
  } catch (err) {
    await db.exec("ROLLBACK");
    throw err;
  }
}

describe("v8.0 Hardening, HyperFrames Loops, Motion & GEO", () => {
  let db: PGlite;

  beforeAll(async () => {
    db = await setupV8PGlite();

    await asRole(db, "service_role", null, async () => {
      await db.query(
        `INSERT INTO auth.users (id, email, raw_user_meta_data) VALUES
          ($1::uuid, 'member80@users.hloimods.local', '{"full_name":"Member 80"}'::jsonb),
          ($2::uuid, 'admin80@users.hloimods.local', '{"full_name":"Admin 80"}'::jsonb)`,
        [MEMBER_ID, ADMIN_ID]
      );
      await db.query(
        `UPDATE public.profiles SET role = 'admin', username = 'admin80' WHERE id = $1::uuid`,
        [ADMIN_ID]
      );
      await db.query(
        `UPDATE public.profiles SET balance = 500000 WHERE id = $1::uuid`,
        [MEMBER_ID]
      );
      await db.query(
        `INSERT INTO public.products (
           id, name, slug, price, cost_price, product_mode, operational_status,
           allow_preorder, is_visible, is_on_sale
         ) VALUES (
           $1::uuid, 'VIP Preorder Key', 'vip-preorder-key', 50000, 15000, 'paid_auto', 'working',
           true, true, true
         )`,
        [PREORDER_PROD_ID]
      );
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  afterAll(async () => {
    await db.close();
  });

  it("1. Prevents silent partial stock delivery in admin_approve_manual_order (SQL 0013)", async () => {
    const order = await asRole(db, "authenticated", MEMBER_ID, async () => {
      const res = await db.query<{ row: { order_id: string } }>(
        `SELECT public.purchase_product($1::uuid, 2, 'v8-preorder-qty-2', 'Đặt trước 2 key', NULL, '{}'::jsonb) AS row`,
        [PREORDER_PROD_ID]
      );
      return res.rows[0]!.row;
    });

    await asRole(db, "service_role", null, async () => {
      await db.query(
        `INSERT INTO public.product_keys (product_id, key_value, status) VALUES ($1::uuid, 'ONLY-ONE-KEY', 'available')`,
        [PREORDER_PROD_ID]
      );
    });

    // Attempting auto-pull for quantity=2 when only 1 key is available must abort with INSUFFICIENT_STOCK
    await expect(
      asRole(db, "authenticated", ADMIN_ID, () =>
        db.query(
          `SELECT public.admin_approve_manual_order($1::uuid, NULL, '')`,
          [order.order_id]
        )
      )
    ).rejects.toThrow(/INSUFFICIENT_STOCK/);

    // Verify full rollback: order stays pending_approval and key remains available
    await asRole(db, "service_role", null, async () => {
      const ordRow = await db.query<{ status: string }>(
        `SELECT status FROM public.orders WHERE id = $1::uuid`,
        [order.order_id]
      );
      expect(ordRow.rows[0]?.status).toBe("pending_approval");

      const keyRow = await db.query<{ status: string }>(
        `SELECT status FROM public.product_keys WHERE key_value = 'ONLY-ONE-KEY'`
      );
      expect(keyRow.rows[0]?.status).toBe("available");

      await db.query(
        `INSERT INTO public.product_keys (product_id, key_value, status) VALUES ($1::uuid, 'SECOND-KEY-READY', 'available')`,
        [PREORDER_PROD_ID]
      );
    });

    const approved = await asRole(db, "authenticated", ADMIN_ID, async () => {
      const res = await db.query<{ row: { status: string; delivered_keys_count: number } }>(
        `SELECT public.admin_approve_manual_order($1::uuid, NULL, '') AS row`,
        [order.order_id]
      );
      return res.rows[0]!.row;
    });
    expect(approved.status).toBe("completed");
    expect(approved.delivered_keys_count).toBe(2);
  });

  it("2. Records admin_audit_logs and user_notifications once in credit_wallet_from_zalopay (SQL 0013)", async () => {
    await asRole(db, "service_role", null, async () => {
      await db.query(
        `INSERT INTO public.deposits (user_id, provider, amount, status, app_trans_id, expires_at)
         VALUES ($1::uuid, 'zalopay', 120000, 'pending', '261202_V8ZP01', now() + interval '15 minutes')`,
        [MEMBER_ID]
      );

      const first = await db.query<{ row: { already_paid: boolean; balance_after: number } }>(
        `SELECT public.credit_wallet_from_zalopay('261202_V8ZP01', 'zp_v8_01', 120000, '{}'::jsonb) AS row`
      );
      expect(first.rows[0]!.row.already_paid).toBe(false);

      const replay = await db.query<{ row: { already_paid: boolean } }>(
        `SELECT public.credit_wallet_from_zalopay('261202_V8ZP01', 'zp_v8_01', 120000, '{}'::jsonb) AS row`
      );
      expect(replay.rows[0]!.row.already_paid).toBe(true);

      const auditRows = await db.query<{ action: string }>(
        `SELECT action FROM public.admin_audit_logs WHERE action = 'system_auto_approve_zalopay_deposit'`
      );
      expect(auditRows.rows).toHaveLength(1);

      const notifRows = await db.query<{ kind: string; title: string }>(
        `SELECT kind, title FROM public.user_notifications WHERE user_id = $1::uuid AND kind = 'deposit'`,
        [MEMBER_ID]
      );
      expect(notifRows.rows).toHaveLength(1);
      expect(notifRows.rows[0]!.title).toContain("120000");
    });
  });

  it("3. Enforces byte limits in readBoundedJsonBody and extracts proxy client IPs", async () => {
    const oversizedHeaderReq = new Request("https://example.test/api/test", {
      method: "POST",
      headers: { "content-length": "999999", "x-forwarded-for": "203.0.113.9, 10.0.0.1" },
      body: JSON.stringify({ hello: "world" }),
    });
    expect(extractClientIpFromHeaders(oversizedHeaderReq.headers)).toBe("203.0.113.9");
    expect(await readBoundedJsonBody(oversizedHeaderReq, 1024)).toEqual({
      ok: false,
      status: 413,
      reason: "payload_too_large",
    });

    const stream = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(new TextEncoder().encode("{\"payload\":\""));
        controller.enqueue(new TextEncoder().encode("x".repeat(200)));
        controller.enqueue(new TextEncoder().encode("\"}"));
        controller.close();
      },
    });
    const chunkedReq = new Request("https://example.test/api/test", {
      method: "POST",
      body: stream,
      duplex: "half",
    } as RequestInit);
    expect(await readBoundedJsonBody(chunkedReq, 128)).toEqual({
      ok: false,
      status: 413,
      reason: "payload_too_large",
    });

    const malformedReq = new Request("https://example.test/api/test", {
      method: "POST",
      body: "{bad-json",
    });
    expect(await readBoundedJsonBody(malformedReq, 1024)).toEqual({
      ok: false,
      status: 400,
      reason: "invalid_json",
    });

    const validReq = new Request("https://example.test/api/test", {
      method: "POST",
      body: JSON.stringify({ amount: 50000 }),
    });
    const parsed = await readBoundedJsonBody<{ amount: number }>(validReq, 1024);
    expect(parsed.ok).toBe(true);
    if (parsed.ok) {
      expect(parsed.data.amount).toBe(50000);
    }
  });

  it("4. Dispatches low_stock alerts via finalizeCheckoutSideEffects for low paid_auto stock", async () => {
    const alertSpy = vi
      .spyOn(adminAlerts, "dispatchAdminAlert")
      .mockResolvedValue(undefined);
    vi.spyOn(adminSupabase, "tryCreateAdminClient").mockReturnValue({
      from: () => ({
        select: () => ({
          in: async () => ({
            data: [
              {
                id: "prod-1",
                name: "Gojo VIP 30D",
                product_mode: "paid_auto",
                available_keys: 2,
                low_stock_threshold: 5,
              },
            ],
          }),
        }),
      }),
    } as unknown as ReturnType<typeof adminSupabase.tryCreateAdminClient>);

    await finalizeCheckoutSideEffects({
      idempotent: false,
      orderAlert: {
        kind: "order",
        title: "Đơn mới HLOI-CART-1",
        lines: ["Tổng: 100.000 ₫"],
      },
      productIds: ["prod-1"],
      productSlugs: ["gojo-vip-30d"],
    });

    await new Promise((r) => setTimeout(r, 25));
    expect(alertSpy).toHaveBeenCalledTimes(2);
    expect(alertSpy.mock.calls[0]?.[0].kind).toBe("order");
    expect(alertSpy.mock.calls[1]?.[0].kind).toBe("low_stock");
  });

  it("5. Validates video_loop schema, proxy bypasses, HyperFrames SSR accessibility & Animate UI", () => {
    expect(isBypassedProxyPath("/videos/hero-workflow-loop.mp4")).toBe(true);
    expect(isBypassedProxyPath("/llms-full.txt")).toBe(true);
    expect(isBypassedProxyPath("/opengraph-image")).toBe(true);
    expect(isBypassedProxyPath("/account")).toBe(false);

    const parsedHero = HeroSettingsSchema.parse({
      ...DEFAULT_SITE_SETTINGS.hero,
      right_panel_mode: "video_loop",
    });
    expect(parsedHero.right_panel_mode).toBe("video_loop");
    expect(parsedHero.video_url).toBe("/videos/hero-workflow-loop.mp4");
    expect(
      SiteSettingsSchema.safeParse({
        ...DEFAULT_SITE_SETTINGS,
        hero: parsedHero,
      }).success
    ).toBe(true);

    const panelHtml = renderToStaticMarkup(
      React.createElement(HeroWorkflowVideoPanel, {
        videoUrl: "/videos/hero-workflow-loop.mp4",
        posterUrl: "/videos/hero-workflow-poster.png",
      })
    );
    expect(panelHtml).toContain("<video");
    expect(panelHtml).toContain('width="1280"');
    expect(panelHtml).toContain('height="800"');
    expect(panelHtml).toContain('poster="/videos/hero-workflow-poster.png"');
    expect(panelHtml).toContain("Tạm dừng video quy trình");
    expect(panelHtml).not.toContain("aria-pressed");

    const showcaseSsrHtml = renderToStaticMarkup(
      React.createElement(HeroShowcase, {
        slots: DEFAULT_SITE_SETTINGS.character_slots,
      })
    );
    expect(showcaseSsrHtml).toContain('data-testid="slot-fallback-gojo"');
    expect(showcaseSsrHtml).not.toContain("<video");

    const motionHtml = renderToStaticMarkup(
      React.createElement(
        AppMotionProvider,
        null,
        React.createElement(AnimatedMetricValue, { value: 125000, suffix: " ₫" }),
        React.createElement(GlidingPillIndicator, { layoutId: "test-pill" }),
        React.createElement(TactileCopyIcon, {
          copied: false,
          idleIcon: React.createElement("span", null, "idle"),
          copiedIcon: React.createElement("span", null, "done"),
        }),
        React.createElement(ConfettiBurst, { trigger: 0 })
      )
    );
    expect(motionHtml).toContain("125.000");
  });

  it("6. Serves v8.0 /api/health, /llms-full.txt, /opengraph-image and non-empty public/videos assets", async () => {
    const publicHealthRes = await getHealthRoute();
    expect(publicHealthRes.status).toBe(200);
    expect(await publicHealthRes.json()).toEqual({ status: "ok" });

    vi.stubEnv("CRON_SECRET", "v12-health-diag-secret");
    const healthRes = await getHealthRoute(
      new Request("http://localhost:3000/api/health", {
        headers: { authorization: "Bearer v12-health-diag-secret" },
      })
    );
    expect(healthRes.status).toBe(200);
    const healthJson = (await healthRes.json()) as {
      version: string;
      uptimeSeconds: number;
    };
    expect(healthJson.version).toBe("14.0.0");
    expect(typeof healthJson.uptimeSeconds).toBe("number");

    const llmsRes = await getLlmsFullRoute();
    expect(llmsRes.status).toBe(200);
    expect(llmsRes.headers.get("content-type")).toContain("text/plain");
    const llmsText = await llmsRes.text();
    expect(llmsText).toContain("Full AI Catalog");
    expect(llmsText).toContain("Frequently Asked Questions");

    const ogRes = await getOgImageRoute();
    expect(ogRes.status).toBe(200);
    expect(ogRes.headers.get("content-type")).toContain("image/png");
    const pngBytes = new Uint8Array(await ogRes.arrayBuffer());
    expect(pngBytes.byteLength).toBeGreaterThan(1000);

    const expectedVideos = [
      "public/videos/hero-workflow-loop.mp4",
      "public/videos/hero-workflow-loop.webm",
      "public/videos/hero-workflow-poster.png",
      "public/videos/slot-gojo-loop.mp4",
      "public/videos/slot-gojo-poster.png",
      "public/videos/slot-sukuna-loop.mp4",
      "public/videos/slot-sukuna-poster.png",
      "public/videos/slot-leon-loop.mp4",
      "public/videos/slot-leon-poster.png",
    ];
    for (const rel of expectedVideos) {
      const stat = fs.statSync(path.join(ROOT, rel));
      expect(stat.size, `${rel} should be non-empty`).toBeGreaterThan(1000);
    }
  });
});
