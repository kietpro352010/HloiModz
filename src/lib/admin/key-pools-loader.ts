import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/types";

export interface AdminKeyPoolSummary {
  id: string;
  name: string;
  description: string;
  owner_id: string | null;
  is_active: boolean;
  availableCount: number;
  soldCount: number;
  revokedCount: number;
  linkedProducts: { id: string; name: string }[];
  created_at: string;
}

export interface KeyPoolsLoadResult {
  keyPools: AdminKeyPoolSummary[];
  productPoolMap: Record<string, string | null>;
  poolNameMap: Map<string, string>;
  scopedPoolIds: string[];
}

export async function loadAdminKeyPoolsContext(
  db: SupabaseClient<Database>,
  options: {
    isOwnerAdmin: boolean;
    isSeller: boolean;
    sellerScopeId: string | null;
    onlySellerOwned?: boolean;
  }
): Promise<KeyPoolsLoadResult> {
  const empty: KeyPoolsLoadResult = {
    keyPools: [],
    productPoolMap: {},
    poolNameMap: new Map(),
    scopedPoolIds: [],
  };

  try {
    let poolsQuery = db
      .from("key_pools")
      .select("id, name, description, owner_id, is_active, created_at")
      .order("created_at", { ascending: false })
      .limit(200);

    if (options.sellerScopeId) {
      poolsQuery = poolsQuery.eq("owner_id", options.sellerScopeId);
    } else if (options.onlySellerOwned) {
      poolsQuery = poolsQuery.not("owner_id", "is", null);
    } else if (!options.isOwnerAdmin && !options.isSeller) {
      poolsQuery = poolsQuery.is("owner_id", null);
    }

    const [poolsRes, linkedProductsRes] = await Promise.all([
      poolsQuery,
      db
        .from("products")
        .select("id, name, key_pool_id")
        .not("key_pool_id", "is", null)
        .limit(500),
    ]);

    if (poolsRes.error) {
      return empty;
    }

    const poolRows = poolsRes.data ?? [];
    const poolIds = poolRows.map((p) => p.id);
    const poolIdSet = new Set(poolIds);
    const poolNameMap = new Map(poolRows.map((p) => [p.id, p.name]));

    const productPoolMap: Record<string, string | null> = {};
    const linkedByPool = new Map<string, { id: string; name: string }[]>();

    if (!linkedProductsRes.error) {
      for (const row of linkedProductsRes.data ?? []) {
        const pid =
          typeof row.key_pool_id === "string" && row.key_pool_id.trim()
            ? row.key_pool_id.trim()
            : null;
        if (!pid) continue;
        productPoolMap[row.id] = pid;
        if (poolIdSet.has(pid)) {
          const list = linkedByPool.get(pid) ?? [];
          list.push({ id: row.id, name: row.name });
          linkedByPool.set(pid, list);
        }
      }
    }

    const countsMap = new Map<
      string,
      { available: number; sold: number; revoked: number }
    >();
    if (poolIds.length > 0) {
      const countsRes = await db.rpc("get_key_pool_counts", {
        p_pool_ids: poolIds,
      });
      if (!countsRes.error && Array.isArray(countsRes.data)) {
        for (const row of countsRes.data) {
          countsMap.set(row.pool_id, {
            available: Number(row.available_count ?? 0),
            sold: Number(row.sold_count ?? 0),
            revoked: Number(row.revoked_count ?? 0),
          });
        }
      }
    }

    const keyPools: AdminKeyPoolSummary[] = poolRows.map((pool) => {
      const counts = countsMap.get(pool.id);
      return {
        id: pool.id,
        name: pool.name,
        description: pool.description ?? "",
        owner_id: pool.owner_id ?? null,
        is_active: Boolean(pool.is_active),
        availableCount: counts?.available ?? 0,
        soldCount: counts?.sold ?? 0,
        revokedCount: counts?.revoked ?? 0,
        linkedProducts: linkedByPool.get(pool.id) ?? [],
        created_at: pool.created_at,
      };
    });

    return {
      keyPools,
      productPoolMap,
      poolNameMap,
      scopedPoolIds: poolIds,
    };
  } catch {
    return empty;
  }
}
