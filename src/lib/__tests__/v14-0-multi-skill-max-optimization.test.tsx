import fs from "node:fs";
import path from "node:path";
import { PGlite } from "@electric-sql/pglite";
import { NextRequest } from "next/server";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({
    push: vi.fn(),
    replace: vi.fn(),
    refresh: vi.fn(),
    prefetch: vi.fn(),
  }),
  usePathname: () => "/admin/tickets",
  useSearchParams: () => new URLSearchParams(),
  forbidden: () => {
    throw new Error("NEXT_HTTP_ERROR_FALLBACK;403");
  },
  notFound: () => {
    throw new Error("NEXT_HTTP_ERROR_FALLBACK;404");
  },
  redirect: (url: string) => {
    throw new Error(`NEXT_REDIRECT;${url}`);
  },
}));

vi.mock("next/cache", () => ({
  revalidatePath: vi.fn(),
  revalidateTag: vi.fn(),
  updateTag: vi.fn(),
  cacheLife: vi.fn(),
  cacheTag: vi.fn(),
}));

vi.mock("@/lib/auth/guards", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/auth/guards")>();
  return {
    ...actual,
    requireUser: vi.fn(actual.requireUser),
  };
});

vi.mock("@/lib/supabase/admin", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/supabase/admin")>();
  return {
    ...actual,
    tryCreateAdminClient: vi.fn(actual.tryCreateAdminClient),
  };
});

import { deleteDraftTicketImageAction } from "@/app/(member)/tickets/upload-action";
import { deleteAdminDraftDeliveryAssetsAction } from "@/app/admin/upload-delivery-action";
import { GET as getHealthRoute } from "@/app/api/health/route";
import { POST as postBankWebhookRoute } from "@/app/api/payments/bank-webhook/route";
import { POST as postZaloPayCreateRoute } from "@/app/api/payments/zalopay/create/route";
import {
  TicketsAdminClient,
  type AdminTicketLinkedOrderSummary,
  type AdminTicketListItem,
} from "@/components/admin/TicketsAdminClient";
import { MemberTicketsClient } from "@/components/member/MemberTicketsClient";
import { OrderInvoiceClient } from "@/components/member/OrderInvoiceClient";
import {
  MarkdownContent,
  sanitizeMarkdownHref,
  sanitizeMarkdownImageSrc,
} from "@/components/shared/MarkdownContent";
import { TransferProgressStepper } from "@/components/shared/TransferProgressStepper";
import { CommercialFaqSection } from "@/components/store/CommercialFaqSection";
import { VolumeTierQuickSelect } from "@/components/store/PurchaseModal";
import * as authGuards from "@/lib/auth/guards";
import {
  isPrivateOrReservedIp,
  isSafeExternalUpstreamHost,
  peekL1AuthFailureShield,
  readBoundedResponseJson,
  recordL1AuthFailure,
  resetL1AuthFailureShield,
} from "@/lib/http/request-guard";
import { ZaloPayProvider } from "@/lib/payments/zalopay";
import { resolveRequestBaseUrl } from "@/lib/seo/site-url";
import * as adminSupabase from "@/lib/supabase/admin";
import {
  hardenSupabaseCookieOptions,
  MAX_SUPABASE_COOKIE_AGE_SECONDS,
} from "@/lib/supabase/cookie-options";
import type {
  Order,
  OrderKeyRow,
  Profile,
  SupportTicketMessage,
} from "@/lib/supabase/types";
import { hasSupabaseAuthCookie } from "@/lib/supabase/url";
import { resetRateLimitL1Cache } from "@/lib/utils/rate-limit";
import { buildSafeStoragePath } from "@/lib/validation/admin";
import { proxy } from "@/proxy";

const ROOT = process.cwd();

async function bootstrapPgliteRolesAndSchemas(db: PGlite): Promise<void> {
  await db.exec(`
    CREATE SCHEMA IF NOT EXISTS auth;
    CREATE SCHEMA IF NOT EXISTS extensions;
    CREATE SCHEMA IF NOT EXISTS storage;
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
    GRANT USAGE ON SCHEMA public, auth, extensions, storage TO anon, authenticated, service_role;

    CREATE TABLE IF NOT EXISTS auth.users (
      id uuid PRIMARY KEY,
      email text UNIQUE,
      raw_user_meta_data jsonb DEFAULT '{}'::jsonb,
      raw_app_meta_data jsonb DEFAULT '{}'::jsonb,
      created_at timestamptz DEFAULT now(),
      updated_at timestamptz DEFAULT now()
    );

    CREATE TABLE IF NOT EXISTS storage.buckets (
      id text PRIMARY KEY,
      name text NOT NULL,
      public boolean NOT NULL DEFAULT false,
      file_size_limit bigint,
      allowed_mime_types text[]
    );

    CREATE TABLE IF NOT EXISTS storage.objects (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      bucket_id text NOT NULL REFERENCES storage.buckets(id),
      name text NOT NULL,
      owner uuid,
      metadata jsonb DEFAULT '{}'::jsonb,
      created_at timestamptz DEFAULT now()
    );
    ALTER TABLE storage.objects ENABLE ROW LEVEL SECURITY;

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

    CREATE OR REPLACE FUNCTION auth.role()
    RETURNS text
    LANGUAGE sql
    STABLE
    AS $$
      SELECT COALESCE(
        NULLIF(current_setting('request.jwt.claim.role', true), ''),
        NULLIF((NULLIF(current_setting('request.jwt.claims', true), '')::jsonb ->> 'role'), ''),
        current_user
      );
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

    GRANT EXECUTE ON FUNCTION auth.uid(), auth.role(), auth.jwt() TO anon, authenticated, service_role;
  `);
}

describe("HLoi Mods v14.0 — Multi-Skill Max Optimization, RLS InitPlan, Bundle Surgery, CRO/Animate-UI & OWASP Hardening", () => {
  let db: PGlite;
  let migrationFiles: string[] = [];

  beforeAll(async () => {
    db = new PGlite();
    await bootstrapPgliteRolesAndSchemas(db);

    const migDir = path.join(ROOT, "supabase", "migrations");
    migrationFiles = fs
      .readdirSync(migDir)
      .filter((f) => f.endsWith(".sql"))
      .sort();

    for (const file of migrationFiles) {
      const sql = fs.readFileSync(path.join(migDir, file), "utf8");
      await db.exec(sql);
    }
  }, 60_000);

  beforeEach(() => {
    vi.unstubAllEnvs();
    resetL1AuthFailureShield();
    resetRateLimitL1Cache();
  });

  afterAll(async () => {
    if (db) {
      await db.close();
    }
  });

  it("1. [DB-01..07] Verifies 25/25 SQL migrations + 2x idempotent rerun, 37/37 FK leading B-Tree indexes, 57/57 RLS InitPlan policies, 68/68 SECURITY DEFINER search_path='', and HWID 7-day telemetry RPCs without leaking hwid_hash", async () => {
    expect(migrationFiles).toHaveLength(25);
    expect(migrationFiles.at(-1)).toBe(
      "202612080025_db_acl_lock_and_ledger_hardening.sql"
    );

    // Re-execute migrations 0024 + 0025 twice + full-setup.sql twice idempotently
    const mig0024Sql = fs.readFileSync(
      path.join(
        ROOT,
        "supabase/migrations/202612060024_v14_0_postgres_rls_initplan_fk_indexes_and_hwid_telemetry.sql"
      ),
      "utf8"
    );
    const mig0025Sql = fs.readFileSync(
      path.join(
        ROOT,
        "supabase/migrations/202612080025_db_acl_lock_and_ledger_hardening.sql"
      ),
      "utf8"
    );
    await db.exec(mig0024Sql);
    await db.exec(mig0025Sql);
    await db.exec(mig0025Sql);

    const fullSetupSql = fs.readFileSync(
      path.join(ROOT, "supabase/full-setup.sql"),
      "utf8"
    );
    const bundleDb = new PGlite();
    try {
      await bootstrapPgliteRolesAndSchemas(bundleDb);
      await bundleDb.exec(fullSetupSql);
      await bundleDb.exec(fullSetupSql);

      // 0-diff ACL parity between sequential 0001..0025 (`db`) and `supabase/full-setup.sql` (`bundleDb`)
      const aclSnapshotSql = `
        SELECT 'col:' || c.relname || '.' || a.attname AS obj,
               has_column_privilege('anon', c.oid, a.attnum, 'SELECT') AS anon_r,
               has_column_privilege('authenticated', c.oid, a.attnum, 'SELECT') AS auth_r,
               has_column_privilege('authenticated', c.oid, a.attnum, 'INSERT') AS auth_i,
               has_column_privilege('authenticated', c.oid, a.attnum, 'UPDATE') AS auth_u,
               has_column_privilege('service_role', c.oid, a.attnum, 'SELECT') AS svc_r
        FROM pg_class c
        JOIN pg_namespace n ON n.oid = c.relnamespace
        JOIN pg_attribute a ON a.attrelid = c.oid
        WHERE n.nspname = 'public'
          AND c.relkind IN ('r', 'v')
          AND a.attnum > 0
          AND NOT a.attisdropped
        UNION ALL
        SELECT 'fn:' || p.proname || '(' || pg_get_function_identity_arguments(p.oid) || ')' AS obj,
               has_function_privilege('anon', p.oid, 'EXECUTE') AS anon_r,
               has_function_privilege('authenticated', p.oid, 'EXECUTE') AS auth_r,
               false AS auth_i,
               false AS auth_u,
               has_function_privilege('service_role', p.oid, 'EXECUTE') AS svc_r
        FROM pg_proc p
        JOIN pg_namespace n ON n.oid = p.pronamespace
        WHERE n.nspname = 'public'
        ORDER BY obj ASC;
      `;
      const [seqAcl, bundleAcl] = await Promise.all([
        db.query<{
          obj: string;
          anon_r: boolean;
          auth_r: boolean;
          auth_i: boolean;
          auth_u: boolean;
          svc_r: boolean;
        }>(aclSnapshotSql),
        bundleDb.query<{
          obj: string;
          anon_r: boolean;
          auth_r: boolean;
          auth_i: boolean;
          auth_u: boolean;
          svc_r: boolean;
        }>(aclSnapshotSql),
      ]);
      expect(bundleAcl.rows).toEqual(seqAcl.rows);

      const depositCheckoutIntentAcl = seqAcl.rows.find(
        (r) => r.obj === "col:deposits.checkout_intent"
      );
      expect(depositCheckoutIntentAcl).toEqual({
        obj: "col:deposits.checkout_intent",
        anon_r: false,
        auth_r: false,
        auth_i: false,
        auth_u: false,
        svc_r: true,
      });
    } finally {
      await bundleDb.close();
    }

    // 1A. 37/37 Foreign Keys in schema `public` have a non-partial leading B-Tree index
    const fkRes = await db.query<{
      constraint_name: string;
      has_full_leading_index: boolean;
    }>(`
      WITH fk_list AS (
        SELECT
          c.conname AS constraint_name,
          c.conrelid,
          c.conkey
        FROM pg_constraint c
        JOIN pg_class cls ON cls.oid = c.conrelid
        JOIN pg_namespace n ON n.oid = cls.relnamespace
        WHERE c.contype = 'f'
          AND n.nspname = 'public'
      )
      SELECT
        f.constraint_name,
        EXISTS (
          SELECT 1
          FROM pg_index i
          WHERE i.indrelid = f.conrelid
            AND i.indisvalid
            AND i.indpred IS NULL
            AND (i.indkey::smallint[])[0:array_length(f.conkey, 1) - 1] = f.conkey
        ) AS has_full_leading_index
      FROM fk_list f;
    `);
    expect(fkRes.rows.length).toBeGreaterThanOrEqual(37);
    const missingFk = fkRes.rows.filter((r) => !r.has_full_leading_index);
    expect(missingFk).toEqual([]);

    // 1B. 57/57 RLS policies across `public` & `storage` wrap auth/role helpers inside `(SELECT ...)` InitPlans
    const policiesRes = await db.query<{
      schemaname: string;
      tablename: string;
      policyname: string;
      qual: string | null;
      with_check: string | null;
    }>(`
      SELECT schemaname, tablename, policyname, qual, with_check
      FROM pg_policies
      WHERE schemaname IN ('public', 'storage')
      ORDER BY schemaname, tablename, policyname;
    `);
    expect(policiesRes.rows.length).toBeGreaterThanOrEqual(57);

    const barePerRowCallRe =
      /(?<!SELECT\s+)(?:auth\.uid\s*\(|auth\.role\s*\(|(?:public\.)?(?:is_admin|is_staff_or_admin|is_owner_admin|has_permission|has_any_permission)\s*\()/i;

    for (const pol of policiesRes.rows) {
      for (const expr of [pol.qual, pol.with_check]) {
        if (!expr) continue;
        // Postgres decompiles `(SELECT fn())` as `( SELECT fn() AS ...)`
        const strippedInitPlans = expr.replace(
          /\(\s*SELECT\s+(?:auth\.uid|auth\.role|(?:public\.)?(?:is_admin|is_staff_or_admin|is_owner_admin|has_permission|has_any_permission))\b[\s\S]*?\)/gi,
          "INITPLAN_OK"
        );
        expect(
          barePerRowCallRe.test(strippedInitPlans),
          `Policy ${pol.schemaname}.${pol.tablename}.${pol.policyname} has unwrapped per-row call: ${expr}`
        ).toBe(false);
      }
    }

    // 1C. Every SECURITY DEFINER function in `public` locks `search_path = ''`, and internal helpers revoke PUBLIC/anon
    const secDefRes = await db.query<{
      fn_name: string;
      config: string[] | null;
      exec_public: boolean;
      exec_anon: boolean;
    }>(`
      SELECT
        p.proname AS fn_name,
        p.proconfig AS config,
        has_function_privilege('public', p.oid, 'EXECUTE') AS exec_public,
        has_function_privilege('anon', p.oid, 'EXECUTE') AS exec_anon
      FROM pg_proc p
      JOIN pg_namespace n ON n.oid = p.pronamespace
      WHERE n.nspname = 'public'
        AND p.prosecdef = true;
    `);
    expect(secDefRes.rows.length).toBeGreaterThanOrEqual(68);
    const badSearchPath = secDefRes.rows.filter(
      (r) =>
        !r.config ||
        !r.config.some((c) => c === 'search_path=""' || c === "search_path=")
    );
    expect(badSearchPath).toEqual([]);

    for (const restrictedName of [
      "is_owner_admin",
      "handle_new_user",
      "has_any_permission",
    ]) {
      const fnRow = secDefRes.rows.find((r) => r.fn_name === restrictedName);
      expect(fnRow, `Expected ${restrictedName} in pg_proc`).toBeDefined();
      expect(fnRow!.exec_public).toBe(false);
      expect(fnRow!.exec_anon).toBe(false);
    }

    // 1D. Live HWID 7-day telemetry on `get_my_order_keys` & `get_my_orders_keys_batch` + `has_any_permission` + `wallet_integrity = 0`
    const adminId = "14000000-0000-4000-8000-000000000099";
    const buyerId = "14000000-0000-4000-8000-000000000001";
    const staffId = "14000000-0000-4000-8000-000000000002";
    const prodId = "14000000-0000-4000-8000-000000000101";
    const keyId = "14000000-0000-4000-8000-000000000201";

    await db.exec(`
      INSERT INTO auth.users (id, email) VALUES
        ('${adminId}', 'admin_v14@users.hloimods.local'),
        ('${buyerId}', 'buyer_v14@users.hloimods.local'),
        ('${staffId}', 'staff_v14@users.hloimods.local');
      INSERT INTO public.profiles (id, username, email, full_name, role, staff_permissions, balance, bonus_balance)
      VALUES
        ('${adminId}', 'admin_v14', 'admin_v14@users.hloimods.local', 'Admin V14', 'admin', '{}'::jsonb, 0, 0),
        ('${buyerId}', 'buyer_v14', 'buyer_v14@users.hloimods.local', 'Buyer V14', 'member', '{}'::jsonb, 0, 0),
        ('${staffId}', 'staff_v14', 'staff_v14@users.hloimods.local', 'Staff V14', 'staff', '{"manage_orders": true}'::jsonb, 0, 0)
      ON CONFLICT (id) DO UPDATE
        SET role = EXCLUDED.role,
            staff_permissions = EXCLUDED.staff_permissions;

      INSERT INTO public.products (id, name, slug, short_description, description, price, product_mode, is_visible, is_on_sale, product_specs)
      VALUES ('${prodId}', 'HLoi V14 Pro Key', 'hloi-v14-pro-key', 'Short', 'Desc', 100000, 'paid_auto', true, true, '{"hwid_lock": true}'::jsonb);

      INSERT INTO public.product_keys (id, product_id, key_value, status)
      VALUES ('${keyId}', '${prodId}', 'HLOI-V14-KEY-0001', 'available');
    `);

    await db.query(`SELECT set_config('request.jwt.claim.sub', $1, false)`, [
      adminId,
    ]);
    await db.query(
      `SELECT set_config('request.jwt.claim.role', 'authenticated', false)`
    );
    await db.query(
      `SELECT public.admin_adjust_balance($1::uuid, 200000, 'Seed cash v14.0', false)`,
      [buyerId]
    );

    // Check `has_any_permission` for scoped staff vs member
    await db.query(`SELECT set_config('request.jwt.claim.sub', $1, false)`, [
      staffId,
    ]);
    await db.query(
      `SELECT set_config('request.jwt.claim.role', 'authenticated', false)`
    );
    const staffAnyPerm = await db.query<{ ok: boolean }>(
      `SELECT public.has_any_permission(ARRAY['manage_products', 'manage_orders']) AS ok`
    );
    const staffNoPerm = await db.query<{ ok: boolean }>(
      `SELECT public.has_any_permission(ARRAY['manage_settings']) AS ok`
    );
    expect(staffAnyPerm.rows[0]!.ok).toBe(true);
    expect(staffNoPerm.rows[0]!.ok).toBe(false);

    // Buyer purchases product -> binds HWID -> resets HWID -> inspects telemetry via both RPCs
    await db.query(`SELECT set_config('request.jwt.claim.sub', $1, false)`, [
      buyerId,
    ]);
    const purchaseRes = await db.query<{ result: { order_id: string } }>(
      `SELECT public.purchase_product($1::uuid, 1, 'idem-v14-001') AS result`,
      [prodId]
    );
    const orderId = purchaseRes.rows[0]!.result.order_id;

    // Bind HWID as service_role via verify_license_key (matching PostgREST service_role JWT claim)
    await db.exec(`SET ROLE service_role;`);
    await db.query(
      `SELECT set_config('request.jwt.claim.role', 'service_role', false)`
    );
    await db.query(
      `SELECT public.verify_license_key('HLOI-V14-KEY-0001', 'aabbccddeeff00112233445566778899aabbccddeeff00112233445566778899', 'hloi-v14-pro-key', NULL)`
    );
    await db.exec(`RESET ROLE;`);
    await db.query(
      `SELECT set_config('request.jwt.claim.role', 'authenticated', false)`
    );

    await db.query(`SELECT set_config('request.jwt.claim.sub', $1, false)`, [
      buyerId,
    ]);
    const boundRows = await db.query<Record<string, unknown>>(
      `SELECT * FROM public.get_my_order_keys($1::uuid)`,
      [orderId]
    );
    expect(boundRows.rows).toHaveLength(1);
    expect(boundRows.rows[0]!.hwid_bound).toBe(true);
    expect(boundRows.rows[0]!.hwid_reset_count).toBe(0);
    expect(boundRows.rows[0]!.hwid_next_reset_at).toBeNull();
    expect("hwid_hash" in boundRows.rows[0]!).toBe(false);

    // Reset HWID as buyer -> `hwid_bound` becomes false, `hwid_reset_count` = 1, `hwid_next_reset_at` > now()
    await db.query(
      `SELECT public.member_reset_order_key_hwid($1::uuid, $2::uuid)`,
      [orderId, keyId]
    );

    const batchRows = await db.query<Record<string, unknown>>(
      `SELECT * FROM public.get_my_orders_keys_batch(ARRAY[$1::uuid])`,
      [orderId]
    );
    expect(batchRows.rows).toHaveLength(1);
    expect(batchRows.rows[0]!.hwid_bound).toBe(false);
    expect(batchRows.rows[0]!.hwid_reset_count).toBe(1);
    expect(batchRows.rows[0]!.hwid_last_reset_at).toBeTruthy();
    expect(batchRows.rows[0]!.hwid_next_reset_at).toBeTruthy();
    expect("hwid_hash" in batchRows.rows[0]!).toBe(false);

    const driftRes = await db.query<{ cnt: number }>(
      `SELECT COUNT(*)::int AS cnt FROM public.wallet_integrity`
    );
    expect(driftRes.rows[0]!.cnt).toBe(0);
  });

  it("2. [PERF-01..06] Enforces bundle hygiene: zero runtime Zod settings import in HeroShowcase/DepositClient, zero static @supabase/supabase-js in 3 Admin clients, AppMotionProvider in root layout, and dynamic lazy modals", () => {
    for (const relPath of [
      "src/components/store/HeroShowcase.tsx",
      "src/components/member/DepositClient.tsx",
    ]) {
      const src = fs.readFileSync(path.join(ROOT, relPath), "utf8");
      const runtimeSettingsValidationImport =
        /import\s+(?!type\b)[^;]*from\s+["']@\/lib\/validation\/settings["']/;
      expect(
        runtimeSettingsValidationImport.test(src),
        `${relPath} must not pull runtime @/lib/validation/settings into client bundle`
      ).toBe(false);
      expect(src).toContain("@/lib/settings/defaults");
    }

    for (const relPath of [
      "src/components/admin/AppearanceAdminClient.tsx",
      "src/components/admin/ProductsAdminClient.tsx",
      "src/components/admin/SettingsAdminClient.tsx",
    ]) {
      const src = fs.readFileSync(path.join(ROOT, relPath), "utf8");
      expect(
        src,
        `${relPath} must not statically import @supabase/supabase-js`
      ).not.toContain("@supabase/supabase-js");
      expect(src).toContain("uploadFileViaSignedToken");
    }

    const rootLayoutSrc = fs.readFileSync(
      path.join(ROOT, "src/app/layout.tsx"),
      "utf8"
    );
    expect(rootLayoutSrc).toContain("@/components/motion/AppMotionProvider");
    expect(rootLayoutSrc).toContain("ToastProvider");

    for (const relPath of [
      "src/components/store/PurchaseModal.tsx",
      "src/components/shared/CommandPalette.tsx",
    ]) {
      const src = fs.readFileSync(path.join(ROOT, relPath), "utf8");
      expect(src).toContain("ssr: false");
    }
  });

  it("3. [CRO, Animate-UI & SEO] Verifies wholesale tier calculator, PDP trust strip & AggregateOffer, TransferProgressStepper + integer Quick-Copy, OrderInvoice 7-day HWID & warranty hub, 1-click FIFO warranty replacement, FAQPage JSON-LD, and demo exclusion", () => {
    // 3A. Wholesale Tier Calculator SSR markup
    const calcHtml = renderToStaticMarkup(
      <VolumeTierQuickSelect
        productId="prod-tier-v14"
        baseUnitPrice={150_000}
        isAvailable={true}
        maxPurchasableQty={10}
        volumeTiers={[
          { min_qty: 2, unit_price: 135_000 },
          { min_qty: 5, unit_price: 120_000 },
        ]}
      />
    );
    expect(calcHtml).toContain('data-testid="wholesale-tier-calculator"');
    expect(calcHtml).toContain("135.000");
    expect(calcHtml).toContain("120.000");

    // 3B. PDP CTA trust strip & AggregateOffer JSON-LD in store/[slug]/page.tsx
    const pdpSrc = fs.readFileSync(
      path.join(ROOT, "src/app/(store)/store/[slug]/page.tsx"),
      "utf8"
    );
    expect(pdpSrc).toContain('data-testid="pdp-cta-trust-strip"');
    expect(pdpSrc).toContain('"AggregateOffer"');

    // 3C. TransferProgressStepper & integer amount Quick-Copy in DepositClient + DirectQrCheckoutBox
    const stepperCheckoutHtml = renderToStaticMarkup(
      <TransferProgressStepper currentStep={2} mode="checkout" />
    );
    expect(stepperCheckoutHtml).toContain('aria-current="step"');
    expect(stepperCheckoutHtml).toContain("Tự mở khóa đơn");

    for (const relPath of [
      "src/components/member/DepositClient.tsx",
      "src/components/store/DirectQrCheckoutBox.tsx",
    ]) {
      const src = fs.readFileSync(path.join(ROOT, relPath), "utf8");
      expect(src).toContain("TransferProgressStepper");
      expect(src).toMatch(/String\((?:activeDeposit|deposit)\.amount\)/);
    }

    // 3D. OrderInvoiceClient 7-day HWID status + `order-warranty-action-hub`
    const nowMs = Date.parse("2026-12-06T12:00:00.000Z");
    const nextResetIso = "2026-12-13T12:00:00.000Z";
    const sampleOrder: Order = {
      id: "14000000-0000-4000-8000-000000000901",
      order_code: "HLOI-20261206-V14HUB",
      user_id: "14000000-0000-4000-8000-000000000001",
      product_id: "14000000-0000-4000-8000-000000000101",
      quantity: 1,
      unit_price: 150_000,
      subtotal_amount: 150_000,
      discount_amount: 0,
      total_amount: 150_000,
      coupon_id: null,
      coupon_code: null,
      batch_code: null,
      status: "completed",
      fulfillment_mode: "auto",
      idempotency_key: "idem-invoice-v14",
      product_snapshot: {
        name: "HLoi Aimbot Pro 30D",
        slug: "hloi-aimbot-pro-30d",
      },
      customer_note: "",
      service_inputs: {},
      admin_delivery_note: null,
      approved_at: "2026-12-06T11:00:00.000Z",
      approved_by: null,
      sla_deadline_at: null,
      started_at: null,
      started_by: null,
      is_preorder: false,
      refunded_at: null,
      refunded_by: null,
      refund_reason: null,
      created_at: "2026-12-06T11:00:00.000Z",
      updated_at: "2026-12-06T11:00:00.000Z",
    };
    const sampleKeys: OrderKeyRow[] = [
      {
        key_id: "14000000-0000-4000-8000-000000000201",
        key_value: "HLOI-V14-KEY-0001",
        status: "sold",
        sold_at: "2026-12-06T11:00:00.000Z",
        revoked_at: null,
        hwid_bound: true,
        hwid_reset_count: 1,
        hwid_last_reset_at: "2026-12-06T12:00:00.000Z",
        hwid_next_reset_at: nextResetIso,
      },
    ];
    const invoiceHtml = renderToStaticMarkup(
      <OrderInvoiceClient
        order={sampleOrder}
        buyerEmail="buyer_v14@users.hloimods.local"
        keys={sampleKeys}
        keysError={null}
        productSlug="hloi-aimbot-pro-30d"
        hwidLockEnabled={true}
        serverNowMs={nowMs}
      />
    );
    expect(invoiceHtml).toContain('data-testid="order-warranty-action-hub"');
    expect(invoiceHtml).toContain("intent=warranty");
    expect(invoiceHtml).toContain("intent=report_issue");

    // 3E. MemberTicketsClient maps both `warranty` and `report_issue` to `warranty` category + symptom chips
    for (const intentVal of ["warranty", "report_issue"]) {
      const ticketsHtml = renderToStaticMarkup(
        <MemberTicketsClient
          tickets={[]}
          orders={[
            {
              id: sampleOrder.id,
              order_code: sampleOrder.order_code,
              productName: "HLoi Aimbot Pro 30D",
              total_amount: 150_000,
              status: "completed",
              created_at: sampleOrder.created_at,
            },
          ]}
          initialOrderId={sampleOrder.id}
          initialOrderCode={sampleOrder.order_code}
          initialIntent={intentVal}
          initialKeyId={sampleKeys[0]!.key_id}
          initialKeyIndex="1"
        />
      );
      expect(ticketsHtml).toContain(
        `Bảo hành Key #1 — Đơn ${sampleOrder.order_code}`
      );
      expect(ticketsHtml).toContain("Key báo không hợp lệ");
    }

    // 3F. TicketsAdminClient highlights `Key #1` (`data-reported-key="true"`) & renders 1-click FIFO warranty button
    const selectedTicket: AdminTicketListItem = {
      id: "14000000-0000-4000-8000-000000000701",
      ticket_code: "TCK-20261206-V14W01",
      user_id: sampleOrder.user_id,
      order_id: sampleOrder.id,
      category: "warranty",
      subject: `Bảo hành Key #1 — Đơn ${sampleOrder.order_code}`,
      status: "open",
      priority: "high",
      last_message_at: "2026-12-06T12:05:00.000Z",
      resolved_at: null,
      resolved_by: null,
      created_at: "2026-12-06T12:05:00.000Z",
      updated_at: "2026-12-06T12:05:00.000Z",
      memberLabel: "@buyer_v14",
      orderCode: sampleOrder.order_code,
    };
    const linkedOrder: AdminTicketLinkedOrderSummary = {
      id: sampleOrder.id,
      order_code: sampleOrder.order_code,
      productName: "HLoi Aimbot Pro 30D",
      quantity: 1,
      total_amount: 150_000,
      status: "completed",
      canReplaceFifoKey: true,
      deliveredKeys: sampleKeys,
    };
    const ticketMessages: SupportTicketMessage[] = [
      {
        id: "14000000-0000-4000-8000-000000000801",
        ticket_id: selectedTicket.id,
        sender_id: sampleOrder.user_id,
        sender_role: "member",
        body: "Key #1 báo không hợp lệ, nhờ shop đổi bảo hành giúp mình!",
        attachment_url: null,
        created_at: "2026-12-06T12:05:00.000Z",
      },
    ];
    const adminTicketsHtml = renderToStaticMarkup(
      <TicketsAdminClient
        tickets={[selectedTicket]}
        selectedTicket={selectedTicket}
        linkedOrder={linkedOrder}
        messages={ticketMessages}
        statusFilter="all"
        searchQuery=""
      />
    );
    expect(adminTicketsHtml).toContain('data-reported-key="true"');
    expect(adminTicketsHtml).toContain(
      "Đổi Key mới (FIFO) &amp; Điền tin nhắn báo khách"
    );

    // 3G. `/support` FAQPage JSON-LD & `excludeDemoWhenCommercialExists` across sitemap + llms*.txt
    const faqHtml = renderToStaticMarkup(
      <CommercialFaqSection
        items={[
          {
            question: "Bao lâu nhận được License Key?",
            answer: "Tự động tức thì dưới 1 giây 24/7.",
          },
        ]}
        hideSupportCenterLink={true}
      />
    );
    expect(faqHtml).toContain('"@type":"FAQPage"');

    for (const relPath of [
      "src/app/sitemap.ts",
      "src/app/llms.txt/route.ts",
      "src/app/llms-full.txt/route.ts",
    ]) {
      const src = fs.readFileSync(path.join(ROOT, relPath), "utf8");
      expect(src, `${relPath} must filter demo items when live catalog exists`).toContain(
        "excludeDemoWhenCommercialExists"
      );
    }
  });

  it("4. [SEC-01..09] Enforces 32KB upstream stream cap, redirect='error' + private-IP SSRF block, L1 zero-DB webhook flood shield, global sign-out on PIN/admin password reset, banned cookie purge, no-store headers, and <=30d cookie maxAge", async () => {
    // 4A. SSRF private IP & upstream host guards + 32KB stream cap
    expect(isPrivateOrReservedIp("127.0.0.1")).toBe(true);
    expect(isPrivateOrReservedIp("169.254.169.254")).toBe(true);
    expect(isPrivateOrReservedIp("10.24.0.8")).toBe(true);
    expect(isPrivateOrReservedIp("::1")).toBe(true);
    expect(isPrivateOrReservedIp("8.8.8.8")).toBe(false);

    expect(isSafeExternalUpstreamHost("sb-openapi.zalopay.vn")).toBe(true);
    expect(isSafeExternalUpstreamHost("169.254.169.254")).toBe(false);
    expect(isSafeExternalUpstreamHost("localhost")).toBe(false);
    expect(isSafeExternalUpstreamHost("metadata.internal")).toBe(false);

    const okUpstream = await readBoundedResponseJson<{ return_code: number }>(
      new Response(JSON.stringify({ return_code: 1 }), { status: 200 }),
      32_768
    );
    expect(okUpstream.ok).toBe(true);

    const oversizedUpstream = await readBoundedResponseJson(
      new Response("A".repeat(40_000), { status: 200 }),
      32_768
    );
    expect(oversizedUpstream).toEqual({
      ok: false,
      status: 413,
      reason: "payload_too_large",
    });

    for (const relPath of [
      "src/lib/notifications/admin-alerts.ts",
      "src/lib/payments/zalopay.ts",
      "src/lib/auth/turnstile.ts",
    ]) {
      const src = fs.readFileSync(path.join(ROOT, relPath), "utf8");
      expect(src, `${relPath} must enforce redirect: "error"`).toContain(
        'redirect: "error"'
      );
    }

    // 4B. L1 Auth Failure Shield + Webhook 401 -> 429 flood protection + /api/health v14.0.0 no-store
    const nowMs = 1_765_050_000_000;
    for (let i = 1; i <= 12; i += 1) {
      recordL1AuthFailure("test-scope", "203.0.113.77", 12, 60_000, nowMs);
    }
    expect(
      peekL1AuthFailureShield("test-scope", "203.0.113.77", 12, 60_000, nowMs)
        .allowed
    ).toBe(false);
    resetL1AuthFailureShield();

    vi.stubEnv("CRON_SECRET", "v14-cron-secret-check");
    vi.stubEnv("SEPAY_WEBHOOK_SECRET", "v14-sepay-secret-check");
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "");
    vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "");

    const healthRes = await getHealthRoute(
      new Request("https://hloimodz.onrender.com/api/health", {
        headers: { authorization: "Bearer v14-cron-secret-check" },
      })
    );
    expect(healthRes.status).toBe(200);
    expect(healthRes.headers.get("Cache-Control")).toBe(
      "private, no-store, max-age=0"
    );
    const healthJson = (await healthRes.json()) as { version?: string };
    expect(healthJson.version).toBe("14.0.0");

    let firstBadWebhook = 0;
    let thirteenthBadWebhook = 0;
    for (let attempt = 1; attempt <= 13; attempt += 1) {
      const whRes = await postBankWebhookRoute(
        new NextRequest("https://hloimodz.onrender.com/api/payments/bank-webhook", {
          method: "POST",
          headers: {
            "x-forwarded-for": "198.51.100.140",
            authorization: "Apikey forged-secret",
            "content-type": "application/json",
          },
          body: "{}",
        })
      );
      if (attempt === 1) firstBadWebhook = whRes.status;
      if (attempt === 13) thirteenthBadWebhook = whRes.status;
    }
    expect(firstBadWebhook).toBe(401);
    expect(thirteenthBadWebhook).toBe(429);

    // 4C. Global signOut on PIN recovery & Admin password reset
    for (const relPath of [
      "src/app/(auth)/actions.ts",
      "src/app/admin/users/actions.ts",
    ]) {
      const src = fs.readFileSync(path.join(ROOT, relPath), "utf8");
      expect(src, `${relPath} must revoke sessions globally`).toContain(
        '"global"'
      );
    }

    // 4D. Cookie maxAge <= 30d, banned cookie purge, sensitive no-store vs public cacheable, and Markdown sanitization
    const clampedCookie = hardenSupabaseCookieOptions(
      { maxAge: 400 * 86_400 },
      true
    );
    expect(clampedCookie.maxAge).toBe(MAX_SUPABASE_COOKIE_AGE_SECONDS);
    expect(clampedCookie.httpOnly).toBe(true);
    expect(clampedCookie.secure).toBe(true);
    expect(hardenSupabaseCookieOptions({ maxAge: 0 }, false).maxAge).toBe(0);

    const publicStoreRes = await proxy(
      new NextRequest("http://localhost:3000/store")
    );
    expect(publicStoreRes.headers.get("Cache-Control")).toBeNull();

    const protectedOrderRes = await proxy(
      new NextRequest("http://localhost:3000/orders/HLOI-20261206-TEST")
    );
    expect(protectedOrderRes.status).toBe(307);
    expect(protectedOrderRes.headers.get("Cache-Control")).toBe(
      "private, no-store, max-age=0, must-revalidate"
    );
    expect(protectedOrderRes.headers.get("X-Robots-Tag")).toBe(
      "noindex, nofollow"
    );

    const bannedLoginRes = await proxy(
      new NextRequest("http://localhost:3000/login?error=account_banned", {
        headers: {
          cookie: "sb-local-auth-token=revoked_banned_jwt",
        },
      })
    );
    expect(bannedLoginRes.headers.get("Cache-Control")).toBe(
      "private, no-store, max-age=0, must-revalidate"
    );
    const bannedSetCookie = bannedLoginRes.headers.get("set-cookie") ?? "";
    expect(bannedSetCookie).toContain("sb-local-auth-token=");
    expect(bannedSetCookie).toContain("Max-Age=0");
    expect(bannedSetCookie).toContain("Expires=Thu, 01 Jan 1970 00:00:00 GMT");
    expect(
      hasSupabaseAuthCookie([{ name: "sb-local-auth-token", value: "" }])
    ).toBe(false);
    expect(
      hasSupabaseAuthCookie([{ name: "sb-local-auth-token", value: "jwt" }])
    ).toBe(true);

    expect(sanitizeMarkdownHref("https://user:secret@evil.example")).toBeNull();
    expect(sanitizeMarkdownImageSrc("http://evil.example/track.png")).toBeNull();
    const mdHtml = renderToStaticMarkup(
      <MarkdownContent content="![Ok](https://cdn.example.com/ok.png)" />
    );
    expect(mdHtml.toLowerCase()).toContain('referrerpolicy="no-referrer"');
  });

  it("5. [Wave 2 Audit Remediation] Locks 0-diff DB ACL parity, fail-closed draft deletion, forced storage extensions, ZaloPay CSRF & <=8KB checkoutIntent, loopback port resolution, masked service_inputs, Vietnamese IME, 320px stepper, scoped <th>, and 9 admin titles", async () => {
    // 5A. Zero-diff ACL parity between sequential 0001..0024 (`db`) and `supabase/full-setup.sql` + `types.ts` RPC declaration
    const aclQuery = `
      SELECT 'table' AS kind, table_name || ':' || grantee || ':' || privilege_type AS sig
      FROM information_schema.role_table_grants
      WHERE table_schema = 'public' AND grantee IN ('PUBLIC', 'anon', 'authenticated', 'service_role')
      UNION ALL
      SELECT 'column' AS kind, table_name || '.' || column_name || ':' || grantee || ':' || privilege_type AS sig
      FROM information_schema.column_privileges
      WHERE table_schema = 'public' AND grantee IN ('PUBLIC', 'anon', 'authenticated', 'service_role')
      UNION ALL
      SELECT 'func' AS kind,
        p.proname || '(' || pg_get_function_identity_arguments(p.oid) || '):' ||
        has_function_privilege('public', p.oid, 'EXECUTE')::text || ':' ||
        has_function_privilege('anon', p.oid, 'EXECUTE')::text || ':' ||
        has_function_privilege('authenticated', p.oid, 'EXECUTE')::text || ':' ||
        has_function_privilege('service_role', p.oid, 'EXECUTE')::text AS sig
      FROM pg_proc p
      JOIN pg_namespace n ON n.oid = p.pronamespace
      WHERE n.nspname = 'public'
      ORDER BY kind, sig;
    `;
    const seqAclRes = await db.query<{ kind: string; sig: string }>(aclQuery);

    const fullSetupSql = fs.readFileSync(
      path.join(ROOT, "supabase/full-setup.sql"),
      "utf8"
    );
    const parityDb = new PGlite();
    try {
      await bootstrapPgliteRolesAndSchemas(parityDb);
      await parityDb.exec(fullSetupSql);
      const bundleAclRes = await parityDb.query<{ kind: string; sig: string }>(
        aclQuery
      );
      expect(seqAclRes.rows).toEqual(bundleAclRes.rows);
    } finally {
      await parityDb.close();
    }

    const dbTypesSrc = fs.readFileSync(
      path.join(ROOT, "src/lib/supabase/types.ts"),
      "utf8"
    );
    expect(dbTypesSrc).toContain("get_all_available_key_counts");

    // 5B. Fail-closed `deleteAdminDraftDeliveryAssetsAction` & `deleteDraftTicketImageAction` + forced storage extension
    const mockAdminProfile: Profile = {
      id: "14000000-0000-4000-8000-000000000099",
      username: "admin_w2",
      email: "admin_w2@users.hloimods.local",
      full_name: "Admin W2",
      avatar_url: null,
      role: "admin",
      staff_permissions: {},
      balance: 0,
      bonus_balance: 0,
      is_banned: false,
      banned_reason: null,
      created_at: "2026-12-07T00:00:00.000Z",
      updated_at: "2026-12-07T00:00:00.000Z",
    };

    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://proj.supabase.co");
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY", "anon-key-w2");

    const removeVaultSpy = vi.fn(async () => ({ data: [], error: null }));
    const queriedColumns: string[] = [];
    const allowRateLimitRpc = async () => ({
      data: {
        allowed: true,
        remaining: 50,
        reset_at: new Date(Date.now() + 60_000).toISOString(),
      },
      error: null,
    });

    vi.mocked(authGuards.requireUser).mockResolvedValueOnce({
      userId: mockAdminProfile.id,
      username: "admin_w2",
      email: mockAdminProfile.email,
      profile: mockAdminProfile,
    });
    vi.mocked(adminSupabase.tryCreateAdminClient).mockImplementation(
      () =>
        ({
          rpc: allowRateLimitRpc,
          from: (table: string) => ({
            select: () => ({
              ilike: (col: string) => {
                queriedColumns.push(`${table}.${col}`);
                return {
                  limit: async () =>
                    table === "products" && col === "download_url"
                      ? { data: null, error: { message: "simulated_db_failure" } }
                      : { data: [], error: null },
                };
              },
            }),
          }),
          storage: {
            from: () => ({ remove: removeVaultSpy }),
          },
        }) as unknown as ReturnType<typeof adminSupabase.tryCreateAdminClient>
    );

    await deleteAdminDraftDeliveryAssetsAction([
      "https://proj.supabase.co/storage/v1/object/authenticated/private-vault/deliveries/2026/test.zip",
    ]);
    expect(queriedColumns).toContain("products.download_url");
    expect(removeVaultSpy).not.toHaveBeenCalled();

    vi.mocked(authGuards.requireUser).mockResolvedValueOnce({
      userId: mockAdminProfile.id,
      username: "admin_w2",
      email: mockAdminProfile.email,
      profile: mockAdminProfile,
    });
    vi.mocked(adminSupabase.tryCreateAdminClient).mockImplementation(
      () =>
        ({
          rpc: allowRateLimitRpc,
          from: () => ({
            select: () => ({
              eq: () => ({
                limit: async () => ({
                  data: null,
                  error: { message: "ticket_db_error" },
                }),
              }),
            }),
          }),
          storage: {
            from: () => ({ remove: removeVaultSpy }),
          },
        }) as unknown as ReturnType<typeof adminSupabase.tryCreateAdminClient>
    );

    const draftDelRes = await deleteDraftTicketImageAction(
      `https://proj.supabase.co/storage/v1/object/authenticated/private-vault/tickets/${mockAdminProfile.id}/shot.png`
    );
    expect(draftDelRes.ok).toBe(false);
    expect(removeVaultSpy).not.toHaveBeenCalled();

    expect(buildSafeStoragePath("products", "xss-payload.svg")).toMatch(
      /\.bin$/
    );
    expect(buildSafeStoragePath("products", "spoof.html", "png")).toMatch(
      /\.png$/
    );
    expect(buildSafeStoragePath("products", "loader.js")).toMatch(/\.bin$/);

    // 5C. CSRF + `checkoutIntent <= 8KB` on `/api/payments/zalopay/create`, `KV_REST_API_TOKEN`, `CATALOG_SITEMAP_TAG`, and loopback port resolution
    const crossSiteZpRes = await postZaloPayCreateRoute(
      new NextRequest("http://127.0.0.1:3140/api/payments/zalopay/create", {
        method: "POST",
        headers: {
          host: "127.0.0.1:3140",
          origin: "https://evil.example",
          "sec-fetch-site": "cross-site",
          "content-type": "application/json",
        },
        body: JSON.stringify({ amount: 50_000 }),
      })
    );
    expect(crossSiteZpRes.status).toBe(403);

    vi.mocked(authGuards.requireUser).mockResolvedValueOnce({
      userId: mockAdminProfile.id,
      username: "admin_w2",
      email: mockAdminProfile.email,
      profile: mockAdminProfile,
    });
    vi.spyOn(ZaloPayProvider, "isConfigured").mockReturnValueOnce(true);
    vi.mocked(adminSupabase.tryCreateAdminClient).mockImplementation(
      () =>
        ({
          rpc: allowRateLimitRpc,
          from: () => ({
            select: () => ({
              eq: () => ({
                maybeSingle: async () => ({ data: null, error: null }),
              }),
            }),
          }),
        }) as unknown as ReturnType<typeof adminSupabase.tryCreateAdminClient>
    );
    const oversizedIntentZpRes = await postZaloPayCreateRoute(
      new NextRequest("http://127.0.0.1:3140/api/payments/zalopay/create", {
        method: "POST",
        headers: {
          host: "127.0.0.1:3140",
          origin: "http://127.0.0.1:3140",
          "sec-fetch-site": "same-origin",
          "content-type": "application/json",
        },
        body: JSON.stringify({
          amount: 50_000,
          checkoutIntent: { pad: "X".repeat(9_000) },
        }),
      })
    );
    expect(oversizedIntentZpRes.status).toBe(400);
    vi.mocked(adminSupabase.tryCreateAdminClient).mockReset();
    vi.restoreAllMocks();

    const checkSecretsSrc = fs.readFileSync(
      path.join(ROOT, "scripts/check-secrets.mjs"),
      "utf8"
    );
    expect(checkSecretsSrc).toContain("KV_REST_API_TOKEN");

    const catalogSrc = fs.readFileSync(
      path.join(ROOT, "src/lib/catalog/store-catalog.ts"),
      "utf8"
    );
    expect(catalogSrc).toContain("expireCatalogTag(CATALOG_SITEMAP_TAG)");

    vi.stubEnv("NEXT_PUBLIC_SITE_URL", "");
    vi.stubEnv("APP_URL", "");
    vi.stubEnv("RENDER_EXTERNAL_URL", "");
    vi.stubEnv("RENDER_EXTERNAL_HOSTNAME", "");
    vi.stubEnv("VERCEL_PROJECT_PRODUCTION_URL", "");
    vi.stubEnv("VERCEL_URL", "");
    vi.stubEnv("TRUST_CLOUDFLARE_HEADERS", "false");
    vi.stubEnv("TRUSTED_PROXY_HOPS", "0");

    const loopbackReq = new Request("http://127.0.0.1:3140/llms.txt", {
      headers: {
        host: "127.0.0.1:3140",
        "x-forwarded-host": "spoofed.evil.example",
        "x-forwarded-proto": "https",
      },
    });
    expect(resolveRequestBaseUrl(loopbackReq)).toBe("http://127.0.0.1:3140");

    // 5D. Service-secret masking (`••••••••`), Vietnamese IME (`isComposing` / `229`), `320px` Stepper, `<th scope="col">`, 9 Admin titles + skip-link, JSON-LD `!isFreeMode` + `bestRating: 5`, and `/llms-full.txt` `in_stock`
    const svcOrder: Order = {
      id: "14000000-0000-4000-8000-000000000999",
      order_code: "HLOI-20261207-SVCMASK",
      user_id: mockAdminProfile.id,
      product_id: "14000000-0000-4000-8000-000000000109",
      quantity: 1,
      unit_price: 180_000,
      subtotal_amount: 180_000,
      discount_amount: 0,
      total_amount: 180_000,
      coupon_id: null,
      coupon_code: null,
      batch_code: null,
      status: "completed",
      fulfillment_mode: "manual",
      customer_note: "",
      service_inputs: {
        "UID Game": "UID-PUBLIC-7788",
        "Mật khẩu Game": "MyPlaintextGamePass#999",
      },
      admin_delivery_note: "Đã hoàn tất cài đặt dịch vụ.",
      approved_at: "2026-12-07T00:00:00.000Z",
      approved_by: null,
      sla_deadline_at: null,
      started_at: null,
      started_by: null,
      is_preorder: false,
      idempotency_key: "idem-svc-mask-v14",
      product_snapshot: { name: "Dịch vụ Cài Mod", slug: "dich-vu-cai-mod" },
      refunded_at: null,
      refunded_by: null,
      refund_reason: null,
      created_at: "2026-12-07T00:00:00.000Z",
      updated_at: "2026-12-07T00:00:00.000Z",
    };
    const svcInvoiceHtml = renderToStaticMarkup(
      <OrderInvoiceClient
        order={svcOrder}
        buyerEmail="buyer@users.hloimods.local"
        keys={[]}
        keysError={null}
      />
    );
    expect(svcInvoiceHtml).toContain("UID-PUBLIC-7788");
    expect(svcInvoiceHtml).toContain("••••••••");
    expect(svcInvoiceHtml).not.toContain("MyPlaintextGamePass#999");

    for (const relPath of [
      "src/components/member/OrderInlineDeliveryPanel.tsx",
      "src/components/member/LibraryClient.tsx",
    ]) {
      const src = fs.readFileSync(path.join(ROOT, relPath), "utf8");
      expect(src).toContain("isSensitiveServiceField");
      expect(src).toContain("••••••••");
    }

    for (const relPath of [
      "src/components/shared/CommandPaletteDialog.tsx",
      "src/components/store/PurchaseModalDialog.tsx",
      "src/components/store/CartPageClient.tsx",
    ]) {
      const src = fs.readFileSync(path.join(ROOT, relPath), "utf8");
      expect(src, `${relPath} must guard Vietnamese IME composition`).toContain(
        "isComposing"
      );
      expect(src).toContain("229");
    }

    const stepperHtml = renderToStaticMarkup(
      <TransferProgressStepper currentStep={1} mode="deposit" />
    );
    expect(stepperHtml).toContain("grid-cols-1");
    expect(stepperHtml).toContain("min-[420px]:grid-cols-3");

    for (const relPath of [
      "src/app/admin/page.tsx",
      "src/components/admin/ProductsAdminClient.tsx",
      "src/components/admin/OrdersAdminClient.tsx",
      "src/components/admin/TransactionsAdminClient.tsx",
      "src/components/admin/UsersAdminClient.tsx",
      "src/components/admin/CouponsAdminClient.tsx",
      "src/app/(member)/orders/page.tsx",
      "src/components/member/DepositClient.tsx",
      "src/components/member/WalletLedgerSection.tsx",
    ]) {
      const src = fs.readFileSync(path.join(ROOT, relPath), "utf8");
      const unscopedTh = /<th(?=[>\s])(?![^>]*\bscope=)/g.test(src);
      expect(unscopedTh, `${relPath} must have scope on every <th>`).toBe(
        false
      );
    }

    const adminLayoutSrc = fs.readFileSync(
      path.join(ROOT, "src/app/admin/layout.tsx"),
      "utf8"
    );
    expect(adminLayoutSrc).toContain('href="#main-content"');

    const adminPagePaths = [
      "src/app/admin/page.tsx",
      "src/app/admin/products/page.tsx",
      "src/app/admin/orders/page.tsx",
      "src/app/admin/tickets/page.tsx",
      "src/app/admin/transactions/page.tsx",
      "src/app/admin/users/page.tsx",
      "src/app/admin/coupons/page.tsx",
      "src/app/admin/appearance/page.tsx",
      "src/app/admin/settings/page.tsx",
    ];
    const extractedTitles = new Set<string>();
    for (const relPath of adminPagePaths) {
      const src = fs.readFileSync(path.join(ROOT, relPath), "utf8");
      const match = src.match(/title:\s*"([^"]+)"/);
      expect(match, `${relPath} must export metadata.title`).toBeTruthy();
      extractedTitles.add(match![1]!);
    }
    expect(extractedTitles.size).toBe(9);

    const pdpSrc = fs.readFileSync(
      path.join(ROOT, "src/app/(store)/store/[slug]/page.tsx"),
      "utf8"
    );
    expect(pdpSrc).toContain("!isFreeMode");
    expect(pdpSrc).toContain("bestRating: 5");

    const llmsFullSrc = fs.readFileSync(
      path.join(ROOT, "src/app/llms-full.txt/route.ts"),
      "utf8"
    );
    expect(llmsFullSrc).toContain("product.in_stock");

    // CSP jitless Zod v4 guard: every shared validation module & client form must import z from zod-config
    // so Zod v4 never probes `new Function("")` under production CSP without `'unsafe-eval'`.
    for (const relPath of [
      "src/lib/validation/admin.ts",
      "src/lib/validation/auth.ts",
      "src/lib/validation/order.ts",
      "src/lib/validation/payment.ts",
      "src/lib/validation/settings.ts",
      "src/lib/validation/ticket.ts",
      "src/components/member/ChangePasswordForm.tsx",
    ]) {
      const src = fs.readFileSync(path.join(ROOT, relPath), "utf8");
      expect(
        src,
        `${relPath} must import z from @/lib/validation/zod-config`
      ).toContain('@/lib/validation/zod-config');
      expect(
        /from\s+["']zod["']/.test(src),
        `${relPath} must not import raw "zod"`
      ).toBe(false);
    }

    // Landmark guard: src/app/loading.tsx is rendered inside layout <Suspense> / <main> boundaries
    // and must NEVER render a nested <main> or duplicate id="main-content".
    const loadingSrc = fs.readFileSync(
      path.join(ROOT, "src/app/loading.tsx"),
      "utf8"
    );
    expect(loadingSrc).not.toContain("<main");
    expect(loadingSrc).not.toContain('id="main-content"');
  });

  it("6. [Live Trial Demo Remediation] Locks Ctrl+K first-frame typing preservation, SlidingNumber snappy roller spring, and HS256 GoTrue user_banned cookie eviction", () => {
    const cmdPaletteSrc = fs.readFileSync(
      path.join(ROOT, "src/components/shared/CommandPaletteDialog.tsx"),
      "utf8"
    );
    expect(cmdPaletteSrc).toContain("handledOpenSeqRef");

    for (const relPath of [
      "src/components/store/PurchaseModalDialog.tsx",
      "src/components/store/CartPageClient.tsx",
    ]) {
      const src = fs.readFileSync(path.join(ROOT, relPath), "utf8");
      const slidingBlock = src.split("<SlidingNumber")[1]?.split("/>")[0] ?? "";
      expect(slidingBlock).toContain('thousandSeparator="."');
      expect(
        slidingBlock,
        `${relPath} SlidingNumber must not override ROLLER_TRANSITION with overdamped spring.number`
      ).not.toContain("motionTokens.spring.number");
    }

    const proxySrc = fs.readFileSync(path.join(ROOT, "src/proxy.ts"), "utf8");
    expect(proxySrc).toContain("isBannedAuthError");
    expect(proxySrc).toContain('loginUrl.searchParams.set("error", "account_banned")');

    const guardsSrc = fs.readFileSync(
      path.join(ROOT, "src/lib/auth/guards.ts"),
      "utf8"
    );
    expect(guardsSrc).toContain("isBannedSupabaseAuthError");
    expect(guardsSrc).toContain('redirect("/login?error=account_banned")');
  });
});
