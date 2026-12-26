import "server-only";
import { cache } from "react";
import type { AdminNavPendingCounts } from "@/components/admin/AdminNav";
import { tryCreateClient } from "@/lib/supabase/server";

const getCachedAdminPendingCountsInner = cache(
  async (): Promise<Required<AdminNavPendingCounts>> => {
    const counts: Required<AdminNavPendingCounts> = {
      orders: 0,
      deposits: 0,
      withdrawals: 0,
      unmatchedTransfers: 0,
      tickets: 0,
      staffPendingRequests: 0,
    };

    const supabase = await tryCreateClient();
    if (!supabase) {
      return counts;
    }

    const [
      ordersCountRes,
      depositsCountRes,
      unmatchedCountRes,
      ticketsCountRes,
      staffRequestsCountRes,
    ] = await Promise.all([
      supabase
        .from("orders")
        .select("id", { count: "exact", head: true })
        .eq("fulfillment_mode", "manual")
        .in("status", ["pending_approval", "in_progress"]),
      supabase
        .from("deposits")
        .select("id", { count: "exact", head: true })
        .eq("status", "pending"),
      supabase
        .from("unmatched_bank_transfers")
        .select("id", { count: "exact", head: true })
        .eq("status", "unmatched"),
      supabase
        .from("support_tickets")
        .select("id", { count: "exact", head: true })
        .in("status", ["open", "member_replied"]),
      supabase
        .from("staff_change_requests")
        .select("id", { count: "exact", head: true })
        .eq("status", "pending"),
    ]);

    counts.orders = !ordersCountRes.error ? (ordersCountRes.count ?? 0) : 0;
    counts.deposits = !depositsCountRes.error
      ? (depositsCountRes.count ?? 0)
      : 0;
    counts.withdrawals = 0;
    counts.unmatchedTransfers = !unmatchedCountRes.error
      ? (unmatchedCountRes.count ?? 0)
      : 0;
    counts.tickets = !ticketsCountRes.error ? (ticketsCountRes.count ?? 0) : 0;
    counts.staffPendingRequests = !staffRequestsCountRes.error
      ? (staffRequestsCountRes.count ?? 0)
      : 0;

    return counts;
  }
);

export function getCachedAdminPendingCounts(): Promise<
  Required<AdminNavPendingCounts>
> {
  return getCachedAdminPendingCountsInner();
}
