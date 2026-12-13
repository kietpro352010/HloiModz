import "server-only";
import { cache } from "react";
import type { AdminNavPendingCounts } from "@/components/admin/AdminNav";
import { isProductOwnedBySeller } from "@/lib/auth/roles";
import { tryCreateAdminClient } from "@/lib/supabase/admin";
import { tryCreateClient } from "@/lib/supabase/server";

const getCachedAdminPendingCountsInner = cache(
  async (
    canOrders: boolean,
    canDeposits: boolean,
    sellerUserId: string | null,
    canProducts: boolean
  ): Promise<Required<AdminNavPendingCounts>> => {
    const counts: Required<AdminNavPendingCounts> = {
      orders: 0,
      deposits: 0,
      withdrawals: 0,
      unmatchedTransfers: 0,
      tickets: 0,
      sellerPendingProducts: 0,
    };

    if (!canOrders && !canDeposits && !canProducts) {
      return counts;
    }

    if (sellerUserId) {
      if (!canOrders) return counts;
      const adminClient = tryCreateAdminClient();
      if (!adminClient) return counts;

      const { data: sellerProducts } = await adminClient
        .from("products")
        .select("id, product_specs")
        .contains("product_specs", { seller_id: sellerUserId });

      const ownedIds = (sellerProducts ?? [])
        .filter((p) => isProductOwnedBySeller(p, sellerUserId))
        .map((p) => p.id);

      if (ownedIds.length === 0) {
        return counts;
      }

      const { count, error } = await adminClient
        .from("orders")
        .select("id", { count: "exact", head: true })
        .in("product_id", ownedIds)
        .eq("fulfillment_mode", "manual")
        .in("status", ["pending_approval", "in_progress"]);

      counts.orders = !error ? (count ?? 0) : 0;
      return counts;
    }

    const supabase = await tryCreateClient();
    if (!supabase) {
      return counts;
    }

    const adminClient = tryCreateAdminClient();
    const sellerPendingClient = adminClient ?? supabase;

    const [
      ordersCountRes,
      depositsCountRes,
      withdrawalsCountRes,
      unmatchedCountRes,
      ticketsCountRes,
      sellerPendingProductsRes,
    ] = await Promise.all([
      canOrders
        ? supabase
            .from("orders")
            .select("id", { count: "exact", head: true })
            .eq("fulfillment_mode", "manual")
            .in("status", ["pending_approval", "in_progress"])
        : Promise.resolve({ count: 0, error: null }),
      canDeposits
        ? supabase
            .from("deposits")
            .select("id", { count: "exact", head: true })
            .eq("status", "pending")
        : Promise.resolve({ count: 0, error: null }),
      canDeposits
        ? supabase
            .from("withdrawal_requests")
            .select("id", { count: "exact", head: true })
            .eq("status", "pending")
        : Promise.resolve({ count: 0, error: null }),
      canDeposits
        ? supabase
            .from("unmatched_bank_transfers")
            .select("id", { count: "exact", head: true })
            .eq("status", "unmatched")
        : Promise.resolve({ count: 0, error: null }),
      canOrders
        ? supabase
            .from("support_tickets")
            .select("id", { count: "exact", head: true })
            .in("status", ["open", "member_replied"])
        : Promise.resolve({ count: 0, error: null }),
      canProducts
        ? sellerPendingClient
            .from("products")
            .select("id", { count: "exact", head: true })
            .contains("product_specs", { seller_approval_status: "pending" })
        : Promise.resolve({ count: 0, error: null }),
    ]);

    counts.orders = !ordersCountRes.error ? (ordersCountRes.count ?? 0) : 0;
    counts.deposits = !depositsCountRes.error
      ? (depositsCountRes.count ?? 0)
      : 0;
    counts.withdrawals = !withdrawalsCountRes.error
      ? (withdrawalsCountRes.count ?? 0)
      : 0;
    counts.unmatchedTransfers = !unmatchedCountRes.error
      ? (unmatchedCountRes.count ?? 0)
      : 0;
    counts.tickets = !ticketsCountRes.error ? (ticketsCountRes.count ?? 0) : 0;
    counts.sellerPendingProducts = !sellerPendingProductsRes.error
      ? (sellerPendingProductsRes.count ?? 0)
      : 0;

    return counts;
  }
);

export function getCachedAdminPendingCounts(
  canOrders: boolean,
  canDeposits: boolean,
  sellerUserId: string | null = null,
  canProducts = false
): Promise<Required<AdminNavPendingCounts>> {
  return getCachedAdminPendingCountsInner(
    Boolean(canOrders),
    Boolean(canDeposits),
    sellerUserId ?? null,
    Boolean(canProducts)
  );
}
