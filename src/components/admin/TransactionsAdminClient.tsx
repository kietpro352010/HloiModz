"use client";

import {
  Ban,
  Building2,
  Check,
  CheckCircle2,
  Copy,
  Download,
  FileText,
  History,
  QrCode,
  Search,
  ShoppingBag,
  Wallet,
  X,
} from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import {
  adminApproveManualDepositAction,
  adminRejectManualDepositAction,
} from "@/app/admin/transactions/actions";
import {
  OrdersAdminClient,
  type AdminOrderListItem,
} from "@/components/admin/OrdersAdminClient";
import { PaginationBar } from "@/components/shared/PaginationBar";
import type {
  AdminAuditLog,
  Deposit,
  DepositStatus,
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
  | "ledger"
  | "audit";

export interface AdminDepositItem extends Deposit {
  userEmail: string;
}

export interface AdminWithdrawalItem extends WithdrawalRequest {
  userEmail: string;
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
  permissions: {
    canOrders?: boolean;
    canDeposits: boolean;
    canLedger: boolean;
    canAudit: boolean;
  };
  bankWebhookConfigured?: boolean;
  orders?: AdminOrderListItem[];
  deposits: AdminDepositItem[];
  withdrawals?: AdminWithdrawalItem[];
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

export function TransactionsAdminClient({
  activeTab,
  searchQuery,
  statusFilter,
  txTypeFilter,
  currentPage,
  totalPages,
  totalItems,
  permissions,
  bankWebhookConfigured = false,
  orders = [],
  deposits,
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
  const [feedback, setFeedback] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

  const handleCopyTransferCode = (code: string) => {
    void navigator.clipboard?.writeText(code);
    setCopiedTransferCode(code);
    setTimeout(() => {
      setCopiedTransferCode((prev) => (prev === code ? null : prev));
    }, 1800);
  };

  // Manual deposit review modals
  const [approveDeposit, setApproveDeposit] =
    useState<AdminDepositItem | null>(null);
  const [approveNote, setApproveNote] = useState("");
  const [rejectDeposit, setRejectDeposit] = useState<AdminDepositItem | null>(
    null
  );
  const [rejectReason, setRejectReason] = useState("");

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
    if (tabVal === "deposits" && statusVal) {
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

  const handleDirectApproveDeposit = (dep: AdminDepositItem) => {
    setFeedback(null);
    startTransition(async () => {
      const res = await adminApproveManualDepositAction({
        depositId: dep.id,
        note: dep.transfer_note
          ? `Đã đối soát CK ${dep.transfer_note}`
          : "Đã đối soát giao dịch VietQR",
      });
      setFeedback({ type: res.ok ? "success" : "error", text: res.message });
      if (res.ok) router.refresh();
    });
  };

  const tabs: {
    id: TransactionsAdminTab;
    label: string;
    icon: typeof Wallet;
    allowed: boolean;
  }[] = [
    {
      id: "orders",
      label: "Đơn hàng",
      icon: ShoppingBag,
      allowed: permissions.canOrders ?? true,
    },
    {
      id: "deposits",
      label: "Nạp ví",
      icon: Wallet,
      allowed: permissions.canDeposits,
    },
    {
      id: "ledger",
      label: "Giao dịch ví",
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
    status: activeTab === "deposits" && statusFilter ? statusFilter : undefined,
    type: activeTab === "ledger" && txTypeFilter ? txTypeFilter : undefined,
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-[#FAFAFA]">
          Lịch sử Đơn hàng, Nạp ví &amp; Giao dịch
        </h1>
        <p className="text-xs text-slate-400">
          Theo dõi đơn hàng (tự động / cần tay), duyệt nạp ví VietQR, biến động số dư ví và nhật ký quản trị.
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
              </Link>
            );
          })}
      </div>

      {feedback && (
        <div
          role={feedback.type === "error" ? "alert" : "status"}
          className={`flex items-center justify-between gap-3 rounded-xl border px-4 py-3 text-sm ${
            feedback.type === "error"
              ? "border-red-500/30 bg-red-500/10 text-red-200"
              : "border-emerald-500/30 bg-emerald-500/10 text-emerald-200"
          }`}
        >
          <span className="flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4 shrink-0" />
            <span>{feedback.text}</span>
          </span>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            className="text-xs opacity-70 hover:opacity-100"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {activeTab === "deposits" && (
        <div className="flex flex-wrap items-center gap-2">
          {[
            { value: "", label: "Tất cả" },
            { value: "pending", label: "Chờ Admin duyệt" },
            { value: "paid", label: "Đã cộng tiền" },
            { value: "expired", label: "Hết hạn" },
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

      {activeTab === "orders" ? (
        <section className="rounded-2xl border border-white/10 bg-[#121217] p-4 sm:p-6">
          <OrdersAdminClient
            embedded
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
                ? "Tìm theo mã giao dịch, nội dung chuyển khoản hoặc tài khoản..."
                : activeTab === "ledger"
                  ? "Tìm theo nội dung biến động số dư..."
                  : "Tìm theo thao tác hoặc lý do..."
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

        {(activeTab === "deposits" || activeTab === "ledger") && (
          <button
            type="button"
            disabled={
              activeTab === "deposits"
                ? deposits.length === 0
                : ledger.length === 0
            }
            onClick={() => {
              if (activeTab === "deposits") {
                downloadUtf8Csv(
                  `hloi-deposits-page-${currentPage}.csv`,
                  [
                    "Ma GD",
                    "Kenh nap",
                    "Noi dung CK",
                    "Nguoi dung",
                    "So tien (VND)",
                    "Trang thai",
                    "Ghi chu",
                    "Thoi gian tao",
                  ],
                  deposits.map((d) => [
                    d.app_trans_id,
                    d.provider === "manual_bank"
                      ? bankWebhookConfigured
                        ? "Chuyen khoan VietQR"
                        : "Chuyen khoan duyet tay"
                      : "Cong QR cu",
                    d.transfer_note ?? "",
                    d.userEmail,
                    d.amount,
                    DEPOSIT_STATUS_LABELS[d.status],
                    d.error_note ?? d.user_note ?? "",
                    d.created_at,
                  ])
                );
              } else {
                downloadUtf8Csv(
                  `hloi-ledger-page-${currentPage}.csv`,
                  [
                    "Seq",
                    "Nguoi dung",
                    "Loai GD",
                    "Bien dong (VND)",
                    "Truoc (VND)",
                    "Sau (VND)",
                    "Ghi chu",
                    "Thoi gian",
                  ],
                  ledger.map((tx) => [
                    tx.seq,
                    tx.userEmail,
                    WALLET_TRANSACTION_TYPE_LABELS[tx.type],
                    tx.amount,
                    tx.balance_before,
                    tx.balance_after,
                    tx.note ?? "",
                    tx.created_at,
                  ])
                );
              }
            }}
            className="inline-flex items-center gap-1.5 rounded-xl border border-white/10 bg-[#09090B] px-3 py-2 text-xs font-medium text-slate-200 transition hover:border-white/25 disabled:cursor-not-allowed disabled:opacity-45"
          >
            <Download className="h-3.5 w-3.5 text-emerald-400" aria-hidden="true" />
            <span>Xuất CSV</span>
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
                <div className="space-y-3 md:hidden">
                  {deposits.map((dep) => {
                    const isManual = dep.provider === "manual_bank";
                    return (
                      <div
                        key={dep.id}
                        className="space-y-2 rounded-xl border border-white/10 bg-[#09090B] p-3.5 text-xs"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="truncate font-mono font-semibold text-[#FAFAFA]">
                            {dep.app_trans_id}
                          </span>
                          <span className="shrink-0 rounded-full border border-white/15 px-2 py-0.5 text-[11px]">
                            {DEPOSIT_STATUS_LABELS[dep.status]}
                          </span>
                        </div>
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span
                            className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-medium ${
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
                                  ? "Chuyển khoản VietQR"
                                  : "Chuyển khoản duyệt tay"
                                : "Cổng QR cũ"}
                            </span>
                          </span>
                          {dep.transfer_note && (
                            <button
                              type="button"
                              onClick={() =>
                                handleCopyTransferCode(dep.transfer_note!)
                              }
                              aria-label={`Sao chép mã chuyển khoản ${dep.transfer_note}`}
                              className="inline-flex items-center gap-1 rounded-md border border-amber-500/30 bg-amber-500/10 px-2 py-0.5 font-mono text-[11px] font-semibold text-amber-200 hover:border-amber-400/50"
                            >
                              <span>CK: {dep.transfer_note}</span>
                              {copiedTransferCode === dep.transfer_note ? (
                                <Check className="h-3 w-3 text-emerald-400" />
                              ) : (
                                <Copy className="h-3 w-3" />
                              )}
                            </button>
                          )}
                        </div>
                        <p className="font-mono text-[11px] text-slate-400">
                          {dep.userEmail} ·{" "}
                          {dep.amount.toLocaleString("vi-VN")} ₫
                        </p>
                        {dep.requested_amount !== null &&
                          dep.requested_amount !== dep.amount && (
                            <p className="rounded-lg border border-amber-500/30 bg-amber-500/10 px-2 py-1 font-mono text-[11px] text-amber-200">
                              Lệnh tạo: {dep.requested_amount.toLocaleString("vi-VN")} ₫ · Thực nhận: {dep.amount.toLocaleString("vi-VN")} ₫
                            </p>
                          )}
                        {dep.user_note && (
                          <p className="rounded-lg border border-white/10 bg-[#121217] px-2.5 py-1.5 text-[11px] text-slate-300">
                            <span className="text-slate-400">Ghi chú khách:</span>{" "}
                            {dep.user_note}
                          </p>
                        )}
                        {dep.error_note && (
                          <p className="text-[11px] text-red-300">
                            Ghi chú lỗi/hủy: {dep.error_note}
                          </p>
                        )}
                        {dep.status === "pending" && (
                          <div className="flex flex-wrap gap-2 pt-1">
                            {isManual ? (
                              <>
                                <button
                                  type="button"
                                  disabled={isPending}
                                  onClick={() => handleDirectApproveDeposit(dep)}
                                  className="inline-flex flex-1 items-center justify-center gap-1 rounded-lg bg-emerald-600/80 px-3 py-1.5 font-semibold text-white hover:bg-emerald-600 disabled:opacity-50"
                                >
                                  <Check className="h-3.5 w-3.5" />
                                  <span>Duyệt cộng tiền</span>
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setRejectDeposit(dep);
                                    setRejectReason("");
                                  }}
                                  className="inline-flex items-center justify-center gap-1 rounded-lg border border-red-500/35 bg-red-500/10 px-3 py-1.5 font-medium text-red-200"
                                >
                                  <Ban className="h-3.5 w-3.5" />
                                  <span>Từ chối</span>
                                </button>
                              </>
                            ) : (
                              <span className="text-[11px] text-slate-400">
                                Lệnh cổng QR cũ (chỉ tra cứu)
                              </span>
                            )}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>

                <div className="hidden overflow-x-auto md:block">
                  <table className="w-full border-collapse text-left text-xs">
                    <thead>
                      <tr className="border-b border-white/10 uppercase text-slate-400">
                        <th className="py-2.5 pr-4 font-medium">
                          Mã giao dịch &amp; Nội dung CK
                        </th>
                        <th className="py-2.5 pr-4 font-medium">Kênh nạp</th>
                        <th className="py-2.5 pr-4 font-medium">Người dùng</th>
                        <th className="py-2.5 pr-4 font-medium">Số tiền</th>
                        <th className="py-2.5 pr-4 font-medium">Trạng thái</th>
                        <th className="py-2.5 pr-4 font-medium">Thời gian</th>
                        <th className="py-2.5 text-right font-medium">Thao tác</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-white/5">
                      {deposits.map((dep) => {
                        const isManual = dep.provider === "manual_bank";
                        return (
                          <tr key={dep.id} className="text-slate-200">
                            <td className="max-w-xs py-3 pr-4 align-top">
                              <div className="font-mono font-semibold text-[#FAFAFA]">
                                {dep.app_trans_id}
                              </div>
                              {dep.zp_trans_id && (
                                <div className="font-mono text-[11px] text-slate-400">
                                  ZP: {dep.zp_trans_id}
                                </div>
                              )}
                              {dep.transfer_note && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    handleCopyTransferCode(dep.transfer_note!)
                                  }
                                  aria-label={`Sao chép mã chuyển khoản ${dep.transfer_note}`}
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
                                  <span className="text-slate-400">
                                    Ghi chú khách:
                                  </span>{" "}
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
                                      ? "Chuyển khoản VietQR"
                                      : "Chuyển khoản duyệt tay"
                                    : "Cổng QR cũ"}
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
                                  <div className="inline-flex flex-wrap justify-end items-center gap-1.5">
                                    <button
                                      type="button"
                                      disabled={isPending}
                                      onClick={() => handleDirectApproveDeposit(dep)}
                                      className="inline-flex items-center gap-1 rounded-lg border border-emerald-500/40 bg-emerald-500/20 px-2.5 py-1.5 font-medium text-emerald-200 hover:bg-emerald-500/30 disabled:opacity-50"
                                    >
                                      <Check className="h-3.5 w-3.5" />
                                      <span>Duyệt cộng tiền</span>
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => {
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
                                  <span className="text-[11px] text-slate-500">
                                    Cổng QR cũ
                                  </span>
                                )
                              ) : (
                                <span className="text-[11px] text-slate-500">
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

        {activeTab === "ledger" && (
          <>
            {ledger.length === 0 ? (
              <p className="py-8 text-center text-sm text-slate-400">
                Chưa có biến động sổ cái ví nào phù hợp.
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full border-collapse text-left text-xs">
                  <thead>
                    <tr className="border-b border-white/10 uppercase text-slate-400">
                      <th className="py-2.5 pr-4 font-medium">#Seq</th>
                      <th className="py-2.5 pr-4 font-medium">Người dùng</th>
                      <th className="py-2.5 pr-4 font-medium">Loại</th>
                      <th className="py-2.5 pr-4 font-medium">Biến động</th>
                      <th className="py-2.5 pr-4 font-medium">Trước → Sau</th>
                      <th className="py-2.5 pr-4 font-medium">Ghi chú</th>
                      <th className="py-2.5 text-right font-medium">Thời gian</th>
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
      {approveDeposit && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Duyệt nạp tiền chuyển khoản ngân hàng"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
        >
          <div className="w-full max-w-md rounded-2xl border border-white/15 bg-[#121217] p-6">
            <div className="mb-4 flex items-center justify-between border-b border-white/10 pb-3">
              <h2 className="text-base font-bold text-[#FAFAFA]">
                Duyệt cộng tiền chuyển khoản
              </h2>
              <button
                type="button"
                onClick={() => setApproveDeposit(null)}
                className="rounded-lg p-1 text-slate-400 hover:bg-white/10"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form
              onSubmit={handleApproveManualDepositSubmit}
              className="space-y-4 text-xs"
            >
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
                {approveDeposit.user_note && (
                  <p className="text-slate-300">
                    Ghi chú của khách:{" "}
                    <span className="text-slate-100">
                      {approveDeposit.user_note}
                    </span>
                  </p>
                )}
              </div>

              <div className="space-y-1.5">
                <label className="block font-medium text-slate-200">
                  Ghi chú xác nhận (tùy chọn)
                </label>
                <div className="flex flex-wrap gap-1.5">
                  {[
                    "Đã nhận đủ chuyển khoản trên sao kê ngân hàng.",
                    "Đã đối soát đúng mã giao dịch VietQR.",
                  ].map((tpl) => (
                    <button
                      key={tpl}
                      type="button"
                      onClick={() => setApproveNote(tpl)}
                      className="rounded-lg border border-white/10 bg-[#09090B] px-2.5 py-1 text-left text-[11px] text-slate-300 hover:border-emerald-400/50 hover:text-white"
                    >
                      + {tpl.slice(0, 38)}...
                    </button>
                  ))}
                </div>
                <input
                  type="text"
                  maxLength={500}
                  value={approveNote}
                  onChange={(e) => setApproveNote(e.target.value)}
                  placeholder="VD: Đã kiểm tra sao kê MB Bank lúc 14:20"
                  className="w-full rounded-xl border border-white/10 bg-[#09090B] px-3 py-2 text-[#FAFAFA]"
                />
              </div>

              <div className="flex justify-end gap-2 border-t border-white/10 pt-3">
                <button
                  type="button"
                  onClick={() => setApproveDeposit(null)}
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
          </div>
        </div>
      )}

      {/* Reject Manual Deposit Modal */}
      {rejectDeposit && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Từ chối yêu cầu nạp tiền chuyển khoản"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
        >
          <div className="w-full max-w-md rounded-2xl border border-white/15 bg-[#121217] p-6">
            <div className="mb-4 flex items-center justify-between border-b border-white/10 pb-3">
              <h2 className="text-base font-bold text-[#FAFAFA]">
                Từ chối yêu cầu nạp tiền
              </h2>
              <button
                type="button"
                onClick={() => setRejectDeposit(null)}
                className="rounded-lg p-1 text-slate-400 hover:bg-white/10"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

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
                {rejectDeposit.transfer_note && (
                  <p className="text-slate-300">
                    Mã CK:{" "}
                    <span className="font-mono text-amber-200">
                      {rejectDeposit.transfer_note}
                    </span>
                  </p>
                )}
              </div>

              <div className="space-y-1.5">
                <label className="block font-medium text-slate-200">
                  Lý do từ chối (tối thiểu 5 ký tự)
                </label>
                <p className="text-[11px] text-slate-400">
                  Lý do này sẽ được gửi trực tiếp vào Chuông thông báo và lịch sử nạp ví của khách hàng.
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {[
                    "Chưa nhận được khoản chuyển trên sao kê ngân hàng.",
                    "Sai nội dung hoặc sai số tiền chuyển khoản.",
                    "Đơn trùng lặp, vui lòng kiểm tra lại.",
                  ].map((reason) => (
                    <button
                      key={reason}
                      type="button"
                      onClick={() => setRejectReason(reason)}
                      className="rounded-lg border border-white/10 bg-[#09090B] px-2.5 py-1 text-left text-[11px] text-slate-300 hover:border-red-400/50 hover:text-white"
                    >
                      + {reason.slice(0, 38)}...
                    </button>
                  ))}
                </div>
                <textarea
                  rows={3}
                  required
                  minLength={5}
                  maxLength={500}
                  value={rejectReason}
                  onChange={(e) => setRejectReason(e.target.value)}
                  placeholder="VD: Chưa nhận được giao dịch chuyển khoản sau 30 phút kiểm tra..."
                  className="w-full rounded-xl border border-white/10 bg-[#09090B] px-3 py-2 text-[#FAFAFA]"
                />
              </div>

              <div className="flex justify-end gap-2 border-t border-white/10 pt-3">
                <button
                  type="button"
                  onClick={() => setRejectDeposit(null)}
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
                  <span>
                    {isPending ? "Đang từ chối..." : "Xác nhận từ chối"}
                  </span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
