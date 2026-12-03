import fs from "node:fs";
import path from "node:path";
import { PGlite } from "@electric-sql/pglite";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

vi.mock("next/cache", () => ({
  cacheLife: vi.fn(),
  cacheTag: vi.fn(),
  updateTag: vi.fn(),
  revalidatePath: vi.fn(),
  revalidateTag: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({
    push: vi.fn(),
    replace: vi.fn(),
    refresh: vi.fn(),
  }),
  usePathname: () => "/",
  useSearchParams: () => new URLSearchParams(),
}));

import { AdminDailyAnnouncementCard } from "@/components/admin/AdminDailyAnnouncementCard";
import { AdminNav } from "@/components/admin/AdminNav";
import { ProductsAdminClient } from "@/components/admin/ProductsAdminClient";
import { TicketsAdminClient } from "@/components/admin/TicketsAdminClient";
import { TransactionsAdminClient } from "@/components/admin/TransactionsAdminClient";
import { UsersAdminClient } from "@/components/admin/UsersAdminClient";
import { upsertProductAction, importProductKeysAction } from "@/app/admin/products/actions";
import { GET as getHealthShortRoute, HEAD as headHealthShortRoute } from "@/app/health/route";
import { GET as getApiHealthRoute, HEAD as headApiHealthRoute } from "@/app/api/health/route";
import * as authGuards from "@/lib/auth/guards";
import { isBypassedProxyPath } from "@/lib/auth/routes";
import * as supabaseAdmin from "@/lib/supabase/admin";
import * as supabaseServer from "@/lib/supabase/server";
import { RegisterForm } from "@/app/(auth)/_components/RegisterForm";
import { InlineQuickAuth } from "@/components/auth/InlineQuickAuth";
import { DepositClient } from "@/components/member/DepositClient";
import { MemberSidebar } from "@/components/member/MemberSidebar";
import { MemberTicketsClient } from "@/components/member/MemberTicketsClient";
import { OrderInlineDeliveryPanel } from "@/components/member/OrderInlineDeliveryPanel";
import { OrderInvoiceClient } from "@/components/member/OrderInvoiceClient";
import { TicketThreadClient } from "@/components/member/TicketThreadClient";
import { WalletLedgerSection } from "@/components/member/WalletLedgerSection";
import { AccountDropdownMenu } from "@/components/shared/AccountDropdownMenu";
import {
  GlobalBroadcastModal,
  buildAnnouncementDismissToken,
} from "@/components/shared/GlobalBroadcastModal";
import { StoreFooter } from "@/components/shared/StoreFooter";
import { StoreHeader } from "@/components/shared/StoreHeader";
import { NotificationBell } from "@/components/shared/NotificationBell";
import { HeroShowcase } from "@/components/store/HeroShowcase";
import { ProductCard } from "@/components/store/ProductCard";
import { StatusBoardClient } from "@/components/store/StatusBoardClient";
import {
  HomeLoopMarquee,
  HomeScrollProgressBar,
  HomeScrollReveal,
} from "@/components/store/HomeMotionEffects";
import { extractHloiTransferCodes } from "@/lib/payments/bank-webhook";
import type { Order, ProductPublic, SupportTicket } from "@/lib/supabase/types";
import {
  classifySingleDeliveredItem,
  encodeStructuredDeliveryPayload,
  formatFileLineToken,
  parseStructuredDeliveryPayload,
} from "@/lib/utils/delivery-payload";
import { getRemainingStockLimit } from "@/lib/utils/product-media";
import { detectTicketImageMagic } from "@/lib/utils/ticket-image";
import {
  appearanceSettingsSchema,
  resetUserPasswordSchema,
  validateHeroMediaFile,
} from "@/lib/validation/admin";
import {
  registerSchema,
  strongPasswordSchema,
} from "@/lib/validation/auth";
import {
  DEPOSIT_STEP_VND,
  createDepositAmountSchema,
} from "@/lib/validation/payment";
import {
  DEFAULT_BANK_INFO_SETTINGS,
  DEFAULT_GLOBAL_ANNOUNCEMENT_SETTINGS,
  DEFAULT_SITE_SETTINGS,
  GlobalAnnouncementSchema,
} from "@/lib/validation/settings";
import { TICKET_CATEGORY_LABELS } from "@/lib/validation/ticket";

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
  "supabase/migrations/202612030017_v11_3_fifo_keys_and_fixed_auto.sql",
  "supabase/migrations/202612030018_v11_4_commerce_notifications_and_lean_storage.sql",
];

async function setupV11PGlite(): Promise<PGlite> {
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

const USER_1_ID = "11111111-1111-4111-8111-111111111001";
const USER_2_ID = "11111111-1111-4111-8111-111111111002";
const BANNED_USER_ID = "11111111-1111-4111-8111-111111111003";
const PRODUCT_ID = "22222222-2222-4222-8222-222222222001";

describe("v11.0 User Experience Overhaul (Navigation, Merged Vault/Wallet, Leaderboard, Auth, Support Chat, Motion)", () => {
  let db: PGlite;

  beforeAll(async () => {
    db = await setupV11PGlite();

    await asRole(db, "service_role", null, async () => {
      await db.query(
        `INSERT INTO auth.users (id, email, raw_user_meta_data) VALUES
          ($1, 'vip1@users.hloimods.local', '{"username":"king_hloi"}'::jsonb),
          ($2, 'vip2@users.hloimods.local', '{"username":"pro_buyer"}'::jsonb),
          ($3, 'ban@users.hloimods.local', '{"username":"banned_guy"}'::jsonb)`,
        [USER_1_ID, USER_2_ID, BANNED_USER_ID]
      );

      await db.query(
        `UPDATE public.profiles SET username = 'king_hloi', balance = 999000 WHERE id = $1`,
        [USER_1_ID]
      );
      await db.query(
        `UPDATE public.profiles SET username = 'pro_buyer' WHERE id = $1`,
        [USER_2_ID]
      );
      await db.query(
        `UPDATE public.profiles SET username = 'banned_guy', is_banned = true WHERE id = $1`,
        [BANNED_USER_ID]
      );

      await db.query(
        `INSERT INTO public.products (id, name, slug, price, is_visible, is_on_sale, product_mode)
         VALUES ($1::uuid, 'HLoi VIP Key', 'hloi-vip-key', 100000, true, true, 'paid_auto')`,
        [PRODUCT_ID]
      );

      await db.query(
        `INSERT INTO public.orders (order_code, user_id, product_id, quantity, unit_price, total_amount, status, fulfillment_mode, idempotency_key)
         VALUES
           ('HLOI-TOP-1', $1, $4::uuid, 3, 250000, 750000, 'completed', 'auto', 'idem-top-1'),
           ('HLOI-TOP-2', $2, $4::uuid, 1, 120000, 120000, 'completed', 'auto', 'idem-top-2'),
           ('HLOI-TOP-PENDING', $2, $4::uuid, 5, 500000, 2500000, 'pending_approval', 'manual', 'idem-top-3'),
           ('HLOI-TOP-BAN', $3, $4::uuid, 10, 500000, 5000000, 'completed', 'auto', 'idem-top-4')`,
        [USER_1_ID, USER_2_ID, BANNED_USER_ID, PRODUCT_ID]
      );
    });
  });

  afterAll(async () => {
    await db.close();
  });

  it("1. DB 0016 & full-setup.sql: get_public_top_users ranks completed non-banned usernames without PII and create_manual_deposit_request enforces 10k denominations + random 9-digit order codes", async () => {
    const bundleSql = fs.readFileSync(
      path.join(ROOT, "supabase/full-setup.sql"),
      "utf8"
    );
    expect(bundleSql).toContain("get_public_top_users");
    expect(bundleSql).toContain("INVALID_AMOUNT_DENOMINATION");

    const topRows = await asRole(db, "anon", null, async () => {
      const res = await db.query<{
        rank_position: number;
        username: string;
        completed_orders: string;
        total_items: string;
        tier_label: string;
      }>(`SELECT * FROM public.get_public_top_users(6)`);
      return res.rows;
    });

    expect(topRows).toHaveLength(2);
    expect(topRows[0]?.username).toBe("king_hloi");
    expect(topRows[0]?.rank_position).toBe(1);
    expect(topRows[0]?.tier_label).toBe("Vàng");
    expect(topRows[1]?.username).toBe("pro_buyer");
    expect(topRows[1]?.tier_label).toBe("Bạc");
    // Banned users and pending orders are excluded; no email or balance columns exposed
    expect(JSON.stringify(topRows)).not.toContain("banned_guy");
    expect(JSON.stringify(topRows)).not.toContain("999000");

    // Odd denominations must be rejected
    await expect(
      asRole(db, "authenticated", USER_1_ID, async () => {
        await db.query(
          `SELECT public.create_manual_deposit_request(15000, 'attacker note')`
        );
      })
    ).rejects.toThrow(/INVALID_AMOUNT_DENOMINATION/);

    // Even 10k denominations succeed and replace caller note with random 9-digit code
    const depositRow = await asRole(db, "authenticated", USER_1_ID, async () => {
      const res = await db.query<{
        dep: {
          amount: number;
          transfer_note: string;
          user_note: string;
        };
      }>(
        `SELECT public.create_manual_deposit_request(50000, 'User Tried To Override') AS dep`
      );
      return res.rows[0]?.dep;
    });

    expect(depositRow?.amount).toBe(50000);
    expect(depositRow?.transfer_note).toMatch(/^[1-9][0-9]{8}$/);
    expect(depositRow?.user_note).toBe(depositRow?.transfer_note);

    // Webhook extractor parses standalone 9-digit numeric deposit order codes
    expect(
      extractHloiTransferCodes(
        `MBVCB CT DEN ${depositRow?.transfer_note} GIAO DICH`
      )
    ).toContain(depositRow?.transfer_note);
    expect(extractHloiTransferCodes("HLOI A1B2C3")).toContain("HLOI A1B2C3");
  });

  it("2. Auth & Profile simplification: >6 chars + letter + digit (case-sensitive & special chars), username-only UI without fullName or avatar", () => {
    for (const invalid of ["Abc123", "1234567", "abcdefg", "123456"]) {
      expect(strongPasswordSchema.safeParse(invalid).success).toBe(false);
    }

    for (const valid of ["Abc1234", "hloi99!", "simple7", "P@ssw0r"]) {
      const parsed = strongPasswordSchema.safeParse(valid);
      expect(parsed.success).toBe(true);
      if (parsed.success) {
        expect(parsed.data).toBe(valid);
      }
    }

    const validReg = registerSchema.safeParse({
      username: "Tester_V11",
      password: "hloi99!",
      confirmPassword: "hloi99!",
    });
    expect(validReg.success).toBe(true);

    const regHtml = renderToStaticMarkup(React.createElement(RegisterForm));
    expect(regHtml).toContain("Tên đăng nhập");
    expect(regHtml).not.toContain("register-fullname");
    expect(regHtml).not.toContain("Tên hiển thị");

    const quickAuthHtml = renderToStaticMarkup(
      React.createElement(InlineQuickAuth, { onAuthenticated: () => {} })
    );
    expect(quickAuthHtml).not.toContain("Tên hiển thị");

    const accountPageSource = fs.readFileSync(
      path.join(ROOT, "src/app/(member)/account/page.tsx"),
      "utf8"
    );
    expect(accountPageSource).not.toContain("AccountProfileForm");
    expect(accountPageSource).not.toContain("avatar");
  });

  it("3. Navigation, Unified Orders+Vault & Redirects: Top bar shows 6 links and /library redirects into /orders", () => {
    const headerHtml = renderToStaticMarkup(
      React.createElement(StoreHeader, {
        storeName: "HLoi Mods",
        isAuthenticated: true,
        userEmail: "user11",
        balance: 50000,
      })
    );
    expect(headerHtml).toContain("Trang chủ");
    expect(headerHtml).toContain('href="/"');
    expect(headerHtml).toContain('href="/store"');
    expect(headerHtml).toContain('href="/orders"');
    expect(headerHtml).toContain('href="/deposit"');
    expect(headerHtml).toContain('href="/support"');
    expect(headerHtml).toContain('href="/account"');
    expect(headerHtml).not.toContain('href="/library"');

    const dropdownHtml = renderToStaticMarkup(
      React.createElement(AccountDropdownMenu, {
        username: "user11",
        balance: 50000,
      })
    );
    expect(dropdownHtml).toContain("Đơn hàng &amp; Key đã mua");
    expect(dropdownHtml).toContain("Ví &amp; Nạp tiền");
    expect(dropdownHtml).toContain("Chat hỗ trợ");
    expect(dropdownHtml).not.toContain('href="/library"');

    const sidebarHtml = renderToStaticMarkup(
      React.createElement(MemberSidebar, {
        username: "user11",
        role: "member",
        balance: 50000,
        isStaff: false,
      })
    );
    expect(sidebarHtml).toContain("@user11");
    expect(sidebarHtml).toContain("Đơn hàng &amp; Key đã mua");
    expect(sidebarHtml).toContain("Ví &amp; Nạp tiền");
    expect(sidebarHtml).not.toContain('href="/library"');
    expect(sidebarHtml).not.toContain('href="/transactions"');

    const footerHtml = renderToStaticMarkup(
      React.createElement(StoreFooter, {
        storeName: "HLoi Mods",
        storeTagline: "Test",
        supportEmail: "",
        discordUrl: "",
        telegramUrl: "",
        isAuthenticated: true,
      })
    );
    expect(footerHtml).not.toContain('href="/library"');

    const inlineVaultHtml = renderToStaticMarkup(
      React.createElement(OrderInlineDeliveryPanel, {
        entry: {
          orderCode: "HLOI-VAULT-1",
          productName: "HLoi Aimbot",
          variantLabel: "30 Ngày",
          quantity: 1,
          downloadUrl: "https://cdn.example.com/loader.zip",
          adminDeliveryNote: null,
          serviceInputs: [["UID", "998877"]],
          keys: [
            {
              key_id: "k1",
              key_value: "KEY-INLINE-1122",
              status: "sold",
              sold_at: "2026-12-02T00:00:00Z",
              revoked_at: null,
            },
          ],
        },
      })
    );
    expect(inlineVaultHtml).toContain("KEY-INLINE-1122");
    expect(inlineVaultHtml).toContain("Tải Loader");
    expect(inlineVaultHtml).toContain("Tải .TXT");

    const libraryPageSrc = fs.readFileSync(
      path.join(ROOT, "src/app/(member)/library/page.tsx"),
      "utf8"
    );
    expect(libraryPageSrc).toContain('redirect("/orders")');
  });

  it("4. Merged Wallet (/deposit) + Even 10k denominations + Random numeric code UI + /transactions redirect", () => {
    expect(DEPOSIT_STEP_VND).toBe(10_000);
    const amountSchema = createDepositAmountSchema(10_000, 10_000_000);
    expect(amountSchema.safeParse(10_000).success).toBe(true);
    expect(amountSchema.safeParse(20_000).success).toBe(true);
    expect(amountSchema.safeParse(50_000).success).toBe(true);
    expect(amountSchema.safeParse(15_000).success).toBe(false);
    expect(amountSchema.safeParse(25_000).success).toBe(false);

    const depositHtml = renderToStaticMarkup(
      React.createElement(DepositClient, {
        initialBalance: 100_000,
        minAmount: 10_000,
        maxAmount: 10_000_000,
        bankWebhookConfigured: false,
        bankInfo: { ...DEFAULT_BANK_INFO_SETTINGS, enabled: true },
        initialDeposits: [],
      })
    );
    expect(depositHtml).toContain('step="10000"');
    expect(depositHtml).toContain("10.000");
    expect(depositHtml).toContain("20.000");
    expect(depositHtml).toContain("50.000");
    expect(depositHtml).not.toContain('id="manual-deposit-note"');
    expect(depositHtml).toContain("9 chữ số");

    const ledgerHtml = renderToStaticMarkup(
      React.createElement(WalletLedgerSection, {
        transactions: [
          {
            id: "tx-1",
            user_id: USER_1_ID,
            seq: 1,
            type: "deposit",
            amount: 50_000,
            balance_before: 0,
            balance_after: 50_000,
            reference_id: "dep-1",
            note: "Nạp VietQR 482910345",
            actor_id: null,
            created_at: "2026-12-02T10:00:00Z",
          },
        ],
      })
    );
    expect(ledgerHtml).toContain('id="lich-su-vi"');
    expect(ledgerHtml).toContain("Nạp VietQR 482910345");
    expect(ledgerHtml).toContain("50.000");

    const txRedirectSrc = fs.readFileSync(
      path.join(ROOT, "src/app/(member)/transactions/page.tsx"),
      "utf8"
    );
    expect(txRedirectSrc).toContain('redirect("/deposit#lich-su-vi")');
  });

  it("5. Direct Support Chat (Text, Numbers, Uploaded Images + Magic Byte Guard) with zero 'bảo hành' labels", () => {
    expect(TICKET_CATEGORY_LABELS.warranty).not.toMatch(/bảo hành/i);

    // PNG magic bytes accepted
    const pngBytes = new Uint8Array([
      0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13,
    ]);
    expect(detectTicketImageMagic(pngBytes)?.mime).toBe("image/png");

    // JPEG magic bytes accepted
    const jpgBytes = new Uint8Array([
      0xff, 0xd8, 0xff, 0xe0, 0, 0, 0, 0, 0, 0, 0, 0,
    ]);
    expect(detectTicketImageMagic(jpgBytes)?.mime).toBe("image/jpeg");

    // Spoofed SVG / HTML / EXE rejected
    const svgBytes = new TextEncoder().encode("<svg onload=alert(1)>");
    expect(detectTicketImageMagic(svgBytes)).toBeNull();
    const exeBytes = new Uint8Array([0x4d, 0x5a, 0x90, 0, 3, 0, 0, 0, 4, 0, 0, 0]);
    expect(detectTicketImageMagic(exeBytes)).toBeNull();

    const ticketsHtml = renderToStaticMarkup(
      React.createElement(MemberTicketsClient, {
        tickets: [],
        orders: [],
      })
    );
    expect(ticketsHtml).toContain("Chat hỗ trợ trực tiếp");
    expect(ticketsHtml).toContain("Tải ảnh lên");
    expect(ticketsHtml).not.toMatch(/bảo hành/i);

    const sampleTicket: SupportTicket = {
      id: "t11-1",
      ticket_code: "TCK-V11-001",
      user_id: USER_1_ID,
      order_id: null,
      category: "order_support",
      priority: "normal",
      subject: "Kiểm tra đơn 123456789",
      status: "open",
      last_message_at: "2026-12-02T12:00:00Z",
      resolved_at: null,
      resolved_by: null,
      created_at: "2026-12-02T12:00:00Z",
      updated_at: "2026-12-02T12:00:00Z",
    };

    const threadHtml = renderToStaticMarkup(
      React.createElement(TicketThreadClient, {
        ticket: sampleTicket,
        orderCode: "HLOI-20261202-01",
        messages: [
          {
            id: "msg-1",
            ticket_id: "t11-1",
            sender_id: USER_1_ID,
            sender_role: "member",
            body: "Mã đơn 482910345 đã chuyển 50000",
            attachment_url:
              "https://example.supabase.co/storage/v1/object/public/public-media/tickets/u1/proof.png",
            created_at: "2026-12-02T12:01:00Z",
          },
        ],
      })
    );
    expect(threadHtml).toContain("<img");
    expect(threadHtml).toContain("proof.png");
    expect(threadHtml).toContain("Mã đơn 482910345");
    expect(threadHtml).toContain("Tải ảnh lên");
    expect(threadHtml).not.toMatch(/bảo hành/i);

    const sampleOrder: Order = {
      id: "ord-11",
      order_code: "HLOI-20261202-V11",
      user_id: USER_1_ID,
      product_id: PRODUCT_ID,
      quantity: 1,
      unit_price: 100000,
      subtotal_amount: 100000,
      discount_amount: 0,
      coupon_id: null,
      coupon_code: null,
      total_amount: 100000,
      status: "completed",
      fulfillment_mode: "auto",
      customer_note: "",
      admin_delivery_note: null,
      approved_at: "2026-12-02T10:00:00Z",
      approved_by: null,
      idempotency_key: "idem-v11",
      product_snapshot: { id: PRODUCT_ID, name: "HLoi VIP Key", slug: "hloi-vip-key" },
      refund_reason: null,
      refunded_at: null,
      refunded_by: null,
      batch_code: null,
      service_inputs: {},
      sla_deadline_at: null,
      started_at: null,
      started_by: null,
      is_preorder: false,
      created_at: "2026-12-02T10:00:00Z",
      updated_at: "2026-12-02T10:00:00Z",
    };
    const invoiceHtml = renderToStaticMarkup(
      React.createElement(OrderInvoiceClient, {
        order: sampleOrder,
        buyerEmail: "@king_hloi",
        keys: [],
        keysError: null,
      })
    );
    expect(invoiceHtml).toContain("Chat hỗ trợ");
    expect(invoiceHtml).not.toContain("Yêu cầu bảo hành");
  });

  it("6. Homepage Trending, Top Users, WCAG Loop Marquee & CSS Scroll Timeline rules", () => {
    const sampleTrending: ProductPublic[] = [
      {
        id: PRODUCT_ID,
        category_id: null,
        name: "HLoi Aimbot Pro",
        slug: "hloi-aimbot-pro",
        short_description: "Hỗ trợ đa game",
        description: "",
        price: 150_000,
        original_price: 200_000,
        thumbnail_url: "/media/demo.png",
        gallery_urls: [],
        badge_text: "HOT",
        is_featured: true,
        is_visible: true,
        is_on_sale: true,
        is_demo: false,
        sort_order: 1,
        sold_count: 99,
        available_keys: 10,
        in_stock: true,
        created_at: "2026-12-01T00:00:00Z",
        updated_at: "2026-12-01T00:00:00Z",
        avg_rating: 5,
        review_count: 10,
        product_mode: "paid_auto",
        bypass_url: null,
        free_instruction: "",
        free_direct_code: null,
        operational_status: "working",
        version_label: "v11",
        download_visibility: "buyers_only",
        public_download_url: null,
        warranty_label: "",
        pre_purchase_note: "",
        variant_group: null,
        variant_label: "",
        variant_sort_order: 0,
        hide_from_store_grid: false,
        service_fields: [],
        sla_hours: null,
        sla_label: "",
        volume_tiers: [],
        allow_preorder: false,
        flash_sale_price: null,
        flash_sale_ends_at: null,
        low_stock_threshold: 3,
        product_specs: {},
      },
    ];

    const marqueeHtml = renderToStaticMarkup(
      React.createElement(HomeLoopMarquee, {
        trendingProducts: sampleTrending,
      })
    );
    expect(marqueeHtml).toContain('data-testid="home-loop-marquee"');
    expect(marqueeHtml).toContain("HLoi Aimbot Pro");
    expect(marqueeHtml).toContain('data-testid="home-marquee-toggle"');
    expect(marqueeHtml).not.toContain("aria-pressed");

    const progressHtml = renderToStaticMarkup(
      React.createElement(HomeScrollProgressBar)
    );
    expect(progressHtml).toContain('data-testid="home-scroll-progress"');

    const revealHtml = renderToStaticMarkup(
      React.createElement(HomeScrollReveal, null, React.createElement("span", null, "RevealOK"))
    );
    expect(revealHtml).toContain("RevealOK");

    const globalsCss = fs.readFileSync(
      path.join(ROOT, "src/app/globals.css"),
      "utf8"
    );
    expect(globalsCss).toContain("prefers-reduced-motion: no-preference");
    expect(globalsCss).toContain("animation-timeline: scroll(root block)");
    expect(globalsCss).toContain(
      "@supports ((animation-timeline: view()) and (animation-range: entry))"
    );

    const homeSource = fs.readFileSync(
      path.join(ROOT, "src/app/(store)/page.tsx"),
      "utf8"
    );
    expect(homeSource).toContain("HomeScrollProgressBar");
    expect(homeSource).toContain("HomeLoopMarquee");
    expect(homeSource).toContain("Sản phẩm thịnh hành");
    expect(homeSource).toContain("Top User Nổi Bật");
  });

  it("7. Daily Announcement: schema defaults, daily dismissal rotation by VN date/content, user popup & Admin editor", () => {
    const parsed = GlobalAnnouncementSchema.parse({
      title: "Thông báo hằng ngày",
      content_md: "Nạp ví VietQR trực **08:00–23:00**.",
    });
    expect(parsed.frequency).toBe("daily");
    expect(parsed.show_date_badge).toBe(true);
    expect(parsed.enabled).toBe(true);

    const day1Token = buildAnnouncementDismissToken(parsed, "2026-12-02");
    const day2Token = buildAnnouncementDismissToken(parsed, "2026-12-03");
    expect(day1Token).not.toBe(day2Token);
    expect(day1Token.startsWith("daily::2026-12-02::")).toBe(true);

    const editedSameDay = buildAnnouncementDismissToken(
      { ...parsed, content_md: "Cập nhật khuyến mãi tối!" },
      "2026-12-02"
    );
    expect(editedSameDay).not.toBe(day1Token);

    const onceDay1 = buildAnnouncementDismissToken(
      { ...parsed, frequency: "once" },
      "2026-12-02"
    );
    const onceDay2 = buildAnnouncementDismissToken(
      { ...parsed, frequency: "once" },
      "2026-12-03"
    );
    expect(onceDay1).toBe(onceDay2);
    expect(onceDay1.startsWith("once::")).toBe(true);

    const visitToken = buildAnnouncementDismissToken(
      { ...parsed, frequency: "every_visit" },
      "2026-12-02"
    );
    expect(visitToken.startsWith("session::")).toBe(true);

    const modalHtml = renderToStaticMarkup(
      React.createElement(GlobalBroadcastModal, {
        announcement: DEFAULT_GLOBAL_ANNOUNCEMENT_SETTINGS,
      })
    );
    expect(modalHtml).toContain('data-testid="daily-announcement-dialog"');
    expect(modalHtml).toContain("Hôm nay");
    expect(modalHtml).toContain("Đã xem hôm nay");

    const adminCardHtml = renderToStaticMarkup(
      React.createElement(AdminDailyAnnouncementCard, {
        initialAnnouncement: DEFAULT_GLOBAL_ANNOUNCEMENT_SETTINGS,
      })
    );
    expect(adminCardHtml).toContain('data-testid="admin-daily-announcement-card"');
    expect(adminCardHtml).toContain("Thông báo hằng ngày");
    expect(adminCardHtml).toContain("Chỉnh sửa nội dung");
  });

  it("8. Ultra-light /health, HEAD, and GET ?204=1 (Google Apps Script) anti-sleep endpoints bypass auth proxy and minimize bandwidth", async () => {
    expect(isBypassedProxyPath("/health")).toBe(true);
    expect(isBypassedProxyPath("/api/health")).toBe(true);

    const shortGet = await getHealthShortRoute();
    expect(shortGet.status).toBe(200);
    expect(await shortGet.text()).toBe("ok");

    const short204Get = await getHealthShortRoute(
      new Request("https://hloimodz.onrender.com/health?204=1")
    );
    expect(short204Get.status).toBe(204);
    expect(short204Get.body).toBeNull();

    const shortHead = await headHealthShortRoute();
    expect(shortHead.status).toBe(200);
    expect(shortHead.body).toBeNull();

    const apiHead = await headApiHealthRoute();
    expect(apiHead.status).toBe(200);
    expect(apiHead.body).toBeNull();

    const api204Get = await getApiHealthRoute(
      new Request("https://hloimodz.onrender.com/api/health?204=1")
    );
    expect(api204Get.status).toBe(204);
    expect(api204Get.body).toBeNull();

    const apiLiteGet = await getApiHealthRoute(
      new Request("https://hloimodz.onrender.com/api/health?lite=1")
    );
    expect(apiLiteGet.status).toBe(200);
    expect(await apiLiteGet.text()).toBe("ok");
  });

  it("9. Admin password reset matches strongPasswordSchema, sanitizes errors, syncs GoTrue ban, and auth preserves ?next=", () => {
    const validUuid = "11111111-1111-4111-8111-111111111111";

    expect(
      resetUserPasswordSchema.safeParse({
        targetUserId: validUuid,
        newPassword: "12345678",
        reason: "Kiểm tra mật khẩu chỉ toàn số",
      }).success
    ).toBe(false);

    expect(
      resetUserPasswordSchema.safeParse({
        targetUserId: validUuid,
        newPassword: "abc123",
        reason: "Mật khẩu quá ngắn 6 ký tự",
      }).success
    ).toBe(false);

    expect(
      resetUserPasswordSchema.safeParse({
        targetUserId: validUuid,
        newPassword: "Hloi123!",
        reason: "Đặt lại mật khẩu cho khách",
      }).success
    ).toBe(true);

    expect(
      registerSchema.safeParse({
        username: "next_tester",
        password: "Hloi123!",
        confirmPassword: "Hloi123!",
        next: "/store",
      }).success
    ).toBe(true);

    const adminUserActions = fs.readFileSync(
      path.join(ROOT, "src/app/admin/users/actions.ts"),
      "utf8"
    );
    expect(adminUserActions).toContain("ban_duration");
    expect(adminUserActions).not.toContain("${updateErr.message}");

    const authActions = fs.readFileSync(
      path.join(ROOT, "src/app/(auth)/actions.ts"),
      "utf8"
    );
    expect(authActions).not.toContain('requestedNext === "/account" && isStaffOrAdmin');
    expect(authActions).toContain('revalidatePath("/", "layout")');
  });

  it("10. v11.2 Admin streamline: 7-item nav, restored paid_auto upsert, unified History, image support chat, and detailed Users", async () => {
    let insertedMode: unknown = null;
    vi.spyOn(authGuards, "requirePermission").mockResolvedValue({
      userId: "11111111-1111-4111-8111-111111110001",
      username: "admin",
      email: "admin@users.hloimods.local",
      profile: {
        id: "11111111-1111-4111-8111-111111110001",
        username: "admin",
        email: "admin@users.hloimods.local",
        full_name: "admin",
        avatar_url: null,
        role: "admin",
        staff_permissions: {},
        balance: 0,
        is_banned: false,
        banned_reason: null,
        created_at: "2026-12-01T00:00:00Z",
        updated_at: "2026-12-01T00:00:00Z",
      },
    });
    vi.spyOn(supabaseServer, "tryCreateClient").mockResolvedValue({
      from: (table: string) => {
        if (table === "products") {
          return {
            insert: (payload: Record<string, unknown>) => {
              insertedMode = payload.product_mode;
              return {
                select: () => ({
                  single: async () => ({
                    data: {
                      id: "22222222-2222-4222-8222-222222220001",
                      slug: String(payload.slug ?? "auto-key"),
                      ...payload,
                    },
                    error: null,
                  }),
                }),
              };
            },
          };
        }
        if (table === "admin_audit_logs") {
          return { insert: async () => ({ error: null }) };
        }
        return {};
      },
    } as never);

    const saveRes = await upsertProductAction({
      category_id: null,
      name: "Auto Key Pack",
      slug: "auto-key-pack",
      short_description: "Key tự động",
      description: "Giao tự động ngay",
      product_mode: "paid_auto",
      bypass_url: null,
      free_instruction: "",
      free_public_code: null,
      operational_status: "working",
      version_label: "",
      download_url: null,
      download_visibility: "buyers_only",
      warranty_label: "",
      pre_purchase_note: "",
      variant_group: null,
      variant_label: "",
      variant_sort_order: 0,
      hide_from_store_grid: false,
      service_fields: [],
      sla_hours: null,
      sla_label: "",
      volume_tiers: [],
      allow_preorder: false,
      flash_sale_price: null,
      flash_sale_ends_at: null,
      low_stock_threshold: 3,
      cost_price: 0,
      price: 100000,
      original_price: null,
      thumbnail_url: null,
      gallery_urls: [],
      badge_text: null,
      is_featured: false,
      is_visible: true,
      is_on_sale: true,
      sort_order: 0,
    });
    vi.restoreAllMocks();

    expect(saveRes.ok).toBe(true);
    expect(saveRes.productId).toBe("22222222-2222-4222-8222-222222220001");
    expect(insertedMode).toBe("paid_auto");

    const navHtml = renderToStaticMarkup(
      React.createElement(AdminNav, { role: "admin", email: "@admin" })
    );
    const orderedLabels = [
      "Tổng quan",
      "Lịch sử",
      "Hỗ trợ",
      "Sản phẩm",
      "Khách hàng",
      "Giao diện",
      "Cài đặt",
    ];
    let prevIdx = -1;
    for (const label of orderedLabels) {
      const idx = navHtml.indexOf(label);
      expect(idx).toBeGreaterThan(prevIdx);
      prevIdx = idx;
    }

    const txHtml = renderToStaticMarkup(
      React.createElement(TransactionsAdminClient, {
        activeTab: "orders",
        searchQuery: "",
        statusFilter: "",
        txTypeFilter: "",
        currentPage: 1,
        totalPages: 1,
        totalItems: 0,
        permissions: { canOrders: true, canDeposits: true, canLedger: true, canAudit: true },
        orders: [],
        deposits: [],
        ledger: [],
        auditLogs: [],
      })
    );
    expect(txHtml).toContain("Đơn hàng");
    expect(txHtml).toContain("Nạp ví");
    expect(txHtml).toContain("Giao dịch ví");
    expect(txHtml).toContain("Nhật ký");

    const ticketsHtml = renderToStaticMarkup(
      React.createElement(TicketsAdminClient, {
        tickets: [],
        selectedTicket: null,
        messages: [],
        statusFilter: "",
        searchQuery: "",
      })
    );
    expect(ticketsHtml).toContain("Hỗ trợ khách hàng");
    expect(ticketsHtml).not.toContain("Bảo hành");

    const productsHtml = renderToStaticMarkup(
      React.createElement(ProductsAdminClient, {
        activeTab: "products",
        searchQuery: "",
        modeFilter: "",
        selectedProductId: "",
        currentPage: 1,
        totalPages: 1,
        totalItems: 0,
        permissions: { canProducts: true, canKeys: true, canReviews: true },
        categories: [],
        allCategories: [],
        products: [],
        productOptions: [],
        keys: [],
        reviews: [],
      })
    );
    expect(productsHtml).toContain("Hàng tự động");
    expect(productsHtml).toContain("Hàng thủ công");
    expect(productsHtml).not.toContain(">Dịch vụ<");

    const usersHtml = renderToStaticMarkup(
      React.createElement(UsersAdminClient, {
        users: [
          {
            id: "44444444-4444-4444-8444-444444444401",
            username: "khach_vip",
            email: "khach_vip@users.hloimods.local",
            full_name: "khach_vip",
            avatar_url: null,
            role: "member",
            staff_permissions: {},
            balance: 120000,
            is_banned: false,
            banned_reason: null,
            created_at: "2026-12-01T00:00:00Z",
            updated_at: "2026-12-01T00:00:00Z",
          },
        ],
        userStats: {
          "44444444-4444-4444-8444-444444444401": {
            totalDepositedVnd: 900000,
            totalSpentVnd: 780000,
            completedOrdersCount: 5,
            pendingOrdersCount: 0,
          },
        },
        currentUserId: "11111111-1111-4111-8111-111111110001",
        isAdmin: true,
        searchQuery: "",
        roleFilter: "",
        bannedFilter: "",
        currentPage: 1,
        totalPages: 1,
        totalItems: 1,
      })
    );
    expect(usersHtml).toContain("900.000");
    expect(usersHtml).toContain("780.000");
    expect(usersHtml).toContain("5 đơn xong");
  });

  it("13. Unifies paid_manual + custom inputs in upsertProductAction while clearing SLA fields", async () => {
    const insertedPayloads: Record<string, unknown>[] = [];
    vi.spyOn(authGuards, "requirePermission").mockResolvedValue({
      userId: "11111111-1111-4111-8111-111111110001",
      username: "admin",
      email: "admin@local.hloimods.invalid",
      profile: {
        id: "11111111-1111-4111-8111-111111110001",
        username: "admin",
        email: "admin@local.hloimods.invalid",
        full_name: "Admin",
        avatar_url: null,
        role: "admin",
        staff_permissions: {},
        balance: 0,
        is_banned: false,
        banned_reason: null,
        created_at: "2026-12-01T00:00:00Z",
        updated_at: "2026-12-01T00:00:00Z",
      },
    });
    vi.spyOn(supabaseServer, "tryCreateClient").mockResolvedValue({
      from: (table: string) => {
        if (table === "products") {
          return {
            insert: (payload: Record<string, unknown>) => {
              insertedPayloads.push(payload);
              return {
                select: () => ({
                  single: async () => ({
                    data: {
                      id: `22222222-2222-4222-8222-22222222000${insertedPayloads.length}`,
                      slug: String(payload.slug ?? "manual-pack"),
                      ...payload,
                    },
                    error: null,
                  }),
                }),
              };
            },
          };
        }
        if (table === "admin_audit_logs") {
          return { insert: async () => ({ error: null }) };
        }
        return {};
      },
    } as never);

    const baseManualInput = {
      category_id: null,
      name: "Manual Pack",
      slug: "manual-pack",
      short_description: "Xử lý thủ công",
      description: "Admin xử lý tay",
      product_mode: "paid_manual" as const,
      bypass_url: null,
      free_instruction: "",
      free_public_code: null,
      operational_status: "working" as const,
      version_label: "",
      download_url: null,
      download_visibility: "buyers_only" as const,
      warranty_label: "",
      pre_purchase_note: "",
      variant_group: null,
      variant_label: "",
      variant_sort_order: 0,
      hide_from_store_grid: false,
      sla_hours: null,
      sla_label: "",
      volume_tiers: [],
      allow_preorder: false,
      flash_sale_price: null,
      flash_sale_ends_at: null,
      low_stock_threshold: 3,
      cost_price: 0,
      price: 120000,
      original_price: null,
      thumbnail_url: null,
      gallery_urls: [],
      badge_text: null,
      is_featured: false,
      is_visible: true,
      is_on_sale: true,
      sort_order: 0,
    };

    const withFieldsRes = await upsertProductAction({
      ...baseManualInput,
      slug: "manual-with-uid",
      service_fields: [
        { id: "uid_game", label: "UID Game", placeholder: "Nhập UID", required: true },
      ],
    });
    const plainManualRes = await upsertProductAction({
      ...baseManualInput,
      slug: "manual-plain",
      service_fields: [],
    });
    vi.restoreAllMocks();

    expect(withFieldsRes.ok).toBe(true);
    expect(plainManualRes.ok).toBe(true);
    expect(insertedPayloads[0]?.product_mode).toBe("service");
    expect(insertedPayloads[0]?.service_fields).toEqual([
      { id: "uid_game", label: "UID Game", placeholder: "Nhập UID", required: true },
    ]);
    expect(insertedPayloads[0]?.sla_hours).toBeNull();
    expect(insertedPayloads[0]?.sla_label).toBe("");
    expect(insertedPayloads[1]?.product_mode).toBe("paid_manual");
    expect(insertedPayloads[1]?.service_fields).toEqual([]);
  });

  it("14. Supports 0, 1, 2, or 3 customizable showcase blocks (image/video/audio) without hardcoded slot names and auto-adapts grid layout", () => {
    const appearanceSource = fs.readFileSync(
      path.join(ROOT, "src/components/admin/AppearanceAdminClient.tsx"),
      "utf8"
    );
    expect(appearanceSource).toContain("Ảnh, Nhạc &amp; Video Trưng bày Khối Nổi Bật (0–3 khối tùy chọn)");
    expect(appearanceSource).not.toContain("Dùng Video Loop Studio ({slotKey})");
    expect(appearanceSource).not.toContain("Tải tệp cho {slotKey}");

    const audioCheck = validateHeroMediaFile({
      name: "chill-theme.mp3",
      type: "audio/mpeg",
      size: 4 * 1024 * 1024,
    });
    expect(audioCheck).toEqual({
      ok: true,
      contentType: "audio/mpeg",
      detectedKind: "audio",
    });

    const zeroSlotSettings = {
      theme: DEFAULT_SITE_SETTINGS.theme,
      hero: DEFAULT_SITE_SETTINGS.hero,
      homepage_sections: DEFAULT_SITE_SETTINGS.homepage_sections,
      storefront_content: {
        ...DEFAULT_SITE_SETTINGS.storefront_content,
        showcase_title: "",
      },
      support: DEFAULT_SITE_SETTINGS.support,
      music_widget_enabled: false,
      character_slots: {
        gojo: {
          enabled: false,
          badge: "",
          label: "",
          cta_label: "",
          subtitle: "",
          href: "",
          media_url: null,
          media_type: "fallback" as const,
          poster_url: null,
        },
        sukuna: {
          enabled: false,
          badge: "",
          label: "",
          cta_label: "",
          subtitle: "",
          href: "",
          media_url: null,
          media_type: "fallback" as const,
          poster_url: null,
        },
        leon: {
          enabled: false,
          badge: "",
          label: "",
          cta_label: "",
          subtitle: "",
          href: "",
          media_url: null,
          media_type: "fallback" as const,
          poster_url: null,
        },
      },
    };
    expect(appearanceSettingsSchema.safeParse(zeroSlotSettings).success).toBe(true);

    const zeroHtml = renderToStaticMarkup(
      React.createElement(HeroShowcase, { slots: zeroSlotSettings.character_slots })
    );
    expect(zeroHtml).toBe("");

    const oneSlotHtml = renderToStaticMarkup(
      React.createElement(HeroShowcase, {
        slots: {
          ...zeroSlotSettings.character_slots,
          sukuna: {
            enabled: true,
            badge: "NHẠC NỀN",
            label: "Mix Lofi Gaming",
            cta_label: "Mở kho",
            subtitle: "Âm nhạc thư giãn khi xem sản phẩm",
            href: "/store",
            media_url: "https://cdn.example.com/audio/lofi.mp3",
            media_type: "audio",
            poster_url: null,
          },
        },
        eyebrow: "",
        title: "",
        description: "",
      })
    );
    expect(oneSlotHtml).toContain("max-w-4xl");
    expect(oneSlotHtml).toContain("Mix Lofi Gaming");
    expect(oneSlotHtml).toContain("NHẠC NỀN");
    expect(oneSlotHtml).toContain("Mở kho");
    expect(oneSlotHtml).toContain("Nghe nhạc");
    expect((oneSlotHtml.match(/<article/g) ?? []).length).toBe(1);

    const twoSlotHtml = renderToStaticMarkup(
      React.createElement(HeroShowcase, {
        slots: {
          ...zeroSlotSettings.character_slots,
          gojo: {
            enabled: true,
            label: "Video Showcase",
            subtitle: "Clip giới thiệu mod",
            href: "/store",
            media_url: "https://cdn.example.com/video/clip.mp4",
            media_type: "video",
            poster_url: null,
          },
          leon: {
            enabled: true,
            label: "Ảnh Banner Đẹp",
            subtitle: "",
            href: "",
            media_url: "https://cdn.example.com/img/banner.webp",
            media_type: "image",
            poster_url: null,
          },
        },
      })
    );
    expect(twoSlotHtml).toContain("sm:grid-cols-2");
    expect(twoSlotHtml).not.toContain("lg:grid-cols-3");
    expect(twoSlotHtml).toContain("Video Showcase");
    expect(twoSlotHtml).toContain("Ảnh Banner Đẹp");
    expect((twoSlotHtml.match(/<article/g) ?? []).length).toBe(2);

    const threeSlotHtml = renderToStaticMarkup(
      React.createElement(HeroShowcase, {
        slots: DEFAULT_SITE_SETTINGS.character_slots,
      })
    );
    expect(threeSlotHtml).toContain("lg:grid-cols-3");
    expect((threeSlotHtml.match(/<article/g) ?? []).length).toBe(3);
  });

  it("15. Delivers key_pool items in strict FIFO order without duplicates and supports unlimited fixed-link/content auto products", async () => {
    const ADMIN_FIFO_ID = "11111111-1111-4111-8111-111111111099";
    const KEY_POOL_PROD_ID = "22222222-2222-4222-8222-222222222091";
    const FIXED_AUTO_PROD_ID = "22222222-2222-4222-8222-222222222092";

    await asRole(db, "service_role", null, async () => {
      await db.query(
        `INSERT INTO auth.users (id, email, raw_user_meta_data)
         VALUES ($1, 'admin_fifo@users.hloimods.local', '{"username":"admin_fifo"}'::jsonb)
         ON CONFLICT (id) DO NOTHING`,
        [ADMIN_FIFO_ID]
      );
      await db.query(
        `UPDATE public.profiles SET username = 'admin_fifo', role = 'admin' WHERE id = $1`,
        [ADMIN_FIFO_ID]
      );
      await db.query(
        `INSERT INTO public.products (id, name, slug, price, is_visible, is_on_sale, product_mode, product_specs)
         VALUES ($1::uuid, 'FIFO Key Pool Tool', 'fifo-key-pool-tool', 10000, true, true, 'paid_auto', '{"auto_delivery_kind":"key_pool"}'::jsonb)`,
        [KEY_POOL_PROD_ID]
      );
      await db.query(
        `INSERT INTO public.products (
           id, name, slug, price, is_visible, is_on_sale, product_mode,
           download_url, download_visibility, free_public_code, product_specs
         )
         VALUES (
           $1::uuid, 'Fixed Auto Mod Pack', 'fixed-auto-mod-pack', 20000, true, true, 'paid_auto',
           'https://cdn.example.com/mod-pack.zip', 'buyers_only', 'PASS: HLOI-2026', '{"auto_delivery_kind":"fixed"}'::jsonb
         )`,
        [FIXED_AUTO_PROD_ID]
      );
    });

    // 1. Batch 1 import preserves order and drops in-batch duplicate FIFO-01 & empty lines
    const batch1Res = await asRole(db, "authenticated", ADMIN_FIFO_ID, async () => {
      const res = await db.query<{ payload: { submitted: number; inserted: number; skipped: number } }>(
        `SELECT public.admin_import_keys($1::uuid, $2::text[]) AS payload`,
        [KEY_POOL_PROD_ID, ["FIFO-01", "  FIFO-02 ", "FIFO-01", "", "FIFO-03"]]
      );
      return res.rows[0]?.payload;
    });
    expect(batch1Res).toEqual({
      product_id: KEY_POOL_PROD_ID,
      submitted: 4,
      inserted: 3,
      skipped: 1,
    });

    // 2. Batch 2 skips duplicates already present in product_keys and appends FIFO-04 after FIFO-03
    const batch2Res = await asRole(db, "authenticated", ADMIN_FIFO_ID, async () => {
      const res = await db.query<{ payload: { submitted: number; inserted: number; skipped: number } }>(
        `SELECT public.admin_import_keys($1::uuid, $2::text[]) AS payload`,
        [KEY_POOL_PROD_ID, ["FIFO-02", "FIFO-04", "FIFO-03"]]
      );
      return res.rows[0]?.payload;
    });
    expect(batch2Res).toEqual({
      product_id: KEY_POOL_PROD_ID,
      submitted: 3,
      inserted: 1,
      skipped: 2,
    });

    // 3. Purchase qty 2 then qty 2 -> strict top-to-bottom FIFO delivery without duplicates
    const buy1 = await asRole(db, "authenticated", USER_1_ID, async () => {
      const res = await db.query<{ payload: { order_id: string; status: string } }>(
        `SELECT public.purchase_product($1::uuid, 2, 'idem-fifo-1', NULL, NULL, '{}'::jsonb) AS payload`,
        [KEY_POOL_PROD_ID]
      );
      return res.rows[0]?.payload;
    });
    expect(buy1?.status).toBe("completed");
    const keys1 = await asRole(db, "authenticated", USER_1_ID, async () => {
      const res = await db.query<{ key_value: string }>(
        `SELECT key_value FROM public.get_my_order_keys($1::uuid)`,
        [buy1?.order_id]
      );
      return res.rows.map((r) => r.key_value);
    });
    expect(keys1).toEqual(["FIFO-01", "FIFO-02"]);

    const buy2 = await asRole(db, "authenticated", USER_1_ID, async () => {
      const res = await db.query<{ payload: { order_id: string; status: string } }>(
        `SELECT public.purchase_product($1::uuid, 2, 'idem-fifo-2', NULL, NULL, '{}'::jsonb) AS payload`,
        [KEY_POOL_PROD_ID]
      );
      return res.rows[0]?.payload;
    });
    expect(buy2?.status).toBe("completed");
    const keys2 = await asRole(db, "authenticated", USER_1_ID, async () => {
      const res = await db.query<{ key_value: string }>(
        `SELECT key_value FROM public.get_my_order_keys($1::uuid)`,
        [buy2?.order_id]
      );
      return res.rows.map((r) => r.key_value);
    });
    expect(keys2).toEqual(["FIFO-03", "FIFO-04"]);

    // 4. Fixed-link/content auto product hides private payload pre-purchase & completes infinitely
    const pubFixed = await asRole(db, "anon", null, async () => {
      const res = await db.query<{
        in_stock: boolean;
        public_download_url: string | null;
        free_direct_code: string | null;
      }>(
        `SELECT in_stock, public_download_url, free_direct_code
         FROM public.products_public WHERE id = $1::uuid`,
        [FIXED_AUTO_PROD_ID]
      );
      return res.rows[0];
    });
    expect(pubFixed).toEqual({
      in_stock: true,
      public_download_url: null,
      free_direct_code: null,
    });

    const fixedBuy1 = await asRole(db, "authenticated", USER_1_ID, async () => {
      const res = await db.query<{
        payload: { order_id: string; status: string; is_preorder: boolean };
      }>(
        `SELECT public.purchase_product($1::uuid, 1, 'idem-fixed-1', NULL, NULL, '{}'::jsonb) AS payload`,
        [FIXED_AUTO_PROD_ID]
      );
      return res.rows[0]?.payload;
    });
    const fixedBuy2 = await asRole(db, "authenticated", USER_1_ID, async () => {
      const res = await db.query<{
        payload: { order_id: string; status: string; is_preorder: boolean };
      }>(
        `SELECT public.purchase_product($1::uuid, 1, 'idem-fixed-2', NULL, NULL, '{}'::jsonb) AS payload`,
        [FIXED_AUTO_PROD_ID]
      );
      return res.rows[0]?.payload;
    });
    expect(fixedBuy1?.status).toBe("completed");
    expect(fixedBuy1?.is_preorder).toBe(false);
    expect(fixedBuy2?.status).toBe("completed");
    expect(fixedBuy2?.is_preorder).toBe(false);

    const fixedOrdersCheck = await asRole(db, "service_role", null, async () => {
      const ordersRes = await db.query<{
        status: string;
        admin_delivery_note: string | null;
        snap_dl: string | null;
      }>(
        `SELECT status, admin_delivery_note, product_snapshot ->> 'download_url' AS snap_dl
         FROM public.orders WHERE id IN ($1::uuid, $2::uuid)`,
        [fixedBuy1?.order_id, fixedBuy2?.order_id]
      );
      const prodRes = await db.query<{ sold_count: number }>(
        `SELECT sold_count FROM public.products WHERE id = $1::uuid`,
        [FIXED_AUTO_PROD_ID]
      );
      return { orders: ordersRes.rows, soldCount: prodRes.rows[0]?.sold_count };
    });
    expect(fixedOrdersCheck.orders).toEqual([
      {
        status: "completed",
        admin_delivery_note: "PASS: HLOI-2026",
        snap_dl: "https://cdn.example.com/mod-pack.zip",
      },
      {
        status: "completed",
        admin_delivery_note: "PASS: HLOI-2026",
        snap_dl: "https://cdn.example.com/mod-pack.zip",
      },
    ]);
    expect(fixedOrdersCheck.soldCount).toBe(2);

    // 5. App-level importProductKeysAction preserves exact order + monotonic timestamps without duplicates
    let insertedRows: Array<Record<string, unknown>> = [];
    vi.spyOn(authGuards, "requirePermission").mockResolvedValue({
      userId: ADMIN_FIFO_ID,
      username: "admin_fifo",
      email: "admin_fifo@users.hloimods.local",
      profile: {
        id: ADMIN_FIFO_ID,
        username: "admin_fifo",
        email: "admin_fifo@users.hloimods.local",
        full_name: "admin_fifo",
        avatar_url: null,
        role: "admin",
        staff_permissions: {},
        balance: 0,
        is_banned: false,
        banned_reason: null,
        created_at: "2026-12-01T00:00:00Z",
        updated_at: "2026-12-01T00:00:00Z",
      },
    });
    vi.spyOn(supabaseAdmin, "tryCreateAdminClient").mockReturnValue(null);
    vi.spyOn(supabaseServer, "tryCreateClient").mockResolvedValue({
      from: (table: string) => {
        if (table === "product_keys") {
          return {
            select: () => ({
              eq: async () => ({
                data: [
                  { key_value: "FIFO-EXISTING", created_at: "2026-12-03T00:00:00.000Z" },
                ],
                error: null,
              }),
            }),
            insert: async (rows: Array<Record<string, unknown>>) => {
              insertedRows = rows;
              return { error: null };
            },
          };
        }
        if (table === "admin_audit_logs") {
          return { insert: async () => ({ error: null }) };
        }
        return {};
      },
    } as never);

    try {
      const importRes = await importProductKeysAction({
        productId: KEY_POOL_PROD_ID,
        rawKeys: "FIFO-EXISTING\nSEQ-1\nSEQ-2\nSEQ-1\nSEQ-3",
      });
      expect(importRes.ok).toBe(true);
      expect(insertedRows.map((r) => r.key_value)).toEqual([
        "SEQ-1",
        "SEQ-2",
        "SEQ-3",
      ]);
      const t0 = Date.parse(String(insertedRows[0]?.created_at ?? ""));
      const t1 = Date.parse(String(insertedRows[1]?.created_at ?? ""));
      const t2 = Date.parse(String(insertedRows[2]?.created_at ?? ""));
      expect(t0).toBeLessThan(t1);
      expect(t1).toBeLessThan(t2);
    } finally {
      vi.restoreAllMocks();
    }

    // 6. Storefront & Invoice SSR for fixed auto product (never shows "Đặt trước", shows .TXT & Copy link)
    const sampleFixedPublic: ProductPublic = {
      id: FIXED_AUTO_PROD_ID,
      category_id: null,
      name: "Fixed Auto Mod Pack",
      slug: "fixed-auto-mod-pack",
      short_description: "Link cố định tự động",
      description: "",
      price: 20_000,
      original_price: null,
      thumbnail_url: "/media/demo.png",
      gallery_urls: [],
      badge_text: null,
      is_featured: false,
      is_visible: true,
      is_on_sale: true,
      is_demo: false,
      sort_order: 1,
      sold_count: 2,
      available_keys: 0,
      in_stock: true,
      created_at: "2026-12-01T00:00:00Z",
      updated_at: "2026-12-01T00:00:00Z",
      avg_rating: 5,
      review_count: 1,
      product_mode: "paid_auto",
      bypass_url: null,
      free_instruction: "",
      free_direct_code: null,
      operational_status: "working",
      version_label: "v1.0",
      download_visibility: "buyers_only",
      public_download_url: null,
      warranty_label: "",
      pre_purchase_note: "",
      variant_group: null,
      variant_label: "",
      variant_sort_order: 0,
      hide_from_store_grid: false,
      service_fields: [],
      sla_hours: null,
      sla_label: "",
      volume_tiers: [],
      allow_preorder: true,
      flash_sale_price: null,
      flash_sale_ends_at: null,
      low_stock_threshold: 3,
      product_specs: { auto_delivery_kind: "fixed" },
    };

    const cardHtml = renderToStaticMarkup(
      React.createElement(ProductCard, { product: sampleFixedPublic })
    );
    expect(cardHtml).toContain("Giao tự động");
    expect(cardHtml).not.toContain("Đặt trước");

    const statusHtml = renderToStaticMarkup(
      React.createElement(StatusBoardClient, {
        products: [sampleFixedPublic],
        categories: [],
      })
    );
    expect(statusHtml).toContain("Giao tự động");
    expect(statusHtml).not.toContain("Đặt trước");

    const fixedOrder: Order = {
      id: "ord-fixed-11",
      order_code: "HLOI-20261203-FIX1",
      user_id: USER_1_ID,
      product_id: FIXED_AUTO_PROD_ID,
      quantity: 1,
      unit_price: 20000,
      subtotal_amount: 20000,
      discount_amount: 0,
      coupon_id: null,
      coupon_code: null,
      total_amount: 20000,
      status: "completed",
      fulfillment_mode: "auto",
      customer_note: "",
      admin_delivery_note: "PASS: HLOI-2026",
      approved_at: "2026-12-03T10:00:00Z",
      approved_by: null,
      idempotency_key: "idem-fixed-11",
      product_snapshot: {
        id: FIXED_AUTO_PROD_ID,
        name: "Fixed Auto Mod Pack",
        slug: "fixed-auto-mod-pack",
        download_url: "https://cdn.example.com/mod-pack.zip",
      },
      refund_reason: null,
      refunded_at: null,
      refunded_by: null,
      batch_code: null,
      service_inputs: {},
      sla_deadline_at: null,
      started_at: null,
      started_by: null,
      is_preorder: false,
      created_at: "2026-12-03T10:00:00Z",
      updated_at: "2026-12-03T10:00:00Z",
    };

    const fixedInvoiceHtml = renderToStaticMarkup(
      React.createElement(OrderInvoiceClient, {
        order: fixedOrder,
        buyerEmail: "@king_hloi",
        keys: [],
        keysError: null,
      })
    );
    expect(fixedInvoiceHtml).toContain("Tải file .TXT");
    expect(fixedInvoiceHtml).toContain("Copy link");
    expect(fixedInvoiceHtml).toContain("https://cdn.example.com/mod-pack.zip");
    expect(fixedInvoiceHtml).toContain("PASS: HLOI-2026");
  });

  it("16. v11.4 Multi-format delivery, finite stock_limit + refund restoration, 2-step manual deposit + rejection bell inbox & pruning", async () => {
    // 1. Multi-format payload round-trip & SSR rendering (never exposes raw marker JSON)
    const encodedNote = encodeStructuredDeliveryPayload({
      text: "Huong dan su dung chi tiet",
      images: ["https://cdn.example.com/proof-1.webp"],
      files: [{ url: "https://cdn.example.com/pack-v2.zip", name: "pack-v2.zip" }],
    });
    expect(encodedNote).toContain("[[HLOI_ATTACHMENTS_V1:");

    const parsedNote = parseStructuredDeliveryPayload(encodedNote);
    expect(parsedNote.text).toBe("Huong dan su dung chi tiet");
    expect(parsedNote.images).toEqual(["https://cdn.example.com/proof-1.webp"]);
    expect(parsedNote.files).toEqual([
      { url: "https://cdn.example.com/pack-v2.zip", name: "pack-v2.zip" },
    ]);

    expect(classifySingleDeliveredItem("https://cdn.example.com/screen.png")).toEqual({
      kind: "image",
      value: "https://cdn.example.com/screen.png",
    });
    expect(
      classifySingleDeliveredItem(
        formatFileLineToken("https://cdn.example.com/config.zip", "config.zip")
      )
    ).toEqual({
      kind: "file",
      value: "https://cdn.example.com/config.zip",
      fileName: "config.zip",
    });
    expect(classifySingleDeliveredItem("KEY-999-888")).toEqual({
      kind: "text",
      value: "KEY-999-888",
    });

    const panelHtml = renderToStaticMarkup(
      React.createElement(OrderInlineDeliveryPanel, {
        entry: {
          orderCode: "HLOI-V114-DELIV",
          productName: "Dịch vụ Thủ công",
          variantLabel: null,
          quantity: 1,
          downloadUrl: null,
          adminDeliveryNote: encodedNote,
          serviceInputs: [],
          keys: [
            {
              key_id: "k-img-1",
              key_value: "https://cdn.example.com/screen.png",
              status: "sold",
              sold_at: "2026-12-03T10:00:00Z",
              revoked_at: null,
            },
          ],
        },
      })
    );
    expect(panelHtml).toContain("Huong dan su dung chi tiet");
    expect(panelHtml).toContain("proof-1.webp");
    expect(panelHtml).toContain("pack-v2.zip");
    expect(panelHtml).not.toContain("[[HLOI_ATTACHMENTS_V1:");

    // 2. DB 0018: Finite stock_limit on paid_manual & fixed auto + restoration on refund + 9-digit deposit + rejection notification + pruning
    const ADMIN_V114_ID = "88888888-8888-4888-8888-888888888001";
    const MANUAL_STOCK_PROD_ID = "88888888-8888-4888-8888-888888888010";
    const FIXED_STOCK_PROD_ID = "88888888-8888-4888-8888-888888888011";

    await asRole(db, "service_role", null, async () => {
      await db.query(
        `INSERT INTO auth.users (id, email, raw_user_meta_data)
         VALUES ($1, 'admin114@users.hloimods.local', '{"username":"admin114"}'::jsonb)
         ON CONFLICT (id) DO NOTHING`,
        [ADMIN_V114_ID]
      );
      await db.query(
        `UPDATE public.profiles SET username = 'admin114', role = 'admin', balance = 500000 WHERE id = $1`,
        [ADMIN_V114_ID]
      );
      await db.query(
        `UPDATE public.profiles SET balance = 500000 WHERE id = $1`,
        [USER_1_ID]
      );
      await db.query(
        `INSERT INTO public.products (id, name, slug, price, is_visible, is_on_sale, product_mode, stock_limit)
         VALUES
           ($1::uuid, 'Manual Finite Slot', 'manual-finite-slot', 20000, true, true, 'paid_manual', 2),
           ($2::uuid, 'Fixed Auto Finite', 'fixed-auto-finite', 15000, true, true, 'paid_auto', 1)`,
        [MANUAL_STOCK_PROD_ID, FIXED_STOCK_PROD_ID]
      );
      await db.query(
        `UPDATE public.products
         SET product_specs = '{"auto_delivery_kind":"fixed"}'::jsonb,
             free_public_code = 'PASS-FIXED-888'
         WHERE id = $1::uuid`,
        [FIXED_STOCK_PROD_ID]
      );
    });

    // Public view exposes stock_limit
    const viewRow = await asRole(db, "anon", null, async () => {
      const res = await db.query<{ stock_limit: number | null; available_keys: number }>(
        `SELECT stock_limit, available_keys FROM public.products_public WHERE id = $1::uuid`,
        [MANUAL_STOCK_PROD_ID]
      );
      return res.rows[0];
    });
    expect(viewRow?.stock_limit).toBe(2);
    expect(
      getRemainingStockLimit({
        product_mode: "paid_manual",
        stock_limit: viewRow?.stock_limit ?? null,
        product_specs: {},
      })
    ).toBe(2);

    // Purchase all 2 manual slots
    const manualBuyRes = await asRole(db, "authenticated", USER_1_ID, async () => {
      const res = await db.query<{ res: { order_id: string; order_code: string; status: string } }>(
        `SELECT public.purchase_product($1::uuid, 2, 'idem-v114-manual-1', 'UID 991122', NULL, '{}'::jsonb) AS res`,
        [MANUAL_STOCK_PROD_ID]
      );
      return res.rows[0]?.res;
    });
    expect(manualBuyRes?.status).toBe("pending_approval");

    // Exhausted stock_limit rejects next purchase
    await expect(
      asRole(db, "authenticated", USER_1_ID, async () => {
        await db.query(
          `SELECT public.purchase_product($1::uuid, 1, 'idem-v114-manual-2', '', NULL, '{}'::jsonb)`,
          [MANUAL_STOCK_PROD_ID]
        );
      })
    ).rejects.toThrow(/OUT_OF_STOCK/);

    // Admin refund restores manual stock_limit back to 2
    await asRole(db, "authenticated", ADMIN_V114_ID, async () => {
      await db.query(
        `SELECT public.admin_refund_order($1::uuid, 'Khach yeu cau huy don hop le', false)`,
        [manualBuyRes?.order_id]
      );
    });
    const restoredStock = await asRole(db, "anon", null, async () => {
      const res = await db.query<{ stock_limit: number }>(
        `SELECT stock_limit FROM public.products_public WHERE id = $1::uuid`,
        [MANUAL_STOCK_PROD_ID]
      );
      return res.rows[0]?.stock_limit;
    });
    expect(restoredStock).toBe(2);

    // Finite fixed auto enforces stock_limit = 1
    const fixedBuy = await asRole(db, "authenticated", USER_1_ID, async () => {
      const res = await db.query<{ res: { status: string; order_code: string } }>(
        `SELECT public.purchase_product($1::uuid, 1, 'idem-v114-fixed-1', '', NULL, '{}'::jsonb) AS res`,
        [FIXED_STOCK_PROD_ID]
      );
      return res.rows[0]?.res;
    });
    expect(fixedBuy?.status).toBe("completed");
    await expect(
      asRole(db, "authenticated", USER_1_ID, async () => {
        await db.query(
          `SELECT public.purchase_product($1::uuid, 1, 'idem-v114-fixed-2', '', NULL, '{}'::jsonb)`,
          [FIXED_STOCK_PROD_ID]
        );
      })
    ).rejects.toThrow(/OUT_OF_STOCK/);

    // Valid 9-digit draft code from VietQR preview is preserved identically on submit
    const draftDeposit = await asRole(db, "authenticated", USER_1_ID, async () => {
      const res = await db.query<{
        dep: { id: string; transfer_note: string; user_note: string; amount: number };
      }>(
        `SELECT public.create_manual_deposit_request(100000, '738291045') AS dep`
      );
      return res.rows[0]?.dep;
    });
    expect(draftDeposit?.transfer_note).toBe("738291045");
    expect(draftDeposit?.user_note).toBe("738291045");

    // Admin rejects manual deposit -> emits notification with reason & preserves balance
    const balBeforeReject = await asRole(db, "service_role", null, async () => {
      const res = await db.query<{ balance: number }>(
        `SELECT balance FROM public.profiles WHERE id = $1`,
        [USER_1_ID]
      );
      return Number(res.rows[0]?.balance ?? 0);
    });

    await asRole(db, "authenticated", ADMIN_V114_ID, async () => {
      await db.query(
        `SELECT public.admin_reject_manual_deposit($1::uuid, 'Chua nhan duoc tien tren sao ke ngan hang.')`,
        [draftDeposit?.id]
      );
    });

    const balAfterReject = await asRole(db, "service_role", null, async () => {
      const res = await db.query<{ balance: number }>(
        `SELECT balance FROM public.profiles WHERE id = $1`,
        [USER_1_ID]
      );
      return Number(res.rows[0]?.balance ?? 0);
    });
    expect(balAfterReject).toBe(balBeforeReject);

    const rejNotifs = await asRole(db, "authenticated", USER_1_ID, async () => {
      const res = await db.query<{ kind: string; title: string; body: string }>(
        `SELECT kind, title, body FROM public.user_notifications
         WHERE user_id = $1 AND kind = 'deposit'
         ORDER BY created_at DESC LIMIT 1`,
        [USER_1_ID]
      );
      return res.rows;
    });
    expect(rejNotifs[0]?.title).toContain("không được duyệt");
    expect(rejNotifs[0]?.body).toContain("Chua nhan duoc tien tren sao ke ngan hang.");

    // Pruning caps notifications per user cleanly at 30
    await asRole(db, "service_role", null, async () => {
      for (let i = 0; i < 36; i += 1) {
        await db.query(
          `INSERT INTO public.user_notifications (user_id, kind, title, body, href)
           VALUES ($1, 'system', $2, 'test', '/orders')`,
          [USER_1_ID, `Notice ${i}`]
        );
      }
      await db.query(`SELECT public.prune_lean_free_tier_data($1::uuid)`, [USER_1_ID]);
      const countRes = await db.query<{ total: string }>(
        `SELECT COUNT(*)::text AS total FROM public.user_notifications WHERE user_id = $1`,
        [USER_1_ID]
      );
      expect(Number(countRes.rows[0]?.total ?? 0)).toBeLessThanOrEqual(30);
    });

    // 3. UI SSR checks for NotificationBell & DepositClient rejection reason
    const bellHtml = renderToStaticMarkup(
      React.createElement(NotificationBell, {
        initialNotifications: [
          {
            id: "notif-rej-1",
            user_id: USER_1_ID,
            kind: "deposit",
            title: "Yêu cầu nạp 100.000 ₫ không được duyệt",
            body: "Chưa nhận được tiền trên sao kê.",
            href: "/deposit",
            is_read: false,
            created_at: "2026-12-03T12:00:00Z",
          },
        ],
      })
    );
    expect(bellHtml).toContain("Thông báo tài khoản");

    const rejectedDepositHtml = renderToStaticMarkup(
      React.createElement(DepositClient, {
        initialBalance: 50_000,
        minAmount: 10_000,
        maxAmount: 10_000_000,
        zalopayConfigured: false,
        bankWebhookConfigured: false,
        bankInfo: { ...DEFAULT_BANK_INFO_SETTINGS, enabled: true },
        initialDeposits: [
          {
            id: "dep-rej-ui-1",
            user_id: USER_1_ID,
            provider: "manual_bank",
            amount: 100_000,
            requested_amount: 100_000,
            status: "failed",
            app_trans_id: "HLOINAP-TEST01",
            zp_trans_id: null,
            order_url: null,
            qr_code: null,
            raw_callback: null,
            error_note: "Sai nội dung chuyển khoản",
            transfer_note: "738291045",
            user_note: "738291045",
            reviewed_by: null,
            reviewed_at: "2026-12-03T12:00:00Z",
            expires_at: "2026-12-03T12:30:00Z",
            paid_at: null,
            last_queried_at: null,
            created_at: "2026-12-03T11:50:00Z",
            updated_at: "2026-12-03T12:00:00Z",
          },
        ],
      })
    );
    expect(rejectedDepositHtml).toContain("Tôi đã chuyển khoản — Gửi Admin duyệt");
    expect(rejectedDepositHtml).toContain("Sai nội dung chuyển khoản");
  });
});
