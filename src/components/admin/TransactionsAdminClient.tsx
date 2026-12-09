"use client";

import {
  AlertTriangle,
  ArrowDownToLine,
  Ban,
  Building2,
  Check,
  Copy,
  Download,
  FileText,
  History,
  QrCode,
  RefreshCw,
  Search,
  ShoppingBag,
  Wallet,
} from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import {
  adminApproveManualDepositAction,
  adminRejectManualDepositAction,
  exportAdminRecordsCsvAction,
  reconcileSingleDepositAdminAction,
  resolveUnmatchedBankTransferAction,
  reviewWithdrawalRequestAction,
} from "@/app/admin/transactions/actions";
import { AdminDialog } from "@/components/admin/AdminDialog";
import {
  AdminFeedbackBanner,
  type AdminFeedbackState,
} from "@/components/admin/AdminFeedbackBanner";
import {
  OrdersAdminClient,
  type AdminOrderListItem,
} from "@/components/admin/OrdersAdminClient";
import { PaginationBar } from "@/components/shared/PaginationBar";
import type {
  AdminAuditLog,
  Deposit,
  DepositStatus,
  UnmatchedBankTransfer,
  WalletTransaction,
  WalletTransactionType,
  WithdrawalRequest,
} from "@/lib/supabase/types";
import { downloadUtf8Csv } from "@/lib/utils/admin-tools";
import { DEFAULT_PAGE_SIZE } from "@/lib/utils/pagination";
import {
  DEPOSIT_STATUS_LABELS,
  WALLET_TRANSACTION_TYPES,
  WALLET_TRANSACTION_TYPE_LABELS,
} from "@/lib/validation/payment";

export type TransactionsAdminTab =
  | "orders"
  | "deposits"
  | "withdrawals"
  | "unmatched"
  | "ledger"
  | "audit";

export type AdminDepositItem = Omit<
  Deposit,
  | "raw_callback"
  | "qr_code"
  | "order_url"
  | "checkout_intent"
  | "fulfilled_order_id"
  | "fulfilled_batch_code"
  | "user_confirmed_at"
> &
  Partial<Deposit> & {
    userEmail: string;
  };

export interface AdminWithdrawalItem extends WithdrawalRequest {
  userEmail: string;
}

export interface AdminUnmatchedTransferItem extends UnmatchedBankTransfer {
  matchedUserEmail: string | null;
}

export interface AdminLedgerItem extends WalletTransaction {
  userEmail: string;
  actorEmail: string | null;
}

export interface AdminAuditItem extends AdminAuditLog {
  actorEmail: string | null;
}

interface TransactionsAdminClientProps {
  activeTab: TransactionsAdminTab;
  searchQuery: string;
  statusFilter: string;
  txTypeFilter: string;
  currentPage: number;
  totalPages: number;
  totalItems: number;
  isOwnerAdmin?: boolean;
  isSeller?: boolean;
  initialApproveDepositId?: string;
  permissions: {
    canOrders?: boolean;
    canDeposits: boolean;
    canLedger: boolean;
    canAudit: boolean;
    canUsers?: boolean;
    canKeys?: boolean;
  };
  pendingCounts?: {
    orders?: number;
    deposits?: number;
    withdrawals?: number;
    unmatchedTransfers?: number;
    tickets?: number;
  };
  bankWebhookConfigured?: boolean;
  zaloPayConfigured?: boolean;
  orders?: AdminOrderListItem[];
  deposits: AdminDepositItem[];
  withdrawals?: AdminWithdrawalItem[];
  unmatchedTransfers?: AdminUnmatchedTransferItem[];
  ledger: AdminLedgerItem[];
  auditLogs: AdminAuditItem[];
}

const DEPOSIT_STATUSES: readonly DepositStatus[] = [
  "pending",
  "paid",
  "expired",
  "failed",
  "cancelled",
];

const WITHDRAWAL_STATUS_LABELS: Record<
  WithdrawalRequest["status"],
  { label: string; className: string }
> = {
  pending: {
    label: "Chờ giải ngân",
    className: "border-amber-500/35 bg-amber-500/15 text-amber-200",
  },
  completed: {
    label: "Đã chuyển khoản",
    className: "border-emerald-500/35 bg-emerald-500/15 text-emerald-300",
  },
  rejected: {
    label: "Từ chối (đã hoàn ví)",
    className: "border-rose-500/35 bg-rose-500/15 text-rose-200",
  },
  cancelled: {
    label: "Khách tự hủy",
    className: "border-slate-500/30 bg-slate-500/10 text-slate-400",
  },
};

const UNMATCHED_STATUS_LABELS: Record<
  UnmatchedBankTransfer["status"],
  { label: string; className: string }
> = {
  unmatched: {
    label: "Chờ đối soát",
    className: "border-rose-500/40 bg-rose-500/15 text-rose-200",
  },
  resolved: {
    label: "Đã khớp cộng ví",
    className: "border-emerald-500/35 bg-emerald-500/15 text-emerald-300",
  },
  ignored: {
    label: "Đã bỏ qua",
    className: "border-slate-500/30 bg-slate-500/10 text-slate-400",
  },
};

const DETACHED_RECONCILIATION_REASONS = new Set([
  "paid_deposit_reused_transfer_note",
  "deposit_cancelled_or_stale",
  "zalopay_deposit_not_payable",
]);

export function TransactionsAdminClient({
  activeTab,
  searchQuery,
  statusFilter,
  txTypeFilter,
  currentPage,
  totalPages,
  totalItems,
  isOwnerAdmin = false,
  isSeller = false,
  initialApproveDepositId,
  permissions,
  pendingCounts,
  bankWebhookConfigured = false,
  zaloPayConfigured = false,
  orders = [],
  deposits,
  withdrawals = [],
  unmatchedTransfers = [],
  ledger,
  auditLogs,
}: TransactionsAdminClientProps) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [searchInput, setSearchInput] = useState(searchQuery);
  const [statusSelect, setStatusSelect] = useState(statusFilter);
  const [typeSelect, setTypeSelect] = useState(txTypeFilter);
  const [copiedTransferCode, setCopiedTransferCode] = useState<string | null>(
    null
  );
  const [feedback, setFeedback] = useState<AdminFeedbackState | null>(null);

  const handleCopyTransferCode = (code: string) => {
    void navigator.clipboard?.writeText(code);
    setCopiedTransferCode(code);
    setTimeout(() => {
      setCopiedTransferCode((prev) => (prev === code ? null : prev));
    }, 1800);
  };

  // Manual deposit review modals (supporting deep-link ?approveDeposit=<id>)
  const [approveDeposit, setApproveDeposit] =
    useState<AdminDepositItem | null>(() => {
      if (!initialApproveDepositId || !permissions.canDeposits) return null;
      return (
        deposits.find(
          (d) =>
            d.id === initialApproveDepositId &&
            d.provider === "manual_bank" &&
            (d.status === "pending" || (d.status === "expired" && isOwnerAdmin))
        ) ?? null
      );
    });
  const [approveNote, setApproveNote] = useState(() => {
    if (!initialApproveDepositId || !permissions.canDeposits) return "";
    const target = deposits.find(
      (d) =>
        d.id === initialApproveDepositId &&
        d.provider === "manual_bank" &&
        (d.status === "pending" || (d.status === "expired" && isOwnerAdmin))
    );
    if (!target) return "";
    return target.transfer_note
      ? `Đã đối soát CK ${target.transfer_note}`
      : "Đã đối soát giao dịch VietQR";
  });
  const [rejectDeposit, setRejectDeposit] = useState<AdminDepositItem | null>(
    null
  );
  const [rejectReason, setRejectReason] = useState("");

  // Withdrawal review modal
  const [reviewWithdrawal, setReviewWithdrawal] = useState<{
    item: AdminWithdrawalItem;
    action: "approve" | "reject";
  } | null>(null);
  const [withdrawalAdminNote, setWithdrawalAdminNote] = useState("");

  // Unmatched bank transfer resolution modal
  const [resolveUnmatched, setResolveUnmatched] = useState<{
    item: AdminUnmatchedTransferItem;
    action: "credit" | "ignore";
  } | null>(null);
  const [unmatchedTargetIdentifier, setUnmatchedTargetIdentifier] = useState("");
  const [unmatchedDepositId, setUnmatchedDepositId] = useState("");
  const [unmatchedNote, setUnmatchedNote] = useState("");

  const pushFilters = (overrides?: {
    tab?: TransactionsAdminTab;
    q?: string;
    status?: string;
    type?: string;
  }) => {
    const params = new URLSearchParams();
    const tabVal = overrides?.tab ?? activeTab;
    const qVal = (overrides?.q ?? searchInput).trim();
    const statusVal = overrides?.status ?? statusSelect;
    const typeVal = overrides?.type ?? typeSelect;

    params.set("tab", tabVal);
    if (qVal) params.set("q", qVal);
    if (
      (tabVal === "deposits" ||
        tabVal === "withdrawals" ||
        tabVal === "unmatched") &&
      statusVal
    ) {
      params.set("status", statusVal);
    }
    if (tabVal === "ledger" && typeVal) params.set("type", typeVal);
    startTransition(() => {
      router.push(`/admin/transactions?${params.toString()}`, {
        scroll: false,
      });
    });
  };

  const handleApproveManualDepositSubmit = (
    e: React.FormEvent<HTMLFormElement>
  ) => {
    e.preventDefault();
    if (!approveDeposit) return;
    setFeedback(null);
    startTransition(async () => {
      const res = await adminApproveManualDepositAction({
        depositId: approveDeposit.id,
        note: approveNote,
      });
      setFeedback({ type: res.ok ? "success" : "error", text: res.message });
      if (res.ok) {
        setApproveDeposit(null);
        setApproveNote("");
        router.refresh();
      }
    });
  };

  const handleRejectManualDepositSubmit = (
    e: React.FormEvent<HTMLFormElement>
  ) => {
    e.preventDefault();
    if (!rejectDeposit) return;
    setFeedback(null);
    startTransition(async () => {
      const res = await adminRejectManualDepositAction({
        depositId: rejectDeposit.id,
        reason: rejectReason,
      });
      setFeedback({ type: res.ok ? "success" : "error", text: res.message });
      if (res.ok) {
        setRejectDeposit(null);
        setRejectReason("");
        router.refresh();
      }
    });
  };

  const handleReconcileZaloPay = (depositId: string) => {
    setFeedback(null);
    startTransition(async () => {
      const res = await reconcileSingleDepositAdminAction(depositId);
      setFeedback({ type: res.ok ? "success" : "error", text: res.message });
      if (res.ok) router.refresh();
    });
  };

  const handleReviewWithdrawalSubmit = (
    e: React.FormEvent<HTMLFormElement>
  ) => {
    e.preventDefault();
    if (!reviewWithdrawal) return;
    setFeedback(null);
    startTransition(async () => {
      const res = await reviewWithdrawalRequestAction({
        requestId: reviewWithdrawal.item.id,
        action: reviewWithdrawal.action,
        adminNote: withdrawalAdminNote,
      });
      setFeedback({ type: res.ok ? "success" : "error", text: res.message });
      if (res.ok) {
        setReviewWithdrawal(null);
        setWithdrawalAdminNote("");
        router.refresh();
      }
    });
  };

  const handleResolveUnmatchedSubmit = (
    e: React.FormEvent<HTMLFormElement>
  ) => {
    e.preventDefault();
    if (!resolveUnmatched) return;
    const trimmedIdentifier = unmatchedTargetIdentifier.trim();
    const trimmedDepositId = unmatchedDepositId.trim();
    if (
      resolveUnmatched.action === "credit" &&
      !trimmedIdentifier &&
      !trimmedDepositId
    ) {
      setFeedback({
        type: "error",
        text: "Vui lòng nhập tài khoản nhận ví (@username, email hoặc UUID) hoặc mã UUID đơn nạp liên kết.",
      });
      return;
    }
    setFeedback(null);
    startTransition(async () => {
      const res = await resolveUnmatchedBankTransferAction({
        transferId: resolveUnmatched.item.id,
        action: resolveUnmatched.action,
        targetUserId: null,
        targetIdentifier: trimmedIdentifier,
        depositId: trimmedDepositId || null,
        ignoreMatchedDeposit: trimmedDepositId === "",
        note: unmatchedNote,
      });
      setFeedback({ type: res.ok ? "success" : "error", text: res.message });
      if (res.ok) {
        setResolveUnmatched(null);
        setUnmatchedTargetIdentifier("");
        setUnmatchedDepositId("");
        setUnmatchedNote("");
        router.refresh();
      }
    });
  };

  const handleServerExportCsv = (
    tab: "deposits" | "withdrawals" | "unmatched" | "ledger"
  ) => {
    setFeedback(null);
    startTransition(async () => {
      const res = await exportAdminRecordsCsvAction({
        tab,
        q: searchQuery,
        status: statusFilter,
        type: txTypeFilter,
      });
      if (!res.ok || !res.filename || !res.headers || !res.rows) {
        setFeedback({
          type: "error",
          text: res.message ?? "Không thể xuất tệp CSV.",
        });
        return;
      }
      downloadUtf8Csv(res.filename, res.headers, res.rows);
    });
  };

  const tabs: {
    id: TransactionsAdminTab;
    label: string;
    icon: typeof Wallet;
    allowed: boolean;
    badgeCount?: number;
    badgeClassName?: string;
  }[] = [
    {
      id: "orders",
      label: "Đơn hàng",
      icon: ShoppingBag,
      allowed: permissions.canOrders ?? true,
      badgeCount: pendingCounts?.orders ?? 0,
      badgeClassName: "border-amber-400/40 bg-amber-500/20 text-amber-200",
    },
    {
      id: "deposits",
      label: "Nạp ví",
      icon: Wallet,
      allowed: permissions.canDeposits,
      badgeCount: pendingCounts?.deposits ?? 0,
      badgeClassName: "border-emerald-400/40 bg-emerald-500/20 text-emerald-200",
    },
    {
      id: "withdrawals",
      label: "Rút ví",
      icon: ArrowDownToLine,
      allowed: permissions.canDeposits,
      badgeCount: pendingCounts?.withdrawals ?? 0,
      badgeClassName: "border-amber-400/40 bg-amber-500/20 text-amber-200",
    },
    {
      id: "unmatched",
      label: "Đối soát lệch",
      icon: AlertTriangle,
      allowed: permissions.canDeposits,
      badgeCount: pendingCounts?.unmatchedTransfers ?? 0,
      badgeClassName: "border-rose-400/40 bg-rose-500/20 text-rose-200",
    },
    {
      id: "ledger",
      label: "Sổ cái ví",
      icon: History,
      allowed: permissions.canLedger,
    },
    {
      id: "audit",
      label: "Nhật ký",
      icon: FileText,
      allowed: permissions.canAudit,
    },
  ];

  const baseQueryParams: Record<string, string | undefined> = {
    tab: activeTab,
    q: searchQuery || undefined,
    status:
      (activeTab === "deposits" ||
        activeTab === "withdrawals" ||
        activeTab === "unmatched") &&
      statusFilter
        ? statusFilter
        : undefined,
    type: activeTab === "ledger" && txTypeFilter ? txTypeFilter : undefined,
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-[#FAFAFA]">
          {isSeller
            ? "Đơn hàng sản phẩm của tôi"
            : "Lịch sử Đơn hàng, Nạp / Rút ví & Đối soát"}
        </h1>
        <p className="text-xs text-slate-400">
          {isSeller
            ? "Xem đơn hàng và bàn giao đơn thủ công cho các sản phẩm do bạn đăng bán. Mọi dòng tiền & hoàn tiền ví do Admin quản lý."
            : "Theo dõi đơn hàng, duyệt nạp ví VietQR, giải ngân rút ví, đối soát giao dịch lệch mã và sổ cái biến động."}
        </p>
      </div>

      <div className="flex flex-wrap items-center gap-2 border-b border-white/10 pb-3">
        {tabs
          .filter((t) => t.allowed)
          .map((t) => {
            const Icon = t.icon;
            const isActive = activeTab === t.id;
            return (
              <Link
                key={t.id}
                href={`/admin/transactions?tab=${t.id}`}
                className={`inline-flex items-center gap-1.5 rounded-xl border px-3.5 py-2 text-xs font-medium transition ${
                  isActive
                    ? "border-[#8B5CF6] bg-[#8B5CF6]/20 text-white"
                    : "border-white/10 bg-[#121217] text-slate-300 hover:border-white/25"
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                <span>{t.label}</span>
                {(t.badgeCount ?? 0) > 0 && (
                  <span
                    className={`rounded-full border px-1.5 py-0.5 font-mono text-[10px] leading-none font-bold tabular-nums ${
                      t.badgeClassName ??
                      "border-white/20 bg-white/10 text-white"
                    }`}
                  >
                    {t.badgeCount}
                  </span>
                )}
              </Link>
            );
          })}
      </div>

      <AdminFeedbackBanner
        feedback={feedback}
        onDismiss={() => setFeedback(null)}
      />

      {activeTab === "deposits" && (
        <div className="flex flex-wrap items-center gap-2">
          {[
            { value: "", label: "Tất cả" },
            { value: "pending", label: "Chờ Admin duyệt" },
            { value: "paid", label: "Đã cộng tiền" },
            { value: "expired", label: "Hết hạn (có thể cứu đơn)" },
            { value: "cancelled", label: "Đã hủy" },
            { value: "failed", label: "Từ chối" },
          ].map((pill) => {
            const active = statusSelect === pill.value;
            return (
              <button
                key={pill.value || "all"}
                type="button"
                onClick={() => {
                  setStatusSelect(pill.value);
                  pushFilters({ status: pill.value });
                }}
                className={`rounded-xl border px-3 py-1.5 text-xs font-medium transition ${
                  active
                    ? "border-[#8B5CF6] bg-[#8B5CF6]/20 text-white"
                    : "border-white/10 bg-[#121217] text-slate-300 hover:border-white/25"
                }`}
              >
                {pill.label}
              </button>
            );
          })}
        </div>
      )}

      {activeTab === "withdrawals" && (
        <div className="flex flex-wrap items-center gap-2">
          {[
            { value: "", label: "Tất cả" },
            { value: "pending", label: "Chờ giải ngân" },
            { value: "completed", label: "Đã chuyển khoản" },
            { value: "rejected", label: "Đã từ chối" },
            { value: "cancelled", label: "Khách tự hủy" },
          ].map((pill) => {
            const active = statusSelect === pill.value;
            return (
              <button
                key={pill.value || "all"}
                type="button"
                onClick={() => {
                  setStatusSelect(pill.value);
                  pushFilters({ status: pill.value });
                }}
                className={`rounded-xl border px-3 py-1.5 text-xs font-medium transition ${
                  active
                    ? "border-[#8B5CF6] bg-[#8B5CF6]/20 text-white"
                    : "border-white/10 bg-[#121217] text-slate-300 hover:border-white/25"
                }`}
              >
                {pill.label}
              </button>
            );
          })}
        </div>
      )}

      {activeTab === "unmatched" && (
        <div className="flex flex-wrap items-center gap-2">
          {[
            { value: "", label: "Tất cả" },
            { value: "unmatched", label: "Chờ đối soát" },
            { value: "resolved", label: "Đã khớp cộng ví" },
            { value: "ignored", label: "Đã bỏ qua" },
          ].map((pill) => {
            const active = statusSelect === pill.value;
            return (
              <button
                key={pill.value || "all"}
                type="button"
                onClick={() => {
                  setStatusSelect(pill.value);
                  pushFilters({ status: pill.value });
                }}
                className={`rounded-xl border px-3 py-1.5 text-xs font-medium transition ${
                  active
                    ? "border-[#8B5CF6] bg-[#8B5CF6]/20 text-white"
                    : "border-white/10 bg-[#121217] text-slate-300 hover:border-white/25"
                }`}
              >
                {pill.label}
              </button>
            );
          })}
        </div>
      )}

      {activeTab === "orders" ? (
        <section className="rounded-2xl border border-white/10 bg-[#121217] p-4 sm:p-6">
          <OrdersAdminClient
            embedded
            isOwnerAdmin={isOwnerAdmin}
            isSeller={isSeller}
            canUsers={permissions.canUsers ?? isOwnerAdmin}
            canTickets={!isSeller && (permissions.canOrders ?? true)}
            canManageKeys={permissions.canKeys ?? true}
            basePath="/admin/transactions"
            orders={orders}
            searchQuery={searchQuery}
            statusFilter={statusFilter}
            currentPage={currentPage}
            totalPages={totalPages}
            totalItems={totalItems}
          />
        </section>
      ) : (
        <>
          {/* Search & Filters */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              pushFilters();
            }}
            className="flex flex-wrap items-center gap-3 rounded-2xl border border-white/10 bg-[#121217] p-4"
          >
            <div className="relative min-w-[200px] flex-1">
              <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                type="search"
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
                placeholder={
                  activeTab === "deposits"
                    ? "Tìm theo mã giao dịch, mã CK HLM... hoặc @username..."
                    : activeTab === "withdrawals"
                      ? "Tìm theo ngân hàng, số tài khoản, chủ TK hoặc @username..."
                      : activeTab === "unmatched"
                        ? "Tìm theo mã tham chiếu ngân hàng, nội dung CK..."
                        : activeTab === "ledger"
                          ? "Tìm theo nội dung biến động số dư hoặc @username..."
                          : "Tìm theo thao tác quản trị hoặc lý do..."
                }
                className="w-full rounded-xl border border-white/10 bg-[#09090B] py-2 pr-3 pl-9 text-xs text-[#FAFAFA] placeholder:text-slate-500"
              />
            </div>

            {activeTab === "deposits" && (
              <select
                aria-label="Lọc trạng thái nạp ví"
                value={statusSelect}
                onChange={(e) => {
                  setStatusSelect(e.target.value);
                  pushFilters({ status: e.target.value });
                }}
                className="rounded-xl border border-white/10 bg-[#09090B] px-3 py-2 text-xs text-[#FAFAFA]"
              >
                <option value="">Tất cả trạng thái</option>
                {DEPOSIT_STATUSES.map((st) => (
                  <option key={st} value={st}>
                    {DEPOSIT_STATUS_LABELS[st]}
                  </option>
                ))}
              </select>
            )}

            {activeTab === "ledger" && (
              <select
                aria-label="Lọc loại giao dịch sổ cái"
                value={typeSelect}
                onChange={(e) => {
                  setTypeSelect(e.target.value);
                  pushFilters({ type: e.target.value });
                }}
                className="rounded-xl border border-white/10 bg-[#09090B] px-3 py-2 text-xs text-[#FAFAFA]"
              >
                <option value="">Tất cả loại giao dịch</option>
                {WALLET_TRANSACTION_TYPES.map((t: WalletTransactionType) => (
                  <option key={t} value={t}>
                    {WALLET_TRANSACTION_TYPE_LABELS[t]}
                  </option>
                ))}
              </select>
            )}

            <button
              type="submit"
              className="rounded-xl border border-[#8B5CF6]/40 bg-[#8B5CF6]/20 px-4 py-2 text-xs font-semibold text-white"
            >
              Lọc
            </button>

            {(searchQuery || statusFilter || txTypeFilter) && (
              <Link
                href={`/admin/transactions?tab=${activeTab}`}
                onClick={() => {
                  setSearchInput("");
                  setStatusSelect("");
                  setTypeSelect("");
                }}
                className="rounded-xl border border-white/10 bg-[#09090B] px-3 py-2 text-xs text-slate-300"
              >
                Đặt lại
              </Link>
            )}

            {(activeTab === "deposits" ||
              activeTab === "withdrawals" ||
              activeTab === "unmatched" ||
              activeTab === "ledger") && (
              <button
                type="button"
                disabled={isPending || totalItems === 0}
                onClick={() => handleServerExportCsv(activeTab)}
                className="inline-flex items-center gap-1.5 rounded-xl border border-white/10 bg-[#09090B] px-3 py-2 text-xs font-medium text-slate-200 transition hover:border-white/25 disabled:cursor-not-allowed disabled:opacity-45"
              >
                <Download className="h-3.5 w-3.5 text-emerald-400" aria-hidden="true" />
                <span>Xuất CSV ({totalItems > 2000 ? "2.000" : totalItems})</span>
              </button>
            )}
          </form>

          <section className="rounded-2xl border border-white/10 bg-[#121217] p-4 sm:p-6">
            {activeTab === "deposits" && (
              <>
                {deposits.length === 0 ? (
                  <p className="py-8 text-center text-sm text-slate-400">
                    Chưa có giao dịch nạp ví nào phù hợp.
                  </p>
                ) : (
                  <>
                    {/* Mobile cards (375px) */}
                    <div className="space-y-3 md:hidden">
                      {deposits.map((dep) => {
                        const isManual = dep.provider === "manual_bank";
                        const canRescueExpired =
                          dep.status === "expired" && isManual && isOwnerAdmin;
                        return (
                          <div
                            key={`mob-dep-${dep.id}`}
                            className="space-y-2.5 rounded-xl border border-white/10 bg-[#09090B] p-3.5 text-xs"
                          >
                            <div className="flex items-start justify-between gap-2">
                              <div className="min-w-0">
                                <p className="break-all font-mono font-semibold text-[#FAFAFA]">
                                  {dep.app_trans_id}
                                </p>
                                <p className="mt-0.5 truncate font-mono text-[11px] text-slate-300">
                                  {dep.userEmail}
                                </p>
                              </div>
                              <div className="shrink-0 text-right">
                                <span className="block font-mono text-sm font-bold text-[#c084fc] tabular-nums">
                                  {dep.amount.toLocaleString("vi-VN")} ₫
                                </span>
                                <span
                                  className={`mt-1 inline-block rounded-full border px-2 py-0.5 text-[10px] ${
                                    dep.status === "paid"
                                      ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-300"
                                      : dep.status === "pending"
                                        ? "border-amber-500/30 bg-amber-500/10 text-amber-200"
                                        : "border-slate-500/30 bg-slate-500/10 text-slate-300"
                                  }`}
                                >
                                  {DEPOSIT_STATUS_LABELS[dep.status]}
                                </span>
                              </div>
                            </div>

                            <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-400">
                              <span
                                className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 font-medium ${
                                  isManual
                                    ? "border-cyan-500/30 bg-cyan-500/10 text-cyan-200"
                                    : "border-purple-500/30 bg-purple-500/10 text-purple-200"
                                }`}
                              >
                                {isManual ? (
                                  <Building2 className="h-3 w-3" />
                                ) : (
                                  <QrCode className="h-3 w-3" />
                                )}
                                <span>
                                  {isManual
                                    ? bankWebhookConfigured
                                      ? "VietQR (Auto Webhook)"
                                      : "VietQR (Duyệt tay)"
                                    : "ZaloPay QR"}
                                </span>
                              </span>
                              <span>
                                {new Intl.DateTimeFormat("vi-VN", {
                                  dateStyle: "short",
                                  timeStyle: "short",
                                  timeZone: "Asia/Ho_Chi_Minh",
                                }).format(new Date(dep.created_at))}
                              </span>
                            </div>

                            {dep.transfer_note && (
                              <button
                                type="button"
                                onClick={() =>
                                  handleCopyTransferCode(dep.transfer_note!)
                                }
                                className="inline-flex items-center gap-1 rounded-md border border-amber-500/30 bg-amber-500/10 px-2 py-1 font-mono text-[11px] font-semibold text-amber-200 hover:border-amber-400/50"
                              >
                                <span>Mã CK: {dep.transfer_note}</span>
                                {copiedTransferCode === dep.transfer_note ? (
                                  <Check className="h-3 w-3 text-emerald-400" />
                                ) : (
                                  <Copy className="h-3 w-3" />
                                )}
                              </button>
                            )}
                            {dep.user_note && (
                              <p className="text-[11px] text-slate-300">
                                <span className="text-slate-400">Ghi chú khách:</span>{" "}
                                {dep.user_note}
                              </p>
                            )}
                            {dep.error_note && (
                              <p className="text-[11px] text-red-300">
                                {dep.error_note}
                              </p>
                            )}

                            {dep.status === "pending" ? (
                              isManual ? (
                                <div className="flex flex-wrap gap-2 pt-1">
                                  <button
                                    type="button"
                                    disabled={isPending}
                                    onClick={() => {
                                      setFeedback(null);
                                      setApproveDeposit(dep);
                                      setApproveNote("");
                                    }}
                                    className="inline-flex min-h-9 flex-1 items-center justify-center gap-1 rounded-lg border border-emerald-500/40 bg-emerald-500/20 px-2.5 py-1.5 font-medium text-emerald-200 hover:bg-emerald-500/30 disabled:opacity-50"
                                  >
                                    <Check className="h-3.5 w-3.5" />
                                    <span>Duyệt cộng tiền</span>
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setFeedback(null);
                                      setRejectDeposit(dep);
                                      setRejectReason("");
                                    }}
                                    className="inline-flex min-h-9 items-center justify-center gap-1 rounded-lg border border-red-500/35 bg-red-500/10 px-3 py-1.5 font-medium text-red-200 hover:bg-red-500/20"
                                  >
                                    <Ban className="h-3.5 w-3.5" />
                                    <span>Từ chối</span>
                                  </button>
                                </div>
                              ) : (
                                <button
                                  type="button"
                                  disabled={isPending || !zaloPayConfigured}
                                  onClick={() => handleReconcileZaloPay(dep.id)}
                                  className="inline-flex min-h-9 w-full items-center justify-center gap-1 rounded-lg border border-purple-500/35 bg-purple-500/15 px-2.5 py-1.5 font-medium text-purple-200 hover:bg-purple-500/25 disabled:opacity-45"
                                >
                                  <RefreshCw className="h-3 w-3" />
                                  <span>Đối soát ZaloPay</span>
                                </button>
                              )
                            ) : canRescueExpired ? (
                              <button
                                type="button"
                                disabled={isPending}
                                onClick={() => {
                                  setFeedback(null);
                                  setApproveDeposit(dep);
                                  setApproveNote(
                                    "Duyệt cứu đơn chuyển khoản muộn sau khi hết hạn 24h"
                                  );
                                }}
                                className="inline-flex min-h-9 w-full items-center justify-center gap-1 rounded-lg border border-amber-500/40 bg-amber-500/15 px-2.5 py-1.5 font-medium text-amber-200 hover:bg-amber-500/25"
                              >
                                <Check className="h-3.5 w-3.5" />
                                <span>Duyệt cứu đơn muộn</span>
                              </button>
                            ) : null}
                          </div>
                        );
                      })}
                    </div>

                    {/* Desktop table */}
                    <div className="hidden overflow-x-auto md:block">
                    <table className="w-full border-collapse text-left text-xs">
                      <thead>
                        <tr className="border-b border-white/10 uppercase text-zinc-400">
                          <th scope="col" className="py-2.5 pr-4 font-medium">
                            Mã giao dịch &amp; Nội dung CK
                          </th>
                          <th scope="col" className="py-2.5 pr-4 font-medium">Kênh nạp</th>
                          <th scope="col" className="py-2.5 pr-4 font-medium">Người dùng</th>
                          <th scope="col" className="py-2.5 pr-4 font-medium">Số tiền</th>
                          <th scope="col" className="py-2.5 pr-4 font-medium">Trạng thái</th>
                          <th scope="col" className="py-2.5 pr-4 font-medium">Thời gian</th>
                          <th scope="col" className="py-2.5 text-right font-medium">Thao tác</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-white/5">
                        {deposits.map((dep) => {
                          const isManual = dep.provider === "manual_bank";
                          const canRescueExpired =
                            dep.status === "expired" && isManual && isOwnerAdmin;
                          return (
                            <tr key={dep.id} className="text-slate-200">
                              <td className="max-w-xs py-3 pr-4 align-top">
                                <div className="font-mono font-semibold text-[#FAFAFA]">
                                  {dep.app_trans_id}
                                </div>
                                {dep.zp_trans_id && (
                                  <div className="font-mono text-[11px] text-slate-400">
                                    Ref: {dep.zp_trans_id}
                                  </div>
                                )}
                                {dep.transfer_note && (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      handleCopyTransferCode(dep.transfer_note!)
                                    }
                                    className="mt-1 inline-flex items-center gap-1 rounded-md border border-amber-500/30 bg-amber-500/10 px-2 py-0.5 font-mono text-[11px] font-semibold text-amber-200 hover:border-amber-400/50"
                                  >
                                    <span>Mã CK: {dep.transfer_note}</span>
                                    {copiedTransferCode === dep.transfer_note ? (
                                      <Check className="h-3 w-3 text-emerald-400" />
                                    ) : (
                                      <Copy className="h-3 w-3" />
                                    )}
                                  </button>
                                )}
                                {dep.user_note && (
                                  <p className="mt-1 text-[11px] text-slate-300">
                                    <span className="text-slate-400">Ghi chú khách:</span>{" "}
                                    {dep.user_note}
                                  </p>
                                )}
                                {dep.error_note && (
                                  <p className="mt-1 text-[11px] text-red-300">
                                    {dep.error_note}
                                  </p>
                                )}
                              </td>
                              <td className="py-3 pr-4 align-top">
                                <span
                                  className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-medium ${
                                    isManual
                                      ? "border-cyan-500/30 bg-cyan-500/10 text-cyan-200"
                                      : "border-purple-500/30 bg-purple-500/10 text-purple-200"
                                  }`}
                                >
                                  {isManual ? (
                                    <Building2 className="h-3 w-3" />
                                  ) : (
                                    <QrCode className="h-3 w-3" />
                                  )}
                                  <span>
                                    {isManual
                                      ? bankWebhookConfigured
                                        ? "VietQR (Auto Webhook)"
                                        : "VietQR (Duyệt tay)"
                                      : "ZaloPay QR"}
                                  </span>
                                </span>
                              </td>
                              <td className="py-3 pr-4 align-top font-mono text-[11px] text-slate-300">
                                {dep.userEmail}
                              </td>
                              <td className="py-3 pr-4 align-top font-mono font-semibold text-[#c084fc] tabular-nums">
                                <div>{dep.amount.toLocaleString("vi-VN")} ₫</div>
                                {dep.requested_amount !== null &&
                                  dep.requested_amount !== dep.amount && (
                                    <div className="mt-0.5 text-[10px] font-normal text-amber-300">
                                      Lệnh gốc: {dep.requested_amount.toLocaleString("vi-VN")} ₫
                                    </div>
                                  )}
                              </td>
                              <td className="py-3 pr-4 align-top">
                                <span
                                  className={`rounded-full border px-2.5 py-0.5 text-[11px] ${
                                    dep.status === "paid"
                                      ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-300"
                                      : dep.status === "pending"
                                        ? "border-amber-500/30 bg-amber-500/10 text-amber-200"
                                        : "border-slate-500/30 bg-slate-500/10 text-slate-300"
                                  }`}
                                >
                                  {DEPOSIT_STATUS_LABELS[dep.status]}
                                </span>
                              </td>
                              <td className="py-3 pr-4 align-top text-slate-400">
                                {new Intl.DateTimeFormat("vi-VN", {
                                  dateStyle: "short",
                                  timeStyle: "short",
                                  timeZone: "Asia/Ho_Chi_Minh",
                                }).format(new Date(dep.created_at))}
                              </td>
                              <td className="py-3 text-right align-top">
                                {dep.status === "pending" ? (
                                  isManual ? (
                                    <div className="inline-flex flex-wrap items-center justify-end gap-1.5">
                                      <button
                                        type="button"
                                        disabled={isPending}
                                        onClick={() => {
                                          setFeedback(null);
                                          setApproveDeposit(dep);
                                          setApproveNote("");
                                        }}
                                        className="inline-flex items-center gap-1 rounded-lg border border-emerald-500/40 bg-emerald-500/20 px-2.5 py-1.5 font-medium text-emerald-200 hover:bg-emerald-500/30 disabled:opacity-50"
                                      >
                                        <Check className="h-3.5 w-3.5" />
                                        <span>Duyệt cộng tiền</span>
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => {
                                          setFeedback(null);
                                          setRejectDeposit(dep);
                                          setRejectReason("");
                                        }}
                                        className="inline-flex items-center gap-1 rounded-lg border border-red-500/35 bg-red-500/10 px-2.5 py-1.5 font-medium text-red-200 hover:bg-red-500/20"
                                      >
                                        <Ban className="h-3.5 w-3.5" />
                                        <span>Từ chối</span>
                                      </button>
                                    </div>
                                  ) : (
                                    <button
                                      type="button"
                                      disabled={isPending || !zaloPayConfigured}
                                      onClick={() => handleReconcileZaloPay(dep.id)}
                                      title={
                                        zaloPayConfigured
                                          ? "Truy vấn trực tiếp trạng thái ZaloPay"
                                          : "Chưa cấu hình biến môi trường ZaloPay"
                                      }
                                      className="inline-flex items-center gap-1 rounded-lg border border-purple-500/35 bg-purple-500/15 px-2.5 py-1.5 font-medium text-purple-200 hover:bg-purple-500/25 disabled:opacity-45"
                                    >
                                      <RefreshCw className="h-3 w-3" />
                                      <span>Đối soát ZaloPay</span>
                                    </button>
                                  )
                                ) : canRescueExpired ? (
                                  <button
                                    type="button"
                                    disabled={isPending}
                                    onClick={() => {
                                      setFeedback(null);
                                      setApproveDeposit(dep);
                                      setApproveNote(
                                        "Duyệt cứu đơn chuyển khoản muộn sau khi hết hạn 24h"
                                      );
                                    }}
                                    className="inline-flex items-center gap-1 rounded-lg border border-amber-500/40 bg-amber-500/15 px-2.5 py-1.5 font-medium text-amber-200 hover:bg-amber-500/25"
                                  >
                                    <Check className="h-3.5 w-3.5" />
                                    <span>Duyệt cứu đơn muộn</span>
                                  </button>
                                ) : (
                                  <span className="text-[11px] text-zinc-400">
                                    Đã chốt
                                  </span>
                                )}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                  </>
                )}
              </>
            )}

            {activeTab === "withdrawals" && (
              <>
                {withdrawals.length === 0 ? (
                  <p className="py-8 text-center text-sm text-slate-400">
                    Chưa có yêu cầu rút ví nào phù hợp.
                  </p>
                ) : (
                  <>
                    {/* Mobile cards */}
                    <div className="space-y-3 md:hidden">
                      {withdrawals.map((w) => {
                        const statusBadge = WITHDRAWAL_STATUS_LABELS[w.status];
                        return (
                          <div
                            key={w.id}
                            className="space-y-2.5 rounded-xl border border-white/10 bg-[#09090B] p-3.5 text-xs"
                          >
                            <div className="flex items-start justify-between gap-2">
                              <div className="min-w-0">
                                <p className="truncate font-mono font-semibold text-white">
                                  {w.userEmail}
                                </p>
                                <p className="mt-0.5 text-[11px] text-slate-400">
                                  {new Intl.DateTimeFormat("vi-VN", {
                                    dateStyle: "short",
                                    timeStyle: "short",
                                    timeZone: "Asia/Ho_Chi_Minh",
                                  }).format(new Date(w.created_at))}
                                </p>
                              </div>
                              <div className="shrink-0 text-right">
                                <span className="block font-mono text-sm font-bold text-amber-300 tabular-nums">
                                  {w.amount.toLocaleString("vi-VN")} ₫
                                </span>
                                <span
                                  className={`mt-1 inline-block rounded-full border px-2 py-0.5 text-[10px] font-medium ${statusBadge.className}`}
                                >
                                  {statusBadge.label}
                                </span>
                              </div>
                            </div>

                            <div className="rounded-lg border border-white/5 bg-[#121217] p-2.5">
                              <div className="font-semibold text-white">
                                {w.bank_name} ·{" "}
                                <button
                                  type="button"
                                  onClick={() => handleCopyTransferCode(w.account_number)}
                                  className="inline-flex items-center gap-1 font-mono text-cyan-300 hover:underline"
                                >
                                  <span>{w.account_number}</span>
                                  {copiedTransferCode === w.account_number ? (
                                    <Check className="h-3 w-3 text-emerald-400" />
                                  ) : (
                                    <Copy className="h-3 w-3" />
                                  )}
                                </button>
                              </div>
                              <p className="mt-0.5 text-[11px] uppercase text-slate-300">
                                Chủ TK: {w.account_holder}
                              </p>
                              {w.user_note && (
                                <p className="mt-1 text-[11px] text-slate-400">
                                  Khách nhắn: {w.user_note}
                                </p>
                              )}
                              {w.admin_note && (
                                <p className="mt-1 text-[11px] text-violet-300">
                                  Ghi chú Admin: {w.admin_note}
                                </p>
                              )}
                            </div>

                            {w.status === "pending" && (
                              <div className="flex flex-wrap gap-2 pt-1">
                                <button
                                  type="button"
                                  disabled={isPending}
                                  onClick={() => {
                                    setFeedback(null);
                                    setReviewWithdrawal({ item: w, action: "approve" });
                                    setWithdrawalAdminNote(
                                      `Đã chuyển khoản giải ngân về ${w.bank_name} - ${w.account_number}`
                                    );
                                  }}
                                  className="inline-flex flex-1 items-center justify-center gap-1 rounded-lg bg-emerald-600 px-2.5 py-2 font-semibold text-white hover:bg-emerald-500 disabled:opacity-50"
                                >
                                  <Check className="h-3.5 w-3.5" />
                                  <span>Xác nhận đã CK</span>
                                </button>
                                <button
                                  type="button"
                                  disabled={isPending}
                                  onClick={() => {
                                    setFeedback(null);
                                    setReviewWithdrawal({ item: w, action: "reject" });
                                    setWithdrawalAdminNote("");
                                  }}
                                  className="inline-flex flex-1 items-center justify-center gap-1 rounded-lg border border-red-500/35 bg-red-500/10 px-2.5 py-2 font-medium text-red-200 hover:bg-red-500/20"
                                >
                                  <Ban className="h-3.5 w-3.5" />
                                  <span>Từ chối &amp; Hoàn ví</span>
                                </button>
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>

                    {/* Desktop table */}
                    <div className="hidden overflow-x-auto md:block">
                    <table className="w-full border-collapse text-left text-xs">
                      <thead>
                        <tr className="border-b border-white/10 uppercase text-zinc-400">
                          <th scope="col" className="py-2.5 pr-4 font-medium">Thành viên</th>
                          <th scope="col" className="py-2.5 pr-4 font-medium">Số tiền rút</th>
                          <th scope="col" className="py-2.5 pr-4 font-medium">Tài khoản nhận tiền</th>
                          <th scope="col" className="py-2.5 pr-4 font-medium">Trạng thái</th>
                          <th scope="col" className="py-2.5 pr-4 font-medium">Thời gian</th>
                          <th scope="col" className="py-2.5 text-right font-medium">Thao tác</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-white/5">
                        {withdrawals.map((w) => {
                          const statusBadge = WITHDRAWAL_STATUS_LABELS[w.status];
                          return (
                            <tr key={w.id} className="text-slate-200">
                              <td className="py-3 pr-4 align-top font-mono text-[11px]">
                                {w.userEmail}
                              </td>
                              <td className="py-3 pr-4 align-top font-mono font-bold text-amber-300 tabular-nums">
                                {w.amount.toLocaleString("vi-VN")} ₫
                              </td>
                              <td className="max-w-sm py-3 pr-4 align-top">
                                <div className="font-semibold text-white">
                                  {w.bank_name} ·{" "}
                                  <button
                                    type="button"
                                    onClick={() => handleCopyTransferCode(w.account_number)}
                                    className="inline-flex items-center gap-1 font-mono text-cyan-300 hover:underline"
                                  >
                                    <span>{w.account_number}</span>
                                    {copiedTransferCode === w.account_number ? (
                                      <Check className="h-3 w-3 text-emerald-400" />
                                    ) : (
                                      <Copy className="h-3 w-3" />
                                    )}
                                  </button>
                                </div>
                                <div className="mt-0.5 text-[11px] uppercase text-slate-300">
                                  Chủ TK: {w.account_holder}
                                </div>
                                {w.user_note && (
                                  <p className="mt-1 text-[11px] text-slate-400">
                                    Khách nhắn: {w.user_note}
                                  </p>
                                )}
                                {w.admin_note && (
                                  <p className="mt-1 text-[11px] text-violet-300">
                                    Ghi chú Admin: {w.admin_note}
                                  </p>
                                )}
                              </td>
                              <td className="py-3 pr-4 align-top">
                                <span
                                  className={`rounded-full border px-2.5 py-0.5 text-[11px] font-medium ${statusBadge.className}`}
                                >
                                  {statusBadge.label}
                                </span>
                              </td>
                              <td className="py-3 pr-4 align-top text-slate-400">
                                {new Intl.DateTimeFormat("vi-VN", {
                                  dateStyle: "short",
                                  timeStyle: "short",
                                  timeZone: "Asia/Ho_Chi_Minh",
                                }).format(new Date(w.created_at))}
                              </td>
                              <td className="py-3 text-right align-top">
                                {w.status === "pending" ? (
                                  <div className="inline-flex flex-wrap justify-end gap-1.5">
                                    <button
                                      type="button"
                                      disabled={isPending}
                                      onClick={() => {
                                        setFeedback(null);
                                        setReviewWithdrawal({ item: w, action: "approve" });
                                        setWithdrawalAdminNote(
                                          `Đã chuyển khoản giải ngân về ${w.bank_name} - ${w.account_number}`
                                        );
                                      }}
                                      className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-2.5 py-1.5 font-semibold text-white hover:bg-emerald-500 disabled:opacity-50"
                                    >
                                      <Check className="h-3.5 w-3.5" />
                                      <span>Xác nhận đã CK</span>
                                    </button>
                                    <button
                                      type="button"
                                      disabled={isPending}
                                      onClick={() => {
                                        setFeedback(null);
                                        setReviewWithdrawal({ item: w, action: "reject" });
                                        setWithdrawalAdminNote("");
                                      }}
                                      className="inline-flex items-center gap-1 rounded-lg border border-red-500/35 bg-red-500/10 px-2.5 py-1.5 text-red-200 hover:bg-red-500/20"
                                    >
                                      <Ban className="h-3.5 w-3.5" />
                                      <span>Từ chối &amp; Hoàn ví</span>
                                    </button>
                                  </div>
                                ) : (
                                  <span className="text-[11px] text-zinc-400">Đã chốt</span>
                                )}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                  </>
                )}
              </>
            )}

            {activeTab === "unmatched" && (
              <>
                {unmatchedTransfers.length === 0 ? (
                  <p className="py-8 text-center text-sm text-slate-400">
                    Tuyệt vời! Không có giao dịch ngân hàng lệch mã / lệch tiền nào.
                  </p>
                ) : (
                  <>
                    {/* Mobile cards */}
                    <div className="space-y-3 md:hidden">
                      {unmatchedTransfers.map((u) => {
                        const badge = UNMATCHED_STATUS_LABELS[u.status];
                        return (
                          <div
                            key={u.id}
                            className="space-y-2.5 rounded-xl border border-white/10 bg-[#09090B] p-3.5 text-xs"
                          >
                            <div className="flex items-start justify-between gap-2">
                              <div className="min-w-0">
                                <p className="truncate font-mono font-semibold text-white">
                                  {u.bank_ref}
                                </p>
                                <p className="mt-0.5 text-[11px] uppercase text-slate-400">
                                  Kênh: {u.provider} ·{" "}
                                  {new Intl.DateTimeFormat("vi-VN", {
                                    dateStyle: "short",
                                    timeStyle: "short",
                                    timeZone: "Asia/Ho_Chi_Minh",
                                  }).format(new Date(u.created_at))}
                                </p>
                              </div>
                              <div className="shrink-0 text-right">
                                <span className="block font-mono text-sm font-bold text-emerald-300 tabular-nums">
                                  +{u.amount.toLocaleString("vi-VN")} ₫
                                </span>
                                <span
                                  className={`mt-1 inline-block rounded-full border px-2 py-0.5 text-[10px] font-medium ${badge.className}`}
                                >
                                  {badge.label}
                                </span>
                              </div>
                            </div>

                            <div className="space-y-1 rounded-lg border border-white/5 bg-[#121217] p-2.5">
                              <p className="break-words font-mono text-amber-200">
                                {u.transfer_content || "(Không có nội dung CK)"}
                              </p>
                              <p className="text-[11px] text-rose-300">
                                Lý do: {u.reason}
                              </p>
                              {u.matchedUserEmail && (
                                <p className="font-mono text-[11px] text-cyan-300">
                                  Gợi ý khách: {u.matchedUserEmail}
                                </p>
                              )}
                              {u.admin_note && (
                                <p className="text-[11px] text-slate-400">
                                  Ghi chú: {u.admin_note}
                                </p>
                              )}
                            </div>

                            {u.status === "unmatched" && (
                              <div className="flex flex-wrap gap-2 pt-1">
                                <button
                                  type="button"
                                  disabled={isPending}
                                  onClick={() => {
                                    setFeedback(null);
                                    setResolveUnmatched({ item: u, action: "credit" });
                                    setUnmatchedTargetIdentifier(
                                      u.matchedUserEmail ?? ""
                                    );
                                    setUnmatchedDepositId(
                                      DETACHED_RECONCILIATION_REASONS.has(u.reason)
                                        ? ""
                                        : (u.matched_deposit_id ?? "")
                                    );
                                    setUnmatchedNote(
                                      `Đối soát thủ công mã NH ${u.bank_ref}`
                                    );
                                  }}
                                  className="inline-flex flex-1 items-center justify-center gap-1 rounded-lg bg-emerald-600 px-2.5 py-2 font-semibold text-white hover:bg-emerald-500"
                                >
                                  <Check className="h-3.5 w-3.5" />
                                  <span>Khớp &amp; Cộng ví</span>
                                </button>
                                <button
                                  type="button"
                                  disabled={isPending}
                                  onClick={() => {
                                    setFeedback(null);
                                    setResolveUnmatched({ item: u, action: "ignore" });
                                    setUnmatchedNote("");
                                  }}
                                  className="rounded-lg border border-white/15 bg-[#121217] px-3 py-2 text-slate-300 hover:border-white/30"
                                >
                                  Bỏ qua
                                </button>
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>

                    {/* Desktop table */}
                    <div className="hidden overflow-x-auto md:block">
                    <table className="w-full border-collapse text-left text-xs">
                      <thead>
                        <tr className="border-b border-white/10 uppercase text-zinc-400">
                          <th scope="col" className="py-2.5 pr-4 font-medium">Mã tham chiếu NH</th>
                          <th scope="col" className="py-2.5 pr-4 font-medium">Số tiền thực nhận</th>
                          <th scope="col" className="py-2.5 pr-4 font-medium">Nội dung CK &amp; Lý do treo</th>
                          <th scope="col" className="py-2.5 pr-4 font-medium">Trạng thái</th>
                          <th scope="col" className="py-2.5 pr-4 font-medium">Thời gian</th>
                          <th scope="col" className="py-2.5 text-right font-medium">Thao tác</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-white/5">
                        {unmatchedTransfers.map((u) => {
                          const badge = UNMATCHED_STATUS_LABELS[u.status];
                          return (
                            <tr key={u.id} className="text-slate-200">
                              <td className="py-3 pr-4 align-top">
                                <div className="font-mono font-semibold text-white">
                                  {u.bank_ref}
                                </div>
                                <div className="text-[11px] uppercase text-slate-400">
                                  Kênh: {u.provider}
                                </div>
                              </td>
                              <td className="py-3 pr-4 align-top font-mono font-bold text-emerald-300 tabular-nums">
                                +{u.amount.toLocaleString("vi-VN")} ₫
                              </td>
                              <td className="max-w-sm py-3 pr-4 align-top">
                                <p className="font-mono text-amber-200">
                                  {u.transfer_content || "(Không có nội dung CK)"}
                                </p>
                                <p className="mt-0.5 text-[11px] text-rose-300">
                                  Lý do: {u.reason}
                                </p>
                                {u.matchedUserEmail && (
                                  <p className="mt-0.5 font-mono text-[11px] text-cyan-300">
                                    Gợi ý khách: {u.matchedUserEmail}
                                  </p>
                                )}
                                {u.admin_note && (
                                  <p className="mt-0.5 text-[11px] text-slate-400">
                                    Ghi chú: {u.admin_note}
                                  </p>
                                )}
                              </td>
                              <td className="py-3 pr-4 align-top">
                                <span
                                  className={`rounded-full border px-2.5 py-0.5 text-[11px] font-medium ${badge.className}`}
                                >
                                  {badge.label}
                                </span>
                              </td>
                              <td className="py-3 pr-4 align-top text-slate-400">
                                {new Intl.DateTimeFormat("vi-VN", {
                                  dateStyle: "short",
                                  timeStyle: "short",
                                  timeZone: "Asia/Ho_Chi_Minh",
                                }).format(new Date(u.created_at))}
                              </td>
                              <td className="py-3 text-right align-top">
                                {u.status === "unmatched" ? (
                                  <div className="inline-flex flex-wrap justify-end gap-1.5">
                                    <button
                                      type="button"
                                      disabled={isPending}
                                      onClick={() => {
                                        setFeedback(null);
                                        setResolveUnmatched({ item: u, action: "credit" });
                                        setUnmatchedTargetIdentifier(
                                          u.matchedUserEmail ?? ""
                                        );
                                        setUnmatchedDepositId(
                                          DETACHED_RECONCILIATION_REASONS.has(u.reason)
                                            ? ""
                                            : (u.matched_deposit_id ?? "")
                                        );
                                        setUnmatchedNote(
                                          `Đối soát thủ công mã NH ${u.bank_ref}`
                                        );
                                      }}
                                      className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-2.5 py-1.5 font-semibold text-white hover:bg-emerald-500"
                                    >
                                      <Check className="h-3.5 w-3.5" />
                                      <span>Khớp &amp; Cộng ví</span>
                                    </button>
                                    <button
                                      type="button"
                                      disabled={isPending}
                                      onClick={() => {
                                        setFeedback(null);
                                        setResolveUnmatched({ item: u, action: "ignore" });
                                        setUnmatchedNote("");
                                      }}
                                      className="rounded-lg border border-white/15 bg-[#09090B] px-2.5 py-1.5 text-slate-300 hover:border-white/30"
                                    >
                                      Bỏ qua
                                    </button>
                                  </div>
                                ) : (
                                  <span className="text-[11px] text-zinc-400">Đã chốt</span>
                                )}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                  </>
                )}
              </>
            )}

            {activeTab === "ledger" && (
              <>
                {ledger.length === 0 ? (
                  <p className="py-8 text-center text-sm text-slate-400">
                    Chưa có biến động sổ cái ví nào phù hợp.
                  </p>
                ) : (
                  <>
                    {/* Mobile cards (375px) */}
                    <div className="space-y-3 md:hidden">
                      {ledger.map((tx) => {
                        const pos = tx.amount >= 0;
                        return (
                          <div
                            key={`mob-tx-${tx.id}`}
                            className="space-y-2 rounded-xl border border-white/10 bg-[#09090B] p-3.5 text-xs"
                          >
                            <div className="flex items-start justify-between gap-2">
                              <div className="min-w-0">
                                <span className="font-mono text-[11px] text-slate-400">
                                  #{tx.seq}
                                </span>
                                <p className="truncate font-mono text-white">
                                  {tx.userEmail}
                                </p>
                              </div>
                              <div className="shrink-0 text-right">
                                <span
                                  className={`block font-mono text-sm font-bold tabular-nums ${
                                    pos ? "text-emerald-400" : "text-red-400"
                                  }`}
                                >
                                  {pos ? "+" : ""}
                                  {tx.amount.toLocaleString("vi-VN")} ₫
                                </span>
                                <span className="mt-0.5 inline-block rounded-full border border-white/15 bg-white/5 px-2 py-0.5 text-[10px] text-slate-300">
                                  {WALLET_TRANSACTION_TYPE_LABELS[tx.type]}
                                </span>
                              </div>
                            </div>
                            <div className="flex flex-wrap items-center justify-between gap-2 font-mono text-[11px] text-slate-400 tabular-nums">
                              <span>
                                {tx.balance_before.toLocaleString("vi-VN")} →{" "}
                                {tx.balance_after.toLocaleString("vi-VN")} ₫
                              </span>
                              <span>
                                {new Intl.DateTimeFormat("vi-VN", {
                                  dateStyle: "short",
                                  timeStyle: "short",
                                  timeZone: "Asia/Ho_Chi_Minh",
                                }).format(new Date(tx.created_at))}
                              </span>
                            </div>
                            {tx.note && (
                              <p className="break-words text-[11px] text-slate-300">
                                {tx.note}
                              </p>
                            )}
                          </div>
                        );
                      })}
                    </div>

                    {/* Desktop table */}
                    <div className="hidden overflow-x-auto md:block">
                    <table className="w-full border-collapse text-left text-xs">
                      <thead>
                        <tr className="border-b border-white/10 uppercase text-zinc-400">
                          <th scope="col" className="py-2.5 pr-4 font-medium">#Seq</th>
                          <th scope="col" className="py-2.5 pr-4 font-medium">Người dùng</th>
                          <th scope="col" className="py-2.5 pr-4 font-medium">Loại</th>
                          <th scope="col" className="py-2.5 pr-4 font-medium">Biến động</th>
                          <th scope="col" className="py-2.5 pr-4 font-medium">Trước → Sau</th>
                          <th scope="col" className="py-2.5 pr-4 font-medium">Ghi chú</th>
                          <th scope="col" className="py-2.5 text-right font-medium">Thời gian</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-white/5">
                        {ledger.map((tx) => {
                          const pos = tx.amount >= 0;
                          return (
                            <tr key={tx.id} className="text-slate-200">
                              <td className="py-3 pr-4 font-mono text-slate-400">
                                {tx.seq}
                              </td>
                              <td className="py-3 pr-4 font-mono text-[11px]">
                                {tx.userEmail}
                              </td>
                              <td className="py-3 pr-4">
                                <span className="rounded-full border border-white/15 bg-white/5 px-2 py-0.5 text-[11px]">
                                  {WALLET_TRANSACTION_TYPE_LABELS[tx.type]}
                                </span>
                              </td>
                              <td
                                className={`py-3 pr-4 font-mono font-bold tabular-nums ${
                                  pos ? "text-emerald-400" : "text-red-400"
                                }`}
                              >
                                {pos ? "+" : ""}
                                {tx.amount.toLocaleString("vi-VN")} ₫
                              </td>
                              <td className="py-3 pr-4 font-mono text-[11px] text-slate-300 tabular-nums">
                                {tx.balance_before.toLocaleString("vi-VN")} →{" "}
                                {tx.balance_after.toLocaleString("vi-VN")} ₫
                              </td>
                              <td className="max-w-xs py-3 pr-4 text-slate-300">
                                {tx.note || "—"}
                              </td>
                              <td className="py-3 text-right text-slate-400">
                                {new Intl.DateTimeFormat("vi-VN", {
                                  dateStyle: "short",
                                  timeStyle: "short",
                                  timeZone: "Asia/Ho_Chi_Minh",
                                }).format(new Date(tx.created_at))}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                  </>
                )}
              </>
            )}

            {activeTab === "audit" && (
              <>
                {auditLogs.length === 0 ? (
                  <p className="py-8 text-center text-sm text-slate-400">
                    Chưa có bản ghi Audit Log nào phù hợp.
                  </p>
                ) : (
                  <div className="space-y-3">
                    {auditLogs.map((log) => (
                      <div
                        key={log.id}
                        className="space-y-2 rounded-xl border border-white/10 bg-[#09090B] p-4 text-xs"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="rounded-lg border border-[#8B5CF6]/30 bg-[#8B5CF6]/15 px-2 py-0.5 font-mono font-semibold text-purple-200">
                              {log.action}
                            </span>
                            <span className="font-mono text-slate-300">
                              {log.target_type}
                              {log.target_id ? `:${log.target_id}` : ""}
                            </span>
                            {log.actorEmail && (
                              <span className="text-slate-400">
                                bởi{" "}
                                <span className="font-mono text-slate-200">
                                  {log.actorEmail}
                                </span>
                              </span>
                            )}
                          </div>
                          <span className="text-[11px] text-slate-400">
                            {new Intl.DateTimeFormat("vi-VN", {
                              dateStyle: "short",
                              timeStyle: "medium",
                              timeZone: "Asia/Ho_Chi_Minh",
                            }).format(new Date(log.created_at))}
                          </span>
                        </div>

                        {log.reason && (
                          <p className="text-slate-300">
                            <span className="text-slate-400">Lý do:</span> {log.reason}
                          </p>
                        )}

                        {(log.old_data || log.new_data) && (
                          <details className="rounded-lg border border-white/5 bg-[#121217] p-2">
                            <summary className="cursor-pointer text-[11px] text-slate-400 hover:text-slate-200">
                              Xem dữ liệu thay đổi (old_data / new_data)
                            </summary>
                            <div className="mt-2 grid gap-2 sm:grid-cols-2">
                              <pre className="overflow-x-auto rounded bg-[#09090B] p-2 font-mono text-[10px] text-slate-300">
                                {JSON.stringify(log.old_data, null, 2)}
                              </pre>
                              <pre className="overflow-x-auto rounded bg-[#09090B] p-2 font-mono text-[10px] text-slate-300">
                                {JSON.stringify(log.new_data, null, 2)}
                              </pre>
                            </div>
                          </details>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </>
            )}

            <PaginationBar
              currentPage={currentPage}
              totalPages={totalPages}
              totalItems={totalItems}
              pageSize={DEFAULT_PAGE_SIZE}
              basePath="/admin/transactions"
              queryParams={baseQueryParams}
            />
          </section>
        </>
      )}

      {/* Approve Manual Deposit Modal */}
      <AdminDialog
        open={Boolean(approveDeposit)}
        onClose={() => {
          setApproveDeposit(null);
          setFeedback((prev) => (prev?.type === "error" ? null : prev));
        }}
        disableBackdropClose={isPending}
        maxWidthClassName="max-w-md"
        feedback={feedback?.type === "error" ? feedback : null}
        onDismissFeedback={() => setFeedback(null)}
        title={
          approveDeposit?.status === "expired"
            ? "Duyệt cứu đơn chuyển khoản muộn"
            : "Duyệt cộng tiền chuyển khoản"
        }
      >
        {approveDeposit && (
          <form
            onSubmit={handleApproveManualDepositSubmit}
            className="space-y-4 text-xs"
          >
            {approveDeposit.status === "expired" && (
              <div
                role="alert"
                className="rounded-xl border border-amber-500/40 bg-amber-500/10 p-3 text-amber-100"
              >
                <strong>Cảnh báo đơn hết hạn:</strong> Lệnh nạp này đã quá 24h (`expired`). Hãy đối chiếu kỹ sao kê ngân hàng và hộp thư Đối soát lệch trước khi xác nhận cộng ví.
              </div>
            )}
            <div className="space-y-1.5 rounded-xl border border-white/10 bg-[#09090B] p-3">
              <p className="text-slate-300">
                Thành viên:{" "}
                <span className="font-mono text-[#FAFAFA]">
                  {approveDeposit.userEmail}
                </span>
              </p>
              <p className="text-slate-300">
                Số tiền cộng:{" "}
                <span className="font-mono font-bold text-emerald-300">
                  +{approveDeposit.amount.toLocaleString("vi-VN")} ₫
                </span>
              </p>
              {approveDeposit.transfer_note && (
                <p className="text-slate-300">
                  Nội dung chuyển khoản:{" "}
                  <span className="font-mono font-semibold text-amber-200">
                    {approveDeposit.transfer_note}
                  </span>
                </p>
              )}
            </div>

            <div className="space-y-1.5">
              <label className="block font-medium text-slate-200">
                Ghi chú xác nhận (tùy chọn)
              </label>
              <input
                type="text"
                maxLength={500}
                value={approveNote}
                onChange={(e) => setApproveNote(e.target.value)}
                placeholder="VD: Đã kiểm tra sao kê ngân hàng..."
                className="w-full rounded-xl border border-white/10 bg-[#09090B] px-3 py-2 text-[#FAFAFA]"
              />
            </div>

            <div className="flex justify-end gap-2 border-t border-white/10 pt-3">
              <button
                type="button"
                onClick={() => {
                  setApproveDeposit(null);
                  setFeedback((prev) => (prev?.type === "error" ? null : prev));
                }}
                className="rounded-xl border border-white/10 px-4 py-2 text-slate-300"
              >
                Hủy
              </button>
              <button
                type="submit"
                disabled={isPending}
                className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 font-semibold text-white hover:bg-emerald-500 disabled:opacity-50"
              >
                <Check className="h-3.5 w-3.5" />
                <span>
                  {isPending ? "Đang cộng tiền..." : "Xác nhận cộng tiền"}
                </span>
              </button>
            </div>
          </form>
        )}
      </AdminDialog>

      {/* Reject Manual Deposit Modal */}
      <AdminDialog
        open={Boolean(rejectDeposit)}
        onClose={() => {
          setRejectDeposit(null);
          setFeedback((prev) => (prev?.type === "error" ? null : prev));
        }}
        disableBackdropClose={isPending}
        maxWidthClassName="max-w-md"
        feedback={feedback?.type === "error" ? feedback : null}
        onDismissFeedback={() => setFeedback(null)}
        title="Từ chối yêu cầu nạp tiền"
      >
        {rejectDeposit && (
          <form
            onSubmit={handleRejectManualDepositSubmit}
            className="space-y-4 text-xs"
          >
            <div className="space-y-1.5 rounded-xl border border-white/10 bg-[#09090B] p-3">
              <p className="text-slate-300">
                Thành viên:{" "}
                <span className="font-mono text-[#FAFAFA]">
                  {rejectDeposit.userEmail}
                </span>
              </p>
              <p className="text-slate-300">
                Số tiền yêu cầu:{" "}
                <span className="font-mono font-bold text-[#c084fc]">
                  {rejectDeposit.amount.toLocaleString("vi-VN")} ₫
                </span>
              </p>
            </div>

            <div className="space-y-1.5">
              <label className="block font-medium text-slate-200">
                Lý do từ chối (tối thiểu 5 ký tự)
              </label>
              <textarea
                rows={3}
                required
                minLength={5}
                maxLength={500}
                value={rejectReason}
                onChange={(e) => setRejectReason(e.target.value)}
                placeholder="VD: Chưa nhận được giao dịch chuyển khoản trên sao kê..."
                className="w-full rounded-xl border border-white/10 bg-[#09090B] px-3 py-2 text-[#FAFAFA]"
              />
            </div>

            <div className="flex justify-end gap-2 border-t border-white/10 pt-3">
              <button
                type="button"
                onClick={() => {
                  setRejectDeposit(null);
                  setFeedback((prev) => (prev?.type === "error" ? null : prev));
                }}
                className="rounded-xl border border-white/10 px-4 py-2 text-slate-300"
              >
                Hủy
              </button>
              <button
                type="submit"
                disabled={isPending}
                className="inline-flex items-center gap-1.5 rounded-xl bg-red-600 px-4 py-2 font-semibold text-white hover:bg-red-500 disabled:opacity-50"
              >
                <Ban className="h-3.5 w-3.5" />
                <span>{isPending ? "Đang xử lý..." : "Xác nhận từ chối"}</span>
              </button>
            </div>
          </form>
        )}
      </AdminDialog>

      {/* Review Withdrawal Modal */}
      <AdminDialog
        open={Boolean(reviewWithdrawal)}
        onClose={() => {
          setReviewWithdrawal(null);
          setFeedback((prev) => (prev?.type === "error" ? null : prev));
        }}
        disableBackdropClose={isPending}
        maxWidthClassName="max-w-md"
        feedback={feedback?.type === "error" ? feedback : null}
        onDismissFeedback={() => setFeedback(null)}
        title={
          reviewWithdrawal?.action === "approve"
            ? "Xác nhận đã chuyển khoản giải ngân"
            : "Từ chối & Hoàn trả số dư về ví"
        }
      >
        {reviewWithdrawal && (
          <form onSubmit={handleReviewWithdrawalSubmit} className="space-y-3.5 text-xs">
            <div className="space-y-1.5 rounded-xl border border-white/10 bg-[#09090B] p-3">
              <p className="text-slate-300">
                Thành viên:{" "}
                <strong className="font-mono text-white">
                  {reviewWithdrawal.item.userEmail}
                </strong>
              </p>
              <p className="text-slate-300">
                Số tiền rút:{" "}
                <strong className="font-mono text-amber-300">
                  {reviewWithdrawal.item.amount.toLocaleString("vi-VN")} ₫
                </strong>
              </p>
              <p className="text-slate-300">
                Nhận tại:{" "}
                <strong className="text-white">
                  {reviewWithdrawal.item.bank_name} · {reviewWithdrawal.item.account_number} ({reviewWithdrawal.item.account_holder})
                </strong>
              </p>
            </div>

            <div className="space-y-1">
              <label className="block font-medium text-slate-200">
                {reviewWithdrawal.action === "approve"
                  ? "Mã giao dịch ngân hàng / Ghi chú giải ngân"
                  : "Lý do từ chối (bắt buộc tối thiểu 5 ký tự)"}
              </label>
              <textarea
                rows={3}
                required={reviewWithdrawal.action === "reject"}
                minLength={reviewWithdrawal.action === "reject" ? 5 : undefined}
                maxLength={500}
                value={withdrawalAdminNote}
                onChange={(e) => setWithdrawalAdminNote(e.target.value)}
                placeholder={
                  reviewWithdrawal.action === "approve"
                    ? "VD: Đã chuyển khoản thành công mã FT26..."
                    : "VD: Sai số tài khoản hoặc tên chủ tài khoản ngân hàng..."
                }
                className="w-full rounded-xl border border-white/10 bg-[#09090B] px-3 py-2 text-[#FAFAFA]"
              />
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => {
                  setReviewWithdrawal(null);
                  setFeedback((prev) => (prev?.type === "error" ? null : prev));
                }}
                className="rounded-xl border border-white/10 px-4 py-2 text-slate-300"
              >
                Hủy
              </button>
              <button
                type="submit"
                disabled={isPending}
                className={`rounded-xl px-4 py-2 font-semibold text-white disabled:opacity-50 ${
                  reviewWithdrawal.action === "approve"
                    ? "bg-emerald-600 hover:bg-emerald-500"
                    : "bg-red-600 hover:bg-red-500"
                }`}
              >
                {isPending
                  ? "Đang xử lý..."
                  : reviewWithdrawal.action === "approve"
                    ? "Xác nhận đã giải ngân"
                    : "Từ chối & Hoàn ví"}
              </button>
            </div>
          </form>
        )}
      </AdminDialog>

      {/* Resolve Unmatched Bank Transfer Modal */}
      <AdminDialog
        open={Boolean(resolveUnmatched)}
        onClose={() => {
          setResolveUnmatched(null);
          setFeedback((prev) => (prev?.type === "error" ? null : prev));
        }}
        disableBackdropClose={isPending}
        maxWidthClassName="max-w-md"
        feedback={feedback?.type === "error" ? feedback : null}
        onDismissFeedback={() => setFeedback(null)}
        title={
          resolveUnmatched?.action === "credit"
            ? "Đối soát khớp lệnh & Cộng ví"
            : "Bỏ qua giao dịch ngân hàng treo"
        }
      >
        {resolveUnmatched && (
          <form onSubmit={handleResolveUnmatchedSubmit} className="space-y-3.5 text-xs">
            <div className="space-y-1.5 rounded-xl border border-white/10 bg-[#09090B] p-3">
              <p className="text-slate-300">
                Mã NH:{" "}
                <strong className="font-mono text-white">
                  {resolveUnmatched.item.bank_ref}
                </strong>{" "}
                ({resolveUnmatched.item.provider})
              </p>
              <p className="text-slate-300">
                Số tiền thực nhận:{" "}
                <strong className="font-mono text-emerald-300">
                  +{resolveUnmatched.item.amount.toLocaleString("vi-VN")} ₫
                </strong>
              </p>
              <p className="text-slate-300">
                Nội dung CK:{" "}
                <span className="font-mono text-amber-200">
                  {resolveUnmatched.item.transfer_content || "—"}
                </span>
              </p>
            </div>

            {resolveUnmatched.action === "credit" && (
              <>
                <div className="space-y-1">
                  <label className="block font-medium text-slate-200">
                    Tài khoản nhận ví (@username, email hoặc UUID)
                  </label>
                  <input
                    type="text"
                    required={!unmatchedDepositId.trim()}
                    value={unmatchedTargetIdentifier}
                    onChange={(e) => setUnmatchedTargetIdentifier(e.target.value)}
                    placeholder="VD: @nguyenvana"
                    className="w-full rounded-xl border border-white/10 bg-[#09090B] px-3 py-2 font-mono text-[#FAFAFA]"
                  />
                </div>
                <div className="space-y-1">
                  <label className="block font-medium text-slate-200">
                    Mã UUID đơn nạp liên kết (tùy chọn — để trống sẽ tạo phiếu đối soát mới)
                  </label>
                  <input
                    type="text"
                    value={unmatchedDepositId}
                    onChange={(e) => setUnmatchedDepositId(e.target.value)}
                    placeholder="Để trống nếu khách chuyển khoản không tạo lệnh trước"
                    className="w-full rounded-xl border border-white/10 bg-[#09090B] px-3 py-2 font-mono text-[#FAFAFA]"
                  />
                </div>
              </>
            )}

            <div className="space-y-1">
              <label className="block font-medium text-slate-200">
                {resolveUnmatched.action === "credit"
                  ? "Ghi chú đối soát (tùy chọn)"
                  : "Lý do bỏ qua (bắt buộc tối thiểu 5 ký tự)"}
              </label>
              <textarea
                rows={2}
                required={resolveUnmatched.action === "ignore"}
                minLength={resolveUnmatched.action === "ignore" ? 5 : undefined}
                maxLength={500}
                value={unmatchedNote}
                onChange={(e) => setUnmatchedNote(e.target.value)}
                placeholder={
                  resolveUnmatched.action === "credit"
                    ? "VD: Khách chuyển nhầm nội dung, đã xác minh biên lai..."
                    : "VD: Giao dịch nội bộ không phải khách nạp ví..."
                }
                className="w-full rounded-xl border border-white/10 bg-[#09090B] px-3 py-2 text-[#FAFAFA]"
              />
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => {
                  setResolveUnmatched(null);
                  setFeedback((prev) => (prev?.type === "error" ? null : prev));
                }}
                className="rounded-xl border border-white/10 px-4 py-2 text-slate-300"
              >
                Hủy
              </button>
              <button
                type="submit"
                disabled={isPending}
                className={`rounded-xl px-4 py-2 font-semibold text-white disabled:opacity-50 ${
                  resolveUnmatched.action === "credit"
                    ? "bg-emerald-600 hover:bg-emerald-500"
                    : "bg-zinc-700 hover:bg-zinc-600"
                }`}
              >
                {isPending
                  ? "Đang xử lý..."
                  : resolveUnmatched.action === "credit"
                    ? "Xác nhận cộng ví"
                    : "Xác nhận bỏ qua"}
              </button>
            </div>
          </form>
        )}
      </AdminDialog>
    </div>
  );
}
