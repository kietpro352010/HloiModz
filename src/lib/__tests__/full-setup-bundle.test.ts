import fs from "node:fs";
import path from "node:path";
import { PGlite } from "@electric-sql/pglite";
import { describe, expect, it } from "vitest";

const ROOT = process.cwd();
const FULL_SETUP_PATH = path.join(ROOT, "supabase", "full-setup.sql");

async function createSupabaseShimDb(): Promise<PGlite> {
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

  return db;
}

describe("supabase/full-setup.sql Clean Reset & Re-setup Bundle", () => {
  it("drops old HLoi tables & legacy objects, preserves/resyncs auth.users, exposes products_public, and supports idempotent rerun", async () => {
    const db = await createSupabaseShimDb();
    try {
      const fullSetupSql = fs.readFileSync(FULL_SETUP_PATH, "utf8");
      const adminId = "11111111-1111-4111-8111-111111110001";
      const memberId = "22222222-2222-4222-8222-222222220002";

      // Seed an already-initialized DB plus extra legacy table/view/function/enum and dirty rows
      await db.exec(fullSetupSql);
      await db.query(
        `INSERT INTO auth.users (id, email, raw_user_meta_data)
         VALUES
           ($1::uuid, 'admin@users.hloimods.local', '{"username":"admin","full_name":"Admin Root"}'::jsonb),
           ($2::uuid, 'khach@users.hloimods.local', '{"username":"khach01","full_name":"Khách 01"}'::jsonb)`,
        [adminId, memberId]
      );
      await db.query(
        `INSERT INTO public.products (id, name, slug, price, is_visible, is_on_sale)
         VALUES ('33333333-3333-4333-8333-333333330003'::uuid, 'Old Product', 'old-product', 50000, true, true)`
      );
      await db.query(
        `INSERT INTO public.wallet_transactions (user_id, type, amount, balance_before, balance_after, note)
         VALUES ($1::uuid, 'admin_credit', 50000, 0, 50000, 'Legacy ledger row')`,
        [memberId]
      );
      await db.query(
        `INSERT INTO public.admin_audit_logs (actor_id, action, target_type, new_data)
         VALUES ($1::uuid, 'legacy_action', 'system', '{}'::jsonb)`,
        [adminId]
      );
      await db.exec(`
        CREATE TYPE public.legacy_old_enum AS ENUM ('a', 'b');
        CREATE TABLE public.legacy_old_table (id serial PRIMARY KEY, kind public.legacy_old_enum);
        CREATE VIEW public.legacy_old_view AS SELECT id, kind FROM public.legacy_old_table;
        CREATE FUNCTION public.legacy_old_fn(x int) RETURNS int LANGUAGE sql AS $$ SELECT x + 1 $$;
      `);

      // First reset pass over dirty DB (must not fail on append-only tables or custom objects)
      await db.exec(fullSetupSql);

      // Legacy objects must be gone
      const legacyObjects = await db.query<{ name: string }>(`
        SELECT c.relname AS name
        FROM pg_class c
        JOIN pg_namespace n ON n.oid = c.relnamespace
        WHERE n.nspname = 'public'
          AND c.relname IN ('legacy_old_table', 'legacy_old_view')
      `);
      expect(legacyObjects.rows).toHaveLength(0);

      const legacyFn = await db.query<{ proname: string }>(`
        SELECT p.proname
        FROM pg_proc p
        JOIN pg_namespace n ON n.oid = p.pronamespace
        WHERE n.nspname = 'public'
          AND p.proname = 'legacy_old_fn'
      `);
      expect(legacyFn.rows).toHaveLength(0);

      const legacyType = await db.query<{ typname: string }>(`
        SELECT t.typname
        FROM pg_type t
        JOIN pg_namespace n ON n.oid = t.typnamespace
        WHERE n.nspname = 'public'
          AND t.typname = 'legacy_old_enum'
      `);
      expect(legacyType.rows).toHaveLength(0);

      // Old table rows must be wiped
      const oldProdCount = await db.query<{ count: string }>(
        `SELECT count(*)::text AS count FROM public.products`
      );
      const oldTxCount = await db.query<{ count: string }>(
        `SELECT count(*)::text AS count FROM public.wallet_transactions`
      );
      expect(Number(oldProdCount.rows[0]?.count ?? -1)).toBe(0);
      expect(Number(oldTxCount.rows[0]?.count ?? -1)).toBe(0);

      // Existing auth.users must be cleanly synced back into public.profiles
      const syncedProfiles = await db.query<{
        id: string;
        username: string;
        role: string;
      }>(`SELECT id::text, username, role FROM public.profiles ORDER BY username ASC`);
      expect(syncedProfiles.rows).toEqual([
        { id: adminId, username: "admin", role: "admin" },
        { id: memberId, username: "khach01", role: "member" },
      ]);

      // Wallet integrity view must have zero discrepancies
      const integrityRows = await db.query(
        `SELECT * FROM public.wallet_integrity`
      );
      expect(integrityRows.rows).toHaveLength(0);

      // Anon can query products_public.product_specs
      await db.query(
        `INSERT INTO public.products (id, name, slug, price, is_visible, is_on_sale, product_specs)
         VALUES ('44444444-4444-4444-8444-444444440004'::uuid, 'Fresh Product', 'fresh-product', 99000, true, true, '{"key_type":"License"}'::jsonb)`
      );
      await db.exec("BEGIN");
      try {
        await db.exec("SET LOCAL ROLE anon");
        const pubRes = await db.query<{ product_specs: Record<string, string> }>(
          `SELECT product_specs FROM public.products_public WHERE slug = 'fresh-product'`
        );
        expect(pubRes.rows[0]?.product_specs?.key_type).toBe("License");
        await db.exec("COMMIT");
      } catch (err) {
        await db.exec("ROLLBACK");
        throw err;
      }

      // Second pass right on top -> idempotent rerun succeeds cleanly
      await db.exec(fullSetupSql);
      const profilesAfterRerun = await db.query<{ count: string }>(
        `SELECT count(*)::text AS count FROM public.profiles`
      );
      expect(Number(profilesAfterRerun.rows[0]?.count ?? -1)).toBe(2);
    } finally {
      await db.close();
    }
  });
});
