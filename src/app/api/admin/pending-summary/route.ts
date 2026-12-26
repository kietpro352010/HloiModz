import { NextResponse } from "next/server";
import { requireStaff, AuthorizationError } from "@/lib/auth/guards";
import { tryCreateClient } from "@/lib/supabase/server";

export async function GET() {
  try {
    await requireStaff();
    const supabase = await tryCreateClient();
    if (!supabase) {
      return NextResponse.json(
        { ok: false, error: "Database unavailable" },
        { status: 503 }
      );
    }

    const [
      ordersRes,
      depositsRes,
      unmatchedRes,
      ticketsRes,
      staffRequestsRes,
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

    const counts = {
      orders: !ordersRes.error ? (ordersRes.count ?? 0) : 0,
      deposits: !depositsRes.error ? (depositsRes.count ?? 0) : 0,
      unmatchedTransfers: !unmatchedRes.error ? (unmatchedRes.count ?? 0) : 0,
      tickets: !ticketsRes.error ? (ticketsRes.count ?? 0) : 0,
      staffPendingRequests: !staffRequestsRes.error
        ? (staffRequestsRes.count ?? 0)
        : 0,
    };

    return NextResponse.json(
      { ok: true, counts, checkedAt: new Date().toISOString() },
      { headers: { "Cache-Control": "private, no-store, max-age=0" } }
    );
  } catch (err) {
    if (err instanceof AuthorizationError) {
      return NextResponse.json(
        { ok: false, error: err.message },
        { status: err.status }
      );
    }
    return NextResponse.json(
      { ok: false, error: "Unauthorized" },
      { status: 401 }
    );
  }
}
