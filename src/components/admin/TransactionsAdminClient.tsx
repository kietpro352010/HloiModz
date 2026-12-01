"use client";

import {
  ArrowDownToLine,
  Ban,
  Building2,
  Check,
  CheckCircle2,
  Download,
  FileText,
  History,
  QrCode,
  RefreshCw,
  Search,
  Wallet,
  X,
} from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import {
  adminApproveManualDepositAction,
  adminRejectManualDepositAction,
  reconcileSingleDepositAdminAction,
  reviewWithdrawalRequestAction,
} from "@/app/admin/transactions/actions";
import { PaginationBar } from "@/components/shared/PaginationBar";
import { buildVietQrImageUrl } from "@/lib/payments/vietqr";
import type {
  AdminAuditLog,
  Deposit,
  DepositStatus,
  WalletTransaction,
  WalletTransactionType,
  WithdrawalRequest,
  WithdrawalStatus,
} from "@/lib/supabase/types";
import { downloadUtf8Csv } from "@/lib/utils/admin-tools";
import { DEFAULT_PAGE_SIZE } from "@/lib/utils/pagination";
import {
  DEPOSIT_STATUS_LABELS,
  WALLET_TRANSACTION_TYPES,
  WALLET_TRANSACTION_TYPE_LABELS,
  WITHDRAWAL_STATUS_LABELS,
} from "@/lib/validation/payment";

export type TransactionsAdminTab =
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
    canDeposits: boolean;
    canLedger: boolean;
    canAudit: boolean;
  };
  bankWebhookConfigured?: boolean;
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

const WITHDRAWAL_STATUSES: readonly WithdrawalStatus[] = [
  "pending",
  "completed",
  "rejected",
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
  deposits,
  withdrawals = [],
  ledger,
  auditLogs,
}: TransactionsAdminClientProps) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [reconcilingId, setReconcilingId] = useState<string | null>(null);
  const [searchInput, setSearchInput] = useState(searchQuery);
  const [statusSelect, setStatusSelect] = useState(statusFilter);
  const [typeSelect, setTypeSelect] = useState(txTypeFilter);
  const [feedback, setFeedback] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

  // Manual deposit review modals
  const [approveDeposit, setApproveDeposit] =
    useState<AdminDepositItem | null>(null);
  const [approveNote, setApproveNote] = useState("");
  const [rejectDeposit, setRejectDeposit] = useState<AdminDepositItem | null>(
    null
  );
  const [rejectReason, setRejectReason] = useState("");

  // Withdrawal review modals
  const [reviewWithdrawal, setReviewWithdrawal] = useState<{
    item: AdminWithdrawalItem;
    action: "approve" | "reject";
  } | null>(null);
  const [withdrawalNote, setWithdrawalNote] = useState("");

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
      (tabVal === "deposits" || tabVal === "withdrawals") &&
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
        adminNote: withdrawalNote,
      });
      setFeedback({ type: res.ok ? "success" : "error", text: res.message });
      if (res.ok) {
        setReviewWithdrawal(null);
        setWithdrawalNote("");
        router.refresh();
      }
    });
  };

  const handleReconcileNow = (deposit: AdminDepositItem) => {
    setFeedback(null);
    setReconcilingId(deposit.id);
    startTransition(async () => {
      try {
        const res = await reconcileSingleDepositAdminAction(deposit.id);
        setFeedback({ type: res.ok ? "success" : "error", text: res.message });
        if (res.ok) {
          router.refresh();
        }
      } finally {
        setReconcilingId(null);
      }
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

  const tabs: {
    id: TransactionsAdminTab;
    label: string;
    icon: typeof Wallet;
    allowed: boolean;
  }[] = [
    {
      id: "deposits",
      label: "Nạp ví & Chuyển khoản",
      icon: Wallet,
      allowed: permissions.canDeposits,
    },
    {
      id: "withdrawals",
      label: "Yêu cầu rút tiền",
      icon: ArrowDownToLine,
      allowed: permissions.canDeposits,
    },
    {
      id: "ledger",
      label: "Sổ cái ví",
      icon: History,
      allowed: permissions.canLedger,
    },
    {
      id: "audit",
      label: "Nhật ký Audit",
      icon: FileText,
      allowed: permissions.canAudit,
    },
  ];

  const baseQueryParams: Record<string, string | undefined> = {
    tab: activeTab,
    q: searchQuery || undefined,
    status:
      (activeTab === "deposits" || activeTab === "withdrawals") && statusFilter
        ? statusFilter
        : undefined,
    type: activeTab === "ledger" && txTypeFilter ? txTypeFilter : undefined,
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-[#F8FAFC]">
          Giao dịch Nạp/Rút ví, Sổ cái &amp; Audit Log
        </h1>
        <p className="text-xs text-slate-400">
          Theo dõi nạp tiền ZaloPay &amp; chuyển khoản duyệt tay, xử lý yêu cầu rút ví, sổ cái bất biến và nhật ký quản trị.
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
                    ? "border-[#A855F7] bg-[#A855F7]/20 text-white"
                    : "border-white/10 bg-[#0F0B1A] text-slate-300 hover:border-white/25"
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

      {/* Search & Filters */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          pushFilters();
        }}
        className="flex flex-wrap items-center gap-3 rounded-2xl border border-white/10 bg-[#0F0B1A] p-4"
      >
        <div className="relative min-w-[200px] flex-1">
          <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="search"
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
            placeholder={
              activeTab === "deposits"
                ? "Tìm theo app_trans_id, zp_trans_id hoặc mã CK..."
                : activeTab === "withdrawals"
                  ? "Tìm theo mã rút tiền, ngân hàng, STK hoặc chủ TK..."
                  : activeTab === "ledger"
                    ? "Tìm theo ghi chú giao dịch..."
                    : "Tìm theo action, target_type hoặc lý do..."
            }
            className="w-full rounded-xl border border-white/10 bg-[#06060A] py-2 pr-3 pl-9 text-xs text-[#F8FAFC] placeholder:text-slate-500"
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
            className="rounded-xl border border-white/10 bg-[#06060A] px-3 py-2 text-xs text-[#F8FAFC]"
          >
            <option value="">Tất cả trạng thái</option>
            {DEPOSIT_STATUSES.map((st) => (
              <option key={st} value={st}>
                {DEPOSIT_STATUS_LABELS[st]} ({st})
              </option>
            ))}
          </select>
        )}

        {activeTab === "withdrawals" && (
          <select
            aria-label="Lọc trạng thái rút ví"
            value={statusSelect}
            onChange={(e) => {
              setStatusSelect(e.target.value);
              pushFilters({ status: e.target.value });
            }}
            className="rounded-xl border border-white/10 bg-[#06060A] px-3 py-2 text-xs text-[#F8FAFC]"
          >
            <option value="">Tất cả trạng thái</option>
            {WITHDRAWAL_STATUSES.map((st) => (
              <option key={st} value={st}>
                {WITHDRAWAL_STATUS_LABELS[st]} ({st})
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
            className="rounded-xl border border-white/10 bg-[#06060A] px-3 py-2 text-xs text-[#F8FAFC]"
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
          className="rounded-xl border border-[#A855F7]/40 bg-[#A855F7]/20 px-4 py-2 text-xs font-semibold text-white"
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
            className="rounded-xl border border-white/10 bg-[#06060A] px-3 py-2 text-xs text-slate-300"
          >
            Đặt lại
          </Link>
        )}

        {(activeTab === "deposits" ||
          activeTab === "withdrawals" ||
          activeTab === "ledger") && (
          <button
            type="button"
            disabled={
              activeTab === "deposits"
                ? deposits.length === 0
                : activeTab === "withdrawals"
                  ? withdrawals.length === 0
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
                      : "ZaloPay QR",
                    d.transfer_note ?? "",
                    d.userEmail,
                    d.amount,
                    DEPOSIT_STATUS_LABELS[d.status],
                    d.error_note ?? d.user_note ?? "",
                    d.created_at,
                  ])
                );
              } else if (activeTab === "withdrawals") {
                downloadUtf8Csv(
                  `hloi-withdrawals-page-${currentPage}.csv`,
                  [
                    "Ma yeu cau",
                    "Nguoi dung",
                    "Ngan hang",
                    "So tai khoan",
                    "Chu tai khoan",
                    "So tien rut (VND)",
                    "Trang thai",
                    "Ghi chu khach",
                    "Phan hoi Admin",
                    "Thoi gian tao",
                  ],
                  withdrawals.map((w) => [
                    w.request_code,
                    w.userEmail,
                    w.bank_name,
                    w.account_number,
                    w.account_holder,
                    w.amount,
                    WITHDRAWAL_STATUS_LABELS[w.status],
                    w.user_note ?? "",
                    w.admin_note ?? "",
                    w.created_at,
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
            className="inline-flex items-center gap-1.5 rounded-xl border border-white/10 bg-[#06060A] px-3 py-2 text-xs font-medium text-slate-200 transition hover:border-white/25 disabled:cursor-not-allowed disabled:opacity-45"
          >
            <Download className="h-3.5 w-3.5 text-emerald-400" aria-hidden="true" />
            <span>Xuất CSV</span>
          </button>
        )}
      </form>

      <section className="rounded-2xl border border-white/10 bg-[#0F0B1A] p-4 sm:p-6">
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
                        className="space-y-2 rounded-xl border border-white/10 bg-[#06060A] p-3.5 text-xs"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="truncate font-mono font-semibold text-[#F8FAFC]">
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
                                : "ZaloPay QR"}
                            </span>
                          </span>
                          {dep.transfer_note && (
                            <span className="rounded-md border border-amber-500/30 bg-amber-500/10 px-2 py-0.5 font-mono text-[11px] font-semibold text-amber-200">
                              CK: {dep.transfer_note}
                            </span>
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
                          <p className="rounded-lg border border-white/10 bg-[#0F0B1A] px-2.5 py-1.5 text-[11px] text-slate-300">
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
                                  onClick={() => {
                                    setApproveDeposit(dep);
                                    setApproveNote("");
                                  }}
                                  className="inline-flex flex-1 items-center justify-center gap-1 rounded-lg bg-emerald-600/80 px-3 py-1.5 font-semibold text-white hover:bg-emerald-600"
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
                              <button
                                type="button"
                                disabled={isPending && reconcilingId === dep.id}
                                onClick={() => handleReconcileNow(dep)}
                                className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg border border-[#A855F7]/40 bg-[#A855F7]/20 py-1.5 font-medium text-white"
                              >
                                <RefreshCw
                                  className={`h-3.5 w-3.5 ${
                                    isPending && reconcilingId === dep.id
                                      ? "animate-spin"
                                      : ""
                                  }`}
                                />
                                <span>Đối soát ngay</span>
                              </button>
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
                              <div className="font-mono font-semibold text-[#F8FAFC]">
                                {dep.app_trans_id}
                              </div>
                              {dep.zp_trans_id && (
                                <div className="font-mono text-[11px] text-slate-400">
                                  ZP: {dep.zp_trans_id}
                                </div>
                              )}
                              {dep.transfer_note && (
                                <div className="mt-1 inline-block rounded-md border border-amber-500/30 bg-amber-500/10 px-2 py-0.5 font-mono text-[11px] font-semibold text-amber-200">
                                  Mã CK: {dep.transfer_note}
                                </div>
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
                                  <div className="inline-flex flex-wrap justify-end items-center gap-1.5">
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setApproveDeposit(dep);
                                        setApproveNote("");
                                      }}
                                      className="inline-flex items-center gap-1 rounded-lg border border-emerald-500/40 bg-emerald-500/20 px-2.5 py-1.5 font-medium text-emerald-200 hover:bg-emerald-500/30"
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
                                  <button
                                    type="button"
                                    disabled={
                                      isPending && reconcilingId === dep.id
                                    }
                                    onClick={() => handleReconcileNow(dep)}
                                    className="inline-flex items-center gap-1.5 rounded-lg border border-[#A855F7]/40 bg-[#A855F7]/20 px-3 py-1.5 font-medium text-white hover:bg-[#A855F7]/30 disabled:opacity-50"
                                  >
                                    <RefreshCw
                                      className={`h-3.5 w-3.5 ${
                                        isPending && reconcilingId === dep.id
                                          ? "animate-spin"
                                          : ""
                                      }`}
                                    />
                                    <span>Đối soát ngay</span>
                                  </button>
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

        {activeTab === "withdrawals" && (
          <>
            {withdrawals.length === 0 ? (
              <p className="py-8 text-center text-sm text-slate-400">
                Chưa có yêu cầu rút tiền nào phù hợp.
              </p>
            ) : (
              <>
                <div className="space-y-3 md:hidden">
                  {withdrawals.map((wd) => (
                    <div
                      key={wd.id}
                      className="space-y-2 rounded-xl border border-white/10 bg-[#06060A] p-3.5 text-xs"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono font-semibold text-[#F8FAFC]">
                          {wd.request_code}
                        </span>
                        <span
                          className={`rounded-full border px-2 py-0.5 text-[11px] ${
                            wd.status === "completed"
                              ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-300"
                              : wd.status === "pending"
                                ? "border-amber-500/30 bg-amber-500/10 text-amber-200"
                                : "border-slate-500/30 bg-slate-500/10 text-slate-300"
                          }`}
                        >
                          {WITHDRAWAL_STATUS_LABELS[wd.status]}
                        </span>
                      </div>
                      <p className="font-mono text-[11px] text-slate-300">
                        {wd.userEmail} ·{" "}
                        <span className="font-bold text-[#c084fc]">
                          {wd.amount.toLocaleString("vi-VN")} ₫
                        </span>
                      </p>
                      <p className="text-[11px] text-slate-300">
                        {wd.bank_name} ·{" "}
                        <span className="font-mono">{wd.account_number}</span> ·{" "}
                        {wd.account_holder}
                      </p>
                      {wd.user_note && (
                        <p className="text-[11px] text-slate-400">
                          Ghi chú khách: {wd.user_note}
                        </p>
                      )}
                      {wd.admin_note && (
                        <p className="text-[11px] text-cyan-200">
                          Phản hồi Admin: {wd.admin_note}
                        </p>
                      )}
                      {wd.status === "pending" && (
                        <div className="flex flex-wrap gap-2 pt-1">
                          <button
                            type="button"
                            onClick={() => {
                              setReviewWithdrawal({ item: wd, action: "approve" });
                              setWithdrawalNote("");
                            }}
                            className="inline-flex flex-1 items-center justify-center gap-1 rounded-lg bg-emerald-600/80 px-3 py-1.5 font-semibold text-white hover:bg-emerald-600"
                          >
                            <Check className="h-3.5 w-3.5" />
                            <span>Xác nhận đã chuyển</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setReviewWithdrawal({ item: wd, action: "reject" });
                              setWithdrawalNote("");
                            }}
                            className="inline-flex items-center justify-center gap-1 rounded-lg border border-red-500/35 bg-red-500/10 px-3 py-1.5 font-medium text-red-200"
                          >
                            <Ban className="h-3.5 w-3.5" />
                            <span>Từ chối &amp; Hoàn ví</span>
                          </button>
                        </div>
                      )}
                    </div>
                  ))}
                </div>

                <div className="hidden overflow-x-auto md:block">
                  <table className="w-full border-collapse text-left text-xs">
                    <thead>
                      <tr className="border-b border-white/10 uppercase text-slate-400">
                        <th className="py-2.5 pr-4 font-medium">Mã yêu cầu</th>
                        <th className="py-2.5 pr-4 font-medium">Thành viên</th>
                        <th className="py-2.5 pr-4 font-medium">
                          Ngân hàng nhận
                        </th>
                        <th className="py-2.5 pr-4 font-medium">Số tiền rút</th>
                        <th className="py-2.5 pr-4 font-medium">Trạng thái</th>
                        <th className="py-2.5 text-right font-medium">Thao tác</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-white/5">
                      {withdrawals.map((wd) => (
                        <tr key={wd.id} className="text-slate-200">
                          <td className="py-3 pr-4 align-top">
                            <div className="font-mono font-semibold text-[#F8FAFC]">
                              {wd.request_code}
                            </div>
                            <div className="mt-0.5 text-[11px] text-slate-400">
                              {new Intl.DateTimeFormat("vi-VN", {
                                dateStyle: "short",
                                timeStyle: "short",
                                timeZone: "Asia/Ho_Chi_Minh",
                              }).format(new Date(wd.created_at))}
                            </div>
                          </td>
                          <td className="py-3 pr-4 align-top font-mono text-[11px] text-slate-300">
                            {wd.userEmail}
                          </td>
                          <td className="max-w-xs py-3 pr-4 align-top">
                            <p className="font-semibold text-[#F8FAFC]">
                              {wd.bank_name}
                            </p>
                            <p className="font-mono text-[11px] text-cyan-200">
                              {wd.account_number} · {wd.account_holder}
                            </p>
                            {wd.user_note && (
                              <p className="mt-0.5 text-[11px] text-slate-400">
                                Khách: {wd.user_note}
                              </p>
                            )}
                            {wd.admin_note && (
                              <p className="mt-0.5 text-[11px] text-emerald-200">
                                Admin: {wd.admin_note}
                              </p>
                            )}
                          </td>
                          <td className="py-3 pr-4 align-top font-mono font-semibold text-[#c084fc] tabular-nums">
                            {wd.amount.toLocaleString("vi-VN")} ₫
                          </td>
                          <td className="py-3 pr-4 align-top">
                            <span
                              className={`rounded-full border px-2.5 py-0.5 text-[11px] ${
                                wd.status === "completed"
                                  ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-300"
                                  : wd.status === "pending"
                                    ? "border-amber-500/30 bg-amber-500/10 text-amber-200"
                                    : "border-slate-500/30 bg-slate-500/10 text-slate-300"
                              }`}
                            >
                              {WITHDRAWAL_STATUS_LABELS[wd.status]}
                            </span>
                          </td>
                          <td className="py-3 text-right align-top">
                            {wd.status === "pending" ? (
                              <div className="inline-flex flex-wrap justify-end items-center gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => {
                                    setReviewWithdrawal({
                                      item: wd,
                                      action: "approve",
                                    });
                                    setWithdrawalNote("");
                                  }}
                                  className="inline-flex items-center gap-1 rounded-lg border border-emerald-500/40 bg-emerald-500/20 px-2.5 py-1.5 font-medium text-emerald-200 hover:bg-emerald-500/30"
                                >
                                  <Check className="h-3.5 w-3.5" />
                                  <span>Xác nhận đã chuyển tiền</span>
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setReviewWithdrawal({
                                      item: wd,
                                      action: "reject",
                                    });
                                    setWithdrawalNote("");
                                  }}
                                  className="inline-flex items-center gap-1 rounded-lg border border-red-500/35 bg-red-500/10 px-2.5 py-1.5 font-medium text-red-200 hover:bg-red-500/20"
                                >
                                  <Ban className="h-3.5 w-3.5" />
                                  <span>Từ chối &amp; Hoàn ví</span>
                                </button>
                              </div>
                            ) : (
                              <span className="text-[11px] text-slate-500">
                                Đã chốt
                              </span>
                            )}
                          </td>
                        </tr>
                      ))}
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
                    className="space-y-2 rounded-xl border border-white/10 bg-[#06060A] p-4 text-xs"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="rounded-lg border border-[#A855F7]/30 bg-[#A855F7]/15 px-2 py-0.5 font-mono font-semibold text-purple-200">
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
                      <details className="rounded-lg border border-white/5 bg-[#0F0B1A] p-2">
                        <summary className="cursor-pointer text-[11px] text-slate-400 hover:text-slate-200">
                          Xem dữ liệu thay đổi (old_data / new_data)
                        </summary>
                        <div className="mt-2 grid gap-2 sm:grid-cols-2">
                          <pre className="overflow-x-auto rounded bg-[#06060A] p-2 font-mono text-[10px] text-slate-300">
                            {JSON.stringify(log.old_data, null, 2)}
                          </pre>
                          <pre className="overflow-x-auto rounded bg-[#06060A] p-2 font-mono text-[10px] text-slate-300">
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

      {/* Approve Manual Deposit Modal */}
      {approveDeposit && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Duyệt nạp tiền chuyển khoản ngân hàng"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
        >
          <div className="w-full max-w-md rounded-2xl border border-white/15 bg-[#0F0B1A] p-6">
            <div className="mb-4 flex items-center justify-between border-b border-white/10 pb-3">
              <h2 className="text-base font-bold text-[#F8FAFC]">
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
              <div className="space-y-1.5 rounded-xl border border-white/10 bg-[#06060A] p-3">
                <p className="text-slate-300">
                  Thành viên:{" "}
                  <span className="font-mono text-[#F8FAFC]">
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

              <div className="space-y-1">
                <label className="block font-medium text-slate-200">
                  Ghi chú xác nhận (tùy chọn)
                </label>
                <input
                  type="text"
                  maxLength={500}
                  value={approveNote}
                  onChange={(e) => setApproveNote(e.target.value)}
                  placeholder="VD: Đã kiểm tra sao kê MB Bank lúc 14:20"
                  className="w-full rounded-xl border border-white/10 bg-[#06060A] px-3 py-2 text-[#F8FAFC]"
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
          <div className="w-full max-w-md rounded-2xl border border-white/15 bg-[#0F0B1A] p-6">
            <div className="mb-4 flex items-center justify-between border-b border-white/10 pb-3">
              <h2 className="text-base font-bold text-[#F8FAFC]">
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
              <div className="space-y-1.5 rounded-xl border border-white/10 bg-[#06060A] p-3">
                <p className="text-slate-300">
                  Thành viên:{" "}
                  <span className="font-mono text-[#F8FAFC]">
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

              <div className="space-y-1">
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
                  placeholder="VD: Chưa nhận được giao dịch chuyển khoản sau 30 phút kiểm tra..."
                  className="w-full rounded-xl border border-white/10 bg-[#06060A] px-3 py-2 text-[#F8FAFC]"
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

      {/* Review Withdrawal Request Modal (with VietQR payout preview) */}
      {reviewWithdrawal && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Xử lý yêu cầu rút tiền"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
        >
          <div className="w-full max-w-md rounded-2xl border border-white/15 bg-[#0F0B1A] p-6">
            <div className="mb-4 flex items-center justify-between border-b border-white/10 pb-3">
              <h2 className="text-base font-bold text-[#F8FAFC]">
                {reviewWithdrawal.action === "approve"
                  ? "Xác nhận đã chuyển tiền rút ví"
                  : "Từ chối rút tiền & Hoàn về ví"}
              </h2>
              <button
                type="button"
                onClick={() => setReviewWithdrawal(null)}
                className="rounded-lg p-1 text-slate-400 hover:bg-white/10"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form
              onSubmit={handleReviewWithdrawalSubmit}
              className="space-y-4 text-xs"
            >
              <div className="space-y-1.5 rounded-xl border border-white/10 bg-[#06060A] p-3">
                <p className="font-mono font-semibold text-[#F8FAFC]">
                  Mã: {reviewWithdrawal.item.request_code}
                </p>
                <p className="text-slate-300">
                  Thành viên:{" "}
                  <span className="font-mono text-[#F8FAFC]">
                    {reviewWithdrawal.item.userEmail}
                  </span>
                </p>
                <p className="text-slate-300">
                  Số tiền rút:{" "}
                  <span className="font-mono font-bold text-[#c084fc]">
                    {reviewWithdrawal.item.amount.toLocaleString("vi-VN")} ₫
                  </span>
                </p>
                <p className="text-slate-300">
                  Ngân hàng:{" "}
                  <span className="font-semibold text-cyan-200">
                    {reviewWithdrawal.item.bank_name} —{" "}
                    {reviewWithdrawal.item.account_number}
                  </span>
                </p>
                <p className="text-slate-300">
                  Chủ TK:{" "}
                  <span className="font-semibold text-white">
                    {reviewWithdrawal.item.account_holder}
                  </span>
                </p>
              </div>

              {reviewWithdrawal.action === "approve" &&
                (() => {
                  const qrUrl = buildVietQrImageUrl({
                    bankName: reviewWithdrawal.item.bank_name,
                    accountNumber: reviewWithdrawal.item.account_number,
                    accountHolder: reviewWithdrawal.item.account_holder,
                    amount: reviewWithdrawal.item.amount,
                    transferNote: `RUT ${reviewWithdrawal.item.request_code}`,
                  });
                  if (!qrUrl) return null;
                  return (
                    <div className="flex flex-col items-center rounded-xl border border-cyan-500/30 bg-white p-3">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={qrUrl}
                        alt={`Mã QR chuyển tiền ${reviewWithdrawal.item.request_code}`}
                        className="h-44 w-44 object-contain"
                      />
                      <p className="mt-1 text-[11px] font-medium text-slate-700">
                        Quét nhanh VietQR để chuyển khoản cho thành viên
                      </p>
                    </div>
                  );
                })()}

              <div className="space-y-1">
                <label className="block font-medium text-slate-200">
                  {reviewWithdrawal.action === "reject"
                    ? "Lý do từ chối (tối thiểu 5 ký tự) *"
                    : "Ghi chú giải ngân (tùy chọn)"}
                </label>
                <textarea
                  rows={2}
                  required={reviewWithdrawal.action === "reject"}
                  minLength={reviewWithdrawal.action === "reject" ? 5 : 0}
                  maxLength={500}
                  value={withdrawalNote}
                  onChange={(e) => setWithdrawalNote(e.target.value)}
                  placeholder={
                    reviewWithdrawal.action === "reject"
                      ? "VD: Sai số tài khoản hoặc tên chủ thẻ không khớp..."
                      : "VD: Đã chuyển khoản qua MB Bank lúc 21:05"
                  }
                  className="w-full rounded-xl border border-white/10 bg-[#06060A] px-3 py-2 text-[#F8FAFC]"
                />
              </div>

              <div className="flex justify-end gap-2 border-t border-white/10 pt-3">
                <button
                  type="button"
                  onClick={() => setReviewWithdrawal(null)}
                  className="rounded-xl border border-white/10 px-4 py-2 text-slate-300"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  disabled={isPending}
                  className={`inline-flex items-center gap-1.5 rounded-xl px-4 py-2 font-semibold text-white disabled:opacity-50 ${
                    reviewWithdrawal.action === "approve"
                      ? "bg-emerald-600 hover:bg-emerald-500"
                      : "bg-red-600 hover:bg-red-500"
                  }`}
                >
                  {reviewWithdrawal.action === "approve" ? (
                    <Check className="h-3.5 w-3.5" />
                  ) : (
                    <Ban className="h-3.5 w-3.5" />
                  )}
                  <span>
                    {isPending
                      ? "Đang xử lý..."
                      : reviewWithdrawal.action === "approve"
                        ? "Xác nhận đã chuyển tiền"
                        : "Từ chối & Hoàn tiền về ví"}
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
