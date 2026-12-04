import fs from "node:fs";
import path from "node:path";
import { PGlite } from "@electric-sql/pglite";
import { afterEach, beforeAll, afterAll, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({
  cacheTag: vi.fn(),
  updateTag: vi.fn(),
  revalidatePath: vi.fn(),
}));

import {
  getMaskedZaloPayStatus,
  maskZaloPayAppId,
  updateSiteSettingsSection,
} from "@/lib/admin/audit";
import * as siteSettingsModule from "@/lib/settings/site-settings";
import {
  adjustBalanceSchema,
  appearanceSettingsSchema,
  categoryUpsertSchema,
  generalSettingsSchema,
  importKeysSchema,
  musicTrackUpsertSchema,
  productUpsertSchema,
  refundOrderSchema,
  setUserBanSchema,
  updateUserRoleSchema,
  validateHeroMediaFile,
  validateMusicAudioFile,
  validateProductImageFile,
} from "@/lib/validation/admin";
import { DEFAULT_SITE_SETTINGS } from "@/lib/validation/settings";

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
const SEED_FILE = "supabase/seed.sql";

const ADMIN_ID = "11111111-1111-4111-8111-111111111101";
const STAFF_USERS_ID = "11111111-1111-4111-8111-111111111102";
const STAFF_ORDERS_ID = "11111111-1111-4111-8111-111111111103";
const MEMBER_ID = "11111111-1111-4111-8111-111111111104";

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

describe("Stage 6 — Admin CMS Validation, Audit, Masked ZaloPay Status & PGlite RPCs", () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllEnvs();
  });

  describe("Masked ZaloPay Status & Secrets Protection", () => {
    it("masks ZaloPay app_id consistently across lengths", () => {
      expect(maskZaloPayAppId("2553")).toBe("25**");
      expect(maskZaloPayAppId("25")).toBe("**");
      expect(maskZaloPayAppId("1")).toBe("*");
      expect(maskZaloPayAppId("123456")).toBe("12****");
      expect(maskZaloPayAppId("  ")).toBe("");
    });

    it("returns unconfigured status when keys are missing and never exposes raw key1/key2", () => {
      vi.stubEnv("ZALOPAY_APP_ID", "");
      vi.stubEnv("ZALOPAY_KEY1", "");
      vi.stubEnv("ZALOPAY_KEY2", "");
      vi.stubEnv("ZALOPAY_ENDPOINT", "");

      const status = getMaskedZaloPayStatus();
      expect(status.configured).toBe(false);
      expect(status.environment).toBe("unconfigured");
      expect(status.maskedAppId).toBeNull();
      expect(status.missingVars).toEqual([
        "ZALOPAY_APP_ID",
        "ZALOPAY_KEY1",
        "ZALOPAY_KEY2",
        "ZALOPAY_ENDPOINT",
      ]);
    });

    it("reports sandbox/production status with masked app_id and zero secret key leakage", () => {
      const secretKey1 = "PcY4iZIKFCIdgZvA6ueMcMHHUbRLYjPL";
      const secretKey2 = "kLtgPl8HHhfvMuDHPwKfgfsY4Ydm9eIz";

      vi.stubEnv("ZALOPAY_APP_ID", "2553");
      vi.stubEnv("ZALOPAY_KEY1", secretKey1);
      vi.stubEnv("ZALOPAY_KEY2", secretKey2);
      vi.stubEnv("ZALOPAY_ENDPOINT", "https://sb-openapi.zalopay.vn/v2");
      vi.stubEnv(
        "ZALOPAY_CALLBACK_URL",
        "https://hloimods.vn/api/payments/zalopay/callback"
      );

      const sandboxStatus = getMaskedZaloPayStatus();
      expect(sandboxStatus).toEqual({
        configured: true,
        environment: "sandbox",
        maskedAppId: "25**",
        callbackUrl: "https://hloimods.vn/api/payments/zalopay/callback",
        missingVars: [],
      });

      const serialized = JSON.stringify(sandboxStatus);
      expect(serialized).not.toContain(secretKey1);
      expect(serialized).not.toContain(secretKey2);
      expect(serialized).not.toContain("2553");

      vi.stubEnv("ZALOPAY_ENDPOINT", "https://openapi.zalopay.vn/v2");
      const prodStatus = getMaskedZaloPayStatus();
      expect(prodStatus.environment).toBe("production");
      expect(prodStatus.maskedAppId).toBe("25**");
    });
  });

  describe("Admin Zod Validation & Upload Validators", () => {
    it("validates categoryUpsertSchema, productUpsertSchema, and importKeysSchema", () => {
      expect(
        categoryUpsertSchema.safeParse({
          name: "Mod Pro",
          slug: "mod-pro",
          description: "Mô tả",
          sort_order: 1,
          is_visible: true,
        }).success
      ).toBe(true);

      expect(
        categoryUpsertSchema.safeParse({
          name: "Mod Pro",
          slug: "Invalid Slug!",
          description: null,
          sort_order: 1,
          is_visible: true,
        }).success
      ).toBe(false);

      expect(
        productUpsertSchema.safeParse({
          category_id: null,
          name: "Tool X",
          slug: "tool-x",
          short_description: "Ngắn",
          description: "Chi tiết",
          price: 100000,
          original_price: 150000,
          thumbnail_url: "https://cdn.example.com/tool.png",
          gallery_urls: ["https://cdn.example.com/1.png"],
          badge_text: "HOT",
          is_featured: true,
          is_visible: true,
          is_on_sale: true,
          sort_order: 1,
        }).success
      ).toBe(true);

      expect(
        productUpsertSchema.safeParse({
          category_id: null,
          name: "Tool X",
          slug: "tool-x",
          short_description: "",
          description: "",
          price: -500,
          original_price: null,
          thumbnail_url: "javascript:alert(1)",
          gallery_urls: [],
          badge_text: null,
          is_featured: false,
          is_visible: true,
          is_on_sale: true,
          sort_order: 0,
        }).success
      ).toBe(false);

      expect(
        importKeysSchema.safeParse({
          productId: PRODUCT_1_ID,
          rawKeys: "KEY-1\nKEY-2",
        }).success
      ).toBe(true);
      expect(
        importKeysSchema.safeParse({
          productId: PRODUCT_1_ID,
          rawKeys: "   ",
        }).success
      ).toBe(false);
    });

    it("rejects short reasons (< 5 chars), zero balance delta, and invalid role permissions", () => {
      expect(
        refundOrderSchema.safeParse({
          orderId: PRODUCT_1_ID,
          reason: "abc",
          revokeKeys: true,
        }).success
      ).toBe(false);

      expect(
        adjustBalanceSchema.safeParse({
          targetUserId: MEMBER_ID,
          amount: 0,
          reason: "Lý do hợp lệ",
        }).success
      ).toBe(false);

      expect(
        adjustBalanceSchema.safeParse({
          targetUserId: MEMBER_ID,
          amount: 50000,
          reason: "1234",
        }).success
      ).toBe(false);

      expect(
        setUserBanSchema.safeParse({
          targetUserId: MEMBER_ID,
          isBanned: true,
          reason: "Spam",
        }).success
      ).toBe(false);

      expect(
        updateUserRoleSchema.safeParse({
          targetUserId: MEMBER_ID,
          role: "staff",
          staffPermissions: {
            manage_products: true,
            manage_keys: false,
            manage_orders: true,
            manage_users: false,
            manage_deposits: false,
            manage_reviews: false,
            manage_theme: false,
            manage_music: false,
            manage_settings: false,
          },
          reason: "Cấp quyền xử lý đơn hàng",
        }).success
      ).toBe(true);
    });

    it("rejects invalid hex colors, inverted deposit limits, and unsafe music URLs", () => {
      expect(
        appearanceSettingsSchema.safeParse({
          theme: {
            ...DEFAULT_SITE_SETTINGS.theme,
            accent_primary: "red; background:url(evil)",
          },
          hero: DEFAULT_SITE_SETTINGS.hero,
          character_slots: DEFAULT_SITE_SETTINGS.character_slots,
          homepage_sections: DEFAULT_SITE_SETTINGS.homepage_sections,
          support: DEFAULT_SITE_SETTINGS.support,
          music_widget_enabled: false,
        }).success
      ).toBe(false);

      expect(
        generalSettingsSchema.safeParse({
          store_name: DEFAULT_SITE_SETTINGS.store_name,
          store_tagline: DEFAULT_SITE_SETTINGS.store_tagline,
          deposit_min_vnd: 500_000,
          deposit_max_vnd: 100_000,
          maintenance_mode: false,
          maintenance_message: DEFAULT_SITE_SETTINGS.maintenance_message,
          policies: DEFAULT_SITE_SETTINGS.policies,
        }).success
      ).toBe(false);

      expect(
        musicTrackUpsertSchema.safeParse({
          title: "Track 1",
          artist: "Artist",
          audio_url: "http://insecure.example.com/a.mp3",
          cover_url: null,
          sort_order: 1,
          is_active: true,
        }).success
      ).toBe(false);
    });

    it("validates upload MIME types and byte size limits for public-media & music", () => {
      expect(
        validateProductImageFile({
          name: "thumb.png",
          type: "image/png",
          size: 2 * 1024 * 1024,
        }).ok
      ).toBe(true);
      expect(
        validateProductImageFile({
          name: "huge.png",
          type: "image/png",
          size: 6 * 1024 * 1024,
        }).ok
      ).toBe(false);
      expect(
        validateProductImageFile({
          name: "bad.svg",
          type: "image/svg+xml",
          size: 1024,
        }).ok
      ).toBe(false);

      expect(
        validateHeroMediaFile({
          name: "intro.mp4",
          type: "video/mp4",
          size: 10 * 1024 * 1024,
        }).ok
      ).toBe(true);
      expect(
        validateHeroMediaFile({
          name: "too-big.mp4",
          type: "video/mp4",
          size: 16 * 1024 * 1024,
        }).ok
      ).toBe(false);

      expect(
        validateMusicAudioFile({
          name: "bgm.mp3",
          type: "audio/mpeg",
          size: 12 * 1024 * 1024,
        }).ok
      ).toBe(true);
      expect(
        validateMusicAudioFile({
          name: "too-big.mp3",
          type: "audio/mpeg",
          size: 21 * 1024 * 1024,
        }).ok
      ).toBe(false);
    });

    it("writes audit log and invalidates site-settings cache in updateSiteSettingsSection", async () => {
      const invalidateSpy = vi.spyOn(
        siteSettingsModule,
        "invalidateSiteSettings"
      );

      let rpcCallArgs: Record<string, unknown> | null = null;
      const fakeSupabase = {
        from: vi.fn((table: string) => {
          if (table === "site_settings") {
            return {
              select: vi.fn().mockReturnValue({
                eq: vi.fn().mockReturnValue({
                  maybeSingle: vi.fn().mockResolvedValue({
                    data: { data: DEFAULT_SITE_SETTINGS },
                    error: null,
                  }),
                }),
              }),
            };
          }
          throw new Error(`Unexpected table: ${table}`);
        }),
        rpc: vi.fn(async (fnName: string, args: Record<string, unknown>) => {
          expect(fnName).toBe("admin_patch_site_settings_section");
          rpcCallArgs = args;
          return {
            data: {
              id: 1,
              section: args.p_section,
              data: {
                ...DEFAULT_SITE_SETTINGS,
                ...(args.p_patch as Record<string, unknown>),
              },
            },
            error: null,
          };
        }),
      };

      const res = await updateSiteSettingsSection(
        { userId: ADMIN_ID },
        {
          action: "admin_update_general_settings",
          patch: { store_name: "HLoi Mods Pro" },
          reason: "Đổi tên cửa hàng",
          supabase: fakeSupabase as never,
        }
      );

      expect(res.ok).toBe(true);
      if (res.ok) {
        expect(res.settings.store_name).toBe("HLoi Mods Pro");
      }
      expect(invalidateSpy).toHaveBeenCalledTimes(1);
      expect(rpcCallArgs).toEqual({
        p_section: "general",
        p_patch: { store_name: "HLoi Mods Pro" },
        p_reason: "Đổi tên cửa hàng",
      });
    });

    it("keeps Recharts isolated inside RevenueChart and RevenueChartLoader only", () => {
      const loaderSrc = fs.readFileSync(
        path.join(ROOT, "src/components/admin/RevenueChartLoader.tsx"),
        "utf8"
      );
      expect(loaderSrc).toContain("next/dynamic");
      expect(loaderSrc).toContain("ssr: false");
      expect(loaderSrc).not.toMatch(/from\s+["']recharts["']/);

      const adminPageSrc = fs.readFileSync(
        path.join(ROOT, "src/app/admin/page.tsx"),
        "utf8"
      );
      expect(adminPageSrc).not.toMatch(/from\s+["']recharts["']/);
    });
  });

  describe("PGlite Stage 6 RPCs (admin_refund_order, admin_adjust_balance, admin_set_user_ban, admin_update_user_role)", () => {
    let db: PGlite;

    beforeAll(async () => {
      db = new PGlite();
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

      const seedSql = fs.readFileSync(path.join(ROOT, SEED_FILE), "utf8");
      await db.exec(seedSql);

      await db.query(
        `INSERT INTO auth.users (id, email, raw_user_meta_data) VALUES
          ($1, 'admin@hloimods.test', '{"full_name": "Super Admin"}'::jsonb),
          ($2, 'staff.users@hloimods.test', '{"full_name": "Staff Users"}'::jsonb),
          ($3, 'staff.orders@hloimods.test', '{"full_name": "Staff Orders"}'::jsonb),
          ($4, 'member@hloimods.test', '{"full_name": "Member"}'::jsonb)`,
        [ADMIN_ID, STAFF_USERS_ID, STAFF_ORDERS_ID, MEMBER_ID]
      );

      await db.query(`UPDATE public.profiles SET role = 'admin' WHERE id = $1`, [
        ADMIN_ID,
      ]);
      await db.query(
        `UPDATE public.profiles SET role = 'staff', staff_permissions = '{"manage_users": true}'::jsonb WHERE id = $1`,
        [STAFF_USERS_ID]
      );
      await db.query(
        `UPDATE public.profiles SET role = 'staff', staff_permissions = '{"manage_orders": true}'::jsonb WHERE id = $1`,
        [STAFF_ORDERS_ID]
      );
    });

    afterAll(async () => {
      await db.close();
    });

    it("enforces admin_adjust_balance: is_admin only, >= 5 char reason, negative balance guard, audit log & clean wallet_integrity", async () => {
      // Non-admin staff with manage_users cannot adjust balance
      await expect(
        asRole(db, "authenticated", STAFF_USERS_ID, () =>
          db.query(
            `SELECT public.admin_adjust_balance($1, 50000, 'Staff trying balance adjust')`,
            [MEMBER_ID]
          )
        )
      ).rejects.toThrow(/FORBIDDEN/);

      // Reason < 5 chars throws EMPTY_REASON
      await expect(
        asRole(db, "authenticated", ADMIN_ID, () =>
          db.query(`SELECT public.admin_adjust_balance($1, 50000, 'abcd')`, [
            MEMBER_ID,
          ])
        )
      ).rejects.toThrow(/EMPTY_REASON/);

      // Negative resulting balance throws INSUFFICIENT_BALANCE
      await expect(
        asRole(db, "authenticated", ADMIN_ID, () =>
          db.query(
            `SELECT public.admin_adjust_balance($1, -1000, 'Debit below zero')`,
            [MEMBER_ID]
          )
        )
      ).rejects.toThrow(/INSUFFICIENT_BALANCE/);

      // Valid credit by admin
      const creditRes = await asRole(db, "authenticated", ADMIN_ID, () =>
        db.query<{ result: { balance_after: number } }>(
          `SELECT public.admin_adjust_balance($1, 500000, 'Nạp thưởng kiểm thử Stage 6') AS result`,
          [MEMBER_ID]
        )
      );
      expect(creditRes.rows[0]?.result.balance_after).toBe(500000);

      const auditRes = await db.query<{ count: string }>(
        `SELECT COUNT(*)::text AS count FROM public.admin_audit_logs WHERE action = 'admin_adjust_balance' AND target_id = $1`,
        [MEMBER_ID]
      );
      expect(auditRes.rows[0]?.count).toBe("1");

      const integrityRes = await db.query(
        `SELECT * FROM public.wallet_integrity`
      );
      expect(integrityRes.rows).toHaveLength(0);
    });

    it("enforces admin_refund_order with p_revoke_keys = false vs true, short reason, double-refund block & clean wallet_integrity", async () => {
      // Member purchases 1 key of PRODUCT_1 (150,000) and 1 key of PRODUCT_2 (99,000)
      const order1Res = await asRole(db, "authenticated", MEMBER_ID, () =>
        db.query<{ result: { order_id: string; balance_after: number } }>(
          `SELECT public.purchase_product($1, 1, 'stage6-idem-order-1') AS result`,
          [PRODUCT_1_ID]
        )
      );
      const order1Id = order1Res.rows[0]!.result.order_id;
      expect(order1Res.rows[0]!.result.balance_after).toBe(350000);

      const order2Res = await asRole(db, "authenticated", MEMBER_ID, () =>
        db.query<{ result: { order_id: string; balance_after: number } }>(
          `SELECT public.purchase_product($1, 1, 'stage6-idem-order-2') AS result`,
          [PRODUCT_2_ID]
        )
      );
      const order2Id = order2Res.rows[0]!.result.order_id;
      expect(order2Res.rows[0]!.result.balance_after).toBe(251000);

      // Reason < 5 chars throws EMPTY_REASON
      await expect(
        asRole(db, "authenticated", STAFF_ORDERS_ID, () =>
          db.query(
            `SELECT public.admin_refund_order($1, '1234', true)`,
            [order1Id]
          )
        )
      ).rejects.toThrow(/EMPTY_REASON/);

      // Refund order 1 with p_revoke_keys = false -> keys remain 'sold'
      const refundKeepRes = await asRole(
        db,
        "authenticated",
        STAFF_ORDERS_ID,
        () =>
          db.query<{
            result: {
              status: string;
              balance_after: number;
              revoked_keys: number;
            };
          }>(
            `SELECT public.admin_refund_order($1, 'Hoàn tiền giữ nguyên key', false) AS result`,
            [order1Id]
          )
      );
      expect(refundKeepRes.rows[0]?.result.status).toBe("refunded");
      expect(refundKeepRes.rows[0]?.result.balance_after).toBe(401000);
      expect(refundKeepRes.rows[0]?.result.revoked_keys).toBe(0);

      const order1Keys = await db.query<{ status: string }>(
        `SELECT status FROM public.product_keys WHERE order_id = $1`,
        [order1Id]
      );
      expect(order1Keys.rows.every((k) => k.status === "sold")).toBe(true);

      // Double refund throws ALREADY_REFUNDED
      await expect(
        asRole(db, "authenticated", ADMIN_ID, () =>
          db.query(
            `SELECT public.admin_refund_order($1, 'Thử hoàn tiền lần hai', true)`,
            [order1Id]
          )
        )
      ).rejects.toThrow(/ALREADY_REFUNDED/);

      // Refund order 2 with p_revoke_keys = true -> keys become 'revoked'
      const refundRevokeRes = await asRole(db, "authenticated", ADMIN_ID, () =>
        db.query<{
          result: {
            status: string;
            balance_after: number;
            revoked_keys: number;
          };
        }>(
          `SELECT public.admin_refund_order($1, 'Hoàn tiền và thu hồi key', true) AS result`,
          [order2Id]
        )
      );
      expect(refundRevokeRes.rows[0]?.result.status).toBe("refunded");
      expect(refundRevokeRes.rows[0]?.result.balance_after).toBe(500000);
      expect(refundRevokeRes.rows[0]?.result.revoked_keys).toBe(1);

      const order2Keys = await db.query<{ status: string; revoked_at: string | null }>(
        `SELECT status, revoked_at::text FROM public.product_keys WHERE order_id = $1`,
        [order2Id]
      );
      expect(order2Keys.rows[0]?.status).toBe("revoked");
      expect(order2Keys.rows[0]?.revoked_at).toBeTruthy();

      // Audit logs created for both refunds
      const refundAuditRes = await db.query<{ count: string }>(
        `SELECT COUNT(*)::text AS count FROM public.admin_audit_logs WHERE action = 'admin_refund_order' AND target_id IN ($1, $2)`,
        [order1Id, order2Id]
      );
      expect(refundAuditRes.rows[0]?.count).toBe("2");

      const integrityRes = await db.query(
        `SELECT * FROM public.wallet_integrity`
      );
      expect(integrityRes.rows).toHaveLength(0);
    });

    it("enforces admin_set_user_ban & admin_update_user_role permissions, self-target block, short reason block & audit logging", async () => {
      // Staff without manage_users cannot ban
      await expect(
        asRole(db, "authenticated", STAFF_ORDERS_ID, () =>
          db.query(
            `SELECT public.admin_set_user_ban($1, true, 'No manage_users perm')`,
            [MEMBER_ID]
          )
        )
      ).rejects.toThrow(/FORBIDDEN/);

      // Staff with manage_users cannot ban themselves or an admin
      await expect(
        asRole(db, "authenticated", STAFF_USERS_ID, () =>
          db.query(
            `SELECT public.admin_set_user_ban($1, true, 'Self ban attempt')`,
            [STAFF_USERS_ID]
          )
        )
      ).rejects.toThrow(/FORBIDDEN/);

      await expect(
        asRole(db, "authenticated", STAFF_USERS_ID, () =>
          db.query(
            `SELECT public.admin_set_user_ban($1, true, 'Staff banning admin')`,
            [ADMIN_ID]
          )
        )
      ).rejects.toThrow(/FORBIDDEN/);

      // Short reason throws EMPTY_REASON
      await expect(
        asRole(db, "authenticated", STAFF_USERS_ID, () =>
          db.query(`SELECT public.admin_set_user_ban($1, true, 'tiny')`, [
            MEMBER_ID,
          ])
        )
      ).rejects.toThrow(/EMPTY_REASON/);

      // Staff with manage_users can ban & unban member with >= 5 char reason
      await asRole(db, "authenticated", STAFF_USERS_ID, () =>
        db.query(
          `SELECT public.admin_set_user_ban($1, true, 'Vi phạm điều khoản sử dụng')`,
          [MEMBER_ID]
        )
      );
      await asRole(db, "authenticated", STAFF_USERS_ID, () =>
        db.query(
          `SELECT public.admin_set_user_ban($1, false, 'Đã xác minh mở khóa lại')`,
          [MEMBER_ID]
        )
      );

      // Non-admin staff cannot update user role
      await expect(
        asRole(db, "authenticated", STAFF_USERS_ID, () =>
          db.query(
            `SELECT public.admin_update_user_role($1, 'admin', '{}'::jsonb, 'Privilege escalation')`,
            [MEMBER_ID]
          )
        )
      ).rejects.toThrow(/FORBIDDEN/);

      // Admin cannot change own role
      await expect(
        asRole(db, "authenticated", ADMIN_ID, () =>
          db.query(
            `SELECT public.admin_update_user_role($1, 'member', '{}'::jsonb, 'Self demote attempt')`,
            [ADMIN_ID]
          )
        )
      ).rejects.toThrow(/FORBIDDEN/);

      // Short reason throws EMPTY_REASON
      await expect(
        asRole(db, "authenticated", ADMIN_ID, () =>
          db.query(
            `SELECT public.admin_update_user_role($1, 'staff', '{"manage_theme": true}'::jsonb, '1234')`,
            [MEMBER_ID]
          )
        )
      ).rejects.toThrow(/EMPTY_REASON/);

      // Admin grants staff with filtered permissions + strips unknown keys
      const roleRes = await asRole(db, "authenticated", ADMIN_ID, () =>
        db.query<{
          result: { role: string; staff_permissions: Record<string, boolean> };
        }>(
          `SELECT public.admin_update_user_role($1, 'staff', '{"manage_theme": true, "unknown_perm": true}'::jsonb, 'Cấp quyền chỉnh giao diện') AS result`,
          [MEMBER_ID]
        )
      );
      expect(roleRes.rows[0]?.result.role).toBe("staff");
      expect(roleRes.rows[0]?.result.staff_permissions).toEqual({
        manage_theme: true,
      });

      const auditCountRes = await db.query<{ count: string }>(
        `SELECT COUNT(*)::text AS count FROM public.admin_audit_logs WHERE target_id = $1 AND action IN ('admin_set_user_ban', 'admin_update_user_role')`,
        [MEMBER_ID]
      );
      expect(auditCountRes.rows[0]?.count).toBe("3");

      const finalIntegrity = await db.query(
        `SELECT * FROM public.wallet_integrity`
      );
      expect(finalIntegrity.rows).toHaveLength(0);
    });
  });
});
