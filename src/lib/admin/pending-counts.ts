import "server-only";
import { cache } from "react";
import type { AdminNavPendingCounts } from "@/components/admin/AdminNav";
import { tryCreateClient } from "@/lib/supabase/server";

export const getCachedAdminPendingCounts = cache(
  async (
    canOrders: boolean,
    canDeposits: boolean
  ): Promise<Required<AdminNavPendingCounts>> => {
    const counts: Required<AdminNavPendingCounts> = {
      orders: 0,
      deposits: 0,
      withdrawals: 0,
      unmatchedTransfers: 0,
      tickets: 0,
    };

    if (!canOrders && !canDeposits) {
      return counts;
    }

    const supabase = await tryCreateClient();
    if (!supabase) {
      return counts;
    }

    const [
      ordersCountRes,
      depositsCountRes,
      withdrawalsCountRes,
      unmatchedCountRes,
      ticketsCountRes,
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

    return counts;
  }
);
