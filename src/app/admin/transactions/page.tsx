import type { Metadata } from "next";
import Link from "next/link";
import { forbidden } from "next/navigation";
import { Suspense } from "react";
import type { AdminOrderListItem } from "@/components/admin/OrdersAdminClient";
import { PageSectionSkeleton } from "@/components/shared/PageSectionSkeleton";
import {
  TransactionsAdminClient,
  type AdminAuditItem,
  type AdminDepositItem,
  type AdminLedgerItem,
  type AdminUnmatchedTransferItem,
  type AdminWithdrawalItem,
  type TransactionsAdminTab,
} from "@/components/admin/TransactionsAdminClient";
import { ErrorState } from "@/components/shared/ErrorState";
import { getMaskedBankWebhookStatus } from "@/lib/admin/audit";
import { redactAuditJson } from "@/lib/admin/audit-format";
import { getCachedAdminPendingCounts } from "@/lib/admin/pending-counts";
import { evaluateStaffAccess, getAdminPageAccessOrRedirect } from "@/lib/auth/guards";
import {
  getProductSellerInfo,
  isProductOwnedBySeller,
  isSellerProfile,
  parseOrderSellerSettlement,
} from "@/lib/auth/roles";
import { formatAccountHandle } from "@/lib/auth/username";
import { tryCreateAdminClient } from "@/lib/supabase/admin";
import { tryCreateClient } from "@/lib/supabase/server";
import type {
  DepositStatus,
  OrderStatus,
  WalletTransactionType,
} from "@/lib/supabase/types";
import { DEFAULT_PAGE_SIZE, getPaginationRange } from "@/lib/utils/pagination";
import { escapeIlikePattern } from "@/lib/utils/store-search";
import { WALLET_TRANSACTION_TYPES } from "@/lib/validation/payment";

export const metadata: Metadata = {
  title: "Dòng tiền, Nạp rút & Nhật ký | Admin",
};

type RawSearchParams = Record<string, string | string[] | undefined>;

function readParam(params: RawSearchParams, key: string): string {
  const val = params[key];
  if (typeof val === "string") return val.trim();
  if (Array.isArray(val) && typeof val[0] === "string") return val[0].trim();
  return "";
}

const VALID_DEPOSIT_STATUSES: readonly DepositStatus[] = [
  "pending",
  "paid",
  "expired",
  "failed",
  "cancelled",
];

const VALID_WITHDRAWAL_STATUSES = [
  "pending",
  "completed",
  "rejected",
  "cancelled",
] as const;

const VALID_UNMATCHED_STATUSES = [
  "unmatched",
  "resolved",
  "ignored",
] as const;

const VALID_ORDER_FILTERS: readonly (OrderStatus | "actionable")[] = [
  "actionable",
  "pending_approval",
  "in_progress",
  "completed",
  "refunded",
];

const LEAN_DEPOSIT_SELECT =
  "id, user_id, provider, amount, requested_amount, status, app_trans_id, zp_trans_id, transfer_note, user_note, error_note, paid_at, reviewed_by, reviewed_at, expires_at, last_queried_at, created_at, updated_at" as const;

async function TransactionsAdminContent({
  searchParamsPromise,
}: {
  searchParamsPromise: Promise<RawSearchParams>;
}) {
  const [access, supabase, params] = await Promise.all([
    getAdminPageAccessOrRedirect(),
    tryCreateClient(),
    searchParamsPromise,
  ]);
  if (!access.allowed) {
    forbidden();
  }

  const isOwnerAdmin = access.ctx.profile.role === "admin";
  const isSeller = isSellerProfile(access.ctx.profile);
  const canOrders = evaluateStaffAccess(
    access.ctx.profile,
    "manage_orders"
  ).ok;
  const canDeposits =
    !isSeller &&
    evaluateStaffAccess(access.ctx.profile, "manage_deposits").ok;
  const canUsers =
    !isSeller && evaluateStaffAccess(access.ctx.profile, "manage_users").ok;
  const canKeys = evaluateStaffAccess(access.ctx.profile, "manage_keys").ok;
  const canLedger = !isSeller && (canDeposits || canUsers);
  const canAudit = isOwnerAdmin;

  const rawTab = readParam(params, "tab");
  const approveDepositParam = readParam(params, "approveDeposit");

  if (
    (rawTab === "orders" && !canOrders) ||
    (rawTab === "deposits" && !canDeposits) ||
    (rawTab === "withdrawals" && !canDeposits) ||
    (rawTab === "unmatched" && !canDeposits) ||
    (rawTab === "ledger" && !canLedger) ||
    (rawTab === "audit" && !canAudit) ||
    (!canOrders && !canDeposits && !canLedger && !canAudit)
  ) {
    forbidden();
  }

  const activeTab: TransactionsAdminTab =
    rawTab === "orders" && canOrders
      ? "orders"
      : rawTab === "deposits" && canDeposits
        ? "deposits"
        : rawTab === "withdrawals" && canDeposits
          ? "withdrawals"
          : rawTab === "unmatched" && canDeposits
            ? "unmatched"
            : rawTab === "ledger" && canLedger
              ? "ledger"
              : rawTab === "audit" && canAudit
                ? "audit"
                : approveDepositParam && canDeposits
                  ? "deposits"
                  : canOrders
                    ? "orders"
                    : canDeposits
                      ? "deposits"
                      : canLedger
                        ? "ledger"
                        : "audit";

  if (!supabase) {
    return (
      <ErrorState
        title="Chưa cấu hình cơ sở dữ liệu"
        message="Không thể tải dữ liệu lịch sử do thiếu cấu hình Supabase."
      />
    );
  }

  const rawSellerId = !isSeller ? readParam(params, "sellerId") : "";
  const filterSellerId = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
    rawSellerId
  )
    ? rawSellerId
    : "";
  const scopedOrderSellerId = isSeller ? access.ctx.userId : filterSellerId;

  const db = isSeller || filterSellerId ? (tryCreateAdminClient() ?? supabase) : supabase;

  const canProducts = evaluateStaffAccess(
    access.ctx.profile,
    "manage_products"
  ).ok;
  const pendingCountsPromise = getCachedAdminPendingCounts(
    canOrders,
    canDeposits,
    isSeller ? access.ctx.userId : null,
    canProducts
  );

  const q = (readParam(params, "q") || readParam(params, "search")).slice(0, 100);
  const rawStatus = readParam(params, "status");
  const statusFilter: string =
    activeTab === "orders"
      ? (VALID_ORDER_FILTERS as readonly string[]).includes(rawStatus)
        ? rawStatus
        : ""
      : activeTab === "deposits"
        ? (VALID_DEPOSIT_STATUSES as readonly string[]).includes(rawStatus)
          ? rawStatus
          : ""
        : activeTab === "withdrawals"
          ? (VALID_WITHDRAWAL_STATUSES as readonly string[]).includes(rawStatus)
            ? rawStatus
            : ""
          : activeTab === "unmatched"
            ? (VALID_UNMATCHED_STATUSES as readonly string[]).includes(rawStatus)
              ? rawStatus
              : ""
            : "";

  const rawType = readParam(params, "type");
  const txTypeFilter: WalletTransactionType | "" = (
    WALLET_TRANSACTION_TYPES as readonly string[]
  ).includes(rawType)
    ? (rawType as WalletTransactionType)
    : "";
  const pageParam = readParam(params, "page");
  const initialPage = getPaginationRange(pageParam, DEFAULT_PAGE_SIZE);

  const userNeedle =
    q && !isSeller ? (q.startsWith("@") ? q.slice(1).trim() : q) : "";

  const [sellerLookup, matchedUsersRes] = await Promise.all([
    scopedOrderSellerId
      ? Promise.all([
          db
            .from("products")
            .select("id, product_specs")
            .contains("product_specs", { seller_id: scopedOrderSellerId }),
          filterSellerId
            ? db
                .from("profiles")
                .select("id, username, email")
                .eq("id", filterSellerId)
                .maybeSingle()
            : Promise.resolve({ data: null }),
        ])
      : Promise.resolve(null),
    userNeedle.length > 0
      ? (() => {
          const userEscaped = `"%${escapeIlikePattern(userNeedle)}%"`;
          return db
            .from("profiles")
            .select("id")
            .or(
              `username.ilike.${userEscaped},email.ilike.${userEscaped},full_name.ilike.${userEscaped}`
            )
            .limit(50);
        })()
      : Promise.resolve({ data: [] }),
  ]);

  let sellerProductIds: string[] | null = null;
  let filterSellerHandle: string | null = null;
  if (scopedOrderSellerId && sellerLookup) {
    const [sellerProductsRes, sellerProfRes] = sellerLookup;
    sellerProductIds = (sellerProductsRes.data ?? [])
      .filter((p) => isProductOwnedBySeller(p, scopedOrderSellerId))
      .map((p) => p.id);
    if (filterSellerId) {
      filterSellerHandle = sellerProfRes.data
        ? formatAccountHandle(sellerProfRes.data)
        : "seller";
    }
  }

  const matchedUserIds = (matchedUsersRes.data ?? []).map((u) => u.id);

  let orders: AdminOrderListItem[] = [];
  let deposits: AdminDepositItem[] = [];
  let withdrawals: AdminWithdrawalItem[] = [];
  let unmatchedTransfers: AdminUnmatchedTransferItem[] = [];
  let ledger: AdminLedgerItem[] = [];
  let auditLogs: AdminAuditItem[] = [];
  let totalCount = 0;

  if (activeTab === "orders") {
    if (scopedOrderSellerId && (!sellerProductIds || sellerProductIds.length === 0)) {
      orders = [];
      totalCount = 0;
    } else {
      const buildOrdersQuery = (withCount: boolean) => {
        let query = db
          .from("orders")
          .select("*", withCount ? { count: "exact" } : undefined)
          .order("created_at", { ascending: false });

        if (scopedOrderSellerId && sellerProductIds) {
          query = query.in("product_id", sellerProductIds);
        }

        if (q) {
          const escaped = `"%${escapeIlikePattern(q)}%"`;
          const orParts = [
            `order_code.ilike.${escaped}`,
            `batch_code.ilike.${escaped}`,
            `customer_note.ilike.${escaped}`,
          ];
          if (matchedUserIds.length > 0) {
            orParts.push(`user_id.in.(${matchedUserIds.join(",")})`);
          }
          query = query.or(orParts.join(","));
        }
        if (statusFilter === "actionable") {
          query = query
            .eq("fulfillment_mode", "manual")
            .in("status", ["pending_approval", "in_progress"]);
        } else if (statusFilter) {
          query = query.eq("status", statusFilter as OrderStatus);
        }
        return query;
      };

      const { data, count } = await buildOrdersQuery(true).range(
        initialPage.from,
        initialPage.to
      );
      let rows = data ?? [];
      totalCount = count ?? 0;
      const clampedPage = getPaginationRange(pageParam, DEFAULT_PAGE_SIZE, totalCount);
      if (totalCount > 0 && clampedPage.page < initialPage.page) {
        const { data: clampedRows } = await buildOrdersQuery(false).range(
          clampedPage.from,
          clampedPage.to
        );
        if (clampedRows) rows = clampedRows;
      }

      const userIds = Array.from(new Set(rows.map((r) => r.user_id)));
      const productIds = Array.from(new Set(rows.map((r) => r.product_id)));
      const [profilesRes, productsRes] = await Promise.all([
        userIds.length > 0
          ? db.from("profiles").select("id, username, email").in("id", userIds)
          : Promise.resolve({ data: [] }),
        productIds.length > 0
          ? db
              .from("products")
              .select("id, name, product_specs")
              .in("id", productIds)
          : Promise.resolve({ data: [] }),
      ]);

      const emailMap = new Map(
        (profilesRes.data ?? []).map((p) => [p.id, `@${formatAccountHandle(p)}`])
      );
      const productMap = new Map(
        (productsRes.data ?? []).map((p) => [p.id, p])
      );

      orders = rows.map((row) => {
        const snapName =
          row.product_snapshot &&
          typeof row.product_snapshot === "object" &&
          !Array.isArray(row.product_snapshot) &&
          typeof (row.product_snapshot as Record<string, unknown>).name === "string"
            ? ((row.product_snapshot as Record<string, unknown>).name as string)
            : null;
        const prod = productMap.get(row.product_id);
        const sellerInfo = getProductSellerInfo(prod?.product_specs);
        const sellerSettlement = parseOrderSellerSettlement(row.product_snapshot);

        return {
          ...row,
          buyerEmail: emailMap.get(row.user_id) ?? row.user_id,
          productName: prod?.name ?? snapName ?? row.product_id,
          sellerId: sellerSettlement?.seller_id ?? sellerInfo.sellerId,
          sellerHandle: sellerSettlement?.seller_handle ?? sellerInfo.sellerHandle,
          sellerSettlement,
        };
      });
    }
  } else if (activeTab === "deposits") {
    const buildDepositsQuery = (withCount: boolean) => {
      let query = supabase
        .from("deposits")
        .select(LEAN_DEPOSIT_SELECT, withCount ? { count: "exact" } : undefined)
        .order("created_at", { ascending: false });

      if (q) {
        const escaped = `"%${escapeIlikePattern(q)}%"`;
        const orParts = [
          `app_trans_id.ilike.${escaped}`,
          `zp_trans_id.ilike.${escaped}`,
          `transfer_note.ilike.${escaped}`,
        ];
        if (matchedUserIds.length > 0) {
          orParts.push(`user_id.in.(${matchedUserIds.join(",")})`);
        }
        query = query.or(orParts.join(","));
      }
      if (statusFilter) {
        query = query.eq("status", statusFilter as DepositStatus);
      }
      return query;
    };

    const { data, count } = await buildDepositsQuery(true).range(
      initialPage.from,
      initialPage.to
    );
    let rows = data ?? [];
    totalCount = count ?? 0;
    const clampedPage = getPaginationRange(pageParam, DEFAULT_PAGE_SIZE, totalCount);
    if (totalCount > 0 && clampedPage.page < initialPage.page) {
      const { data: clampedRows } = await buildDepositsQuery(false).range(
        clampedPage.from,
        clampedPage.to
      );
      if (clampedRows) rows = clampedRows;
    }

    if (
      approveDepositParam &&
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
        approveDepositParam
      ) &&
      !rows.some((r) => r.id === approveDepositParam)
    ) {
      const { data: targetDeposit } = await supabase
        .from("deposits")
        .select(LEAN_DEPOSIT_SELECT)
        .eq("id", approveDepositParam)
        .maybeSingle();
      if (targetDeposit) {
        rows = [targetDeposit, ...rows];
      }
    }

    const userIds = Array.from(new Set(rows.map((r) => r.user_id)));
    // Only fetch scratch card secrets for pending cards so expired/paid/failed rows never expose raw PINs in RSC payloads
    const activeScratchDepositIds = rows
      .filter((r) => r.provider === "scratch_card" && r.status === "pending")
      .map((r) => r.id);

    const [profsRes, cardSecretsRes] = await Promise.all([
      userIds.length > 0
        ? supabase
            .from("profiles")
            .select("id, username, email")
            .in("id", userIds)
        : Promise.resolve({ data: [] }),
      activeScratchDepositIds.length > 0
        ? supabase
            .from("scratch_card_secrets")
            .select("deposit_id, telco, card_value, credit_amount, serial_number, card_pin")
            .in("deposit_id", activeScratchDepositIds)
        : Promise.resolve({ data: [] }),
    ]);

    const emailMap = new Map(
      (profsRes.data ?? []).map((p) => [p.id, `@${formatAccountHandle(p)}`])
    );
    const cardSecretMap = new Map(
      (cardSecretsRes.data ?? []).map((c) => [c.deposit_id, c])
    );

    deposits = rows.map((row) => ({
      ...row,
      userEmail: emailMap.get(row.user_id) ?? row.user_id,
      scratchCard: cardSecretMap.get(row.id) ?? null,
    }));
  } else if (activeTab === "withdrawals") {
    const buildWithdrawalsQuery = (withCount: boolean) => {
      let query = supabase
        .from("withdrawal_requests")
        .select("*", withCount ? { count: "exact" } : undefined)
        .order("created_at", { ascending: false });

      if (q) {
        const escaped = `"%${escapeIlikePattern(q)}%"`;
        const orParts = [
          `bank_name.ilike.${escaped}`,
          `account_number.ilike.${escaped}`,
          `account_holder.ilike.${escaped}`,
          `user_note.ilike.${escaped}`,
        ];
        if (matchedUserIds.length > 0) {
          orParts.push(`user_id.in.(${matchedUserIds.join(",")})`);
        }
        query = query.or(orParts.join(","));
      }
      if (statusFilter) {
        query = query.eq(
          "status",
          statusFilter as "pending" | "completed" | "rejected" | "cancelled"
        );
      }
      return query;
    };

    const { data, count } = await buildWithdrawalsQuery(true).range(
      initialPage.from,
      initialPage.to
    );
    let rows = data ?? [];
    totalCount = count ?? 0;
    const clampedPage = getPaginationRange(pageParam, DEFAULT_PAGE_SIZE, totalCount);
    if (totalCount > 0 && clampedPage.page < initialPage.page) {
      const { data: clampedRows } = await buildWithdrawalsQuery(false).range(
        clampedPage.from,
        clampedPage.to
      );
      if (clampedRows) rows = clampedRows;
    }

    const userIds = Array.from(new Set(rows.map((r) => r.user_id)));
    const { data: profs } =
      userIds.length > 0
        ? await supabase.from("profiles").select("id, username, email").in("id", userIds)
        : { data: [] };
    const emailMap = new Map(
      (profs ?? []).map((p) => [p.id, `@${formatAccountHandle(p)}`])
    );
    withdrawals = rows.map((row) => ({
      ...row,
      userEmail: emailMap.get(row.user_id) ?? row.user_id,
    }));
  } else if (activeTab === "unmatched") {
    const buildUnmatchedQuery = (withCount: boolean) => {
      let query = supabase
        .from("unmatched_bank_transfers")
        .select(
          "id, provider, bank_ref, amount, transfer_content, extracted_codes, reason, status, matched_user_id, matched_deposit_id, admin_note, resolved_by, resolved_at, created_at, updated_at",
          withCount ? { count: "exact" } : undefined
        )
        .order("created_at", { ascending: false });

      if (q) {
        const escaped = `"%${escapeIlikePattern(q)}%"`;
        const orParts = [
          `bank_ref.ilike.${escaped}`,
          `transfer_content.ilike.${escaped}`,
          `reason.ilike.${escaped}`,
        ];
        if (matchedUserIds.length > 0) {
          orParts.push(`matched_user_id.in.(${matchedUserIds.join(",")})`);
        }
        query = query.or(orParts.join(","));
      }
      if (statusFilter) {
        query = query.eq(
          "status",
          statusFilter as "unmatched" | "resolved" | "ignored"
        );
      }
      return query;
    };

    const { data, count } = await buildUnmatchedQuery(true).range(
      initialPage.from,
      initialPage.to
    );
    let rows = data ?? [];
    totalCount = count ?? 0;
    const clampedPage = getPaginationRange(pageParam, DEFAULT_PAGE_SIZE, totalCount);
    if (totalCount > 0 && clampedPage.page < initialPage.page) {
      const { data: clampedRows } = await buildUnmatchedQuery(false).range(
        clampedPage.from,
        clampedPage.to
      );
      if (clampedRows) rows = clampedRows;
    }

    const userIds = Array.from(
      new Set(
        rows
          .map((r) => r.matched_user_id)
          .filter((id): id is string => Boolean(id))
      )
    );
    const { data: profs } =
      userIds.length > 0
        ? await supabase.from("profiles").select("id, username, email").in("id", userIds)
        : { data: [] };
    const emailMap = new Map(
      (profs ?? []).map((p) => [p.id, `@${formatAccountHandle(p)}`])
    );
    unmatchedTransfers = rows.map((row) => ({
      ...row,
      raw_payload: null,
      matchedUserEmail: row.matched_user_id
        ? emailMap.get(row.matched_user_id) ?? row.matched_user_id
        : null,
    }));
  } else if (activeTab === "ledger") {
    const buildLedgerQuery = (withCount: boolean) => {
      let query = supabase
        .from("wallet_transactions")
        .select("*", withCount ? { count: "exact" } : undefined)
        .order("seq", { ascending: false });

      if (q) {
        const escaped = `"%${escapeIlikePattern(q)}%"`;
        const orParts = [`note.ilike.${escaped}`];
        if (matchedUserIds.length > 0) {
          orParts.push(
            `user_id.in.(${matchedUserIds.join(",")})`,
            `actor_id.in.(${matchedUserIds.join(",")})`
          );
        }
        query = query.or(orParts.join(","));
      }
      if (txTypeFilter) {
        query = query.eq("type", txTypeFilter);
      }
      return query;
    };

    const { data, count } = await buildLedgerQuery(true).range(
      initialPage.from,
      initialPage.to
    );
    let rows = data ?? [];
    totalCount = count ?? 0;
    const clampedPage = getPaginationRange(pageParam, DEFAULT_PAGE_SIZE, totalCount);
    if (totalCount > 0 && clampedPage.page < initialPage.page) {
      const { data: clampedRows } = await buildLedgerQuery(false).range(
        clampedPage.from,
        clampedPage.to
      );
      if (clampedRows) rows = clampedRows;
    }

    const ids = Array.from(
      new Set(
        rows
          .flatMap((r) => [r.user_id, r.actor_id])
          .filter((id): id is string => Boolean(id))
      )
    );
    const { data: profs } =
      ids.length > 0
        ? await supabase.from("profiles").select("id, username, email").in("id", ids)
        : { data: [] };
    const emailMap = new Map(
      (profs ?? []).map((p) => [p.id, `@${formatAccountHandle(p)}`])
    );
    ledger = rows.map((row) => ({
      ...row,
      userEmail: emailMap.get(row.user_id) ?? row.user_id,
      actorEmail: row.actor_id ? emailMap.get(row.actor_id) ?? row.actor_id : null,
    }));
  } else {
    const buildAuditQuery = (withCount: boolean) => {
      let query = supabase
        .from("admin_audit_logs")
        .select("*", withCount ? { count: "exact" } : undefined)
        .order("created_at", { ascending: false });

      if (q) {
        const escaped = `"%${escapeIlikePattern(q)}%"`;
        const orParts = [
          `action.ilike.${escaped}`,
          `target_type.ilike.${escaped}`,
          `reason.ilike.${escaped}`,
        ];
        if (matchedUserIds.length > 0) {
          orParts.push(`actor_id.in.(${matchedUserIds.join(",")})`);
        }
        query = query.or(orParts.join(","));
      }
      return query;
    };

    const { data, count } = await buildAuditQuery(true).range(
      initialPage.from,
      initialPage.to
    );
    let rows = data ?? [];
    totalCount = count ?? 0;
    const clampedPage = getPaginationRange(pageParam, DEFAULT_PAGE_SIZE, totalCount);
    if (totalCount > 0 && clampedPage.page < initialPage.page) {
      const { data: clampedRows } = await buildAuditQuery(false).range(
        clampedPage.from,
        clampedPage.to
      );
      if (clampedRows) rows = clampedRows;
    }

    const actorIds = Array.from(
      new Set(
        rows
          .map((r) => r.actor_id)
          .filter((id): id is string => Boolean(id))
      )
    );
    const { data: profs } =
      actorIds.length > 0
        ? await supabase.from("profiles").select("id, username, email").in("id", actorIds)
        : { data: [] };
    const emailMap = new Map(
      (profs ?? []).map((p) => [p.id, `@${formatAccountHandle(p)}`])
    );
    auditLogs = rows.map((row) => ({
      ...row,
      old_data: redactAuditJson(row.old_data),
      new_data: redactAuditJson(row.new_data),
      actorEmail: row.actor_id ? emailMap.get(row.actor_id) ?? row.actor_id : null,
    }));
  }

  const clamped = getPaginationRange(pageParam, DEFAULT_PAGE_SIZE, totalCount);
  const clientKey = `${activeTab}|${q}|${statusFilter}|${txTypeFilter}|${filterSellerId}|${clamped.page}|${approveDepositParam}`;
  const bankWebhookStatus = getMaskedBankWebhookStatus();
  const pendingCounts = await pendingCountsPromise;

  return (
    <div className="space-y-4">
      {activeTab === "orders" && filterSellerHandle && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-blue-200 bg-blue-50 px-4 py-2.5 text-xs text-[#1447E6]">
          <span>
            Đang lọc đơn hàng thuộc Đối tác{" "}
            <strong className="font-mono text-slate-900">@{filterSellerHandle}</strong>
          </span>
          <div className="flex items-center gap-3">
            <Link
              href="/admin/sellers"
              className="text-[#1447E6] hover:text-slate-900 hover:underline"
            >
              Về Quản lý Seller
            </Link>
            <Link
              href="/admin/transactions?tab=orders"
              className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 font-medium text-slate-900 hover:border-slate-200"
            >
              Xem tất cả đơn
            </Link>
          </div>
        </div>
      )}
      <TransactionsAdminClient
        key={clientKey}
      activeTab={activeTab}
      searchQuery={q}
      statusFilter={statusFilter}
      txTypeFilter={txTypeFilter}
      filterSellerId={activeTab === "orders" ? filterSellerId : ""}
      currentPage={clamped.page}
      totalPages={clamped.totalPages ?? 1}
      totalItems={totalCount}
      isOwnerAdmin={isOwnerAdmin}
      isSeller={isSeller}
      initialApproveDepositId={approveDepositParam || undefined}
      permissions={{
        canOrders,
        canDeposits,
        canLedger,
        canAudit,
        canUsers,
        canKeys,
      }}
      pendingCounts={pendingCounts}
      bankWebhookConfigured={bankWebhookStatus.configured}
      orders={orders}
      deposits={deposits}
      withdrawals={withdrawals}
      unmatchedTransfers={unmatchedTransfers}
      ledger={ledger}
      auditLogs={auditLogs}
    />
    </div>
  );
}

export default function AdminTransactionsPage({
  searchParams,
}: {
  searchParams: Promise<RawSearchParams>;
}) {
  return (
    <Suspense fallback={<PageSectionSkeleton />}>
      <TransactionsAdminContent searchParamsPromise={searchParams} />
    </Suspense>
  );
}
