"use client";

import {
  Ban,
  Check,
  Coins,
  ExternalLink,
  Eye,
  Loader2,
  Package,
  Search,
  ShieldAlert,
  ShoppingBag,
  Store,
  TicketPercent,
  UserMinus,
  UserPlus,
  Users,
  Wallet,
  XCircle,
} from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState, useTransition } from "react";
import { reviewSellerProductApprovalAction } from "@/app/admin/products/actions";
import {
  adminBatchConfirmSellerPayoutAction,
  getAdminSellerDetailAction,
  searchMembersForSellerAction,
  type AdminSellerDetailPayload,
  type MemberSellerCandidate,
} from "@/app/admin/sellers/actions";
import {
  adminAdjustBalanceAction,
  adminSetUserBanAction,
  adminUpdateUserRoleAction,
} from "@/app/admin/users/actions";
import { AdminDialog } from "@/components/admin/AdminDialog";
import {
  AdminFeedbackBanner,
  type AdminFeedbackState,
} from "@/components/admin/AdminFeedbackBanner";
import { dispatchToast } from "@/components/shared/ToastProvider";

export interface AdminSellerDirectoryRow {
  id: string;
  handle: string;
  fullName: string | null;
  isBanned: boolean;
  isActiveSellerRole?: boolean;
  walletBalance: number;
  totalProducts: number;
  approvedProducts: number;
  pendingApprovalProducts: number;
  rejectedProducts: number;
  totalOrders: number;
  completedOrders: number;
  pendingManualOrders: number;
  totalRevenue: number;
  pendingSettlementAmount: number;
  settledPayoutAmount: number;
  couponCount: number;
}

interface AdminSellersClientProps {
  sellers: AdminSellerDirectoryRow[];
  isOwnerAdmin: boolean;
  canProducts: boolean;
  canOrders: boolean;
  canUsers: boolean;
}

type SellerFilterMode =
  | "all"
  | "active"
  | "banned"
  | "pending_products"
  | "pending_payout"
  | "pending_manual";

type SellerSortMode =
  | "priority"
  | "revenue_desc"
  | "pending_payout_desc"
  | "orders_desc"
  | "products_desc";

type DetailTab = "overview" | "products" | "orders" | "coupons";

const SHORT_VN_TIME_FMT = new Intl.DateTimeFormat("vi-VN", {
  dateStyle: "short",
  timeStyle: "short",
  timeZone: "Asia/Ho_Chi_Minh",
});

function formatShortVnTime(iso: string | null | undefined): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  return SHORT_VN_TIME_FMT.format(d);
}

export function AdminSellersClient({
  sellers,
  isOwnerAdmin,
  canProducts,
  canOrders,
  canUsers,
}: AdminSellersClientProps) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [search, setSearch] = useState("");
  const [filterMode, setFilterMode] = useState<SellerFilterMode>("all");
  const [sortMode, setSortMode] = useState<SellerSortMode>("priority");
  const [feedback, setFeedback] = useState<AdminFeedbackState | null>(null);

  // Promote Member -> Seller Modal
  const [promoteOpen, setPromoteOpen] = useState(false);
  const [memberSearch, setMemberSearch] = useState("");
  const [memberCandidates, setMemberCandidates] = useState<MemberSellerCandidate[]>([]);
  const [loadingCandidates, setLoadingCandidates] = useState(false);
  const [promoteReason, setPromoteReason] = useState("Cấp quyền Đối tác Seller");
  const [promoteFeedback, setPromoteFeedback] = useState<AdminFeedbackState | null>(null);

  // Seller 360° Control Modal
  const [detailTarget, setDetailTarget] = useState<AdminSellerDirectoryRow | null>(null);
  const [detailData, setDetailData] = useState<AdminSellerDetailPayload | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailTab, setDetailTab] = useState<DetailTab>("overview");
  const [detailFeedback, setDetailFeedback] = useState<AdminFeedbackState | null>(null);

  // Owner quick-controls inside Seller 360°
  const [walletDeltaInput, setWalletDeltaInput] = useState("");
  const [walletDeltaBonus, setWalletDeltaBonus] = useState(false);
  const [walletDeltaReason, setWalletDeltaReason] = useState("");
  const [confirmBanToggle, setConfirmBanToggle] = useState(false);
  const [banReasonInput, setBanReasonInput] = useState("");
  const [confirmRevokeSeller, setConfirmRevokeSeller] = useState(false);
  const [rejectProductId, setRejectProductId] = useState<string | null>(null);
  const [rejectProductReason, setRejectProductReason] = useState("");
  const [inlinePayoutPercent, setInlinePayoutPercent] = useState<number>(100);

  const handleInlineSettleOrders = (orderIds: string[]) => {
    if (!isOwnerAdmin || !detailTarget || orderIds.length === 0) return;
    setDetailFeedback(null);
    startTransition(async () => {
      const res = await adminBatchConfirmSellerPayoutAction({
        sellerId: detailTarget.id,
        orderIds,
        payoutPercent: inlinePayoutPercent,
        isBonus: false,
        note: `Quyết toán nhanh từ Hồ sơ 360° @${detailTarget.handle}`,
      });
      setDetailFeedback({
        type: res.ok ? "success" : "error",
        text: res.message,
      });
      if (res.ok) {
        dispatchToast({
          title: "Đã cộng tiền Seller",
          description: res.message,
          tone: "success",
        });
        const fresh = await getAdminSellerDetailAction(detailTarget.id);
        if (fresh.ok && fresh.data) {
          setDetailData(fresh.data);
        }
        router.refresh();
      }
    });
  };

  const filtered = useMemo(() => {
    const q = search.trim().replace(/^@+/, "").toLowerCase();
    const list = sellers.filter((s) => {
      if (filterMode === "active" && s.isBanned) return false;
      if (filterMode === "banned" && !s.isBanned) return false;
      if (filterMode === "pending_products" && s.pendingApprovalProducts === 0) {
        return false;
      }
      if (filterMode === "pending_payout" && s.pendingSettlementAmount === 0) {
        return false;
      }
      if (filterMode === "pending_manual" && s.pendingManualOrders === 0) {
        return false;
      }
      if (!q) return true;
      return (
        s.handle.toLowerCase().includes(q) ||
        (s.fullName ?? "").toLowerCase().includes(q) ||
        s.id.toLowerCase().includes(q)
      );
    });

    if (sortMode === "revenue_desc" && isOwnerAdmin) {
      return [...list].sort((a, b) => b.totalRevenue - a.totalRevenue);
    }
    if (sortMode === "pending_payout_desc" && isOwnerAdmin) {
      return [...list].sort(
        (a, b) => b.pendingSettlementAmount - a.pendingSettlementAmount
      );
    }
    if (sortMode === "orders_desc") {
      return [...list].sort((a, b) => b.totalOrders - a.totalOrders);
    }
    if (sortMode === "products_desc") {
      return [...list].sort((a, b) => b.totalProducts - a.totalProducts);
    }
    return list;
  }, [sellers, search, filterMode, sortMode, isOwnerAdmin]);

  const filterPills: ReadonlyArray<{
    id: SellerFilterMode;
    label: string;
    count: number;
  }> = [
    { id: "all", label: "Tất cả Seller", count: sellers.length },
    {
      id: "active",
      label: "Hoạt động",
      count: sellers.filter((s) => !s.isBanned).length,
    },
    ...(sellers.some((s) => s.isBanned)
      ? [
          {
            id: "banned" as const,
            label: "Đang khóa",
            count: sellers.filter((s) => s.isBanned).length,
          },
        ]
      : []),
    {
      id: "pending_products",
      label: "Có SP chờ duyệt",
      count: sellers.filter((s) => s.pendingApprovalProducts > 0).length,
    },
    ...(isOwnerAdmin
      ? [
          {
            id: "pending_payout" as const,
            label: "Chờ cộng tiền",
            count: sellers.filter((s) => s.pendingSettlementAmount > 0).length,
          },
        ]
      : []),
    {
      id: "pending_manual",
      label: "Có đơn chờ giao",
      count: sellers.filter((s) => s.pendingManualOrders > 0).length,
    },
  ];

  const loadCandidates = (queryText: string) => {
    setLoadingCandidates(true);
    setPromoteFeedback(null);
    startTransition(async () => {
      try {
        const res = await searchMembersForSellerAction(queryText);
        if (!res.ok) {
          setPromoteFeedback({
            type: "error",
            text: res.message || "Không thể tải danh sách khách hàng.",
          });
          setMemberCandidates([]);
        } else {
          setMemberCandidates(res.members);
        }
      } finally {
        setLoadingCandidates(false);
      }
    });
  };

  const openPromoteModal = () => {
    setPromoteOpen(true);
    setMemberSearch("");
    setPromoteReason("Cấp quyền Đối tác Seller");
    setPromoteFeedback(null);
    loadCandidates("");
  };

  const handlePromoteMember = (candidate: MemberSellerCandidate) => {
    setPromoteFeedback(null);
    const reasonText =
      promoteReason.trim().length >= 5
        ? promoteReason.trim()
        : "Cấp quyền Đối tác Seller";
    startTransition(async () => {
      const res = await adminUpdateUserRoleAction({
        targetUserId: candidate.id,
        role: "seller",
        reason: reasonText,
      });
      setPromoteFeedback({ type: res.ok ? "success" : "error", text: res.message });
      if (res.ok) {
        setMemberCandidates((prev) => prev.filter((m) => m.id !== candidate.id));
        dispatchToast({
          title: `Đã cấp quyền Seller cho @${candidate.handle}`,
          tone: "success",
        });
        router.refresh();
      }
    });
  };

  const loadSellerDetail = (row: AdminSellerDirectoryRow) => {
    setDetailLoading(true);
    setDetailFeedback(null);
    startTransition(async () => {
      try {
        const res = await getAdminSellerDetailAction(row.id);
        if (!res.ok || !res.data) {
          setDetailFeedback({
            type: "error",
            text: res.message || "Không thể tải chi tiết Seller.",
          });
          setDetailData(null);
        } else {
          setDetailData(res.data);
        }
      } finally {
        setDetailLoading(false);
      }
    });
  };

  const openSellerDetail = (row: AdminSellerDirectoryRow) => {
    setDetailTarget(row);
    setDetailData(null);
    setDetailTab("overview");
    setDetailFeedback(null);
    setWalletDeltaInput("");
    setWalletDeltaBonus(false);
    setWalletDeltaReason("");
    setConfirmBanToggle(false);
    setBanReasonInput("");
    setConfirmRevokeSeller(false);
    setRejectProductId(null);
    setRejectProductReason("");
    loadSellerDetail(row);
  };

  const handleQuickAdjustWallet = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!detailTarget) return;
    const amount = Math.trunc(Number(walletDeltaInput));
    if (!Number.isFinite(amount) || amount === 0) {
      setDetailFeedback({
        type: "error",
        text: "Vui lòng nhập số tiền khác 0 (số dương để cộng, số âm để trừ).",
      });
      return;
    }
    const reason =
      walletDeltaReason.trim().length >= 5
        ? walletDeltaReason.trim()
        : `Điều chỉnh số dư ví Seller @${detailTarget.handle}`;
    setDetailFeedback(null);
    startTransition(async () => {
      const res = await adminAdjustBalanceAction({
        targetUserId: detailTarget.id,
        amount,
        isBonus: walletDeltaBonus,
        reason,
      });
      setDetailFeedback({ type: res.ok ? "success" : "error", text: res.message });
      if (res.ok) {
        setWalletDeltaInput("");
        setWalletDeltaReason("");
        dispatchToast({
          title: `Đã cập nhật ví @${detailTarget.handle}`,
          description: res.message,
          tone: "success",
        });
        loadSellerDetail(detailTarget);
        router.refresh();
      }
    });
  };

  const handleToggleSellerBan = () => {
    if (!detailTarget || !detailData) return;
    const nextBanned = !detailData.seller.isBanned;
    setDetailFeedback(null);
    startTransition(async () => {
      const res = await adminSetUserBanAction({
        targetUserId: detailTarget.id,
        isBanned: nextBanned,
        reason: banReasonInput.trim(),
      });
      setDetailFeedback({ type: res.ok ? "success" : "error", text: res.message });
      if (res.ok) {
        setConfirmBanToggle(false);
        setBanReasonInput("");
        dispatchToast({
          title: nextBanned
            ? `Đã khóa tài khoản @${detailTarget.handle}`
            : `Đã mở khóa @${detailTarget.handle}`,
          tone: "info",
        });
        loadSellerDetail(detailTarget);
        router.refresh();
      }
    });
  };

  const handleRevokeSellerRole = () => {
    if (!detailTarget) return;
    setDetailFeedback(null);
    startTransition(async () => {
      const res = await adminUpdateUserRoleAction({
        targetUserId: detailTarget.id,
        role: "member",
        reason: `Thu hồi quyền Seller @${detailTarget.handle} về Khách hàng`,
      });
      setDetailFeedback({ type: res.ok ? "success" : "error", text: res.message });
      if (res.ok) {
        setConfirmRevokeSeller(false);
        dispatchToast({
          title: `Đã thu hồi quyền Seller của @${detailTarget.handle}`,
          tone: "info",
        });
        loadSellerDetail(detailTarget);
        router.refresh();
      }
    });
  };

  const handleReviewSellerProduct = (
    productId: string,
    decision: "approve" | "reject",
    reason?: string
  ) => {
    if (!detailTarget) return;
    setDetailFeedback(null);
    startTransition(async () => {
      const res = await reviewSellerProductApprovalAction({
        productId,
        decision,
        reason,
      });
      setDetailFeedback({ type: res.ok ? "success" : "error", text: res.message });
      if (res.ok) {
        setRejectProductId(null);
        setRejectProductReason("");
        dispatchToast({
          title:
            decision === "approve"
              ? "Đã duyệt sản phẩm Seller lên shop"
              : "Đã từ chối sản phẩm Seller",
          tone: decision === "approve" ? "success" : "info",
        });
        loadSellerDetail(detailTarget);
        router.refresh();
      }
    });
  };

  return (
    <section className="vault-card space-y-4 rounded-2xl p-5">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-3">
        <div>
          <h2 className="text-sm font-bold text-slate-900">
            Danh sách &amp; Hiệu suất từng Đối tác Seller ({sellers.length})
          </h2>
          <p className="text-[11px] text-slate-500">
            Theo dõi toàn bộ sản phẩm, đơn hàng, mã giảm giá và mở bảng Quản lý 360° trực tiếp cho từng Seller.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs">
          {isOwnerAdmin && (
            <button
              type="button"
              onClick={openPromoteModal}
              className="inline-flex min-h-9 items-center gap-1.5 rounded-xl bg-[var(--accent-solid,#1447E6)] px-3 py-1.5 font-semibold text-white transition hover:brightness-110"
            >
              <UserPlus className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Cấp quyền Seller</span>
            </button>
          )}
          <div className="relative w-full sm:w-56">
            <Search
              className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-slate-500"
              aria-hidden="true"
            />
            <input
              type="search"
              aria-label="Tìm đối tác Seller theo username hoặc tên"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Tìm @username hoặc tên Seller..."
              className="w-full rounded-xl border border-slate-200 bg-slate-50 py-2 pr-3 pl-8 text-slate-900 placeholder:text-slate-500"
            />
          </div>
        </div>
      </div>

      <AdminFeedbackBanner feedback={feedback} onDismiss={() => setFeedback(null)} />

      {/* Filter Pills + Sort */}
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        <div className="flex flex-wrap items-center gap-1.5">
          {filterPills.map((pill) => {
            const active = filterMode === pill.id;
            return (
              <button
                key={pill.id}
                type="button"
                aria-pressed={active}
                onClick={() => setFilterMode(pill.id)}
                className={`inline-flex min-h-8 items-center gap-1.5 rounded-lg border px-2.5 py-1 font-medium transition ${
                  active
                    ? "border-[#1447E6] bg-blue-50 text-[#1447E6]"
                    : "border-slate-200 bg-slate-50 text-slate-600 hover:border-slate-300"
                }`}
              >
                <span>{pill.label}</span>
                <span className="rounded bg-white/80 px-1.5 py-0.5 font-mono text-[10px] tabular-nums text-slate-600">
                  {pill.count}
                </span>
              </button>
            );
          })}
        </div>

        <select
          aria-label="Sắp xếp danh sách Seller"
          value={sortMode}
          onChange={(e) => setSortMode(e.target.value as SellerSortMode)}
          className="rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-[11px] font-medium text-slate-700"
        >
          <option value="priority">Ưu tiên cần xử lý</option>
          {isOwnerAdmin && (
            <>
              <option value="revenue_desc">Doanh thu cao nhất</option>
              <option value="pending_payout_desc">Chờ cộng nhiều nhất</option>
            </>
          )}
          <option value="orders_desc">Nhiều đơn hàng nhất</option>
          <option value="products_desc">Nhiều sản phẩm nhất</option>
        </select>
      </div>

      {filtered.length === 0 ? (
        <p className="rounded-xl border border-slate-200 bg-slate-50 py-8 text-center text-xs text-slate-500">
          Không tìm thấy Seller nào khớp điều kiện lọc.
        </p>
      ) : (
        <>
          {/* Mobile Cards */}
          <div className="space-y-3 md:hidden">
            {filtered.map((s) => (
              <div
                key={`mob-${s.id}`}
                className="space-y-2.5 rounded-xl border border-slate-200 bg-slate-50 p-3.5 text-xs"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="font-mono font-bold text-slate-900">@{s.handle}</p>
                    {s.fullName && (
                      <p className="truncate text-[11px] text-slate-500">{s.fullName}</p>
                    )}
                    {isOwnerAdmin && (
                      <p className="mt-0.5 font-mono text-[11px] text-slate-500 tabular-nums">
                        Ví: {s.walletBalance.toLocaleString("vi-VN")} ₫
                      </p>
                    )}
                  </div>
                  <span
                    className={`rounded-full border px-2 py-0.5 text-[10px] font-medium whitespace-nowrap ${
                      s.isBanned
                        ? "border-rose-500/35 bg-rose-500/15 text-rose-700 dark:text-rose-300"
                        : s.isActiveSellerRole === false
                          ? "border-slate-300 bg-slate-100 text-slate-600"
                          : "border-emerald-500/35 bg-emerald-500/15 text-emerald-700 dark:text-emerald-300"
                    }`}
                  >
                    {s.isBanned
                      ? "Đang khóa"
                      : s.isActiveSellerRole === false
                        ? "Đã thu hồi quyền"
                        : "Hoạt động"}
                  </span>
                </div>

                <div className="grid grid-cols-2 gap-2 rounded-lg border border-slate-200 bg-white p-2.5 text-[11px]">
                  <div>
                    <p className="text-slate-500">Sản phẩm</p>
                    <p className="font-mono font-semibold text-slate-900 tabular-nums">
                      {s.approvedProducts}/{s.totalProducts} duyệt
                      {s.pendingApprovalProducts > 0
                        ? ` · ${s.pendingApprovalProducts} chờ`
                        : ""}
                    </p>
                  </div>
                  <div>
                    <p className="text-slate-500">Đơn hàng</p>
                    <p className="font-mono font-semibold text-slate-900 tabular-nums">
                      {s.completedOrders}/{s.totalOrders} xong
                      {s.pendingManualOrders > 0
                        ? ` · ${s.pendingManualOrders} chờ`
                        : ""}
                    </p>
                  </div>
                  {isOwnerAdmin && (
                    <>
                      <div>
                        <p className="text-slate-500">Doanh thu</p>
                        <p className="font-mono font-semibold text-[#1447E6] tabular-nums">
                          {s.totalRevenue.toLocaleString("vi-VN")} ₫
                        </p>
                      </div>
                      <div>
                        <p className="text-slate-500">Chờ cộng Admin</p>
                        <p className="font-mono font-semibold text-amber-800 tabular-nums">
                          {s.pendingSettlementAmount.toLocaleString("vi-VN")} ₫
                        </p>
                      </div>
                    </>
                  )}
                </div>

                <div className="flex flex-wrap gap-1.5 border-t border-slate-200 pt-2">
                  <button
                    type="button"
                    onClick={() => openSellerDetail(s)}
                    className="inline-flex min-h-8 items-center gap-1 rounded-lg border border-blue-200 bg-blue-50 px-2.5 py-1 font-semibold text-[#1447E6]"
                  >
                    <Eye className="h-3 w-3" aria-hidden="true" />
                    <span>Quản lý 360°</span>
                  </button>
                  {isOwnerAdmin && (
                    <Link
                      href={`/seller?sellerId=${encodeURIComponent(s.id)}`}
                      className="inline-flex min-h-8 items-center gap-1 rounded-lg bg-[#193CB8] px-2.5 py-1 font-semibold text-white"
                    >
                      <Store className="h-3 w-3" aria-hidden="true" />
                      <span>Kênh Seller</span>
                    </Link>
                  )}
                  {canProducts && (
                    <Link
                      href={`/admin/products?sellerId=${encodeURIComponent(s.id)}`}
                      className="inline-flex min-h-8 items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-slate-800"
                    >
                      <Package className="h-3 w-3 text-amber-500" aria-hidden="true" />
                      <span>SP ({s.totalProducts})</span>
                    </Link>
                  )}
                  {canOrders && (
                    <Link
                      href={`/admin/orders?sellerId=${encodeURIComponent(s.id)}`}
                      className="inline-flex min-h-8 items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-slate-800"
                    >
                      <ShoppingBag className="h-3 w-3 text-emerald-500" aria-hidden="true" />
                      <span>Đơn ({s.totalOrders})</span>
                    </Link>
                  )}
                  {canProducts && (
                    <Link
                      href={`/admin/coupons?sellerId=${encodeURIComponent(s.id)}`}
                      className="inline-flex min-h-8 items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-slate-800"
                    >
                      <TicketPercent className="h-3 w-3 text-[#1447E6]" aria-hidden="true" />
                      <span>Mã GG ({s.couponCount})</span>
                    </Link>
                  )}
                  {canUsers && (
                    <Link
                      href={`/admin/users?q=${encodeURIComponent(s.handle)}`}
                      className="inline-flex min-h-8 items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-slate-800"
                    >
                      <Users className="h-3 w-3 text-sky-700" aria-hidden="true" />
                      <span>Tài khoản</span>
                    </Link>
                  )}
                </div>
              </div>
            ))}
          </div>

          {/* Desktop Table */}
          <div className="hidden overflow-x-auto md:block">
            <table className="w-full border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 uppercase text-slate-500">
                  <th scope="col" className="py-2.5 pr-4 font-medium">
                    Đối tác Seller
                  </th>
                  <th scope="col" className="py-2.5 pr-4 font-medium">
                    Sản phẩm
                  </th>
                  <th scope="col" className="py-2.5 pr-4 font-medium">
                    Đơn hàng
                  </th>
                  {isOwnerAdmin && (
                    <>
                      <th scope="col" className="py-2.5 pr-4 font-medium">
                        Doanh thu &amp; Đối soát
                      </th>
                      <th scope="col" className="py-2.5 pr-4 font-medium">
                        Ví hiện tại
                      </th>
                    </>
                  )}
                  <th scope="col" className="py-2.5 text-right font-medium">
                    Quản lý nhanh
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {filtered.map((s) => (
                  <tr key={s.id} className="text-slate-800">
                    <td className="py-3 pr-4 align-top">
                      <div className="flex items-center gap-2">
                        <span className="font-mono font-semibold text-slate-900">
                          @{s.handle}
                        </span>
                        {s.isBanned ? (
                          <span className="rounded-full border border-rose-200 bg-rose-500/15 px-1.5 py-0.5 text-[10px] text-rose-700 whitespace-nowrap">
                            Đã khóa
                          </span>
                        ) : s.isActiveSellerRole === false ? (
                          <span className="rounded-full border border-slate-300 bg-slate-100 px-1.5 py-0.5 text-[10px] text-slate-600 whitespace-nowrap">
                            Đã thu hồi quyền
                          </span>
                        ) : null}
                      </div>
                      {s.fullName && (
                        <p className="mt-0.5 text-[11px] text-slate-500">{s.fullName}</p>
                      )}
                      <p className="mt-0.5 text-[10px] text-zinc-500">
                        {s.couponCount} mã giảm giá
                      </p>
                    </td>

                    <td className="py-3 pr-4 align-top font-mono tabular-nums whitespace-nowrap">
                      <p className="text-slate-900">
                        {s.approvedProducts}/{s.totalProducts} đã duyệt
                      </p>
                      {s.pendingApprovalProducts > 0 && (
                        <p className="mt-0.5 text-[11px] text-amber-800">
                          {s.pendingApprovalProducts} chờ Admin duyệt
                        </p>
                      )}
                      {s.rejectedProducts > 0 && (
                        <p className="mt-0.5 text-[11px] text-rose-700">
                          {s.rejectedProducts} bị từ chối
                        </p>
                      )}
                    </td>

                    <td className="py-3 pr-4 align-top font-mono tabular-nums whitespace-nowrap">
                      <p className="text-slate-900">
                        {s.completedOrders}/{s.totalOrders} hoàn tất
                      </p>
                      {s.pendingManualOrders > 0 && (
                        <p className="mt-0.5 text-[11px] text-sky-700">
                          {s.pendingManualOrders} đơn thủ công chờ giao
                        </p>
                      )}
                    </td>

                    {isOwnerAdmin && (
                      <>
                        <td className="py-3 pr-4 align-top font-mono tabular-nums whitespace-nowrap">
                          <p className="font-semibold text-[#1447E6]">
                            {s.totalRevenue.toLocaleString("vi-VN")} ₫
                          </p>
                          <p className="mt-0.5 text-[11px] text-emerald-700">
                            Đã cộng: {s.settledPayoutAmount.toLocaleString("vi-VN")} ₫
                          </p>
                          {s.pendingSettlementAmount > 0 && (
                            <p className="mt-0.5 text-[11px] text-amber-800">
                              Chờ cộng: {s.pendingSettlementAmount.toLocaleString("vi-VN")} ₫
                            </p>
                          )}
                        </td>

                        <td className="py-3 pr-4 align-top font-mono font-semibold text-slate-900 tabular-nums whitespace-nowrap">
                          {s.walletBalance.toLocaleString("vi-VN")} ₫
                        </td>
                      </>
                    )}

                    <td className="py-3 text-right align-top">
                      <div className="inline-flex flex-wrap justify-end gap-1.5">
                        <button
                          type="button"
                          onClick={() => openSellerDetail(s)}
                          className="inline-flex items-center gap-1 rounded-lg border border-blue-200 bg-blue-50 px-2.5 py-1.5 font-semibold text-[#1447E6] transition hover:bg-blue-100"
                        >
                          <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>Quản lý 360°</span>
                        </button>
                        {isOwnerAdmin && (
                          <Link
                            href={`/seller?sellerId=${encodeURIComponent(s.id)}`}
                            className="inline-flex items-center gap-1 rounded-lg bg-[#193CB8] px-2.5 py-1.5 font-semibold text-white hover:brightness-110"
                          >
                            <Store className="h-3.5 w-3.5" aria-hidden="true" />
                            <span>Kênh Seller</span>
                            <ExternalLink className="h-3 w-3" aria-hidden="true" />
                          </Link>
                        )}
                        {canProducts && (
                          <Link
                            href={`/admin/products?sellerId=${encodeURIComponent(s.id)}`}
                            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-slate-800 hover:border-blue-300"
                          >
                            <Package className="h-3.5 w-3.5 text-amber-500" aria-hidden="true" />
                            <span>SP</span>
                          </Link>
                        )}
                        {canOrders && (
                          <Link
                            href={`/admin/orders?sellerId=${encodeURIComponent(s.id)}`}
                            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-slate-800 hover:border-blue-300"
                          >
                            <ShoppingBag className="h-3.5 w-3.5 text-emerald-500" aria-hidden="true" />
                            <span>Đơn</span>
                          </Link>
                        )}
                        {canProducts && (
                          <Link
                            href={`/admin/coupons?sellerId=${encodeURIComponent(s.id)}`}
                            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-slate-800 hover:border-blue-300"
                          >
                            <TicketPercent className="h-3.5 w-3.5 text-[#1447E6]" aria-hidden="true" />
                            <span>Mã GG</span>
                          </Link>
                        )}
                        {canUsers && (
                          <Link
                            href={`/admin/users?q=${encodeURIComponent(s.handle)}`}
                            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-slate-800 hover:border-blue-300"
                          >
                            <Users className="h-3.5 w-3.5 text-sky-700" aria-hidden="true" />
                            <span>Tài khoản</span>
                          </Link>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}

      {/* Promote Member -> Seller Modal (Owner Admin Only) */}
      <AdminDialog
        open={promoteOpen}
        onClose={() => setPromoteOpen(false)}
        disableBackdropClose={isPending}
        maxWidthClassName="max-w-lg"
        title="Cấp quyền Đối tác Seller mới"
        subtitle="Tìm tài khoản khách hàng đang hoạt động và nâng cấp lên quyền Seller ngay tại đây."
      >
        <div className="space-y-3.5 text-xs">
          <AdminFeedbackBanner
            feedback={promoteFeedback}
            onDismiss={() => setPromoteFeedback(null)}
          />

          <form
            onSubmit={(e) => {
              e.preventDefault();
              loadCandidates(memberSearch);
            }}
            className="flex gap-2"
          >
            <input
              type="search"
              value={memberSearch}
              onChange={(e) => setMemberSearch(e.target.value)}
              placeholder="Nhập @username hoặc tên khách hàng..."
              className="flex-1 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-slate-900"
            />
            <button
              type="submit"
              disabled={loadingCandidates}
              className="rounded-xl border border-slate-200 bg-white px-3.5 py-2 font-semibold text-slate-800 hover:border-blue-300"
            >
              {loadingCandidates ? "Đang tìm..." : "Tìm"}
            </button>
          </form>

          <div className="space-y-1">
            <label className="block text-slate-600">
              Ghi chú cấp quyền (lưu Audit Log)
            </label>
            <input
              type="text"
              maxLength={200}
              value={promoteReason}
              onChange={(e) => setPromoteReason(e.target.value)}
              className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-slate-900"
            />
          </div>

          <div className="max-h-72 space-y-2 overflow-y-auto pr-1">
            {loadingCandidates ? (
              <div className="flex items-center justify-center gap-2 py-8 text-slate-500">
                <Loader2 className="h-4 w-4 animate-spin" />
                <span>Đang tải danh sách khách hàng...</span>
              </div>
            ) : memberCandidates.length === 0 ? (
              <p className="rounded-xl border border-slate-200 bg-slate-50 py-6 text-center text-slate-500">
                Không tìm thấy khách hàng khả dụng nào khớp từ khóa.
              </p>
            ) : (
              memberCandidates.map((member) => (
                <div
                  key={member.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50 p-3"
                >
                  <div className="min-w-0">
                    <p className="font-mono font-semibold text-slate-900">
                      @{member.handle}
                    </p>
                    <p className="text-[11px] text-slate-500">
                      {member.fullName || "Khách hàng"} · Ví{" "}
                      {member.balance.toLocaleString("vi-VN")} ₫
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={isPending}
                    onClick={() => handlePromoteMember(member)}
                    className="inline-flex min-h-8 items-center gap-1 rounded-lg bg-emerald-600 px-3 py-1.5 font-semibold text-white hover:bg-emerald-500 disabled:opacity-50"
                  >
                    <UserPlus className="h-3.5 w-3.5" />
                    <span>Cấp Seller</span>
                  </button>
                </div>
              ))
            )}
          </div>
        </div>
      </AdminDialog>

      {/* Seller 360° Comprehensive Management Modal */}
      <AdminDialog
        open={Boolean(detailTarget)}
        onClose={() => setDetailTarget(null)}
        disableBackdropClose={isPending}
        maxWidthClassName="max-w-3xl"
        title={
          detailTarget
            ? `Quản lý toàn diện Seller — @${detailTarget.handle}`
            : "Quản lý Seller 360°"
        }
        subtitle={
          detailTarget
            ? `${detailTarget.fullName || "Đối tác bán hàng"} · Kiểm soát sản phẩm, đơn hàng, mã giảm giá và tài khoản trong 1 màn hình.`
            : undefined
        }
      >
        {detailTarget && (
          <div className="space-y-4 text-xs">
            <AdminFeedbackBanner
              feedback={detailFeedback}
              onDismiss={() => setDetailFeedback(null)}
            />

            {detailLoading && !detailData ? (
              <div className="flex items-center justify-center gap-2 py-12 text-slate-500">
                <Loader2 className="h-5 w-5 animate-spin text-[#1447E6]" />
                <span>Đang tải hồ sơ 360° của Seller...</span>
              </div>
            ) : detailData ? (
              <>
                {/* Modal Tabs */}
                <div className="flex flex-wrap items-center gap-1.5 border-b border-slate-200 pb-2.5">
                  {(
                    [
                      { id: "overview", label: "Tổng quan & Quyền" },
                      {
                        id: "products",
                        label: `Sản phẩm (${detailData.products.length})`,
                      },
                      {
                        id: "orders",
                        label: `Đơn hàng (${detailData.orders.length})`,
                      },
                      {
                        id: "coupons",
                        label: `Mã giảm giá (${detailData.coupons.length})`,
                      },
                    ] as const
                  ).map((tab) => (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => setDetailTab(tab.id)}
                      className={`rounded-lg px-3 py-1.5 font-semibold transition ${
                        detailTab === tab.id
                          ? "bg-blue-50 text-[#1447E6] ring-1 ring-inset ring-[#1447E6]/35"
                          : "text-slate-600 hover:bg-slate-50"
                      }`}
                    >
                      {tab.label}
                    </button>
                  ))}
                </div>

                {/* Tab 1: Overview & Owner Controls */}
                {detailTab === "overview" && (() => {
                  const liveTotalProducts = detailData.products.length;
                  const liveApprovedProducts = detailData.products.filter(
                    (p) => p.approvalStatus === "approved"
                  ).length;
                  const livePendingProducts = detailData.products.filter(
                    (p) => p.approvalStatus === "pending"
                  ).length;
                  const liveRejectedProducts = detailData.products.filter(
                    (p) => p.approvalStatus === "rejected"
                  ).length;
                  const liveTotalOrders = detailData.orders.length;
                  const liveCompletedOrders = detailData.orders.filter(
                    (o) => o.status === "completed"
                  ).length;
                  const livePendingManualOrders = detailData.orders.filter(
                    (o) =>
                      o.fulfillmentMode === "manual" &&
                      (o.status === "pending_approval" || o.status === "in_progress")
                  ).length;
                  const livePendingSettlementAmount = detailData.orders
                    .filter((o) => o.settlementStatus === "pending_admin_review")
                    .reduce((sum, o) => sum + o.totalAmount, 0);

                  return (
                  <div className="space-y-4">
                    <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
                      <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
                        <p className="text-[11px] text-slate-500">Trạng thái TK</p>
                        <p
                          className={`mt-1 font-semibold ${
                            detailData.seller.isBanned
                              ? "text-rose-700"
                              : detailData.seller.isActiveSellerRole
                                ? "text-emerald-700"
                                : "text-slate-600"
                          }`}
                        >
                          {detailData.seller.isBanned
                            ? "Đang bị khóa"
                            : detailData.seller.isActiveSellerRole
                              ? "Đang hoạt động"
                              : "Đã thu hồi Seller"}
                        </p>
                        <p className="mt-0.5 text-[10px] text-slate-500">
                          {detailData.seller.isActiveSellerRole
                            ? "Vai trò: Seller (Đối tác)"
                            : "Đã thu hồi quyền Seller"}
                        </p>
                      </div>
                      <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
                        <p className="text-[11px] text-slate-500">Sản phẩm</p>
                        <p className="mt-1 font-mono font-bold text-slate-900 tabular-nums">
                          {liveApprovedProducts}/{liveTotalProducts} duyệt
                        </p>
                        <p className="mt-0.5 text-[10px] text-amber-800 tabular-nums">
                          {livePendingProducts} chờ duyệt ·{" "}
                          {liveRejectedProducts} từ chối
                        </p>
                      </div>
                      <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
                        <p className="text-[11px] text-slate-500">Đơn hàng</p>
                        <p className="mt-1 font-mono font-bold text-slate-900 tabular-nums">
                          {liveCompletedOrders}/{liveTotalOrders} xong
                        </p>
                        <p className="mt-0.5 text-[10px] text-sky-700 tabular-nums">
                          {livePendingManualOrders} đơn thủ công chờ giao
                        </p>
                      </div>
                      {isOwnerAdmin && (
                        <div className="rounded-xl border border-blue-200 bg-blue-50/60 p-3">
                          <p className="text-[11px] text-[#1447E6]">Số dư ví Seller</p>
                          <p className="mt-1 font-mono font-bold text-[#1447E6] tabular-nums">
                            {detailData.seller.walletBalance.toLocaleString("vi-VN")} ₫
                          </p>
                          <p className="mt-0.5 font-mono text-[10px] text-slate-600 tabular-nums">
                            Chờ cộng: {livePendingSettlementAmount.toLocaleString("vi-VN")} ₫
                          </p>
                        </div>
                      )}
                    </div>

                    {isOwnerAdmin && (
                      <>
                        {/* Direct Wallet Adjustment */}
                        <form
                          onSubmit={handleQuickAdjustWallet}
                          className="space-y-2.5 rounded-xl border border-slate-200 bg-slate-50 p-4"
                        >
                          <div className="flex items-center gap-1.5 font-semibold text-slate-900">
                            <Wallet className="h-4 w-4 text-emerald-600" />
                            <span>Cộng / Trừ ví Seller trực tiếp (Thưởng / Phạt / Tạm ứng)</span>
                          </div>
                          <div className="grid gap-2 sm:grid-cols-2">
                            <input
                              type="number"
                              required
                              step={1000}
                              value={walletDeltaInput}
                              onChange={(e) => setWalletDeltaInput(e.target.value)}
                              placeholder="VD: 100000 hoặc -50000"
                              className="rounded-xl border border-slate-200 bg-white px-3 py-2 font-mono text-slate-900"
                            />
                            <input
                              type="text"
                              maxLength={300}
                              value={walletDeltaReason}
                              onChange={(e) => setWalletDeltaReason(e.target.value)}
                              placeholder="Lý do điều chỉnh (tùy chọn)..."
                              className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-slate-900"
                            />
                          </div>
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <label className="inline-flex items-center gap-2 text-slate-700">
                              <input
                                type="checkbox"
                                checked={walletDeltaBonus}
                                onChange={(e) => setWalletDeltaBonus(e.target.checked)}
                              />
                              <span>Áp dụng vào Ví Khuyến mãi (bỏ chọn = Ví Tiền thật)</span>
                            </label>
                            <button
                              type="submit"
                              disabled={isPending}
                              className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-3 py-1.5 font-semibold text-white hover:bg-emerald-500 disabled:opacity-50"
                            >
                              <Coins className="h-3.5 w-3.5" />
                              <span>Cập nhật ví</span>
                            </button>
                          </div>
                        </form>

                        {/* 2-Click Ban/Unban & Revoke Seller Controls */}
                        <div className="grid gap-3 sm:grid-cols-2">
                          <div className="space-y-2 rounded-xl border border-amber-200 bg-amber-500/10 p-3.5">
                            <div className="flex items-center gap-1.5 font-semibold text-amber-900">
                              <Ban className="h-4 w-4 text-amber-700" />
                              <span>
                                {detailData.seller.isBanned
                                  ? "Mở khóa tài khoản Seller"
                                  : "Tạm khóa tài khoản Seller"}
                              </span>
                            </div>
                            {!confirmBanToggle ? (
                              <button
                                type="button"
                                disabled={isPending}
                                onClick={() => setConfirmBanToggle(true)}
                                className="rounded-lg border border-amber-300 bg-white px-3 py-1.5 font-semibold text-amber-900 hover:bg-amber-50"
                              >
                                {detailData.seller.isBanned ? "Mở khóa ngay" : "Khóa tài khoản"}
                              </button>
                            ) : (
                              <div className="space-y-2">
                                <input
                                  type="text"
                                  value={banReasonInput}
                                  onChange={(e) => setBanReasonInput(e.target.value)}
                                  placeholder="Lý do (không bắt buộc)..."
                                  className="w-full rounded-lg border border-amber-300 bg-white px-2.5 py-1.5 text-slate-900"
                                />
                                <div className="flex gap-2">
                                  <button
                                    type="button"
                                    disabled={isPending}
                                    onClick={handleToggleSellerBan}
                                    className="rounded-lg bg-amber-600 px-3 py-1.5 font-semibold text-white hover:bg-amber-500"
                                  >
                                    Xác nhận
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setConfirmBanToggle(false)}
                                    className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-slate-600"
                                  >
                                    Hủy
                                  </button>
                                </div>
                              </div>
                            )}
                          </div>

                          {detailData.seller.isActiveSellerRole && (
                            <div className="space-y-2 rounded-xl border border-rose-200 bg-rose-500/10 p-3.5">
                              <div className="flex items-center gap-1.5 font-semibold text-rose-800">
                                <ShieldAlert className="h-4 w-4 text-rose-600" />
                                <span>Thu hồi quyền Đối tác Seller</span>
                              </div>
                              <p className="text-[11px] text-rose-800/85">
                                Chuyển tài khoản về Khách hàng thường (ngừng quyền truy cập Kênh Seller).
                              </p>
                              {!confirmRevokeSeller ? (
                                <button
                                  type="button"
                                  disabled={isPending}
                                  onClick={() => setConfirmRevokeSeller(true)}
                                  className="inline-flex items-center gap-1 rounded-lg border border-rose-300 bg-white px-3 py-1.5 font-semibold text-rose-700 hover:bg-rose-50"
                                >
                                  <UserMinus className="h-3.5 w-3.5" />
                                  <span>Thu hồi quyền Seller</span>
                                </button>
                              ) : (
                                <div className="flex gap-2">
                                  <button
                                    type="button"
                                    disabled={isPending}
                                    onClick={handleRevokeSellerRole}
                                    className="rounded-lg bg-rose-600 px-3 py-1.5 font-semibold text-white hover:bg-rose-500"
                                  >
                                    Xác nhận thu hồi
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setConfirmRevokeSeller(false)}
                                    className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-slate-600"
                                  >
                                    Hủy
                                  </button>
                                </div>
                              )}
                            </div>
                          )}
                        </div>
                      </>
                    )}
                  </div>
                  );
                })()}

                {/* Tab 2: Seller Products + Inline Approve/Reject */}
                {detailTab === "products" && (
                  <div className="max-h-96 space-y-2 overflow-y-auto pr-1">
                    {detailData.products.length === 0 ? (
                      <p className="rounded-xl border border-slate-200 bg-slate-50 py-6 text-center text-slate-500">
                        Seller này chưa đăng sản phẩm nào.
                      </p>
                    ) : (
                      detailData.products.map((prod) => (
                        <div
                          key={prod.id}
                          className="space-y-2 rounded-xl border border-slate-200 bg-slate-50 p-3"
                        >
                          <div className="flex flex-wrap items-start justify-between gap-2">
                            <div className="min-w-0">
                              <p className="font-semibold text-slate-900">{prod.name}</p>
                              <p className="mt-0.5 text-[11px] text-slate-500 tabular-nums">
                                <span className="font-mono font-semibold text-[#1447E6]">
                                  {prod.price.toLocaleString("vi-VN")} ₫
                                </span>
                                {" · "}
                                {prod.productMode === "paid_auto" ? "Tự động" : "Thủ công"}
                                {" · Đã bán "}
                                {prod.soldCount}
                                {" · "}
                                {prod.isVisible && prod.isOnSale ? "Đang mở bán" : "Đang ẩn"}
                              </p>
                              {prod.rejectionReason && (
                                <p className="mt-0.5 text-[11px] text-rose-700">
                                  Lý do từ chối: {prod.rejectionReason}
                                </p>
                              )}
                            </div>

                            <div className="flex flex-wrap items-center gap-1.5">
                              <span
                                className={`rounded-full border px-2 py-0.5 text-[10px] font-medium ${
                                  prod.approvalStatus === "approved"
                                    ? "border-emerald-200 bg-emerald-500/15 text-emerald-700"
                                    : prod.approvalStatus === "rejected"
                                      ? "border-rose-200 bg-rose-500/15 text-rose-700"
                                      : "border-amber-200 bg-amber-500/15 text-amber-800"
                                }`}
                              >
                                {prod.approvalStatus === "approved"
                                  ? "Đã duyệt"
                                  : prod.approvalStatus === "rejected"
                                    ? "Từ chối"
                                    : "Chờ duyệt"}
                              </span>

                              {canProducts && prod.approvalStatus !== "approved" && (
                                <button
                                  type="button"
                                  disabled={isPending}
                                  onClick={() =>
                                    handleReviewSellerProduct(prod.id, "approve")
                                  }
                                  className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-2.5 py-1 font-semibold text-white hover:bg-emerald-500 disabled:opacity-50"
                                >
                                  <Check className="h-3 w-3" />
                                  <span>Duyệt</span>
                                </button>
                              )}
                              {canProducts && prod.approvalStatus !== "rejected" && (
                                <button
                                  type="button"
                                  disabled={isPending}
                                  onClick={() => {
                                    setRejectProductId(prod.id);
                                    setRejectProductReason("");
                                  }}
                                  className="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-white px-2.5 py-1 font-medium text-rose-700 hover:bg-rose-50"
                                >
                                  <XCircle className="h-3 w-3" />
                                  <span>Từ chối</span>
                                </button>
                              )}
                            </div>
                          </div>

                          {rejectProductId === prod.id && (
                            <div className="flex flex-wrap items-center gap-2 border-t border-slate-200 pt-2">
                              <input
                                type="text"
                                value={rejectProductReason}
                                onChange={(e) => setRejectProductReason(e.target.value)}
                                placeholder="Nhập lý do từ chối (tối thiểu 3 ký tự)..."
                                className="flex-1 rounded-lg border border-rose-200 bg-white px-2.5 py-1 text-slate-900"
                              />
                              <button
                                type="button"
                                disabled={
                                  isPending || rejectProductReason.trim().length < 3
                                }
                                onClick={() =>
                                  handleReviewSellerProduct(
                                    prod.id,
                                    "reject",
                                    rejectProductReason.trim()
                                  )
                                }
                                className="rounded-lg bg-rose-600 px-3 py-1 font-semibold text-white disabled:opacity-50"
                              >
                                Gửi từ chối
                              </button>
                              <button
                                type="button"
                                onClick={() => setRejectProductId(null)}
                                className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-slate-600"
                              >
                                Hủy
                              </button>
                            </div>
                          )}
                        </div>
                      ))
                    )}
                  </div>
                )}

                {/* Tab 3: Seller Orders */}
                {detailTab === "orders" && (() => {
                  const unsettledOrderIds = isOwnerAdmin
                    ? detailData.orders
                        .filter(
                          (ord) =>
                            ord.status === "completed" &&
                            ord.settlementStatus === "pending_admin_review"
                        )
                        .map((ord) => ord.id)
                    : [];

                  return (
                  <div className="max-h-96 space-y-2 overflow-y-auto pr-1">
                    {isOwnerAdmin && unsettledOrderIds.length > 0 && (
                      <div
                        data-testid="seller-360-inline-payout-bar"
                        className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-200 bg-amber-50/80 p-3 dark:border-amber-500/35 dark:bg-amber-500/15"
                      >
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="font-semibold text-amber-900 dark:text-amber-200">
                            {unsettledOrderIds.length} đơn chưa quyết toán
                          </span>
                          {[100, 90, 85, 80].map((pct) => (
                            <button
                              key={pct}
                              type="button"
                              aria-pressed={inlinePayoutPercent === pct}
                              onClick={() => setInlinePayoutPercent(pct)}
                              className={`rounded-md border px-2 py-0.5 font-mono text-[10.5px] font-semibold ${
                                inlinePayoutPercent === pct
                                  ? "border-[#1447E6] bg-[#1447E6] text-white"
                                  : "border-amber-200 bg-white text-slate-700"
                              }`}
                            >
                              {pct}%
                            </button>
                          ))}
                        </div>
                        <button
                          type="button"
                          disabled={isPending}
                          onClick={() => handleInlineSettleOrders(unsettledOrderIds)}
                          className="inline-flex min-h-8 items-center gap-1 rounded-lg bg-emerald-600 px-3 py-1 font-semibold text-white hover:bg-emerald-500 disabled:opacity-50"
                        >
                          <Coins className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>Quyết toán tất cả ({inlinePayoutPercent}%)</span>
                        </button>
                      </div>
                    )}

                    {detailData.orders.length === 0 ? (
                      <p className="rounded-xl border border-slate-200 bg-slate-50 py-6 text-center text-slate-500">
                        Chưa có đơn hàng nào phát sinh cho Seller này.
                      </p>
                    ) : (
                      detailData.orders.map((ord) => {
                        const canSettleThis =
                          isOwnerAdmin &&
                          ord.status === "completed" &&
                          ord.settlementStatus === "pending_admin_review";
                        return (
                        <div
                          key={ord.id}
                          className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50 p-3"
                        >
                          <div className="min-w-0">
                            <p className="font-mono font-semibold text-slate-900">
                              {ord.orderCode}
                            </p>
                            <p className="text-[11px] text-slate-600">
                              {ord.productName} ×{ord.quantity} ·{" "}
                              {formatShortVnTime(ord.completedAt ?? ord.createdAt)}
                            </p>
                          </div>
                          <div className="flex items-center gap-2.5 text-right">
                            <div>
                              {isOwnerAdmin && (
                                <p className="font-mono font-semibold text-[#1447E6] tabular-nums">
                                  {ord.totalAmount.toLocaleString("vi-VN")} ₫
                                </p>
                              )}
                              <p className="text-[10px] text-slate-500">
                                {ord.status === "completed"
                                  ? isOwnerAdmin
                                    ? ord.settlementStatus === "settled"
                                      ? `Đã cộng +${(ord.settledAmount ?? ord.totalAmount).toLocaleString("vi-VN")} ₫`
                                      : "Chờ Admin cộng tiền"
                                    : "Hoàn tất"
                                  : ord.status === "refunded"
                                    ? "Đã hoàn tiền"
                                    : "Đang xử lý / Chờ giao"}
                              </p>
                            </div>
                            {canSettleThis && (
                              <button
                                type="button"
                                disabled={isPending}
                                onClick={() => handleInlineSettleOrders([ord.id])}
                                className="inline-flex min-h-8 shrink-0 items-center gap-1 rounded-lg bg-emerald-600 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-emerald-500 disabled:opacity-50"
                              >
                                <Check className="h-3 w-3" aria-hidden="true" />
                                <span>Cộng tiền</span>
                              </button>
                            )}
                          </div>
                        </div>
                        );
                      })
                    )}
                  </div>
                  );
                })()}

                {/* Tab 4: Seller Coupons */}
                {detailTab === "coupons" && (
                  <div className="max-h-96 space-y-2 overflow-y-auto pr-1">
                    {detailData.coupons.length === 0 ? (
                      <p className="rounded-xl border border-slate-200 bg-slate-50 py-6 text-center text-slate-500">
                        Seller này chưa tạo mã giảm giá nào.
                      </p>
                    ) : (
                      detailData.coupons.map((c) => (
                        <div
                          key={c.id}
                          className="flex items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50 p-3"
                        >
                          <div>
                            <p className="font-mono font-bold text-slate-900">{c.code}</p>
                            <p className="text-[11px] text-slate-500">
                              Giảm{" "}
                              {c.discountType === "percent"
                                ? `${c.discountValue}%`
                                : `${c.discountValue.toLocaleString("vi-VN")} ₫`}{" "}
                              · Đã dùng {c.usedCount}
                              {c.maxUses !== null ? `/${c.maxUses}` : ""}
                            </p>
                          </div>
                          <span
                            className={`rounded-full border px-2 py-0.5 text-[10px] font-medium ${
                              c.isActive
                                ? "border-emerald-200 bg-emerald-500/15 text-emerald-700"
                                : "border-slate-200 bg-slate-200/70 text-slate-600"
                            }`}
                          >
                            {c.isActive ? "Đang bật" : "Đã tắt"}
                          </span>
                        </div>
                      ))
                    )}
                  </div>
                )}
              </>
            ) : null}
          </div>
        )}
      </AdminDialog>
    </section>
  );
}
