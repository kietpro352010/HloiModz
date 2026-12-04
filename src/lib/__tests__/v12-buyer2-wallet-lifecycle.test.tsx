import fs from "node:fs";
import path from "node:path";
import { PGlite } from "@electric-sql/pglite";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import {
  afterAll,
  afterEach,
  beforeAll,
  describe,
  expect,
  it,
  vi,
} from "vitest";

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
  notFound: vi.fn(() => {
    throw new Error("NEXT_NOT_FOUND");
  }),
  useRouter: () => ({
    push: vi.fn(),
    replace: vi.fn(),
    refresh: vi.fn(),
  }),
  usePathname: () => "/orders",
  useSearchParams: () => new URLSearchParams(),
}));

vi.mock("next/headers", () => ({
  headers: async () => new Headers({ "x-forwarded-for": "198.51.100.77" }),
  cookies: async () => ({ getAll: () => [] }),
}));

import {
  confirmManualDepositTransferredAction,
  createWithdrawalRequestAction,
} from "@/app/(member)/deposit/actions";
import { roundUpRequestedDepositAmount } from "@/app/(member)/deposit/page";
import {
  cancelOverdueServiceOrderAction,
  resetOrderKeyHwidAction,
} from "@/app/(member)/orders/[code]/actions";
import { replyTicketAction } from "@/app/(member)/tickets/actions";
import {
  deleteDraftTicketImageAction,
  uploadTicketImageAction,
} from "@/app/(member)/tickets/upload-action";
import { AccountProfileForm } from "@/components/member/AccountProfileForm";
import { DepositClient } from "@/components/member/DepositClient";
import { LibraryClient } from "@/components/member/LibraryClient";
import { LiveTotpBadge } from "@/components/member/LiveTotpBadge";
import {
  BulkOrderKeysDownloadButton,
  OrderInlineDeliveryPanel,
  buildOrderTxtContent,
  type OrderDeliveryVaultEntry,
} from "@/components/member/OrderInlineDeliveryPanel";
import {
  OrderInvoiceClient,
  type OrderInvoiceClientProps,
} from "@/components/member/OrderInvoiceClient";
import { SlaCountdownBadge } from "@/components/member/SlaCountdownBadge";
import { WithdrawalTabSection } from "@/components/member/WithdrawalTabSection";
import {
  NotificationBell,
  sanitizeNotificationHref,
} from "@/components/shared/NotificationBell";
import * as authGuards from "@/lib/auth/guards";
import * as storeCatalog from "@/lib/catalog/store-catalog";
import * as adminAlerts from "@/lib/notifications/admin-alerts";
import * as supabaseAdmin from "@/lib/supabase/admin";
import * as supabaseServer from "@/lib/supabase/server";
import type {
  Deposit,
  Order,
  OrderKeyRow,
  Profile,
  UserNotification,
} from "@/lib/supabase/types";
import { parseStructuredCredential } from "@/lib/utils/credential-format";
import {
  MAX_DELIVERY_FILES,
  MAX_DELIVERY_IMAGES,
  encodeStructuredDeliveryPayload,
  formatFileLineToken,
  isSafeDeliveryAssetUrl,
  parseStructuredDeliveryPayload,
  validateStructuredDeliveryPayload,
} from "@/lib/utils/delivery-payload";
import {
  PRIVATE_VAULT_BUCKET,
  buildPrivateVaultReferenceUrl,
  extractOwnedTicketVaultPath,
  extractPrivateVaultObjectPath,
  signOrderKeysAssets,
  signPrivateVaultAssetUrl,
  signStructuredDeliveryNoteAssets,
} from "@/lib/utils/private-vault";
import * as rateLimit from "@/lib/utils/rate-limit";
import { extractBase32TotpSecret, generateTotpCode } from "@/lib/utils/totp";
import { profileUpdateSchema } from "@/lib/validation/payment";
import { DEFAULT_BANK_INFO_SETTINGS } from "@/lib/validation/settings";

const ROOT = process.cwd();
const SUPABASE_TEST_ORIGIN = "https://hloimods-vault.supabase.co";
const ATTACHMENT_MARKER_PREFIX = "[[HLOI_ATTACHMENTS_V1:";

function buildMockAuthContext(
  userId: string,
  email: string,
  username: string
): authGuards.AuthContext {
  const profile: Profile = {
    id: userId,
    username,
    email,
    full_name: "Buyer Test",
    avatar_url: null,
    role: "member",
    staff_permissions: {},
    balance: 100_000,
    bonus_balance: 0,
    is_banned: false,
    banned_reason: null,
    created_at: "2026-12-04T00:00:00.000Z",
    updated_at: "2026-12-04T00:00:00.000Z",
  };
  return { userId, email, username, profile };
}

function buildAllowedRateLimit(): rateLimit.RateLimitResult {
  return {
    allowed: true,
    remaining: 5,
    resetAt: new Date(Date.now() + 60_000),
    source: "memory",
  };
}

const OWNER_ADMIN_ID = "77777777-1111-4111-8111-111111111001";
const BUYER_USER_ID = "77777777-1111-4111-8111-111111111002";
const OTHER_BUYER_ID = "77777777-1111-4111-8111-111111111003";

const HWID_AUTO_PROD_ID = "66666666-2222-4222-8222-222222222001";
const MANUAL_VAULT_PROD_ID = "66666666-2222-4222-8222-222222222002";
const SLA_SERVICE_PROD_ID = "66666666-2222-4222-8222-222222222003";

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

function extractNodeText(node: React.ReactNode): string {
  if (node === null || node === undefined || typeof node === "boolean") {
    return "";
  }
  if (typeof node === "string" || typeof node === "number") {
    return String(node);
  }
  if (Array.isArray(node)) {
    return node.map(extractNodeText).join("");
  }
  if (React.isValidElement<{ children?: React.ReactNode }>(node)) {
    return extractNodeText(node.props.children);
  }
  return "";
}

function findButtonOnClickByLabel(
  node: React.ReactNode,
  labelSubstring: string
): (() => void) | null {
  if (node === null || node === undefined || typeof node === "boolean") {
    return null;
  }
  if (Array.isArray(node)) {
    for (const child of node) {
      const found = findButtonOnClickByLabel(child, labelSubstring);
      if (found) return found;
    }
    return null;
  }
  if (
    React.isValidElement<{
      children?: React.ReactNode;
      onClick?: () => void;
    }>(node)
  ) {
    if (
      node.type === "button" &&
      typeof node.props.onClick === "function" &&
      extractNodeText(node.props.children).includes(labelSubstring)
    ) {
      return node.props.onClick;
    }
    return findButtonOnClickByLabel(node.props.children, labelSubstring);
  }
  return null;
}

async function captureDownloadedBlob(trigger: () => void): Promise<{
  downloadName: string;
  mimeType: string;
  content: string;
  revokedUrl: string | null;
}> {
  let capturedBlob: Blob | null = null;
  let downloadName = "";
  let revokedUrl: string | null = null;

  const originalCreateObjectURL = URL.createObjectURL;
  const originalRevokeObjectURL = URL.revokeObjectURL;
  const hadDocument = "document" in globalThis;
  const originalDocument = (globalThis as { document?: unknown }).document;

  URL.createObjectURL = ((obj: Blob) => {
    capturedBlob = obj;
    return "blob:hloi-mods-test-invoice";
  }) as typeof URL.createObjectURL;
  URL.revokeObjectURL = ((u: string) => {
    revokedUrl = u;
  }) as typeof URL.revokeObjectURL;

  const fakeAnchor = {
    href: "",
    download: "",
    click() {
      downloadName = this.download;
    },
    remove() {
      // no-op
    },
  };

  Object.defineProperty(globalThis, "document", {
    configurable: true,
    writable: true,
    value: {
      createElement: (tag: string) => {
        if (tag === "a") return fakeAnchor;
        return {};
      },
      body: {
        appendChild: () => fakeAnchor,
      },
    },
  });

  try {
    trigger();
    if (!capturedBlob) {
      throw new Error("Expected Blob download to be triggered.");
    }
    const blobInstance = capturedBlob as Blob;
    const content = await blobInstance.text();
    return {
      downloadName,
      mimeType: blobInstance.type,
      content,
      revokedUrl,
    };
  } finally {
    URL.createObjectURL = originalCreateObjectURL;
    URL.revokeObjectURL = originalRevokeObjectURL;
    if (hadDocument) {
      Object.defineProperty(globalThis, "document", {
        configurable: true,
        writable: true,
        value: originalDocument,
      });
    } else {
      delete (globalThis as { document?: unknown }).document;
    }
  }
}

function buildBaseOrder(overrides: Partial<Order> = {}): Order {
  return {
    id: "55555555-3333-4333-8333-333333333001",
    order_code: "HLM-20261204-7788",
    batch_code: "BATCH-VIP-99",
    user_id: BUYER_USER_ID,
    product_id: MANUAL_VAULT_PROD_ID,
    product_snapshot: {
      name: "Gói Mod Pro AimLock",
      slug: "goi-mod-pro-aimlock",
      price: 100_000,
      variant_label: "VIP 30 Ngày",
      version_label: "v12.0",
      warranty_label: "Bảo hành 30 ngày",
      download_url: "https://cdn.hloimods.vn/loaders/pro-loader.zip",
    },
    quantity: 1,
    unit_price: 100_000,
    subtotal_amount: 100_000,
    discount_amount: 20_000,
    coupon_id: null,
    coupon_code: "VIP20K",
    total_amount: 80_000,
    cash_paid: 50_000,
    bonus_paid: 30_000,
    status: "completed",
    fulfillment_mode: "manual",
    is_preorder: false,
    service_inputs: {
      "UID Game": "8899001122",
      "Máy chủ": "VN-Rank",
    },
    sla_deadline_at: null,
    customer_note: "Giao buổi tối giúp mình nhé",
    admin_delivery_note: "Đã kích hoạt thành công gói VIP 30 ngày.",
    idempotency_key: "idem-order-buyer2-base",
    started_by: null,
    started_at: null,
    approved_by: OWNER_ADMIN_ID,
    approved_at: "2026-12-04T10:15:00.000Z",
    refunded_by: null,
    refunded_at: null,
    refund_reason: null,
    created_at: "2026-12-04T10:00:00.000Z",
    updated_at: "2026-12-04T10:15:00.000Z",
    ...overrides,
  };
}

describe("v12.0 Buyer-2 Wallet, VietQR, TOTP/HWID, Private-Vault, Invoices, SLA & Tickets Lifecycle", () => {
  let db: PGlite;
  const originalSupabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;

  beforeAll(async () => {
    process.env.NEXT_PUBLIC_SUPABASE_URL = SUPABASE_TEST_ORIGIN;
    db = await setupFullPGliteWithStorage();

    await asRole(db, "service_role", null, async () => {
      await db.query(
        `INSERT INTO auth.users (id, email, raw_user_meta_data) VALUES
          ($1, 'owner@users.hloimods.local', '{"username":"owner_root"}'::jsonb),
          ($2, 'buyer2@users.hloimods.local', '{"username":"buyer_loyal"}'::jsonb),
          ($3, 'other@users.hloimods.local', '{"username":"buyer_other"}'::jsonb)`,
        [OWNER_ADMIN_ID, BUYER_USER_ID, OTHER_BUYER_ID]
      );

      await db.query(
        `UPDATE public.profiles SET role = 'admin', username = 'owner_root' WHERE id = $1`,
        [OWNER_ADMIN_ID]
      );
      await db.query(
        `UPDATE public.profiles SET username = 'buyer_loyal', balance = 500000, bonus_balance = 0 WHERE id = $1`,
        [BUYER_USER_ID]
      );
      await db.query(
        `UPDATE public.profiles SET username = 'buyer_other', balance = 100000, bonus_balance = 0 WHERE id = $1`,
        [OTHER_BUYER_ID]
      );

      await db.query(
        `INSERT INTO public.products (
           id, name, slug, short_description, description, price,
           is_visible, is_on_sale, product_mode, operational_status, product_specs
         ) VALUES
         (
           $1, 'Key Mod HWID Lock', 'key-mod-hwid-lock', 'Tự động giao key kèm khóa HWID',
           'Chi tiết sản phẩm khóa thiết bị', 50000, true, true, 'paid_auto', 'working',
           '{"hwid_lock_enabled": true}'::jsonb
         ),
         (
           $2, 'Tài Khoản VIP Thủ Công', 'tai-khoan-vip-thu-cong', 'Giao qua hộp thư bảo mật',
           'Chi tiết sản phẩm thủ công', 100000, true, true, 'paid_manual', 'working',
           '{}'::jsonb
         ),
         (
           $3, 'Dịch Vụ Cày Rank Cam Kết SLA', 'dich-vu-cay-rank-sla', 'Hoàn 100% nếu trễ SLA',
           'Chi tiết dịch vụ SLA', 80000, true, true, 'service', 'working',
           '{}'::jsonb
         )`,
        [HWID_AUTO_PROD_ID, MANUAL_VAULT_PROD_ID, SLA_SERVICE_PROD_ID]
      );

      await db.query(
        `UPDATE public.products
         SET service_fields = '[{"id":"uid","label":"UID Game","required":true}]'::jsonb,
             sla_hours = 1,
             stock_limit = 3
         WHERE id = $1`,
        [SLA_SERVICE_PROD_ID]
      );

      await db.query(
        `INSERT INTO public.product_keys (product_id, key_value, status)
         VALUES ($1, 'HLOI-HWID-KEY-0001', 'available')`,
        [HWID_AUTO_PROD_ID]
      );
    });
  });

  afterEach(() => {
    revalidatePathMock.mockReset();
    vi.restoreAllMocks();
    process.env.NEXT_PUBLIC_SUPABASE_URL = SUPABASE_TEST_ORIGIN;
  });

  afterAll(async () => {
    if (originalSupabaseUrl === undefined) {
      delete process.env.NEXT_PUBLIC_SUPABASE_URL;
    } else {
      process.env.NEXT_PUBLIC_SUPABASE_URL = originalSupabaseUrl;
    }
    await db.close();
  });

  it("1. Executes RFC 6238 Web Crypto SHA-1 TOTP test vectors, otpauth:// extraction & structured 2FA credentials", async () => {
    // Official RFC 6238 SHA-1 secret: ASCII "12345678901234567890" => Base32 "GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ"
    const rfcSecret = "GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ";
    expect(
      extractBase32TotpSecret(
        `otpauth://totp/HLoiMods:buyer2@hloimods.vn?secret=${rfcSecret.toLowerCase()}====&issuer=HLoiMods`
      )
    ).toBe(rfcSecret);
    expect(extractBase32TotpSecret("jbsw y3dp-ehpk 3pxp====")).toBe(
      "JBSWY3DPEHPK3PXP"
    );

    // Reject non-Base32 backup codes (digits 0, 1, 8, 9) and short tokens
    expect(extractBase32TotpSecret("1234-5678-9012-3456")).toBeNull();
    expect(extractBase32TotpSecret("JBSWY3DP")).toBeNull();
    expect(
      extractBase32TotpSecret("otpauth://hotp/HLoiMods:user?secret=JBSWY3DPEHPK3PXP")
    ).toBeNull();

    // RFC 6238 Appendix B vectors (modulo 10^6 = last 6 digits of official 8-digit SHA-1 vectors):
    // T = 59s -> 94287082 -> 287082 (59 % 30 = 29 -> remaining 1s)
    // T = 1111111109s -> 07081804 -> 081804 (1111111109 % 30 = 29 -> remaining 1s)
    // T = 1234567890s -> 89005924 -> 005924 (1234567890 % 30 = 0 -> remaining 30s)
    const vec59 = await generateTotpCode(rfcSecret, 59_000);
    expect(vec59).toEqual({
      code: "287082",
      remainingSec: 1,
      periodSec: 30,
    });

    const vec111 = await generateTotpCode(rfcSecret, 1_111_111_109_000);
    expect(vec111).toEqual({
      code: "081804",
      remainingSec: 1,
      periodSec: 30,
    });

    const vec123 = await generateTotpCode(rfcSecret, 1_234_567_890_000);
    expect(vec123).toEqual({
      code: "005924",
      remainingSec: 30,
      periodSec: 30,
    });

    // Structured credential parser detects Base32 TOTP secret in 3rd pipe segment
    const parsedTotp = parseStructuredCredential(
      "vip_member@gmail.com|Str0ngP@ss!|JBSWY3DPEHPK3PXP|Gói Rank Cao Thủ"
    );
    expect(parsedTotp.isStructured).toBe(true);
    expect(parsedTotp.fields).toHaveLength(4);
    const totpField = parsedTotp.fields[2];
    expect(totpField).toEqual({
      label: "Khóa 2FA (TOTP 6 số)",
      value: "JBSWY3DPEHPK3PXP",
      isSecret: true,
      totpSecret: "JBSWY3DPEHPK3PXP",
    });

    const liveCode = await generateTotpCode(
      totpField?.totpSecret ?? "",
      1_700_000_000_000
    );
    expect(liveCode).not.toBeNull();
    expect(liveCode?.code).toMatch(/^[0-9]{6}$/);

    // Backup recovery code with digits 8/9/0/1 stays non-TOTP
    const parsedBackup = parseStructuredCredential(
      "vip_member@gmail.com|Str0ngP@ss!|BACKUP-8901-CODE-9988"
    );
    expect(parsedBackup.fields[2]?.label).toBe("Mã 2FA / Backup");
    expect(parsedBackup.fields[2]?.totpSecret).toBeNull();

    // LiveTotpBadge renders hydration-safe empty output on SSR pass
    const ssrBadge = renderToStaticMarkup(
      <LiveTotpBadge secret="JBSWY3DPEHPK3PXP" />
    );
    expect(ssrBadge).toBe("");
  });

  it("2. Enforces 7-day HWID self-reset cooldown in PGlite (member_reset_order_key_hwid) & resetOrderKeyHwidAction", async () => {
    // Buyer purchases HWID-locked auto product
    const purchaseRes = await asRole(
      db,
      "authenticated",
      BUYER_USER_ID,
      async () => {
        const res = await db.query<{ row: Record<string, unknown> }>(
          `SELECT public.purchase_product($1, 1, 'idem-hwid-buy-001') AS row`,
          [HWID_AUTO_PROD_ID]
        );
        return res.rows[0]?.row ?? {};
      }
    );
    const orderId = String(purchaseRes.order_id);
    const orderCode = String(purchaseRes.order_code);

    const keyId = await asRole(db, "service_role", null, async () => {
      // Bind HWID via verify_license_key
      const bindRes = await db.query<{ row: Record<string, unknown> }>(
        `SELECT public.verify_license_key('HLOI-HWID-KEY-0001', 'DESKTOP-HWID-SHA256-AAA111', 'key-mod-hwid-lock') AS row`
      );
      expect(bindRes.rows[0]?.row.valid).toBe(true);
      expect(bindRes.rows[0]?.row.hwid_bound).toBe(true);

      const k = await db.query<{ id: string; hwid_hash: string | null }>(
        `SELECT id, hwid_hash FROM public.product_keys WHERE order_id = $1 LIMIT 1`,
        [orderId]
      );
      expect(k.rows[0]?.hwid_hash).toBe("DESKTOP-HWID-SHA256-AAA111");
      return String(k.rows[0]?.id);
    });

    // Cross-user reset attempt must fail with FORBIDDEN
    await expect(
      asRole(db, "authenticated", OTHER_BUYER_ID, async () => {
        await db.query(
          `SELECT public.member_reset_order_key_hwid($1, $2)`,
          [orderId, keyId]
        );
      })
    ).rejects.toThrow(/FORBIDDEN/);

    // Legitimate owner first HWID reset succeeds, wipes hwid_hash & writes audit log
    const firstReset = await asRole(
      db,
      "authenticated",
      BUYER_USER_ID,
      async () => {
        const res = await db.query<{ row: Record<string, unknown> }>(
          `SELECT public.member_reset_order_key_hwid($1, $2) AS row`,
          [orderId, keyId]
        );
        return res.rows[0]?.row ?? {};
      }
    );
    expect(firstReset.hwid_reset_count).toBe(1);
    expect(typeof firstReset.next_reset_available_at).toBe("string");

    await asRole(db, "service_role", null, async () => {
      const afterKey = await db.query<{
        hwid_hash: string | null;
        hwid_bound_at: string | null;
        hwid_reset_count: number;
      }>(
        `SELECT hwid_hash, hwid_bound_at, hwid_reset_count FROM public.product_keys WHERE id = $1`,
        [keyId]
      );
      expect(afterKey.rows[0]).toEqual({
        hwid_hash: null,
        hwid_bound_at: null,
        hwid_reset_count: 1,
      });

      const auditCount = await db.query<{ cnt: string }>(
        `SELECT COUNT(*)::text AS cnt
         FROM public.admin_audit_logs
         WHERE action = 'license_reset_hwid'
           AND target_type = 'license_hwid'
           AND target_id = $1`,
        [keyId]
      );
      expect(auditCount.rows[0]?.cnt).toBe("1");
    });

    // Immediate second reset within 7 days must fail with HWID_RESET_COOLDOWN
    await expect(
      asRole(db, "authenticated", BUYER_USER_ID, async () => {
        await db.query(
          `SELECT public.member_reset_order_key_hwid($1, $2)`,
          [orderId, keyId]
        );
      })
    ).rejects.toThrow(/HWID_RESET_COOLDOWN/);

    // Verify Server Action validation, cooldown mapping & success path
    vi.spyOn(authGuards, "requireUser").mockResolvedValue(
      buildMockAuthContext(
        BUYER_USER_ID,
        "buyer2@users.hloimods.local",
        "buyer_loyal"
      )
    );
    vi.spyOn(rateLimit, "checkRateLimit").mockResolvedValue(
      buildAllowedRateLimit()
    );

    const badUuidRes = await resetOrderKeyHwidAction({
      orderId: "not-a-uuid",
      keyId,
    });
    expect(badUuidRes.ok).toBe(false);

    const rpcMock = vi
      .fn()
      .mockResolvedValueOnce({
        data: null,
        error: { message: "HWID_RESET_COOLDOWN", code: "P0001" },
      })
      .mockResolvedValueOnce({
        data: {
          hwid_reset_count: 2,
          next_reset_available_at: "2026-12-11T10:00:00.000Z",
        },
        error: null,
      });

    vi.spyOn(supabaseServer, "tryCreateClient").mockResolvedValue({
      rpc: rpcMock,
    } as unknown as Awaited<ReturnType<typeof supabaseServer.tryCreateClient>>);

    const cooldownActionRes = await resetOrderKeyHwidAction({
      orderId,
      keyId,
      orderCode,
    });
    expect(cooldownActionRes.ok).toBe(false);
    expect(cooldownActionRes.message).toContain("7 ngày");

    const okActionRes = await resetOrderKeyHwidAction({
      orderId,
      keyId,
      orderCode,
    });
    expect(okActionRes).toMatchObject({
      ok: true,
      resetCount: 2,
      nextResetAvailableAt: "2026-12-11T10:00:00.000Z",
    });
    expect(revalidatePathMock).toHaveBeenCalledWith("/orders");
    expect(revalidatePathMock).toHaveBeenCalledWith(`/orders/${orderCode}`);
  });

  it("3. Scrubs deliverables on refund in DB (admin_refund_order) and hides 100% of secrets across all Member UIs", async () => {
    const secretVaultImage =
      buildPrivateVaultReferenceUrl(
        "deliveries/secret-proof-1.png",
        SUPABASE_TEST_ORIGIN
      ) ?? "";
    const secretVaultFile =
      buildPrivateVaultReferenceUrl(
        "deliveries/vip-config.zip",
        SUPABASE_TEST_ORIGIN
      ) ?? "";
    const richSecretPayload = encodeStructuredDeliveryPayload({
      text: "Tài khoản nội bộ: root_vip_secret_999",
      images: [secretVaultImage],
      files: [{ name: "vip-config.zip", url: secretVaultFile }],
    });

    // Purchase manual order -> Admin delivers -> Admin refunds
    const manualOrder = await asRole(
      db,
      "authenticated",
      BUYER_USER_ID,
      async () => {
        const res = await db.query<{ row: Record<string, unknown> }>(
          `SELECT public.purchase_product($1, 1, 'idem-manual-refund-001', 'Giao nhanh') AS row`,
          [MANUAL_VAULT_PROD_ID]
        );
        return res.rows[0]?.row ?? {};
      }
    );
    const manualOrderId = String(manualOrder.order_id);

    await asRole(db, "authenticated", OWNER_ADMIN_ID, async () => {
      await db.query(
        `SELECT public.admin_approve_manual_order($1, ARRAY['vip_login|SecretPass999|JBSWY3DPEHPK3PXP'], $2)`,
        [manualOrderId, richSecretPayload]
      );
    });

    // Before refund: buyer sees 1 sold key
    const keysBefore = await asRole(
      db,
      "authenticated",
      BUYER_USER_ID,
      async () => {
        const res = await db.query<{ key_value: string }>(
          `SELECT * FROM public.get_my_order_keys($1)`,
          [manualOrderId]
        );
        return res.rows;
      }
    );
    expect(keysBefore).toHaveLength(1);

    // Admin refunds the completed order
    await asRole(db, "authenticated", OWNER_ADMIN_ID, async () => {
      await db.query(
        `SELECT public.admin_refund_order($1, 'Hoàn tiền theo yêu cầu bảo hành', true)`,
        [manualOrderId]
      );
    });

    // DB check: admin_delivery_note MUST be wiped NULL, single key RPC throws ALREADY_REFUNDED, and batch RPC returns 0 rows
    await asRole(db, "service_role", null, async () => {
      const orderRow = await db.query<{
        status: string;
        admin_delivery_note: string | null;
      }>(
        `SELECT status, admin_delivery_note FROM public.orders WHERE id = $1`,
        [manualOrderId]
      );
      expect(orderRow.rows[0]).toEqual({
        status: "refunded",
        admin_delivery_note: null,
      });
    });

    await expect(
      asRole(db, "authenticated", BUYER_USER_ID, async () => {
        await db.query(`SELECT * FROM public.get_my_order_keys($1)`, [
          manualOrderId,
        ]);
      })
    ).rejects.toThrow(/ALREADY_REFUNDED/);

    const keysAfterBatch = await asRole(
      db,
      "authenticated",
      BUYER_USER_ID,
      async () => {
        const batch = await db.query(
          `SELECT * FROM public.get_my_orders_keys_batch(ARRAY[$1]::uuid[])`,
          [manualOrderId]
        );
        return batch.rows;
      }
    );
    expect(keysAfterBatch).toHaveLength(0);

    // UI defence-in-depth: even if stale props carry keys/adminDeliveryNote/downloadUrl on a refunded order, nothing leaks
    const leakedKeyRows: OrderKeyRow[] = [
      {
        key_id: "44444444-4444-4444-8444-444444444001",
        key_value: "STALE-SECRET-KEY-9999",
        status: "sold",
        sold_at: "2026-12-04T10:15:00.000Z",
        revoked_at: null,
      },
    ];
    const refundedEntry: OrderDeliveryVaultEntry = {
      orderId: manualOrderId,
      orderCode: "HLM-20261204-RFND",
      productName: "Tài Khoản VIP Thủ Công",
      variantLabel: "VIP",
      quantity: 1,
      downloadUrl: "https://cdn.hloimods.vn/secret-loader.zip",
      adminDeliveryNote: richSecretPayload,
      serviceInputs: [["UID Game", "8899001122"]],
      keys: leakedKeyRows,
      refundReason: "Hoàn tiền theo yêu cầu bảo hành",
      status: "refunded",
    };

    const inlineHtml = renderToStaticMarkup(
      <OrderInlineDeliveryPanel entry={refundedEntry} />
    );
    expect(inlineHtml).toContain("8899001122");
    expect(inlineHtml).not.toContain("STALE-SECRET-KEY-9999");
    expect(inlineHtml).not.toContain("root_vip_secret_999");
    expect(inlineHtml).not.toContain("secret-proof-1.png");
    expect(inlineHtml).not.toContain("vip-config.zip");
    expect(inlineHtml).not.toContain("secret-loader.zip");
    expect(inlineHtml).not.toContain(ATTACHMENT_MARKER_PREFIX);

    const bulkBtnHtml = renderToStaticMarkup(
      <BulkOrderKeysDownloadButton entries={[refundedEntry]} />
    );
    expect(bulkBtnHtml).toBe("");

    const refundedOrderObj = buildBaseOrder({
      status: "refunded",
      admin_delivery_note: richSecretPayload,
      refunded_at: "2026-12-04T11:00:00.000Z",
      refund_reason: "Hoàn tiền theo yêu cầu bảo hành",
    });

    const invoiceRefundHtml = renderToStaticMarkup(
      <OrderInvoiceClient
        order={refundedOrderObj}
        buyerEmail="buyer2@users.hloimods.local"
        keys={leakedKeyRows}
        keysError={null}
        hwidLockEnabled={true}
      />
    );
    expect(invoiceRefundHtml).toContain("Đơn hàng đã được hoàn tiền vào ví");
    expect(invoiceRefundHtml).toContain("Hoàn tiền theo yêu cầu bảo hành");
    expect(invoiceRefundHtml).not.toContain("STALE-SECRET-KEY-9999");
    expect(invoiceRefundHtml).not.toContain("root_vip_secret_999");
    expect(invoiceRefundHtml).not.toContain("pro-loader.zip");
    expect(invoiceRefundHtml).not.toContain("Tải file .TXT");
    expect(invoiceRefundHtml).not.toContain(ATTACHMENT_MARKER_PREFIX);

    const libraryRefundHtml = renderToStaticMarkup(
      <LibraryClient entries={[{ order: refundedOrderObj, keys: [] }]} />
    );
    expect(libraryRefundHtml).not.toContain("root_vip_secret_999");
    expect(libraryRefundHtml).not.toContain("pro-loader.zip");
    expect(libraryRefundHtml).not.toContain(ATTACHMENT_MARKER_PREFIX);
  });

  it("4. Signs private-vault URLs with download headers, enforces 8-image / 4-file caps, blocks HTTP Mixed Content & forbids silent truncation", async () => {
    expect(MAX_DELIVERY_IMAGES).toBe(8);
    expect(MAX_DELIVERY_FILES).toBe(4);

    // Mixed Content HTTP blocked everywhere except local dev :54321
    expect(isSafeDeliveryAssetUrl("http://evil.example.com/img.png")).toBe(false);
    expect(isSafeDeliveryAssetUrl("javascript:alert(1)")).toBe(false);
    expect(
      isSafeDeliveryAssetUrl("http://127.0.0.1:54321/storage/v1/object/public/a.png")
    ).toBe(true);
    expect(isSafeDeliveryAssetUrl("https://cdn.hloimods.vn/deliveries/a.png")).toBe(
      true
    );

    // Private-vault URL origin & path traversal protection
    const validVaultImg = buildPrivateVaultReferenceUrl(
      "deliveries/order-1/shot.webp",
      SUPABASE_TEST_ORIGIN
    );
    expect(validVaultImg).toBe(
      `${SUPABASE_TEST_ORIGIN}/storage/v1/object/authenticated/${PRIVATE_VAULT_BUCKET}/deliveries/order-1/shot.webp`
    );
    expect(
      extractPrivateVaultObjectPath(validVaultImg, SUPABASE_TEST_ORIGIN)
    ).toBe("deliveries/order-1/shot.webp");
    expect(
      extractPrivateVaultObjectPath(
        "https://attacker.supabase.co/storage/v1/object/authenticated/private-vault/deliveries/x.png",
        SUPABASE_TEST_ORIGIN
      )
    ).toBeNull();
    expect(
      buildPrivateVaultReferenceUrl(
        "deliveries/../secrets.txt",
        SUPABASE_TEST_ORIGIN
      )
    ).toBeNull();
    expect(
      extractPrivateVaultObjectPath(
        `${SUPABASE_TEST_ORIGIN}/storage/v1/object/authenticated/private-vault/deliveries/..secrets.txt`,
        SUPABASE_TEST_ORIGIN
      )
    ).toBeNull();
    expect(
      extractPrivateVaultObjectPath(
        `${SUPABASE_TEST_ORIGIN}/storage/v1/object/authenticated/private-vault/deliveries%5csecrets.txt`,
        SUPABASE_TEST_ORIGIN
      )
    ).toBeNull();

    // 8 HTTPS images + 4 files round-trip cleanly and sign with long JWT tokens without overflowing 4000-char input cap
    const eightVaultImages = Array.from({ length: 8 }, (_, idx) =>
      buildPrivateVaultReferenceUrl(
        `deliveries/gallery-${idx + 1}.png`,
        SUPABASE_TEST_ORIGIN
      ) ?? ""
    );
    const fourVaultFiles = Array.from({ length: 4 }, (_, idx) => ({
      name: `bundle-${idx + 1}.zip`,
      url:
        buildPrivateVaultReferenceUrl(
          `deliveries/bundle-${idx + 1}.zip`,
          SUPABASE_TEST_ORIGIN
        ) ?? "",
    }));

    const encodedMax = encodeStructuredDeliveryPayload({
      text: "Bàn giao trọn bộ 8 ảnh bằng chứng & 4 tệp cấu hình.",
      images: eightVaultImages,
      files: fourVaultFiles,
    });
    const parsedMax = parseStructuredDeliveryPayload(encodedMax);
    expect(parsedMax.images).toHaveLength(8);
    expect(parsedMax.files).toHaveLength(4);

    // Oversized text must return explicit Vietnamese error & throw instead of silently truncating
    const oversizedPlainValidation = validateStructuredDeliveryPayload({
      text: "A".repeat(3005),
      images: [],
      files: [],
    });
    expect(oversizedPlainValidation.ok).toBe(false);
    if (!oversizedPlainValidation.ok) {
      expect(oversizedPlainValidation.error).toContain("tối đa");
    }
    expect(() =>
      encodeStructuredDeliveryPayload({
        text: "B".repeat(3200),
        images: eightVaultImages,
        files: fourVaultFiles,
      })
    ).toThrow(/vượt quá giới hạn/);

    // Verify createSignedUrl receives { download } for files & no download option for inline images,
    // and legacy own-origin public-media file appends ?download=
    const createSignedUrlMock = vi.fn(
      async (
        objectPath: string,
        expiresIn: number,
        options?: { download?: string | boolean }
      ) => ({
        data: {
          signedUrl: `${SUPABASE_TEST_ORIGIN}/storage/v1/object/sign/${PRIVATE_VAULT_BUCKET}/${objectPath}?token=${"jwt_".repeat(75)}&exp=${expiresIn}${options?.download ? `&download=${encodeURIComponent(String(options.download))}` : ""}`,
        },
        error: null,
      })
    );
    const fakeAdmin = {
      storage: {
        from: vi.fn(() => ({
          createSignedUrl: createSignedUrlMock,
        })),
      },
    } as unknown as NonNullable<
      ReturnType<typeof supabaseAdmin.tryCreateAdminClient>
    >;

    vi.spyOn(supabaseAdmin, "tryCreateAdminClient").mockReturnValue(fakeAdmin);

    const signedNote = await signStructuredDeliveryNoteAssets(encodedMax);
    expect(signedNote).not.toBeNull();
    expect((signedNote ?? "").length).toBeGreaterThan(4000);
    const parsedSignedNote = parseStructuredDeliveryPayload(signedNote);
    expect(parsedSignedNote.images).toHaveLength(8);
    expect(parsedSignedNote.files).toHaveLength(4);
    expect(parsedSignedNote.images[0]).toContain("/storage/v1/object/sign/private-vault/");
    expect(parsedSignedNote.images[0]).not.toContain("download=");
    expect(parsedSignedNote.files[0]?.url).toContain("download=bundle-1.zip");

    const legacyPublicMediaFile = `${SUPABASE_TEST_ORIGIN}/storage/v1/object/public/public-media/deliveries/legacy-pack.cfg`;
    const signedLegacy = await signPrivateVaultAssetUrl(legacyPublicMediaFile, {
      downloadFileName: "legacy-pack.cfg",
    });
    expect(signedLegacy).toBe(
      `${legacyPublicMediaFile}?download=legacy-pack.cfg`
    );

    const signedKeys = await signOrderKeysAssets([
      {
        key_id: "33333333-3333-4333-8333-333333333099",
        key_value: formatFileLineToken(
          buildPrivateVaultReferenceUrl(
            "deliveries/aimbot.cfg",
            SUPABASE_TEST_ORIGIN
          ) ?? "",
          "aimbot.cfg"
        ),
        status: "sold",
        sold_at: "2026-12-04T10:00:00.000Z",
        revoked_at: null,
      },
    ]);
    expect(signedKeys[0]?.key_value).toContain("[FILE:aimbot.cfg](https://");
    expect(signedKeys[0]?.key_value).toContain("download=aimbot.cfg");
  });

  it("5. Enforces DB-first VietQR HLM+9 digits, ?amount= 10k rounding, bonus_balance withdrawal separation & HTTPS avatar validation", async () => {
    // 1) Shortfall ?amount= rounding up to 10k multiples
    expect(roundUpRequestedDepositAmount("25000", 10_000, 10_000_000)).toEqual({
      roundedAmount: 30_000,
      roundedFromRaw: 25_000,
    });
    expect(roundUpRequestedDepositAmount("30000", 10_000, 10_000_000)).toEqual({
      roundedAmount: 30_000,
      roundedFromRaw: undefined,
    });
    expect(roundUpRequestedDepositAmount("3500", 20_000, 10_000_000)).toEqual({
      roundedAmount: 20_000,
      roundedFromRaw: 3_500,
    });

    // 2) DepositClient with NO pending deposits must NOT render any draft RAM VietQR image
    const configuredBank = {
      ...DEFAULT_BANK_INFO_SETTINGS,
      enabled: true,
      bank_code: "MB",
      bank_name: "MB Bank",
      account_number: "0987654321",
      account_holder: "NGUYEN VAN HLOI",
    };

    const emptyQrMarkup = renderToStaticMarkup(
      <DepositClient
        initialBalance={100_000}
        initialBonusBalance={40_000}
        minAmount={10_000}
        maxAmount={10_000_000}
        bankWebhookConfigured={true}
        bankInfo={configuredBank}
        initialDeposits={[]}
        initialWithdrawals={[]}
        withdrawalsEnabled={true}
        initialRequestedAmount={30_000}
        requestedAmountRoundedFrom={25_000}
      />
    );
    expect(emptyQrMarkup).not.toContain("img.vietqr.io");
    expect(emptyQrMarkup).toContain("Khung nhận mã VietQR thanh toán");
    expect(emptyQrMarkup).toContain(
      "Bấm “Lấy mã VietQR thanh toán” ở cột trái để hiện QR"
    );
    expect(emptyQrMarkup).toContain("25.000 ₫");
    expect(emptyQrMarkup).toContain("30.000 ₫");
    expect(emptyQrMarkup).toContain("Tiền nạp rút được: 60.000 ₫");
    expect(emptyQrMarkup).toContain("Thưởng mua hàng:");
    expect(emptyQrMarkup).toContain("40.000 ₫");

    // 3) WithdrawalTabSection separates withdrawable cash vs bonus_balance & enforces step="10000"
    const withdrawMarkup = renderToStaticMarkup(
      <WithdrawalTabSection
        balance={100_000}
        bonusBalance={40_000}
        withdrawals={[]}
        onBalanceChange={vi.fn()}
        onWithdrawalsChange={vi.fn()}
      />
    );
    expect(withdrawMarkup).toContain('step="10000"');
    expect(withdrawMarkup).toContain("60.000 ₫");
    expect(withdrawMarkup).toContain("40.000 ₫");

    // 4) Real PGlite DB-first deposit HLM + 9 digits, confirm_manual_deposit_transferred, checkout_intent & dual-bucket withdrawal guard
    await asRole(db, "service_role", null, async () => {
      await db.query(
        `UPDATE public.profiles SET balance = 0, bonus_balance = 0 WHERE id = $1`,
        [OTHER_BUYER_ID]
      );
    });

    // Credit 40,000 bonus + 60,000 real manual deposit (with checkout_intent) on OTHER_BUYER_ID
    await asRole(db, "authenticated", OWNER_ADMIN_ID, async () => {
      await db.query(
        `SELECT public.admin_adjust_balance($1, 40000, 'Thưởng sự kiện v12', true)`,
        [OTHER_BUYER_ID]
      );
    });

    const createdDep = await asRole(
      db,
      "authenticated",
      OTHER_BUYER_ID,
      async () => {
        const res = await db.query<{ row: Record<string, unknown> }>(
          `SELECT public.create_manual_deposit_request(
             110000,
             'Nạp mua gói thủ công',
             $1::jsonb
           ) AS row`,
          [
            JSON.stringify({
              kind: "single_product",
              product_id: MANUAL_VAULT_PROD_ID,
              quantity: 1,
              expected_total_amount: 100000,
              customer_note: "Auto-fulfill từ nạp VietQR",
            }),
          ]
        );
        return res.rows[0]?.row ?? {};
      }
    );

    const depositId = String(createdDep.id);
    const transferNote = String(createdDep.transfer_note);
    expect(transferNote).toMatch(/^HLM[1-9][0-9]{8}$/);

    // Buyer confirms transferred -> sets user_confirmed_at
    const confirmSqlRes = await asRole(
      db,
      "authenticated",
      OTHER_BUYER_ID,
      async () => {
        const res = await db.query<{ row: Record<string, unknown> }>(
          `SELECT public.confirm_manual_deposit_transferred($1) AS row`,
          [depositId]
        );
        return res.rows[0]?.row ?? {};
      }
    );
    expect(confirmSqlRes.already_paid).toBe(false);
    expect(typeof confirmSqlRes.user_confirmed_at).toBe("string");

    // DepositClient renders VietQR ONLY now that DB deposit exists
    const activeDepObj: Deposit = {
      id: depositId,
      user_id: OTHER_BUYER_ID,
      provider: "manual_bank",
      amount: 110_000,
      requested_amount: 110_000,
      status: "pending",
      app_trans_id: String(createdDep.app_trans_id),
      zp_trans_id: null,
      order_url: null,
      qr_code: null,
      raw_callback: null,
      error_note: null,
      transfer_note: transferNote,
      user_note: "Nạp mua gói thủ công",
      checkout_intent: null,
      fulfilled_order_id: null,
      fulfilled_batch_code: null,
      user_confirmed_at: null,
      reviewed_by: null,
      reviewed_at: null,
      expires_at: new Date(Date.now() + 900_000).toISOString(),
      paid_at: null,
      last_queried_at: null,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    };
    const activeQrMarkup = renderToStaticMarkup(
      <DepositClient
        initialBalance={40_000}
        initialBonusBalance={40_000}
        minAmount={10_000}
        maxAmount={10_000_000}
        bankWebhookConfigured={true}
        bankInfo={configuredBank}
        initialDeposits={[activeDepObj]}
      />
    );
    expect(activeQrMarkup).toContain("img.vietqr.io");
    expect(activeQrMarkup).toContain(transferNote);
    expect(activeQrMarkup).toContain('data-testid="confirm-transferred-btn"');

    // Admin approves 110,000 deposit:
    // - Balance becomes 40k bonus + 110k cash = 150k
    // - checkout_intent auto-purchases 100k order consuming 40k bonus FIRST + 60k cash!
    // - Remaining balance = 50,000 cash, 0 bonus!
    const approvedDep = await asRole(
      db,
      "authenticated",
      OWNER_ADMIN_ID,
      async () => {
        const res = await db.query<{ row: Record<string, unknown> }>(
          `SELECT public.admin_approve_manual_deposit($1, 'Đã nhận VietQR đủ 110k') AS row`,
          [depositId]
        );
        return res.rows[0]?.row ?? {};
      }
    );
    expect(approvedDep.balance_after).toBe(50_000);
    expect(approvedDep.checkout_intent_outcome).toMatchObject({
      fulfilled: true,
    });
    await asRole(db, "service_role", null, async () => {
      const depRow = await db.query<{ fulfilled_order_id: string | null }>(
        `SELECT fulfilled_order_id FROM public.deposits WHERE id = $1`,
        [depositId]
      );
      expect(typeof depRow.rows[0]?.fulfilled_order_id).toBe("string");
    });

    // Credit another 20,000 bonus -> total balance = 70,000 (50,000 withdrawable cash + 20,000 bonus)
    await asRole(db, "authenticated", OWNER_ADMIN_ID, async () => {
      await db.query(
        `SELECT public.admin_adjust_balance($1, 20000, 'Bonus thêm', true)`,
        [OTHER_BUYER_ID]
      );
    });

    // Odd non-10k withdrawal (55,000) and bonus-exceeding withdrawal (60,000 > 50,000 cash) MUST fail; 50,000 cash succeeds!
    await expect(
      asRole(db, "authenticated", OTHER_BUYER_ID, async () => {
        await db.query(
          `SELECT public.create_withdrawal_request(55000, 'MB Bank', '0987654321', 'BUYER OTHER', 'Odd step')`
        );
      })
    ).rejects.toThrow();

    await expect(
      asRole(db, "authenticated", OTHER_BUYER_ID, async () => {
        await db.query(
          `SELECT public.create_withdrawal_request(60000, 'MB Bank', '0987654321', 'BUYER OTHER', 'Try withdraw bonus')`
        );
      })
    ).rejects.toThrow();

    const validWithdraw = await asRole(
      db,
      "authenticated",
      OTHER_BUYER_ID,
      async () => {
        const res = await db.query<{ row: Record<string, unknown> }>(
          `SELECT public.create_withdrawal_request(50000, 'MB Bank', '0987654321', 'BUYER OTHER', 'Rút tiền nạp thật') AS row`
        );
        return res.rows[0]?.row ?? {};
      }
    );
    expect(validWithdraw.balance_after).toBe(20_000);

    // Server Action checks: confirmManualDepositTransferredAction & createWithdrawalRequestAction 10k validation
    const alertSpy = vi
      .spyOn(adminAlerts, "dispatchAdminAlert")
      .mockResolvedValue(undefined);
    vi.spyOn(authGuards, "requireUser").mockResolvedValue(
      buildMockAuthContext(
        OTHER_BUYER_ID,
        "other@users.hloimods.local",
        "buyer_other"
      )
    );
    vi.spyOn(rateLimit, "checkRateLimit").mockResolvedValue(
      buildAllowedRateLimit()
    );
    vi.spyOn(supabaseServer, "tryCreateClient").mockResolvedValue({
      rpc: vi.fn().mockResolvedValue({
        data: {
          deposit_id: depositId,
          app_trans_id: String(createdDep.app_trans_id),
          transfer_note: transferNote,
          amount: 110_000,
          user_confirmed_at: "2026-12-04T12:00:00.000Z",
          already_confirmed: false,
        },
        error: null,
      }),
    } as unknown as Awaited<ReturnType<typeof supabaseServer.tryCreateClient>>);

    const oddWithdrawAction = await createWithdrawalRequestAction({
      amount: 55_000,
      bankName: "MB Bank",
      accountNumber: "0987654321",
      accountHolder: "BUYER OTHER",
      userNote: "",
    });
    expect(oddWithdrawAction.ok).toBe(false);
    expect(oddWithdrawAction.message).toContain("10.000");

    const confirmActionRes =
      await confirmManualDepositTransferredAction(depositId);
    await Promise.resolve();
    expect(confirmActionRes.ok).toBe(true);
    expect(alertSpy).toHaveBeenCalledWith(
      expect.objectContaining({ kind: "deposit" })
    );

    // 5) AccountProfileForm & profileUpdateSchema HTTPS avatar validation
    const profileFormHtml = renderToStaticMarkup(
      <AccountProfileForm
        initialFullName="Khách Hàng Thân Thiết"
        initialAvatarUrl="https://cdn.hloimods.vn/avatars/vip.webp"
      />
    );
    expect(profileFormHtml).toContain('id="account-full-name"');
    expect(profileFormHtml).toContain('id="account-avatar-url"');
    expect(profileFormHtml).toContain("URL ảnh đại diện (tùy chọn, HTTPS)");
    expect(
      profileUpdateSchema.safeParse({
        full_name: "Buyer VIP",
        avatar_url: "https://cdn.hloimods.vn/avatar.png",
      }).success
    ).toBe(true);
    expect(
      profileUpdateSchema.safeParse({
        full_name: "Buyer VIP",
        avatar_url: "",
      }).success
    ).toBe(true);
    expect(
      profileUpdateSchema.safeParse({
        full_name: "Buyer VIP",
        avatar_url: "http://insecure.example.com/avatar.png",
      }).success
    ).toBe(false);
    expect(
      profileUpdateSchema.safeParse({
        full_name: "Buyer VIP",
        avatar_url: "javascript:alert(1)",
      }).success
    ).toBe(false);
  });

  it("6. Exports CSP-protected XSS-escaped .HTML/.TXT invoices & restores stock_limit + invalidates cache on overdue SLA cancel", async () => {
    // 1) Overdue SLA self-cancel in PGlite restores finite stock_limit (3 -> 2 -> 3) & refunds 100%
    const slaOrder = await asRole(
      db,
      "authenticated",
      BUYER_USER_ID,
      async () => {
        const res = await db.query<{ row: Record<string, unknown> }>(
          `SELECT public.purchase_product(
             $1, 1, 'idem-sla-overdue-001', 'Cần gấp trong 1h', NULL,
             '{"uid":"99887766"}'::jsonb
           ) AS row`,
          [SLA_SERVICE_PROD_ID]
        );
        return res.rows[0]?.row ?? {};
      }
    );
    const slaOrderId = String(slaOrder.order_id);

    await asRole(db, "service_role", null, async () => {
      const stockMid = await db.query<{ stock_limit: number }>(
        `SELECT stock_limit FROM public.products WHERE id = $1`,
        [SLA_SERVICE_PROD_ID]
      );
      expect(stockMid.rows[0]?.stock_limit).toBe(2);

      // Simulate SLA deadline expired 2 hours ago
      await db.query(
        `UPDATE public.orders SET sla_deadline_at = now() - interval '2 hours' WHERE id = $1`,
        [slaOrderId]
      );
    });

    const cancelSqlRes = await asRole(
      db,
      "authenticated",
      BUYER_USER_ID,
      async () => {
        const res = await db.query<{ row: Record<string, unknown> }>(
          `SELECT public.cancel_overdue_service_order($1) AS row`,
          [slaOrderId]
        );
        return res.rows[0]?.row ?? {};
      }
    );
    expect(cancelSqlRes.status).toBe("refunded");
    expect(cancelSqlRes.refunded_amount).toBe(80_000);

    await asRole(db, "service_role", null, async () => {
      const stockAfter = await db.query<{ stock_limit: number }>(
        `SELECT stock_limit FROM public.products WHERE id = $1`,
        [SLA_SERVICE_PROD_ID]
      );
      expect(stockAfter.rows[0]?.stock_limit).toBe(3);
    });

    // Verify cancelOverdueServiceOrderAction triggers invalidateCatalogCache() & dispatchAdminAlert()
    const invalidateSpy = vi
      .spyOn(storeCatalog, "invalidateCatalogCache")
      .mockImplementation(() => {});
    const alertSpy = vi
      .spyOn(adminAlerts, "dispatchAdminAlert")
      .mockResolvedValue(undefined);
    vi.spyOn(authGuards, "requireUser").mockResolvedValue(
      buildMockAuthContext(
        BUYER_USER_ID,
        "buyer2@users.hloimods.local",
        "buyer_loyal"
      )
    );
    vi.spyOn(supabaseServer, "tryCreateClient").mockResolvedValue({
      rpc: vi.fn().mockResolvedValue({
        data: {
          order_code: String(slaOrder.order_code),
          refunded_amount: 80_000,
          balance_after: 500_000,
        },
        error: null,
      }),
    } as unknown as Awaited<ReturnType<typeof supabaseServer.tryCreateClient>>);

    const cancelActionRes = await cancelOverdueServiceOrderAction(slaOrderId);
    await Promise.resolve();
    expect(cancelActionRes.ok).toBe(true);
    expect(invalidateSpy).toHaveBeenCalledTimes(1);
    expect(alertSpy).toHaveBeenCalledWith(
      expect.objectContaining({ kind: "order" })
    );

    // SlaCountdownBadge renders hydration-safe empty output on SSR
    expect(
      renderToStaticMarkup(
        <SlaCountdownBadge
          slaDeadlineAt="2026-12-04T12:00:00.000Z"
          status="pending_approval"
        />
      )
    ).toBe("");

    // 2) Execute real .HTML and .TXT Blob generators from OrderInvoiceClient + buildOrderTxtContent with XSS payloads
    const completedXssOrder = buildBaseOrder({
      order_code: "HLM-20261204-XSS1",
      batch_code: 'BATCH-<script>alert("b")</script>',
      coupon_code: 'CPN"><img src=x onerror=alert(1)>',
      discount_amount: 15_000,
      service_inputs: {
        "UID <script>": '991122"><script>alert("uid")</script>',
      },
      customer_note: 'Ghi chú <script>alert("note")</script> & yêu cầu riêng',
      admin_delivery_note: encodeStructuredDeliveryPayload({
        text: 'Kết quả <script>alert("deliv")</script>',
        images: ["https://cdn.hloimods.vn/deliveries/proof-1.png"],
        files: [
          {
            name: 'cfg-<script>.zip',
            url: "https://cdn.hloimods.vn/deliveries/cfg.zip",
          },
        ],
      }),
    });
    const soldKeys: OrderKeyRow[] = [
      {
        key_id: "22222222-4444-4444-8444-444444444002",
        key_value: 'user_xss|<script>alert("key")</script>|JBSWY3DPEHPK3PXP',
        status: "sold",
        sold_at: "2026-12-04T10:15:00.000Z",
        revoked_at: null,
      },
    ];

    let capturedCompletedTree: React.ReactNode = null;
    function CompletedInvoiceTap(props: OrderInvoiceClientProps) {
      const tree = OrderInvoiceClient(props);
      capturedCompletedTree = tree;
      return tree;
    }

    renderToStaticMarkup(
      <CompletedInvoiceTap
        order={completedXssOrder}
        buyerEmail="buyer2@users.hloimods.local"
        keys={soldKeys}
        keysError={null}
      />
    );

    const downloadHtmlFn = findButtonOnClickByLabel(
      capturedCompletedTree,
      "Tải hóa đơn (.HTML)"
    );
    const downloadTxtFn = findButtonOnClickByLabel(
      capturedCompletedTree,
      "Tải file .TXT"
    );
    expect(downloadHtmlFn).toBeTypeOf("function");
    expect(downloadTxtFn).toBeTypeOf("function");

    const htmlExport = await captureDownloadedBlob(() => downloadHtmlFn?.());
    expect(htmlExport.downloadName).toBe("Hoa-don-HLM-20261204-XSS1.html");
    expect(htmlExport.mimeType).toContain("text/html");
    expect(htmlExport.revokedUrl).toBe("blob:hloi-mods-test-invoice");
    expect(htmlExport.content).toContain(
      '<meta http-equiv="Content-Security-Policy" content="default-src \'none\'; style-src \'unsafe-inline\'; img-src https: data:;" />'
    );
    // All XSS tags must be escaped — zero raw <script> tags in exported HTML document
    expect(htmlExport.content).not.toContain("<script>");
    expect(htmlExport.content).toContain(
      "BATCH-&lt;script&gt;alert(&quot;b&quot;)&lt;/script&gt;"
    );
    expect(htmlExport.content).toContain(
      "CPN&quot;&gt;&lt;img src=x onerror=alert(1)&gt;"
    );
    expect(htmlExport.content).toContain(
      "991122&quot;&gt;&lt;script&gt;alert(&quot;uid&quot;)&lt;/script&gt;"
    );
    expect(htmlExport.content).toContain(
      "Ghi chú &lt;script&gt;alert(&quot;note&quot;)&lt;/script&gt; &amp; yêu cầu riêng"
    );
    expect(htmlExport.content).toContain(
      "&lt;script&gt;alert(&quot;key&quot;)&lt;/script&gt;"
    );

    const txtExport = await captureDownloadedBlob(() => downloadTxtFn?.());
    expect(txtExport.downloadName).toBe("HLM-20261204-XSS1-keys.txt");
    expect(txtExport.content).toContain("Lô giỏ hàng: BATCH-");
    expect(txtExport.content).toContain("Mã giảm giá (CPN");
    expect(txtExport.content).toContain("--- THÔNG TIN DỊCH VỤ ĐÃ GỬI ---");
    expect(txtExport.content).toContain("--- GHI CHÚ ĐƠN HÀNG ---");
    expect(txtExport.content).toContain("--- NỘI DUNG BÀN GIAO ---");
    expect(txtExport.content).toContain("--- DANH SÁCH MÃ / TÀI KHOẢN ---");

    // Also verify refunded .HTML export & buildOrderTxtContent include refund_reason with HTML escaping
    const refundedXssOrder = buildBaseOrder({
      order_code: "HLM-20261204-RFXSS",
      status: "refunded",
      refunded_at: "2026-12-04T12:00:00.000Z",
      refund_reason: 'Quá hạn SLA <script>alert("rf")</script>',
      admin_delivery_note: "MUST_NOT_APPEAR_IN_REFUND_HTML",
    });
    let capturedRefundTree: React.ReactNode = null;
    function RefundInvoiceTap(props: OrderInvoiceClientProps) {
      const tree = OrderInvoiceClient(props);
      capturedRefundTree = tree;
      return tree;
    }
    renderToStaticMarkup(
      <RefundInvoiceTap
        order={refundedXssOrder}
        buyerEmail="buyer2@users.hloimods.local"
        keys={soldKeys}
        keysError={null}
      />
    );
    const refundHtmlFn = findButtonOnClickByLabel(
      capturedRefundTree,
      "Tải hóa đơn (.HTML)"
    );
    const refundHtmlExport = await captureDownloadedBlob(() =>
      refundHtmlFn?.()
    );
    expect(refundHtmlExport.content).toContain("Thông tin hoàn tiền");
    expect(refundHtmlExport.content).toContain(
      "Quá hạn SLA &lt;script&gt;alert(&quot;rf&quot;)&lt;/script&gt;"
    );
    expect(refundHtmlExport.content).not.toContain("<script>");
    expect(refundHtmlExport.content).not.toContain(
      "MUST_NOT_APPEAR_IN_REFUND_HTML"
    );
    expect(refundHtmlExport.content).not.toContain("JBSWY3DPEHPK3PXP");

    const bulkTxt = buildOrderTxtContent([
      {
        orderCode: "HLM-20261204-BULK",
        productName: "Dịch vụ Rank",
        variantLabel: "Siêu Tốc",
        quantity: 1,
        downloadUrl: null,
        adminDeliveryNote: null,
        serviceInputs: [["UID Game", "8899001122"]],
        keys: [],
        customerNote: "Chơi khung giờ 21h",
        couponCode: "VIP20K",
        discountAmount: 20_000,
        batchCode: "BATCH-VIP-99",
        refundReason: "Hoàn ví do quá hạn SLA",
        status: "refunded",
      },
    ]);
    expect(bulkTxt).toContain("Lo: BATCH-VIP-99");
    expect(bulkTxt).toContain("Ma giam gia: VIP20K (-20.000 ₫)");
    expect(bulkTxt).toContain("- UID Game: 8899001122");
    expect(bulkTxt).toContain("Ghi chu khach hang: Chơi khung giờ 21h");
    expect(bulkTxt).toContain("Ly do hoan tien: Hoàn ví do quá hạn SLA");
  });

  it("7. Uploads ticket images to private-vault, safely GCs unreferenced owned drafts & alerts Admin on member_replied", async () => {
    vi.spyOn(authGuards, "requireUser").mockResolvedValue(
      buildMockAuthContext(
        BUYER_USER_ID,
        "buyer2@users.hloimods.local",
        "buyer_loyal"
      )
    );
    vi.spyOn(rateLimit, "checkRateLimit").mockResolvedValue(
      buildAllowedRateLimit()
    );

    const uploadMock = vi.fn().mockResolvedValue({ data: {}, error: null });
    const removeMock = vi.fn().mockResolvedValue({ data: [], error: null });
    const createSignedUrlMock = vi.fn().mockResolvedValue({
      data: {
        signedUrl: `${SUPABASE_TEST_ORIGIN}/storage/v1/object/sign/private-vault/tickets/${BUYER_USER_ID}/preview.png?token=signed123`,
      },
      error: null,
    });

    let referencedRows: Array<{ id: string }> = [];
    const fromTableMock = vi.fn(() => ({
      select: vi.fn(() => ({
        eq: vi.fn(() => ({
          limit: vi.fn(async () => ({ data: referencedRows, error: null })),
        })),
      })),
    }));

    vi.spyOn(supabaseAdmin, "tryCreateAdminClient").mockReturnValue({
      storage: {
        from: vi.fn(() => ({
          upload: uploadMock,
          remove: removeMock,
          createSignedUrl: createSignedUrlMock,
        })),
      },
      from: fromTableMock,
    } as unknown as ReturnType<typeof supabaseAdmin.tryCreateAdminClient>);

    // Reject forged non-image file pretending to be PNG
    const badForm = new FormData();
    badForm.set(
      "file",
      new File([new Uint8Array([0x4d, 0x5a, 0x90, 0x00])], "malware.png", {
        type: "image/png",
      })
    );
    const badUpload = await uploadTicketImageAction(badForm);
    expect(badUpload.ok).toBe(false);
    expect(uploadMock).not.toHaveBeenCalled();

    // Valid PNG magic header (\x89PNG\r\n\x1a\n) uploads to private-vault/tickets/<userId>/...
    const validPngBytes = new Uint8Array([
      0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d,
    ]);
    const okForm = new FormData();
    okForm.set(
      "file",
      new File([validPngBytes], "evidence.png", { type: "image/png" })
    );
    const okUpload = await uploadTicketImageAction(okForm);
    expect(okUpload.ok).toBe(true);
    if (!okUpload.ok) throw new Error("Expected upload success");

    expect(okUpload.url).toContain(
      `${SUPABASE_TEST_ORIGIN}/storage/v1/object/authenticated/${PRIVATE_VAULT_BUCKET}/tickets/${BUYER_USER_ID}/`
    );
    expect(okUpload.previewUrl).toContain("token=signed123");
    expect(
      extractOwnedTicketVaultPath(
        okUpload.url,
        BUYER_USER_ID,
        SUPABASE_TEST_ORIGIN
      )
    ).toMatch(new RegExp(`^tickets/${BUYER_USER_ID}/.+\\.png$`));

    // Cross-user URL deletion attempt MUST be rejected without calling storage.remove
    const otherUserVaultUrl =
      buildPrivateVaultReferenceUrl(
        `tickets/${OTHER_BUYER_ID}/1700000-other.png`,
        SUPABASE_TEST_ORIGIN
      ) ?? "";
    const crossDelete = await deleteDraftTicketImageAction(otherUserVaultUrl);
    expect(crossDelete.ok).toBe(false);
    expect(removeMock).not.toHaveBeenCalled();

    // Referenced attachment in support_ticket_messages MUST NOT be deleted
    referencedRows = [{ id: "msg-already-saved-1" }];
    const refDelete = await deleteDraftTicketImageAction(okUpload.url);
    expect(refDelete.ok).toBe(false);
    expect(removeMock).not.toHaveBeenCalled();

    // Unreferenced owned draft image IS deleted cleanly from private-vault
    referencedRows = [];
    const cleanDelete = await deleteDraftTicketImageAction(okUpload.url);
    expect(cleanDelete.ok).toBe(true);
    expect(removeMock).toHaveBeenCalledTimes(1);

    // replyTicketAction dispatches admin alert ONLY when status === "member_replied"
    const alertSpy = vi
      .spyOn(adminAlerts, "dispatchAdminAlert")
      .mockResolvedValue(undefined);
    const ticketId = "11111111-5555-4555-8555-555555555001";
    const ticketRpcMock = vi
      .fn()
      .mockResolvedValueOnce({
        data: { status: "member_replied" },
        error: null,
      })
      .mockResolvedValueOnce({
        data: { status: "staff_replied" },
        error: null,
      });

    vi.spyOn(supabaseServer, "tryCreateClient").mockResolvedValue({
      rpc: ticketRpcMock,
    } as unknown as Awaited<ReturnType<typeof supabaseServer.tryCreateClient>>);

    const memberReplyRes = await replyTicketAction({
      ticketId,
      message: "Mình gửi thêm ảnh chụp màn hình lỗi nạp tiền nhé Admin.",
      attachmentUrl: okUpload.url,
    });
    await Promise.resolve();
    expect(memberReplyRes).toEqual({ ok: true, status: "member_replied" });
    expect(alertSpy).toHaveBeenCalledTimes(1);
    expect(alertSpy).toHaveBeenCalledWith(
      expect.objectContaining({ kind: "ticket" })
    );

    alertSpy.mockClear();
    const staffReplyRes = await replyTicketAction({
      ticketId,
      message: "Admin đã kiểm tra và cộng bù vào ví cho bạn.",
      attachmentUrl: "",
    });
    await Promise.resolve();
    expect(staffReplyRes).toEqual({ ok: true, status: "staff_replied" });
    expect(alertSpy).not.toHaveBeenCalled();
  });

  it("8. Sanitizes NotificationBell hrefs against open-redirect / XSS / control chars & renders unread badge cleanly", () => {
    expect(sanitizeNotificationHref(null)).toBe("/orders");
    expect(sanitizeNotificationHref(undefined)).toBe("/orders");
    expect(sanitizeNotificationHref("")).toBe("/orders");
    expect(sanitizeNotificationHref("   ")).toBe("/orders");
    expect(sanitizeNotificationHref("//evil.com/phish")).toBe("/orders");
    expect(sanitizeNotificationHref("https://evil.com/steal")).toBe("/orders");
    expect(sanitizeNotificationHref("javascript:alert(document.cookie)")).toBe(
      "/orders"
    );
    expect(sanitizeNotificationHref("/orders\\..\\evil")).toBe("/orders");
    expect(sanitizeNotificationHref("/orders\r\nLocation: https://evil.com")).toBe(
      "/orders"
    );

    // Valid internal member routes preserved
    expect(sanitizeNotificationHref("/tickets/abc-123")).toBe(
      "/tickets/abc-123"
    );
    expect(sanitizeNotificationHref(" /deposit?tab=withdraw ")).toBe(
      "/deposit?tab=withdraw"
    );

    const notifications: UserNotification[] = [
      {
        id: "99999999-8888-4888-8888-888888888001",
        user_id: BUYER_USER_ID,
        kind: "order",
        title: "Đã hủy đơn quá hạn SLA #HLM-20261204-SLA",
        body: "Hệ thống đã hoàn 80.000 ₫ về ví của bạn.",
        href: "//evil.example.com/hijack",
        is_read: false,
        created_at: "2026-12-04T12:00:00.000Z",
      },
      {
        id: "99999999-8888-4888-8888-888888888002",
        user_id: BUYER_USER_ID,
        kind: "deposit",
        title: "Nạp ví thành công +110.000 ₫",
        body: "Mã đối soát HLM123456789 đã được cộng vào ví.",
        href: "/deposit",
        is_read: false,
        created_at: "2026-12-04T12:01:00.000Z",
      },
    ];

    const bellHtml = renderToStaticMarkup(
      <NotificationBell initialNotifications={notifications} />
    );
    expect(bellHtml).toContain('aria-haspopup="dialog"');
    expect(bellHtml).toContain('aria-label="Thông báo tài khoản"');
    expect(bellHtml).toContain(">2</span>");
    expect(bellHtml).not.toContain("evil.example.com");
  });
});
