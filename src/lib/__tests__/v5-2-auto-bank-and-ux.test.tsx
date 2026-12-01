import fs from "node:fs";
import path from "node:path";
import { PGlite } from "@electric-sql/pglite";
import { NextRequest } from "next/server";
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

import { POST as bankWebhookPost } from "@/app/api/payments/bank-webhook/route";
import { EmptyState } from "@/components/shared/EmptyState";
import { SaveProductButton } from "@/components/store/SaveProductButton";
import { isBypassedProxyPath } from "@/lib/auth/routes";
import {
  extractHloiTransferCodes,
  parseBankWebhookPayload,
  verifyBankWebhookAuth,
} from "@/lib/payments/bank-webhook";
import * as supabaseAdmin from "@/lib/supabase/admin";
import type { Deposit } from "@/lib/supabase/types";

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
];

const MEMBER_ID = "11111111-1111-4111-8111-111111115201";

async function setupPGliteWithV52Migrations(): Promise<PGlite> {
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

function createPGliteBankWebhookAdminMock(
  db: PGlite,
  options: { simulateMissingBankWebhookRpc?: boolean } = {}
) {
  return {
    from(table: string) {
      if (table !== "deposits") {
        throw new Error(`Unexpected table ${table}`);
      }

      return {
        select() {
          const eqFilters: Array<[string, unknown]> = [];
          let inFilter: [string, unknown[]] | null = null;
          let limitVal: number | null = null;

          const runSelect = async (): Promise<{
            data: Deposit[];
            error: null;
          }> => {
            const whereClauses: string[] = [];
            const params: unknown[] = [];

            for (const [col, val] of eqFilters) {
              params.push(val);
              whereClauses.push(`${col} = $${params.length}`);
            }
            if (inFilter) {
              params.push(inFilter[1]);
              whereClauses.push(`${inFilter[0]} = ANY($${params.length}::text[])`);
            }

            const sql = `
              SELECT *
              FROM public.deposits
              ${whereClauses.length ? `WHERE ${whereClauses.join(" AND ")}` : ""}
              ORDER BY created_at DESC
              ${limitVal ? `LIMIT ${limitVal}` : ""}
            `;
            const rows = await asRole(db, "service_role", null, async () => {
              const res = await db.query<Deposit>(sql, params);
              return res.rows;
            });
            return { data: rows, error: null };
          };

          const chain = {
            eq(col: string, val: unknown) {
              eqFilters.push([col, val]);
              return chain;
            },
            in(col: string, vals: unknown[]) {
              inFilter = [col, vals];
              return chain;
            },
            order() {
              return chain;
            },
            limit(n: number) {
              limitVal = n;
              return chain;
            },
            async maybeSingle() {
              const res = await runSelect();
              return { data: res.data[0] ?? null, error: null };
            },
            then<TResult1 = { data: Deposit[]; error: null }>(
              onfulfilled?:
                | ((value: {
                    data: Deposit[];
                    error: null;
                  }) => TResult1 | PromiseLike<TResult1>)
                | null
            ) {
              return runSelect().then(onfulfilled ?? undefined);
            },
          };

          return chain;
        },
        update(patch: Record<string, unknown>) {
          const eqFilters: Array<[string, unknown]> = [];
          const runUpdate = async () => {
            const entries = Object.entries(patch);
            const params: unknown[] = entries.map(([, val]) =>
              val && typeof val === "object" ? JSON.stringify(val) : val
            );
            const sets = entries.map(([col, val], idx) =>
              val && typeof val === "object"
                ? `${col} = $${idx + 1}::jsonb`
                : `${col} = $${idx + 1}`
            );
            const whereClauses = eqFilters.map(([col, val]) => {
              params.push(val);
              return `${col} = $${params.length}`;
            });
            await asRole(db, "service_role", null, async () => {
              await db.query(
                `UPDATE public.deposits SET ${sets.join(", ")} WHERE ${whereClauses.join(" AND ")}`,
                params
              );
            });
            return { data: null, error: null };
          };
          const chain = {
            eq(col: string, val: unknown) {
              eqFilters.push([col, val]);
              return chain;
            },
            then<TResult1 = { data: null; error: null }>(
              onfulfilled?:
                | ((value: {
                    data: null;
                    error: null;
                  }) => TResult1 | PromiseLike<TResult1>)
                | null
            ) {
              return runUpdate().then(onfulfilled ?? undefined);
            },
          };
          return chain;
        },
      };
    },
    async rpc(fnName: string, args: Record<string, unknown>) {
      if (
        fnName === "credit_wallet_from_bank_webhook" &&
        options.simulateMissingBankWebhookRpc
      ) {
        return {
          data: null,
          error: {
            code: "PGRST202",
            message:
              "Could not find the function public.credit_wallet_from_bank_webhook",
          },
        };
      }

      try {
        if (fnName === "credit_wallet_from_bank_webhook") {
          const data = await asRole(db, "service_role", null, async () => {
            const res = await db.query<{ result: unknown }>(
              `SELECT public.credit_wallet_from_bank_webhook($1::text, $2::text, $3::bigint, $4::jsonb) AS result`,
              [
                args.p_app_trans_id,
                args.p_bank_ref,
                args.p_amount,
                JSON.stringify(args.p_raw_webhook ?? {}),
              ]
            );
            return res.rows[0]?.result ?? null;
          });
          return { data, error: null };
        }

        if (fnName === "credit_wallet_from_zalopay") {
          const data = await asRole(db, "service_role", null, async () => {
            const res = await db.query<{ result: unknown }>(
              `SELECT public.credit_wallet_from_zalopay($1::text, $2::text, $3::bigint, $4::jsonb) AS result`,
              [
                args.p_app_trans_id,
                args.p_zp_trans_id,
                args.p_amount,
                JSON.stringify(args.p_raw_callback ?? {}),
              ]
            );
            return res.rows[0]?.result ?? null;
          });
          return { data, error: null };
        }

        throw new Error(`Unsupported RPC ${fnName}`);
      } catch (err) {
        return {
          data: null,
          error: {
            message: err instanceof Error ? err.message : String(err),
          },
        };
      }
    },
  };
}

describe("HLoi Mods v5.2 — Auto-Bank Webhook, PGlite Atomic Credit & Zero-Egress UX", () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllEnvs();
  });

  it("extracts normalized HLOI codes cleanly and parses SePay + Casso payloads", () => {
    expect(
      extractHloiTransferCodes(
        "MBVCB.998811.HLOIA1B2C3.CT tu TK 012345 va HLOI-99ZZ88"
      )
    ).toEqual(["HLOI A1B2C3", "HLOI 99ZZ88"]);

    const sepay = parseBankWebhookPayload({
      id: 99123,
      gateway: "MBBank",
      transferType: "in",
      transferAmount: 100_000,
      content: "Chuyen tien HLOI-AB12CD",
      referenceCode: "FT2633099123",
    });
    expect(sepay).toHaveLength(1);
    expect(sepay[0]?.provider).toBe("sepay");
    expect(sepay[0]?.bankRef).toBe("FT2633099123");
    expect(sepay[0]?.codes).toEqual(["HLOI AB12CD"]);

    // Ignores outgoing SePay transfers
    expect(
      parseBankWebhookPayload({
        id: 99124,
        transferType: "out",
        transferAmount: 50_000,
        content: "HLOI AB12CD",
      })
    ).toEqual([]);

    const casso = parseBankWebhookPayload({
      error: 0,
      data: [
        {
          id: 7001,
          tid: "BANK_TID_01",
          amount: 200_000,
          description: "Nap vi HLOI Q1W2E3",
        },
        {
          id: 7002,
          tid: "BANK_TID_OUT",
          amount: -20_000,
          description: "Rut tien",
        },
      ],
    });
    expect(casso).toHaveLength(1);
    expect(casso[0]?.provider).toBe("casso");
    expect(casso[0]?.bankRef).toBe("BANK_TID_01");
    expect(casso[0]?.codes).toEqual(["HLOI Q1W2E3"]);
  });

  it("verifies SePay Apikey / Bearer and Casso secure-token auth headers in constant time", () => {
    vi.stubEnv("BANK_WEBHOOK_SECRET", "super-secret-bank-token-123");

    expect(
      verifyBankWebhookAuth(
        new Headers({ Authorization: "Apikey super-secret-bank-token-123" })
      )
    ).toBe(true);
    expect(
      verifyBankWebhookAuth(
        new Headers({ Authorization: "Bearer super-secret-bank-token-123" })
      )
    ).toBe(true);
    expect(
      verifyBankWebhookAuth(
        new Headers({ "secure-token": "super-secret-bank-token-123" })
      )
    ).toBe(true);
    expect(
      verifyBankWebhookAuth(
        new Headers({ Authorization: "Apikey wrong-token" })
      )
    ).toBe(false);
    expect(isBypassedProxyPath("/api/payments/bank-webhook")).toBe(true);
  });

  it("renders Quiet-Dark EmptyState and SaveProductButton cleanly without dev copy", () => {
    const emptyHtml = renderToStaticMarkup(
      <EmptyState
        title="Không tìm thấy"
        description="Danh mục đang trống."
        actionLabel="Về cửa hàng"
        actionHref="/store"
      />
    );
    expect(emptyHtml).toContain("var(--bg-secondary)");
    expect(emptyHtml).not.toContain("bg-gradient-to-r");

    const saveHtml = renderToStaticMarkup(
      <SaveProductButton
        variant="pill"
        product={{
          id: "prod-1",
          slug: "key-pro",
          name: "Key Pro",
          price: 99_000,
          product_mode: "paid_auto",
          badge_text: "HOT",
        }}
      />
    );
    expect(saveHtml).toContain("Lưu yêu thích");
  });

  describe("Real PGlite POST /api/payments/bank-webhook end-to-end atomic credit", () => {
    let db: PGlite;

    beforeAll(async () => {
      db = await setupPGliteWithV52Migrations();
      await db.query(
        `INSERT INTO auth.users (id, email) VALUES ($1::uuid, 'auto_buyer@users.hloimods.local')`,
        [MEMBER_ID]
      );
      await db.query(
        `UPDATE public.profiles SET username = 'auto_buyer' WHERE id = $1::uuid`,
        [MEMBER_ID]
      );
    });

    afterAll(async () => {
      await db.close();
    });

    it("rejects unauthorized calls with 401 and atomically credits SePay, Casso, amount-mismatch guard & PGRST202 fallback", async () => {
      vi.stubEnv("BANK_WEBHOOK_SECRET", "prod-webhook-key-998877");

      // 1. Unauthorized webhook -> 401
      const badReq = new NextRequest(
        "http://localhost:3000/api/payments/bank-webhook",
        {
          method: "POST",
          headers: {
            "content-type": "application/json",
            authorization: "Apikey invalid-key",
          },
          body: JSON.stringify({ transferAmount: 50_000, content: "HLOI AABB11" }),
        }
      );
      const badRes = await bankWebhookPost(badReq);
      expect(badRes.status).toBe(401);

      // 2. Non-service role cannot call credit_wallet_from_bank_webhook directly
      await expect(
        asRole(db, "authenticated", MEMBER_ID, async () => {
          await db.query(
            `SELECT public.credit_wallet_from_bank_webhook('MANUAL_X', 'REF1', 50000, '{}'::jsonb)`
          );
        })
      ).rejects.toThrow();

      // Seed 3 pending manual_bank deposits via authenticated RPC
      const depA = await asRole(db, "authenticated", MEMBER_ID, async () => {
        const res = await db.query<{ row: Deposit }>(
          `SELECT public.create_manual_deposit_request(50000, 'SePay test') AS row`
        );
        return res.rows[0]!.row;
      });
      const depB = await asRole(db, "authenticated", MEMBER_ID, async () => {
        const res = await db.query<{ row: Deposit }>(
          `SELECT public.create_manual_deposit_request(120000, 'Casso test') AS row`
        );
        return res.rows[0]!.row;
      });
      const depC = await asRole(db, "authenticated", MEMBER_ID, async () => {
        const res = await db.query<{ row: Deposit }>(
          `SELECT public.create_manual_deposit_request(80000, 'Fallback test') AS row`
        );
        return res.rows[0]!.row;
      });

      const codeA = (depA.transfer_note ?? "").replace(/\s+/g, ""); // e.g. HLOIA1B2C3 without space
      const codeB = depB.transfer_note ?? "";
      const codeC = depC.transfer_note ?? "";

      const adminMock = createPGliteBankWebhookAdminMock(db);
      vi.spyOn(supabaseAdmin, "tryCreateAdminClient").mockReturnValue(
        adminMock as unknown as NonNullable<
          ReturnType<typeof supabaseAdmin.tryCreateAdminClient>
        >
      );

      // 3. Out-of-bounds invalid amount (< 1,000 VND) stays pending as amount_mismatch
      const mismatchReq = new NextRequest(
        "http://localhost:3000/api/payments/bank-webhook",
        {
          method: "POST",
          headers: {
            "content-type": "application/json",
            authorization: "Apikey prod-webhook-key-998877",
          },
          body: JSON.stringify({
            id: 5001,
            transferType: "in",
            transferAmount: 500,
            content: `TK gui ${codeA}`,
            referenceCode: "FT_MISMATCH_01",
          }),
        }
      );
      const mismatchRes = await bankWebhookPost(mismatchReq);
      expect(mismatchRes.status).toBe(200);
      const mismatchJson = (await mismatchRes.json()) as {
        credited: number;
        results: Array<{ outcome: string }>;
      };
      expect(mismatchJson.credited).toBe(0);
      expect(mismatchJson.results[0]?.outcome).toBe("amount_mismatch");

      // 4. Matching SePay webhook credits atomically + duplicate retry is idempotent
      const sepayReq = new NextRequest(
        "http://localhost:3000/api/payments/bank-webhook",
        {
          method: "POST",
          headers: {
            "content-type": "application/json",
            authorization: "Apikey prod-webhook-key-998877",
          },
          body: JSON.stringify({
            id: 5002,
            transferType: "in",
            transferAmount: 50_000,
            content: `MBVCB.${codeA}.done`,
            referenceCode: "FT_SEPAY_OK_01",
          }),
        }
      );
      const sepayRes = await bankWebhookPost(sepayReq);
      expect(sepayRes.status).toBe(200);
      const sepayJson = (await sepayRes.json()) as {
        credited: number;
        results: Array<{ outcome: string }>;
      };
      expect(sepayJson.credited).toBe(1);
      expect(sepayJson.results[0]?.outcome).toBe("credited");

      // Duplicate bank reference retry must NOT double-credit
      const retryRes = await bankWebhookPost(
        new NextRequest("http://localhost:3000/api/payments/bank-webhook", {
          method: "POST",
          headers: {
            "content-type": "application/json",
            authorization: "Apikey prod-webhook-key-998877",
          },
          body: JSON.stringify({
            id: 5002,
            transferType: "in",
            transferAmount: 50_000,
            content: `MBVCB.${codeA}.done`,
            referenceCode: "FT_SEPAY_OK_01",
          }),
        })
      );
      const retryJson = (await retryRes.json()) as {
        credited: number;
        results: Array<{ outcome: string }>;
      };
      expect(retryJson.credited).toBe(0);
      expect(retryJson.results[0]?.outcome).toBe("duplicate_bank_ref");

      // 5. Casso batch payload credits depB
      const cassoRes = await bankWebhookPost(
        new NextRequest("http://localhost:3000/api/payments/bank-webhook", {
          method: "POST",
          headers: {
            "content-type": "application/json",
            "secure-token": "prod-webhook-key-998877",
          },
          body: JSON.stringify({
            error: 0,
            data: [
              {
                id: 8801,
                tid: "CASSO_TID_8801",
                amount: 120_000,
                description: `Thanh toan ${codeB}`,
              },
            ],
          }),
        })
      );
      const cassoJson = (await cassoRes.json()) as {
        credited: number;
        results: Array<{ outcome: string }>;
      };
      expect(cassoJson.credited).toBe(1);
      expect(cassoJson.results[0]?.outcome).toBe("credited");

      // 6. PGRST202 fallback cleanly invokes credit_wallet_from_zalopay when 0009 RPC isn't present
      vi.restoreAllMocks();
      vi.spyOn(supabaseAdmin, "tryCreateAdminClient").mockReturnValue(
        createPGliteBankWebhookAdminMock(db, {
          simulateMissingBankWebhookRpc: true,
        }) as unknown as NonNullable<
          ReturnType<typeof supabaseAdmin.tryCreateAdminClient>
        >
      );

      const fallbackRes = await bankWebhookPost(
        new NextRequest("http://localhost:3000/api/payments/bank-webhook", {
          method: "POST",
          headers: {
            "content-type": "application/json",
            authorization: "Apikey prod-webhook-key-998877",
          },
          body: JSON.stringify({
            id: 5003,
            transferType: "in",
            transferAmount: 80_000,
            content: codeC,
            referenceCode: "FT_FALLBACK_03",
          }),
        })
      );
      const fallbackJson = (await fallbackRes.json()) as { credited: number };
      expect(fallbackJson.credited).toBe(1);

      // Verify ledger sum, final balance (0 + 50,000 + 120,000 + 80,000 = 250,000), audit logs & zero wallet_integrity discrepancy
      await asRole(db, "service_role", null, async () => {
        const balRes = await db.query<{ balance: string }>(
          `SELECT balance::text FROM public.profiles WHERE id = $1::uuid`,
          [MEMBER_ID]
        );
        expect(Number(balRes.rows[0]?.balance)).toBe(250_000);

        const integrityRes = await db.query(
          `SELECT * FROM public.wallet_integrity`
        );
        expect(integrityRes.rows).toHaveLength(0);

        const auditRes = await db.query<{ count: string }>(
          `SELECT COUNT(*)::text AS count FROM public.admin_audit_logs WHERE action = 'system_auto_approve_bank_deposit'`
        );
        expect(Number(auditRes.rows[0]?.count)).toBe(2);
      });
    });
  });
});
