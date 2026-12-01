import fs from "node:fs";
import path from "node:path";
import { PGlite } from "@electric-sql/pglite";
import { NextRequest } from "next/server";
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
vi.mock("next/cache", () => ({
  cacheTag: vi.fn(),
  updateTag: vi.fn(),
  revalidatePath: vi.fn(),
}));

import { GET as cronGet } from "@/app/api/cron/reconcile-deposits/route";
import { updateSiteSettingsSection } from "@/lib/admin/audit";
import {
  reconcileDepositRecord,
  reconcilePendingDeposits,
} from "@/lib/payments/zalopay";
import * as siteSettingsModule from "@/lib/settings/site-settings";
import * as supabaseAdmin from "@/lib/supabase/admin";
import type { Deposit } from "@/lib/supabase/types";
import {
  appearanceSettingsSchema,
  approveManualDepositSchema,
  approveManualOrderSchema,
  generalSettingsSchema,
  productUpsertSchema,
  rejectManualDepositSchema,
} from "@/lib/validation/admin";
import {
  BankInfoSettingsSchema,
  DEFAULT_FOOTER_SETTINGS,
  DEFAULT_SITE_SETTINGS,
  DEFAULT_STOREFRONT_CONTENT,
  GlobalAnnouncementSchema,
  parseSiteSettingsWithFallback,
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
];

const ADMIN_ID = "11111111-1111-4111-8111-111111111401";
const STAFF_DEPOSITS_ID = "11111111-1111-4111-8111-111111111402";
const BUYER_ID = "11111111-1111-4111-8111-111111111403";

const CAT_ID = "22222222-2222-4222-8222-222222222401";
const MANUAL_PROD_ID = "33333333-3333-4333-8333-333333333401";
const MANUAL_WH_PROD_ID = "33333333-3333-4333-8333-333333333402";
const FREE_LINK_PROD_ID = "33333333-3333-4333-8333-333333333403";
const FREE_DIRECT_PROD_ID = "33333333-3333-4333-8333-333333333404";

async function setupPGliteWithV4Migrations(): Promise<PGlite> {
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

function makeManualDeposit(overrides: Partial<Deposit> = {}): Deposit {
  return {
    id: "44444444-4444-4444-8444-444444444401",
    user_id: BUYER_ID,
    provider: "manual_bank",
    amount: 100_000,
    requested_amount: null,
    status: "pending",
    app_trans_id: "MANUAL_261129_AABBCC11",
    zp_trans_id: null,
    order_url: null,
    qr_code: null,
    raw_callback: null,
    error_note: null,
    transfer_note: "HLOI AABBCC",
    user_note: "Chuyển từ Vietcombank",
    reviewed_by: null,
    reviewed_at: null,
    expires_at: new Date(Date.now() - 60 * 60 * 1000).toISOString(),
    paid_at: null,
    last_queried_at: null,
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
    ...overrides,
  };
}

describe("v4 Workflows — Manual Orders, Manual Bank Deposits, Free/Bypass Modes & Broadcast", () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllEnvs();
  });

  describe("v4 Zod Validation Schemas & Deep-Merge Audit", () => {
    it("validates productUpsertSchema for paid_manual, free_link, free_direct, and legacy default", () => {
      const baseFields = {
        category_id: null,
        name: "San pham v4",
        slug: "san-pham-v4",
        short_description: "Mo ta ngan",
        description: "Mo ta chi tiet",
        price: 100_000,
        original_price: 150_000,
        thumbnail_url: "https://cdn.example.com/thumb.png",
        gallery_urls: [],
        badge_text: "HOT",
        is_featured: true,
        is_visible: true,
        is_on_sale: true,
        sort_order: 1,
      };

      // Omitted product_mode defaults to paid_auto for Stage 6 backward compatibility
      const legacyParsed = productUpsertSchema.safeParse(baseFields);
      expect(legacyParsed.success).toBe(true);
      if (legacyParsed.success) {
        expect(legacyParsed.data.product_mode).toBe("paid_auto");
      }

      // paid_manual valid
      const paidManualParsed = productUpsertSchema.safeParse({
        ...baseFields,
        product_mode: "paid_manual",
      });
      expect(paidManualParsed.success).toBe(true);

      // free_link without bypass_url must fail with explicit Vietnamese error
      const freeLinkMissingBypass = productUpsertSchema.safeParse({
        ...baseFields,
        product_mode: "free_link",
        price: 0,
        bypass_url: "",
      });
      expect(freeLinkMissingBypass.success).toBe(false);
      if (!freeLinkMissingBypass.success) {
        expect(freeLinkMissingBypass.error.issues[0]?.message).toContain(
          "đường dẫn vượt link"
        );
      }

      // free_link with unsafe javascript: URL must fail
      expect(
        productUpsertSchema.safeParse({
          ...baseFields,
          product_mode: "free_link",
          price: 0,
          bypass_url: "javascript:alert(1)",
        }).success
      ).toBe(false);

      // free_link with valid bypass_url & optional free_public_code passes
      const freeLinkValid = productUpsertSchema.safeParse({
        ...baseFields,
        product_mode: "free_link",
        price: 0,
        bypass_url: "https://link4m.com/v4demo",
        free_instruction: "Vuot link de nhan ma",
        free_public_code: "FREE-CODE-24H",
      });
      expect(freeLinkValid.success).toBe(true);

      // free_direct without free_public_code must fail with explicit Vietnamese error
      const freeDirectMissingCode = productUpsertSchema.safeParse({
        ...baseFields,
        product_mode: "free_direct",
        price: 0,
        free_public_code: "   ",
      });
      expect(freeDirectMissingCode.success).toBe(false);
      if (!freeDirectMissingCode.success) {
        expect(freeDirectMissingCode.error.issues[0]?.message).toContain(
          "mã code miễn phí"
        );
      }

      // free_direct with valid code passes
      expect(
        productUpsertSchema.safeParse({
          ...baseFields,
          product_mode: "free_direct",
          price: 0,
          free_public_code: "DIRECT-FREE-2026",
        }).success
      ).toBe(true);
    });

    it("validates approveManualOrderSchema, approveManualDepositSchema, rejectManualDepositSchema & GlobalAnnouncementSchema", () => {
      expect(
        approveManualOrderSchema.safeParse({
          orderId: MANUAL_PROD_ID,
          rawKeys: "KEY-A\nKEY-B",
          deliveryNote: "Cam on ban da ung ho",
        }).success
      ).toBe(true);

      expect(
        approveManualOrderSchema.safeParse({
          orderId: "not-a-uuid",
        }).success
      ).toBe(false);

      expect(
        approveManualDepositSchema.safeParse({
          depositId: MANUAL_PROD_ID,
          note: "Da nhan du tien",
        }).success
      ).toBe(true);

      expect(
        rejectManualDepositSchema.safeParse({
          depositId: MANUAL_PROD_ID,
          reason: "1234",
        }).success
      ).toBe(false);

      expect(
        rejectManualDepositSchema.safeParse({
          depositId: MANUAL_PROD_ID,
          reason: "Chua nhan duoc chuyen khoan",
        }).success
      ).toBe(true);

      expect(
        GlobalAnnouncementSchema.safeParse({
          enabled: true,
          title: "Khuyen mai v4",
          content_md: "**Giam 20%** tat ca goi VIP",
          level: "promo",
          cta_label: "Xem ngay",
          cta_href: "/store",
        }).success
      ).toBe(true);

      expect(
        GlobalAnnouncementSchema.safeParse({
          enabled: true,
          title: "XSS Test",
          content_md: "Bad",
          level: "info",
          cta_label: "Click",
          cta_href: "javascript:alert(1)",
        }).success
      ).toBe(false);

      expect(
        appearanceSettingsSchema.safeParse({
          theme: DEFAULT_SITE_SETTINGS.theme,
          hero: DEFAULT_SITE_SETTINGS.hero,
          character_slots: DEFAULT_SITE_SETTINGS.character_slots,
          homepage_sections: DEFAULT_SITE_SETTINGS.homepage_sections,
          support: DEFAULT_SITE_SETTINGS.support,
          music_widget_enabled: false,
          global_announcement: {
            enabled: true,
            title: "Thong bao bao tri",
            content_md: "He thong cap nhat",
            level: "warning",
            cta_label: "",
            cta_href: "",
          },
        }).success
      ).toBe(true);

      expect(
        BankInfoSettingsSchema.safeParse({
          enabled: true,
          bank_name: "MB Bank",
          account_number: "0123456789",
          account_holder: "HLOI MODS",
          qr_image_url: "https://cdn.example.com/qr.png",
          note: "Chuyen dung noi dung",
        }).success
      ).toBe(true);

      expect(
        BankInfoSettingsSchema.safeParse({
          enabled: true,
          bank_name: "MB Bank",
          account_number: "0123456789",
          account_holder: "HLOI MODS",
          qr_image_url: "http://insecure.example.com/qr.png",
        }).success
      ).toBe(false);
    });

    it("deep-merges global_announcement and bank_info.qr_image_url in updateSiteSettingsSection without clobbering sibling fields", async () => {
      vi.spyOn(siteSettingsModule, "invalidateSiteSettings").mockImplementation(
        () => {}
      );

      let storedSettings = {
        ...DEFAULT_SITE_SETTINGS,
        bank_info: {
          enabled: true,
          bank_name: "Vietcombank",
          account_number: "88889999",
          account_holder: "HLOI MODS",
          qr_image_url: "https://cdn.example.com/bank-qr.png",
          note: "Giữ nguyên khi cập nhật appearance",
        },
        global_announcement: {
          enabled: true,
          title: "Thông báo cũ",
          content_md: "Nội dung cũ",
          level: "info" as const,
          cta_label: "Cửa hàng",
          cta_href: "/store",
        },
      };

      const fakeSupabase = {
        from: vi.fn((table: string) => {
          if (table === "site_settings") {
            return {
              select: vi.fn().mockReturnValue({
                eq: vi.fn().mockReturnValue({
                  maybeSingle: vi.fn().mockResolvedValue({
                    data: { data: storedSettings },
                    error: null,
                  }),
                }),
              }),
              upsert: vi.fn(async (row: { data: typeof storedSettings }) => {
                storedSettings = row.data;
                return { error: null };
              }),
            };
          }
          if (table === "admin_audit_logs") {
            return {
              insert: vi.fn().mockResolvedValue({ error: null }),
            };
          }
          throw new Error(`Unexpected table: ${table}`);
        }),
      };

      const res = await updateSiteSettingsSection(
        { userId: ADMIN_ID },
        {
          action: "admin_update_appearance_settings",
          patch: {
            global_announcement: {
              enabled: true,
              title: "Thông báo v4 mới",
              content_md: "Ra mắt nạp duyệt tay",
              level: "promo",
              cta_label: "Nạp ngay",
              cta_href: "/deposit",
            },
          },
          supabase: fakeSupabase as never,
        }
      );

      expect(res.ok).toBe(true);
      if (res.ok) {
        expect(res.settings.global_announcement.title).toBe(
          "Thông báo v4 mới"
        );
        expect(res.settings.global_announcement.level).toBe("promo");
        expect(res.settings.bank_info.qr_image_url).toBe(
          "https://cdn.example.com/bank-qr.png"
        );
        expect(res.settings.bank_info.bank_name).toBe("Vietcombank");
      }
    });

    it("hydrates v4.3 storefront_content, footer, favicon/og and hero banner defaults from legacy seed JSON and validates new Admin schemas", () => {
      const legacySeedLike = {
        store_name: "HLoi Legacy",
        store_tagline: "Tagline cũ",
        maintenance_mode: false,
        maintenance_message: "Bảo trì",
        deposit_min_vnd: 10000,
        deposit_max_vnd: 5000000,
        theme: DEFAULT_SITE_SETTINGS.theme,
        hero: {
          badge: "Badge",
          title: "Title",
          subtitle: "Subtitle",
          primary_cta_label: "CTA 1",
          primary_cta_href: "/store",
          secondary_cta_label: "CTA 2",
          secondary_cta_href: "/deposit",
        },
        character_slots: {
          gojo: { label: "Gojo", media_url: null, media_type: "fallback" },
          sukuna: { label: "Sukuna", media_url: null, media_type: "fallback" },
          leon: { label: "Leon", media_url: null, media_type: "fallback" },
        },
        homepage_sections: {
          show_hero: true,
          show_character_showcase: true,
          show_featured_products: true,
          show_how_it_works: true,
          show_trust_bar: true,
        },
        music_widget_enabled: false,
        support: {
          discord_url: "",
          telegram_url: "",
          email: "support@hloimods.example",
          content_md: "Support",
        },
        policies: DEFAULT_SITE_SETTINGS.policies,
      };

      const hydrated = parseSiteSettingsWithFallback(legacySeedLike);
      expect(hydrated.store_name).toBe("HLoi Legacy");
      expect(hydrated.favicon_url).toBeNull();
      expect(hydrated.og_image_url).toBeNull();
      expect(hydrated.hero.right_panel_mode).toBe("live_preview");
      expect(hydrated.homepage_sections.show_free_products).toBe(false);
      expect(hydrated.homepage_sections.show_floating_social_dock).toBe(true);
      expect(hydrated.storefront_content).toEqual(DEFAULT_STOREFRONT_CONTENT);
      expect(hydrated.footer).toEqual(DEFAULT_FOOTER_SETTINGS);

      expect(
        appearanceSettingsSchema.safeParse({
          theme: DEFAULT_SITE_SETTINGS.theme,
          hero: {
            ...DEFAULT_SITE_SETTINGS.hero,
            right_panel_mode: "custom_banner",
            banner_image_url: "https://cdn.example.com/hero-banner.webp",
            banner_caption: "Banner Khuyến Mãi",
            banner_href: "/store?mode=paid",
            highlights: ["Chip 1", "Chip 2"],
          },
          character_slots: DEFAULT_SITE_SETTINGS.character_slots,
          homepage_sections: {
            ...DEFAULT_SITE_SETTINGS.homepage_sections,
            show_free_products: false,
            show_bottom_cta: false,
            show_neon_particles: false,
            show_floating_social_dock: false,
          },
          storefront_content: {
            ...DEFAULT_STOREFRONT_CONTENT,
            custom_nav_links: [{ label: "Tool Free", href: "/store?mode=free" }],
            trust_items: [{ title: "Siêu tốc", description: "Trong 1s" }],
            bottom_cta: {
              ...DEFAULT_STOREFRONT_CONTENT.bottom_cta,
              title: "CTA Mới",
            },
          },
          support: DEFAULT_SITE_SETTINGS.support,
          music_widget_enabled: true,
        }).success
      ).toBe(true);

      expect(
        generalSettingsSchema.safeParse({
          store_name: "HLoi Custom",
          store_tagline: "Tagline mới",
          logo_url: "https://cdn.example.com/logo.png",
          favicon_url: "https://cdn.example.com/favicon.png",
          og_image_url: "https://cdn.example.com/og.png",
          deposit_min_vnd: 10000,
          deposit_max_vnd: 10000000,
          maintenance_mode: false,
          maintenance_message: "Đang bảo trì",
          footer: {
            copyright_text: "Bản quyền HLoi.",
            compliance_note: "Bảo vệ dữ liệu cá nhân.",
            custom_links: [{ label: "Hướng dẫn", href: "/support" }],
          },
          policies: DEFAULT_SITE_SETTINGS.policies,
        }).success
      ).toBe(true);
    });

    it("deep-merges storefront_content and footer in updateSiteSettingsSection without clobbering sibling fields", async () => {
      vi.spyOn(siteSettingsModule, "invalidateSiteSettings").mockImplementation(
        () => {}
      );

      let storedSettings = {
        ...DEFAULT_SITE_SETTINGS,
        favicon_url: "https://cdn.example.com/favicon.png",
        footer: {
          copyright_text: "Footer giữ nguyên",
          compliance_note: "Compliance giữ nguyên",
          custom_links: [{ label: "Link Footer", href: "/support" }],
        },
        storefront_content: {
          ...DEFAULT_STOREFRONT_CONTENT,
          store_title: "Tiêu đề Store giữ nguyên",
          custom_nav_links: [{ label: "Nav Cũ", href: "/store" }],
        },
      };

      const fakeSupabase = {
        from: vi.fn((table: string) => {
          if (table === "site_settings") {
            return {
              select: vi.fn().mockReturnValue({
                eq: vi.fn().mockReturnValue({
                  maybeSingle: vi.fn().mockResolvedValue({
                    data: { data: storedSettings },
                    error: null,
                  }),
                }),
              }),
              upsert: vi.fn(async (row: { data: typeof storedSettings }) => {
                storedSettings = row.data;
                return { error: null };
              }),
            };
          }
          if (table === "admin_audit_logs") {
            return {
              insert: vi.fn().mockResolvedValue({ error: null }),
            };
          }
          throw new Error(`Unexpected table: ${table}`);
        }),
      };

      const res = await updateSiteSettingsSection(
        { userId: ADMIN_ID },
        {
          action: "admin_update_appearance_settings",
          patch: {
            storefront_content: {
              ...storedSettings.storefront_content,
              bottom_cta: {
                ...DEFAULT_STOREFRONT_CONTENT.bottom_cta,
                title: "Băng rôn CTA mới",
              },
            },
          },
          supabase: fakeSupabase as never,
        }
      );

      expect(res.ok).toBe(true);
      if (res.ok) {
        expect(res.settings.storefront_content.bottom_cta.title).toBe(
          "Băng rôn CTA mới"
        );
        expect(res.settings.storefront_content.custom_nav_links).toEqual([
          { label: "Nav Cũ", href: "/store" },
        ]);
        expect(res.settings.footer.copyright_text).toBe("Footer giữ nguyên");
        expect(res.settings.favicon_url).toBe(
          "https://cdn.example.com/favicon.png"
        );
      }
    });
  });

  describe("ZaloPay Reconciler Guard for manual_bank", () => {
    it("never queries or expires manual_bank deposits in reconcileDepositRecord or cron reconcilePendingDeposits", async () => {
      const manualExpiredLike = makeManualDeposit({
        expires_at: new Date(Date.now() - 48 * 60 * 60 * 1000).toISOString(),
      });

      const fakeProvider = {
        providerId: "zalopay" as const,
        isConfigured: () => true,
        createDeposit: vi.fn(),
        verifyCallback: vi.fn(),
        queryDeposit: vi.fn(),
      };
      const fakeAdminUpdate = vi.fn();
      const fakeAdmin = {
        from: vi.fn(() => ({
          update: fakeAdminUpdate,
        })),
      };

      const outcome = await reconcileDepositRecord(manualExpiredLike, {
        admin: fakeAdmin as never,
        provider: fakeProvider,
      });

      expect(outcome).toEqual({
        deposit: manualExpiredLike,
        action: "unchanged",
        queried: false,
        credited: false,
      });
      expect(fakeProvider.queryDeposit).not.toHaveBeenCalled();
      expect(fakeAdminUpdate).not.toHaveBeenCalled();

      // Test reconcilePendingDeposits passes .eq("provider", "zalopay") and skips manual_bank
      const eqCalls: [string, string][] = [];
      const chainAdmin = {
        from: vi.fn(() => ({
          select: vi.fn().mockReturnValue({
            eq: vi.fn((col: string, val: string) => {
              eqCalls.push([col, val]);
              return {
                eq: vi.fn((col2: string, val2: string) => {
                  eqCalls.push([col2, val2]);
                  return {
                    order: vi.fn().mockReturnValue({
                      limit: vi.fn().mockResolvedValue({
                        data: [manualExpiredLike],
                        error: null,
                      }),
                    }),
                  };
                }),
              };
            }),
          }),
        })),
      };

      const batchSummary = await reconcilePendingDeposits({
        admin: chainAdmin as never,
        provider: fakeProvider,
        providerFilter: "zalopay",
      });
      expect(eqCalls).toEqual([
        ["status", "pending"],
        ["provider", "zalopay"],
      ]);
      expect(batchSummary).toEqual({
        scanned: 0,
        credited: 0,
        expired: 0,
        failed: 0,
        stillPending: 0,
        errors: 0,
      });

      // Test cron route passes providerFilter: "zalopay"
      vi.stubEnv("CRON_SECRET", "cron-secret-v4-test");
      vi.spyOn(supabaseAdmin, "tryCreateAdminClient").mockReturnValue(
        chainAdmin as never
      );
      const cronRes = await cronGet(
        new NextRequest("http://localhost:3000/api/cron/reconcile-deposits", {
          headers: { authorization: "Bearer cron-secret-v4-test" },
        })
      );
      expect(cronRes.status).toBe(200);
      expect(await cronRes.json()).toEqual({
        ok: true,
        scanned: 0,
        credited: 0,
        expired: 0,
        failed: 0,
        stillPending: 0,
        errors: 0,
      });
    });
  });

  describe("PGlite End-to-End v4 Database Workflows (Migrations 0001..0008)", () => {
    let db: PGlite;

    beforeAll(async () => {
      db = await setupPGliteWithV4Migrations();

      await db.query(
        `INSERT INTO auth.users (id, email, raw_user_meta_data) VALUES
          ($1, 'suite.admin@hloimods.test', '{"full_name": "Admin"}'::jsonb),
          ($2, 'staff.deposits@hloimods.test', '{"full_name": "Staff Deposits"}'::jsonb),
          ($3, 'buyer@hloimods.test', '{"full_name": "Buyer"}'::jsonb)`,
        [ADMIN_ID, STAFF_DEPOSITS_ID, BUYER_ID]
      );

      await db.query(`UPDATE public.profiles SET role = 'admin' WHERE id = $1`, [
        ADMIN_ID,
      ]);
      await db.query(
        `UPDATE public.profiles SET role = 'staff', staff_permissions = '{"manage_deposits": true}'::jsonb WHERE id = $1`,
        [STAFF_DEPOSITS_ID]
      );

      await asRole(db, "authenticated", ADMIN_ID, async () => {
        await db.query(
          `INSERT INTO public.categories (id, name, slug, sort_order, is_visible)
           VALUES ($1, 'V4 Test Category', 'v4-test-category', 1, true)`,
          [CAT_ID]
        );

        await db.query(
          `INSERT INTO public.products (
            id, category_id, name, slug, short_description, price, is_visible, is_on_sale,
            product_mode, bypass_url, free_instruction, free_public_code
          ) VALUES
            ($1, $5, 'VIP Manual Product', 'vip-manual-product', 'Manual review', 200000, true, true, 'paid_manual', NULL, '', NULL),
            ($2, $5, 'VIP Manual Warehouse', 'vip-manual-warehouse', 'Manual pull warehouse', 150000, true, true, 'paid_manual', NULL, '', NULL),
            ($3, $5, 'Free Bypass Tool', 'free-bypass-tool', 'Free via link', 0, true, true, 'free_link', 'https://link4m.com/demo-v4', 'Vuot link nhan code', 'HIDDEN-LINK-DEST-CODE'),
            ($4, $5, 'Free Direct Tool', 'free-direct-tool', 'Free direct code', 0, true, true, 'free_direct', NULL, 'Nhap code truc tiep', 'PUBLIC-DIRECT-CODE')`,
          [
            MANUAL_PROD_ID,
            MANUAL_WH_PROD_ID,
            FREE_LINK_PROD_ID,
            FREE_DIRECT_PROD_ID,
            CAT_ID,
          ]
        );

        await db.query(
          `SELECT public.admin_import_keys($1, ARRAY['WH-MANUAL-KEY-01', 'WH-MANUAL-KEY-02'])`,
          [MANUAL_WH_PROD_ID]
        );
      });
    });

    afterAll(async () => {
      await db.close();
    });

    it("handles manual bank deposits end-to-end: request, approval, idempotency, rejection, permissions & wallet_integrity", async () => {
      // Invalid amount below min (10,000) -> INVALID_AMOUNT
      await expect(
        asRole(db, "authenticated", BUYER_ID, () =>
          db.query(`SELECT public.create_manual_deposit_request(5000, 'Too low')`)
        )
      ).rejects.toThrow(/INVALID_AMOUNT/);

      // Member creates 1st manual deposit request
      const dep1Res = await asRole(db, "authenticated", BUYER_ID, () =>
        db.query<{
          result: {
            id: string;
            provider: string;
            status: string;
            app_trans_id: string;
            transfer_note: string;
            user_note: string;
            amount: number;
          };
        }>(
          `SELECT public.create_manual_deposit_request(500000, '  CK tu MB Bank  ') AS result`
        )
      );
      const dep1 = dep1Res.rows[0]!.result;
      expect(dep1.provider).toBe("manual_bank");
      expect(dep1.status).toBe("pending");
      expect(dep1.amount).toBe(500_000);
      expect(dep1.app_trans_id).toMatch(/^MANUAL_\d{6}_[A-F0-9]{8}$/);
      expect(dep1.transfer_note).toMatch(/^HLOI [A-F0-9]{6}$/);
      expect(dep1.user_note).toBe("CK tu MB Bank");

      // Member cannot approve their own deposit -> FORBIDDEN
      await expect(
        asRole(db, "authenticated", BUYER_ID, () =>
          db.query(
            `SELECT public.admin_approve_manual_deposit($1, 'Self approve')`,
            [dep1.id]
          )
        )
      ).rejects.toThrow(/FORBIDDEN/);

      // Staff with manage_deposits approves dep1 -> credits 500,000 cleanly
      const approveRes = await asRole(
        db,
        "authenticated",
        STAFF_DEPOSITS_ID,
        () =>
          db.query<{
            result: {
              already_paid: boolean;
              amount: number;
              balance_after: number;
            };
          }>(
            `SELECT public.admin_approve_manual_deposit($1, 'Da nhan du 500k') AS result`,
            [dep1.id]
          )
      );
      expect(approveRes.rows[0]?.result).toMatchObject({
        already_paid: false,
        amount: 500_000,
        balance_after: 500_000,
      });

      // Re-approving is idempotent
      const reApproveRes = await asRole(db, "authenticated", ADMIN_ID, () =>
        db.query<{
          result: { already_paid: boolean; balance_after: number };
        }>(
          `SELECT public.admin_approve_manual_deposit($1, 'Click nham lan 2') AS result`,
          [dep1.id]
        )
      );
      expect(reApproveRes.rows[0]?.result).toMatchObject({
        already_paid: true,
        balance_after: 500_000,
      });

      // Member creates 2nd manual deposit request, Admin rejects it
      const dep2Res = await asRole(db, "authenticated", BUYER_ID, () =>
        db.query<{ result: { id: string } }>(
          `SELECT public.create_manual_deposit_request(250000, 'Test reject') AS result`
        )
      );
      const dep2Id = dep2Res.rows[0]!.result.id;

      // Reject with short reason (< 5 chars) fails
      await expect(
        asRole(db, "authenticated", STAFF_DEPOSITS_ID, () =>
          db.query(`SELECT public.admin_reject_manual_deposit($1, '1234')`, [
            dep2Id,
          ])
        )
      ).rejects.toThrow(/EMPTY_REASON/);

      // Valid rejection sets status = cancelled and does NOT credit balance
      const rejectRes = await asRole(
        db,
        "authenticated",
        STAFF_DEPOSITS_ID,
        () =>
          db.query<{ result: { deposit_id: string; status: string } }>(
            `SELECT public.admin_reject_manual_deposit($1, 'Khong tim thay giao dich CK') AS result`,
            [dep2Id]
          )
      );
      expect(rejectRes.rows[0]?.result).toEqual({
        deposit_id: dep2Id,
        status: "cancelled",
      });

      const dep2Row = await db.query<{ status: string; error_note: string }>(
        `SELECT status, error_note FROM public.deposits WHERE id = $1`,
        [dep2Id]
      );
      expect(dep2Row.rows[0]).toEqual({
        status: "cancelled",
        error_note: "Khong tim thay giao dich CK",
      });

      // Cannot approve a cancelled deposit
      await expect(
        asRole(db, "authenticated", ADMIN_ID, () =>
          db.query(
            `SELECT public.admin_approve_manual_deposit($1, 'Try after cancel')`,
            [dep2Id]
          )
        )
      ).rejects.toThrow(/DEPOSIT_NOT_PAYABLE/);

      // Check max 3 pending deposits limit
      const pendingIds: string[] = [];
      for (let i = 0; i < 3; i += 1) {
        const res = await asRole(db, "authenticated", BUYER_ID, () =>
          db.query<{ result: { id: string } }>(
            `SELECT public.create_manual_deposit_request(50000, $1) AS result`,
            [`Pending ${i + 1}`]
          )
        );
        pendingIds.push(res.rows[0]!.result.id);
      }

      await expect(
        asRole(db, "authenticated", BUYER_ID, () =>
          db.query(
            `SELECT public.create_manual_deposit_request(50000, '4th pending')`
          )
        )
      ).rejects.toThrow(/TOO_MANY_PENDING_DEPOSITS/);

      // Clean up the 3 test pending deposits via reject so wallet stays at 500,000
      for (const pid of pendingIds) {
        await asRole(db, "authenticated", ADMIN_ID, () =>
          db.query(
            `SELECT public.admin_reject_manual_deposit($1, 'Don kiem thu gioi han 3 pending')`,
            [pid]
          )
        );
      }

      const integrityRes = await db.query(
        `SELECT * FROM public.wallet_integrity`
      );
      expect(integrityRes.rows).toHaveLength(0);
    });

    it("handles paid_manual purchase -> pending_approval -> admin_approve_manual_order -> buyer reads key -> sold_count & wallet_integrity", async () => {
      // Buyer purchases paid_manual product (200,000) with customer_note
      const orderRes = await asRole(db, "authenticated", BUYER_ID, () =>
        db.query<{
          result: {
            order_id: string;
            order_code: string;
            status: string;
            balance_after: number;
          };
        }>(
          `SELECT public.purchase_product($1, 1, 'v4-manual-order-1', 'UID: 99887766') AS result`,
          [MANUAL_PROD_ID]
        )
      );
      const order = orderRes.rows[0]!.result;
      expect(order.status).toBe("pending_approval");
      expect(order.balance_after).toBe(300_000);

      // Verify order row has fulfillment_mode = 'manual' & customer_note, and sold_count is still 0
      const orderCheck = await db.query<{
        fulfillment_mode: string;
        customer_note: string;
      }>(
        `SELECT fulfillment_mode, customer_note FROM public.orders WHERE id = $1`,
        [order.order_id]
      );
      expect(orderCheck.rows[0]).toEqual({
        fulfillment_mode: "manual",
        customer_note: "UID: 99887766",
      });

      const prodBefore = await db.query<{ sold_count: number }>(
        `SELECT sold_count FROM public.products WHERE id = $1`,
        [MANUAL_PROD_ID]
      );
      expect(prodBefore.rows[0]?.sold_count).toBe(0);

      // Dashboard metrics should report pending_approval_orders_count = 1
      const metricsRes = await asRole(db, "authenticated", ADMIN_ID, () =>
        db.query<{
          result: { pending_approval_orders_count: number };
        }>(`SELECT public.get_admin_dashboard_metrics() AS result`)
      );
      expect(metricsRes.rows[0]?.result.pending_approval_orders_count).toBe(1);

      // Buyer cannot read keys while pending_approval (neither via RPC nor direct table select)
      await expect(
        asRole(db, "authenticated", BUYER_ID, () =>
          db.query(`SELECT * FROM public.get_my_order_keys($1)`, [
            order.order_id,
          ])
        )
      ).rejects.toThrow();

      // Staff without manage_orders cannot approve
      await expect(
        asRole(db, "authenticated", STAFF_DEPOSITS_ID, () =>
          db.query(
            `SELECT public.admin_approve_manual_order($1, ARRAY['HACK-KEY'], 'No perm')`,
            [order.order_id]
          )
        )
      ).rejects.toThrow(/FORBIDDEN/);

      // Admin approves with pasted key + delivery note
      const approveRes = await asRole(db, "authenticated", ADMIN_ID, () =>
        db.query<{
          result: { status: string; delivered_keys_count: number };
        }>(
          `SELECT public.admin_approve_manual_order($1, ARRAY['MANUAL-VIP-KEY-999'], 'Da kich hoat cho UID 99887766') AS result`,
          [order.order_id]
        )
      );
      expect(approveRes.rows[0]?.result).toMatchObject({
        status: "completed",
        delivered_keys_count: 1,
      });

      // Re-approving completed order fails with ORDER_NOT_PENDING
      await expect(
        asRole(db, "authenticated", ADMIN_ID, () =>
          db.query(
            `SELECT public.admin_approve_manual_order($1, ARRAY['KEY-2'], 'Again')`,
            [order.order_id]
          )
        )
      ).rejects.toThrow(/ORDER_NOT_PENDING/);

      // Buyer now reads delivered key via get_my_order_keys
      const keysRes = await asRole(db, "authenticated", BUYER_ID, () =>
        db.query<{ key_value: string; status: string }>(
          `SELECT key_value, status FROM public.get_my_order_keys($1)`,
          [order.order_id]
        )
      );
      expect(keysRes.rows).toEqual([
        { key_value: "MANUAL-VIP-KEY-999", status: "sold" },
      ]);

      // Verify sold_count increased to 1 & admin_delivery_note saved
      const prodAfter = await db.query<{ sold_count: number }>(
        `SELECT sold_count FROM public.products WHERE id = $1`,
        [MANUAL_PROD_ID]
      );
      expect(prodAfter.rows[0]?.sold_count).toBe(1);

      const orderAfter = await db.query<{
        status: string;
        admin_delivery_note: string;
        approved_by: string;
      }>(
        `SELECT status, admin_delivery_note, approved_by FROM public.orders WHERE id = $1`,
        [order.order_id]
      );
      expect(orderAfter.rows[0]).toEqual({
        status: "completed",
        admin_delivery_note: "Da kich hoat cho UID 99887766",
        approved_by: ADMIN_ID,
      });

      // Also verify warehouse auto-pull on paid_manual when p_delivered_keys is empty
      const whOrderRes = await asRole(db, "authenticated", BUYER_ID, () =>
        db.query<{
          result: { order_id: string; balance_after: number };
        }>(
          `SELECT public.purchase_product($1, 1, 'v4-manual-wh-order', '') AS result`,
          [MANUAL_WH_PROD_ID]
        )
      );
      const whOrderId = whOrderRes.rows[0]!.result.order_id;
      expect(whOrderRes.rows[0]!.result.balance_after).toBe(150_000);

      const whApproveRes = await asRole(db, "authenticated", ADMIN_ID, () =>
        db.query<{
          result: { status: string; delivered_keys_count: number };
        }>(
          `SELECT public.admin_approve_manual_order($1, ARRAY[]::text[], '') AS result`,
          [whOrderId]
        )
      );
      expect(whApproveRes.rows[0]?.result.delivered_keys_count).toBe(1);

      const whKeysRes = await asRole(db, "authenticated", BUYER_ID, () =>
        db.query<{ key_value: string }>(
          `SELECT key_value FROM public.get_my_order_keys($1)`,
          [whOrderId]
        )
      );
      expect(["WH-MANUAL-KEY-01", "WH-MANUAL-KEY-02"]).toContain(
        whKeysRes.rows[0]?.key_value
      );

      const integrityRes = await db.query(
        `SELECT * FROM public.wallet_integrity`
      );
      expect(integrityRes.rows).toHaveLength(0);
    });

    it("rejects pending_approval paid_manual order via admin_refund_order: refunds balance cleanly and preserves sold_count = 0", async () => {
      // Create a fresh paid_manual product with sold_count = 0
      const rejectProdId = "33333333-3333-4333-8333-333333333499";
      await asRole(db, "authenticated", ADMIN_ID, () =>
        db.query(
          `INSERT INTO public.products (
            id, category_id, name, slug, short_description, price, is_visible, is_on_sale, product_mode
          ) VALUES ($1, $2, 'Manual Refund Test', 'manual-refund-test', 'Desc', 100000, true, true, 'paid_manual')`,
          [rejectProdId, CAT_ID]
        )
      );

      // Buyer purchases (balance 150,000 -> 50,000)
      const orderRes = await asRole(db, "authenticated", BUYER_ID, () =>
        db.query<{ result: { order_id: string; balance_after: number } }>(
          `SELECT public.purchase_product($1, 1, 'v4-manual-refund-1', 'Can hoan') AS result`,
          [rejectProdId]
        )
      );
      const orderId = orderRes.rows[0]!.result.order_id;
      expect(orderRes.rows[0]!.result.balance_after).toBe(50_000);

      // Admin rejects via admin_refund_order -> balance returns to 150,000 and sold_count stays 0
      const refundRes = await asRole(db, "authenticated", ADMIN_ID, () =>
        db.query<{
          result: {
            status: string;
            refunded_amount: number;
            balance_after: number;
          };
        }>(
          `SELECT public.admin_refund_order($1, 'Tu choi don duyet tay va hoan tien', true) AS result`,
          [orderId]
        )
      );
      expect(refundRes.rows[0]?.result).toMatchObject({
        status: "refunded",
        refunded_amount: 100_000,
        balance_after: 150_000,
      });

      const prodAfter = await db.query<{ sold_count: number }>(
        `SELECT sold_count FROM public.products WHERE id = $1`,
        [rejectProdId]
      );
      expect(prodAfter.rows[0]?.sold_count).toBe(0);

      const integrityRes = await db.query(
        `SELECT * FROM public.wallet_integrity`
      );
      expect(integrityRes.rows).toHaveLength(0);
    });

    it("blocks purchase_product on free modes, exposes anon get_free_destination_code, and hides free_link code in products_public", async () => {
      // purchase_product blocked for both free_link and free_direct
      await expect(
        asRole(db, "authenticated", BUYER_ID, () =>
          db.query(
            `SELECT public.purchase_product($1, 1, 'v4-free-link-block', '')`,
            [FREE_LINK_PROD_ID]
          )
        )
      ).rejects.toThrow(/FREE_PRODUCT_NO_ORDER/);

      await expect(
        asRole(db, "authenticated", BUYER_ID, () =>
          db.query(
            `SELECT public.purchase_product($1, 1, 'v4-free-direct-block', '')`,
            [FREE_DIRECT_PROD_ID]
          )
        )
      ).rejects.toThrow(/FREE_PRODUCT_NO_ORDER/);

      // products_public hides free_public_code on free_link (free_direct_code = NULL) and exposes it on free_direct
      const publicViewRes = await asRole(db, "anon", null, () =>
        db.query<{
          slug: string;
          product_mode: string;
          bypass_url: string | null;
          free_direct_code: string | null;
          in_stock: boolean;
        }>(
          `SELECT slug, product_mode, bypass_url, free_direct_code, in_stock
           FROM public.products_public
           WHERE id IN ($1, $2)
           ORDER BY slug ASC`,
          [FREE_LINK_PROD_ID, FREE_DIRECT_PROD_ID]
        )
      );
      expect(publicViewRes.rows).toEqual([
        {
          slug: "free-bypass-tool",
          product_mode: "free_link",
          bypass_url: "https://link4m.com/demo-v4",
          free_direct_code: null,
          in_stock: true,
        },
        {
          slug: "free-direct-tool",
          product_mode: "free_direct",
          bypass_url: null,
          free_direct_code: "PUBLIC-DIRECT-CODE",
          in_stock: true,
        },
      ]);

      // anon can call get_free_destination_code without logging in
      const destRes = await asRole(db, "anon", null, () =>
        db.query<{
          result: {
            found: boolean;
            slug: string;
            product_mode: string;
            code: string;
            instruction: string;
            bypass_url: string | null;
          };
        }>(
          `SELECT public.get_free_destination_code('free-bypass-tool') AS result`
        )
      );
      expect(destRes.rows[0]?.result).toMatchObject({
        found: true,
        slug: "free-bypass-tool",
        product_mode: "free_link",
        code: "HIDDEN-LINK-DEST-CODE",
        instruction: "Vuot link nhan code",
        bypass_url: "https://link4m.com/demo-v4",
      });

      // Unknown or paid slug returns found: false
      const paidDestRes = await asRole(db, "anon", null, () =>
        db.query<{ result: { found: boolean } }>(
          `SELECT public.get_free_destination_code('vip-manual-product') AS result`
        )
      );
      expect(paidDestRes.rows[0]?.result).toEqual({ found: false });

      const integrityRes = await db.query(
        `SELECT * FROM public.wallet_integrity`
      );
      expect(integrityRes.rows).toHaveLength(0);
    });

    it("blocks direct anon/authenticated SELECT on products.free_public_code and restricts admin_get_product_free_code to manage_products", async () => {
      // Direct column read of free_public_code must fail for anon & regular buyer
      await expect(
        asRole(db, "anon", null, () =>
          db.query(
            `SELECT free_public_code FROM public.products WHERE id = $1`,
            [FREE_LINK_PROD_ID]
          )
        )
      ).rejects.toThrow(/permission denied/i);

      await expect(
        asRole(db, "authenticated", BUYER_ID, () =>
          db.query(
            `SELECT free_public_code FROM public.products WHERE id = $1`,
            [FREE_LINK_PROD_ID]
          )
        )
      ).rejects.toThrow(/permission denied/i);

      // Non-secret columns remain readable by anon via RLS when is_visible = true
      const safeCols = await asRole(db, "anon", null, () =>
        db.query<{ id: string; slug: string; bypass_url: string | null }>(
          `SELECT id, slug, bypass_url FROM public.products WHERE id = $1`,
          [FREE_LINK_PROD_ID]
        )
      );
      expect(safeCols.rows[0]?.slug).toBe("free-bypass-tool");

      // Staff without manage_products is rejected by admin_get_product_free_code
      await expect(
        asRole(db, "authenticated", STAFF_DEPOSITS_ID, () =>
          db.query(`SELECT public.admin_get_product_free_code($1)`, [
            FREE_LINK_PROD_ID,
          ])
        )
      ).rejects.toThrow(/FORBIDDEN/);

      // Admin can insert/update free_public_code returning safe columns and read via RPC
      const colSecProdId = "33333333-3333-4333-8333-333333333498";
      const inserted = await asRole(db, "authenticated", ADMIN_ID, () =>
        db.query<{ id: string; slug: string }>(
          `INSERT INTO public.products (
            id, category_id, name, slug, short_description, price, is_visible, is_on_sale, product_mode, bypass_url, free_public_code
          ) VALUES ($1, $2, 'Sec Bypass', 'sec-bypass', 'Desc', 0, true, true, 'free_link', 'https://link4m.com/sec', 'SECRET-CODE-V41')
          RETURNING id, slug`,
          [colSecProdId, CAT_ID]
        )
      );
      expect(inserted.rows[0]?.id).toBe(colSecProdId);

      const updated = await asRole(db, "authenticated", ADMIN_ID, () =>
        db.query<{ id: string }>(
          `UPDATE public.products SET free_public_code = 'SECRET-CODE-V41-NEW' WHERE id = $1 RETURNING id`,
          [colSecProdId]
        )
      );
      expect(updated.rows[0]?.id).toBe(colSecProdId);

      const rpcCode = await asRole(db, "authenticated", ADMIN_ID, () =>
        db.query<{ code: string | null }>(
          `SELECT public.admin_get_product_free_code($1) AS code`,
          [colSecProdId]
        )
      );
      expect(rpcCode.rows[0]?.code).toBe("SECRET-CODE-V41-NEW");
    });

    it("enforces unique case-insensitive username, blocks profile username tampering, and promotes default admin via bootstrap_default_admin_account", async () => {
      const USER_A = "77777777-7777-4777-8777-777777777701";
      const USER_B = "77777777-7777-4777-8777-777777777702";
      const DEF_ADMIN = "77777777-7777-4777-8777-777777777703";

      await db.query(
        `INSERT INTO auth.users (id, email, raw_user_meta_data)
         VALUES ($1, 'khach_vip@users.hloimods.local', '{"username":"khach_vip","full_name":"Khach VIP"}'::jsonb)`,
        [USER_A]
      );

      const profA = await db.query<{ username: string; role: string }>(
        `SELECT username, role FROM public.profiles WHERE id = $1`,
        [USER_A]
      );
      expect(profA.rows[0]).toEqual({ username: "khach_vip", role: "member" });

      // Duplicate case-insensitive username on profiles directly fails UNIQUE index
      await db.query(
        `INSERT INTO auth.users (id, email, raw_user_meta_data)
         VALUES ($1, 'khach_other@users.hloimods.local', '{"username":"khach_other"}'::jsonb)`,
        [USER_B]
      );
      await expect(
        db.query(`UPDATE public.profiles SET username = 'KHACH_VIP' WHERE id = $1`, [
          USER_B,
        ])
      ).rejects.toThrow();

      // Authenticated user cannot mutate own username column
      await expect(
        asRole(db, "authenticated", USER_A, () =>
          db.query(
            `UPDATE public.profiles SET username = 'hacked_name' WHERE id = $1`,
            [USER_A]
          )
        )
      ).rejects.toThrow(/FORBIDDEN_PROFILE_COLUMN_UPDATE|permission denied/i);

      // Non-service role cannot call bootstrap_default_admin_account
      await expect(
        asRole(db, "authenticated", USER_A, () =>
          db.query(`SELECT public.bootstrap_default_admin_account($1)`, [USER_A])
        )
      ).rejects.toThrow(/permission denied/i);

      // bootstrap_default_admin_account rejects non-'admin' username
      await expect(
        db.query(`SELECT public.bootstrap_default_admin_account($1)`, [USER_A])
      ).rejects.toThrow(/INVALID_DEFAULT_ADMIN/);

      // Insert 'admin' user and promote via bootstrap_default_admin_account
      await db.query(
        `INSERT INTO auth.users (id, email, raw_user_meta_data)
         VALUES ($1, 'admin@users.hloimods.local', '{"username":"admin","full_name":"Administrator"}'::jsonb)`,
        [DEF_ADMIN]
      );

      const promoRes = await db.query<{
        result: { promoted: boolean; user_id: string };
      }>(
        `SELECT public.bootstrap_default_admin_account($1) AS result`,
        [DEF_ADMIN]
      );
      expect(promoRes.rows[0]?.result).toMatchObject({
        promoted: true,
        user_id: DEF_ADMIN,
      });

      const adminCheck = await db.query<{ username: string; role: string }>(
        `SELECT username, role FROM public.profiles WHERE id = $1`,
        [DEF_ADMIN]
      );
      expect(adminCheck.rows[0]).toEqual({ username: "admin", role: "admin" });

      // Idempotent second call returns promoted: false, already_admin: true
      const secondRes = await db.query<{
        result: { promoted: boolean; already_admin: boolean };
      }>(
        `SELECT public.bootstrap_default_admin_account($1) AS result`,
        [DEF_ADMIN]
      );
      expect(secondRes.rows[0]?.result).toMatchObject({
        promoted: false,
        already_admin: true,
      });
    });
  });
});
