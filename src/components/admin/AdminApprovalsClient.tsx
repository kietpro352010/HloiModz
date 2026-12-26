"use client";

import {
  CheckCircle2,
  ClipboardCheck,
  Clock,
  KeyRound,
  Lock,
  Package,
  ShieldCheck,
  ShoppingBag,
  Sparkles,
  Wallet,
  XCircle,
} from "lucide-react";
import { useRouter } from "next/navigation";
import { useMemo, useState, useTransition } from "react";
import {
  cancelOwnStaffChangeRequestAction,
  reviewStaffChangeRequestAction,
  saveStaffApprovalPolicyAction,
} from "@/app/admin/approvals/actions";
import { AdminFeedbackBanner } from "@/components/admin/AdminFeedbackBanner";
import type { Json } from "@/lib/supabase/types";
import type { StaffApprovalPolicy } from "@/lib/validation/settings";

export interface StaffApprovalQueueItem {
  id: string;
  requesterId: string;
  requesterHandle: string;
  category: "key_pool" | "product" | "order_delivery" | "money_request";
  actionType: string;
  actionLabel: string;
  targetType: string;
  targetId: string | null;
  title: string;
  payload: Json;
  requesterNote: string;
  status: "pending" | "processing" | "approved" | "rejected" | "cancelled";
  reviewerHandle: string | null;
  reviewedAt: string | null;
  reviewNote: string | null;
  createdAt: string;
}

interface AdminApprovalsClientProps {
  isOwnerAdmin: boolean;
  currentUserId: string;
  initialPolicy: StaffApprovalPolicy;
  requests: StaffApprovalQueueItem[];
}

const CATEGORY_META = {
  key_pool: {
    label: "Kho Key & Acc",
    icon: KeyRound,
    badgeCls: "border-emerald-200 bg-emerald-500/15 text-emerald-700",
  },
  product: {
    label: "Sản phẩm & Giá",
    icon: Package,
    badgeCls: "border-blue-200 bg-blue-500/15 text-[#1447E6]",
  },
  order_delivery: {
    label: "Bàn giao đơn",
    icon: ShoppingBag,
    badgeCls: "border-sky-200 bg-sky-500/15 text-sky-700",
  },
  money_request: {
    label: "Tiền & Ví (Bắt buộc duyệt)",
    icon: Wallet,
    badgeCls: "border-amber-300 bg-amber-500/15 text-amber-800",
  },
} as const;

const STATUS_BADGE = {
  pending: "border-amber-300 bg-amber-500/15 text-amber-800",
  processing: "border-sky-200 bg-sky-500/15 text-sky-700",
  approved: "border-emerald-200 bg-emerald-500/15 text-emerald-700",
  rejected: "border-rose-200 bg-rose-500/15 text-rose-700",
  cancelled: "border-slate-200 bg-slate-100 text-slate-600",
} as const;

const STATUS_LABEL = {
  pending: "Chờ Admin duyệt",
  processing: "Đang thực thi",
  approved: "Đã duyệt",
  rejected: "Từ chối",
  cancelled: "Đã hủy",
} as const;

function formatVnDate(iso: string | null): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return new Intl.DateTimeFormat("vi-VN", {
    dateStyle: "short",
    timeStyle: "short",
    timeZone: "Asia/Ho_Chi_Minh",
  }).format(d);
}

function summarizePayload(payload: Json, isOwnerAdmin: boolean): string[] {
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
    return [];
  }
  const rec = payload as Record<string, unknown>;
  const lines: string[] = [];

  if (Array.isArray(rec.keys)) {
    const cleanKeys = rec.keys.filter((k): k is string => typeof k === "string" && k.trim().length > 0);
    lines.push(`Số lượng mã/Acc gửi nạp: ${cleanKeys.length} dòng`);
    const preview = cleanKeys.slice(0, 3).map((k) => {
      const t = k.trim();
      if (isOwnerAdmin) return t.length > 48 ? `${t.slice(0, 48)}…` : t;
      return t.length <= 6 ? `${t.slice(0, 2)}••••` : `${t.slice(0, 4)}••••${t.slice(-2)}`;
    });
    if (preview.length > 0) {
      lines.push(`Mẫu dữ liệu: ${preview.join(" | ")}`);
    }
  }
  if (typeof rec.amount === "number") {
    lines.push(`Số tiền: ${rec.amount > 0 ? "+" : ""}${rec.amount.toLocaleString("vi-VN")} ₫`);
  }
  if (typeof rec.actualCardValue === "number" && rec.actualCardValue > 0) {
    lines.push(`Mệnh giá thẻ thực tế đề xuất: ${rec.actualCardValue.toLocaleString("vi-VN")} ₫`);
  }
  if (typeof rec.price === "number") {
    lines.push(`Giá đề xuất: ${rec.price.toLocaleString("vi-VN")} ₫`);
  }
  if (typeof rec.stock_limit === "number") {
    lines.push(`Giới hạn tồn kho: ${rec.stock_limit}`);
  }
  if (typeof rec.deliveryNote === "string" && rec.deliveryNote.trim()) {
    lines.push(`Nội dung bàn giao: ${rec.deliveryNote.trim().slice(0, 180)}`);
  }
  if (typeof rec.reason === "string" && rec.reason.trim()) {
    lines.push(`Lý do: ${rec.reason.trim().slice(0, 180)}`);
  }
  if (typeof rec.name === "string" && rec.name.trim()) {
    lines.push(`Tên mục: ${rec.name.trim()}`);
  }
  if (rec.dbPayload && typeof rec.dbPayload === "object" && !Array.isArray(rec.dbPayload)) {
    const dbP = rec.dbPayload as Record<string, unknown>;
    if (typeof dbP.name === "string") lines.push(`Sản phẩm: ${dbP.name}`);
    if (typeof dbP.price === "number") {
      lines.push(`Giá bán: ${dbP.price.toLocaleString("vi-VN")} ₫`);
    }
    if (typeof dbP.variant_group === "string" && dbP.variant_group) {
      lines.push(`Nhóm sản phẩm: ${dbP.variant_group}`);
    }
  }
  return lines;
}

export function AdminApprovalsClient({
  isOwnerAdmin,
  currentUserId,
  initialPolicy,
  requests,
}: AdminApprovalsClientProps) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [policy, setPolicy] = useState<StaffApprovalPolicy>(initialPolicy);
  const [statusFilter, setStatusFilter] = useState<"pending" | "all" | "history">("pending");
  const [categoryFilter, setCategoryFilter] = useState<string>("all");
  const [reviewNotes, setReviewNotes] = useState<Record<string, string>>({});
  const [feedback, setFeedback] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

  const pendingCount = useMemo(
    () => requests.filter((r) => r.status === "pending").length,
    [requests]
  );

  const filteredRequests = useMemo(() => {
    return requests.filter((r) => {
      if (statusFilter === "pending" && r.status !== "pending") return false;
      if (statusFilter === "history" && r.status === "pending") return false;
      if (categoryFilter !== "all" && r.category !== categoryFilter) return false;
      return true;
    });
  }, [requests, statusFilter, categoryFilter]);

  const handleTogglePolicy = (
    key: keyof StaffApprovalPolicy,
    nextVal: "manual" | "auto"
  ) => {
    if (!isOwnerAdmin) return;
    const nextPolicy: StaffApprovalPolicy = { ...policy, [key]: nextVal };
    setPolicy(nextPolicy);
    setFeedback(null);
    startTransition(async () => {
      const res = await saveStaffApprovalPolicyAction(nextPolicy);
      setFeedback({ type: res.ok ? "success" : "error", text: res.message });
      if (!res.ok) {
        setPolicy(policy);
      } else {
        router.refresh();
      }
    });
  };

  const handleReview = (requestId: string, decision: "approve" | "reject") => {
    if (!isOwnerAdmin) return;
    setFeedback(null);
    startTransition(async () => {
      const res = await reviewStaffChangeRequestAction({
        requestId,
        decision,
        reviewNote: reviewNotes[requestId] ?? "",
      });
      setFeedback({ type: res.ok ? "success" : "error", text: res.message });
      if (res.ok) {
        router.refresh();
      }
    });
  };

  const handleCancelOwn = (requestId: string) => {
    setFeedback(null);
    startTransition(async () => {
      const res = await cancelOwnStaffChangeRequestAction(requestId);
      setFeedback({ type: res.ok ? "success" : "error", text: res.message });
      if (res.ok) {
        router.refresh();
      }
    });
  };

  const policyCards: Array<{
    key: keyof StaffApprovalPolicy;
    title: string;
    desc: string;
    icon: typeof KeyRound;
  }> = [
    {
      key: "key_pool_mode",
      title: "Kho Key & Nhập Acc Random",
      desc: "Tạo/sửa kho key, nạp hoặc dọn danh sách Acc Random & Key tự động.",
      icon: KeyRound,
    },
    {
      key: "product_mode",
      title: "Sản phẩm & Giá bán",
      desc: "Thêm mới, chỉnh sửa mô tả/giá bán hoặc bật tắt trạng thái sản phẩm.",
      icon: Package,
    },
    {
      key: "order_delivery_mode",
      title: "Bàn giao đơn thủ công",
      desc: "Chốt giao hàng & hoàn tất các đơn cày thuê / Robux / vật phẩm.",
      icon: ShoppingBag,
    },
  ];

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-[#1447E6]/30 bg-[#1447E6]/15">
            <ClipboardCheck className="h-5 w-5 text-[#1447E6]" />
          </div>
          <div>
            <h1 className="text-xl font-bold tracking-tight text-slate-900 sm:text-2xl">
              {isOwnerAdmin ? "Kiểm duyệt Quản trị viên" : "Đề xuất chờ Admin duyệt"}
            </h1>
            <p className="text-xs text-slate-500">
              {isOwnerAdmin
                ? "Bật chế độ Duyệt tay hoặc Tự động cho từng nhóm quyền của Quản trị viên và duyệt các đề xuất đang chờ."
                : "Theo dõi toàn bộ đề xuất bạn đã gửi lên Chủ cửa hàng (Admin) và trạng thái áp dụng hiện tại."}
            </p>
          </div>
        </div>

        <span
          className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-semibold ${
            pendingCount > 0
              ? "border-amber-300 bg-amber-500/15 text-amber-800"
              : "border-emerald-200 bg-emerald-500/15 text-emerald-700"
          }`}
        >
          <Clock className="h-3.5 w-3.5" />
          <span>{pendingCount} đề xuất chờ duyệt</span>
        </span>
      </div>

      <AdminFeedbackBanner
        feedback={feedback}
        onDismiss={() => setFeedback(null)}
      />

      {/* Policy Mode Controls */}
      <section
        aria-label="Chế độ duyệt Quản trị viên"
        className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4 sm:p-5"
      >
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-3">
          <div className="flex items-center gap-2">
            <ShieldCheck className="h-4 w-4 text-[#1447E6]" />
            <h2 className="text-sm font-bold text-slate-900">
              Chế độ vận hành cho Quản trị viên (Thủ công / Tự động)
            </h2>
          </div>
          <span className="text-[11px] text-slate-500">
            {isOwnerAdmin
              ? "Chạm để chuyển chế độ tức thì (áp dụng ngay lập tức)"
              : "Chỉ Chủ cửa hàng (Admin) mới được thay đổi chế độ này"}
          </span>
        </div>

        <div className="grid gap-3 md:grid-cols-3">
          {policyCards.map((item) => {
            const Icon = item.icon;
            const currentMode = policy[item.key];
            const isAuto = currentMode === "auto";
            return (
              <div
                key={item.key}
                data-testid={`policy-card-${item.key}`}
                className="flex flex-col justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50 p-3.5"
              >
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-900">
                      <Icon className="h-4 w-4 text-[#1447E6]" />
                      {item.title}
                    </span>
                    <span
                      className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold ${
                        isAuto
                          ? "border-emerald-200 bg-emerald-500/15 text-emerald-700"
                          : "border-amber-300 bg-amber-500/15 text-amber-800"
                      }`}
                    >
                      {isAuto ? "Tự động" : "Chờ duyệt"}
                    </span>
                  </div>
                  <p className="mt-1.5 text-[11px] leading-relaxed text-slate-500">
                    {item.desc}
                  </p>
                </div>

                {isOwnerAdmin ? (
                  <div className="grid grid-cols-2 gap-1.5 rounded-lg border border-slate-200 bg-white p-1">
                    <button
                      type="button"
                      disabled={isPending}
                      onClick={() => handleTogglePolicy(item.key, "manual")}
                      className={`min-h-8 rounded-md px-2 text-[11px] font-semibold transition ${
                        !isAuto
                          ? "bg-amber-500 text-white shadow-xs"
                          : "text-slate-600 hover:bg-slate-100"
                      }`}
                    >
                      Chờ Admin duyệt
                    </button>
                    <button
                      type="button"
                      disabled={isPending}
                      onClick={() => handleTogglePolicy(item.key, "auto")}
                      className={`min-h-8 rounded-md px-2 text-[11px] font-semibold transition ${
                        isAuto
                          ? "bg-emerald-600 text-white shadow-xs"
                          : "text-slate-600 hover:bg-slate-100"
                      }`}
                    >
                      Tự động (Auto)
                    </button>
                  </div>
                ) : (
                  <div className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] text-slate-600">
                    Hiện tại:{" "}
                    <strong className={isAuto ? "text-emerald-700" : "text-amber-800"}>
                      {isAuto ? "Tự động áp dụng ngay" : "Gửi chờ Admin duyệt"}
                    </strong>
                  </div>
                )}
              </div>
            );
          })}
        </div>

        {/* Permanently Locked Domains Banner */}
        <div className="flex flex-wrap items-start gap-2.5 rounded-xl border border-rose-200 bg-rose-50/70 px-3.5 py-2.5 text-xs text-rose-900">
          <Lock className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
          <div className="min-w-0 leading-relaxed">
            <strong>Khóa cứng vĩnh viễn cho Admin (không có chế độ Auto):</strong>{" "}
            Toàn bộ thao tác <strong>Tiền &amp; Ví</strong> (duyệt nạp VietQR, duyệt thẻ cào, đối soát lệch, hoàn tiền đơn, cộng/trừ ví) và <strong>Thiết lập cứng cửa hàng</strong> (Cài đặt hệ thống, Giao diện, VietQR, Cổng gạch thẻ, Mã giảm giá, Phân quyền/Khóa/Xóa User, Xóa sản phẩm). Mọi đề xuất tiền từ Quản trị viên đều đi qua hàng đợi bên dưới để Admin xác nhận.
          </div>
        </div>
      </section>

      {/* Queue Filters */}
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex flex-wrap items-center gap-1.5 text-xs">
          {(
            [
              { id: "pending", label: `Đang chờ duyệt (${pendingCount})` },
              { id: "history", label: "Đã xử lý" },
              { id: "all", label: `Tất cả (${requests.length})` },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setStatusFilter(tab.id)}
              className={`min-h-9 rounded-xl border px-3 py-1.5 font-semibold transition ${
                statusFilter === tab.id
                  ? "border-[#1447E6] bg-blue-50 text-[#1447E6]"
                  : "border-slate-200 bg-white text-slate-600 hover:border-slate-300"
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-1.5 text-xs">
          {(
            [
              { id: "all", label: "Mọi nhóm" },
              { id: "money_request", label: "Tiền & Ví" },
              { id: "key_pool", label: "Kho Key & Acc" },
              { id: "product", label: "Sản phẩm" },
              { id: "order_delivery", label: "Bàn giao đơn" },
            ] as const
          ).map((cat) => (
            <button
              key={cat.id}
              type="button"
              onClick={() => setCategoryFilter(cat.id)}
              className={`min-h-8 rounded-lg border px-2.5 py-1 text-[11px] font-medium transition ${
                categoryFilter === cat.id
                  ? "border-slate-900 bg-slate-900 text-white"
                  : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
              }`}
            >
              {cat.label}
            </button>
          ))}
        </div>
      </div>

      {/* Queue List */}
      {filteredRequests.length === 0 ? (
        <div className="rounded-2xl border border-slate-200 bg-white px-6 py-12 text-center">
          <Sparkles className="mx-auto h-8 w-8 text-slate-300" />
          <p className="mt-2 text-sm font-semibold text-slate-800">
            {statusFilter === "pending"
              ? "Không có đề xuất nào đang chờ duyệt."
              : "Chưa có đề xuất nào khớp bộ lọc."}
          </p>
          <p className="mt-1 text-xs text-slate-500">
            Khi Quản trị viên thực hiện thao tác ở chế độ Chờ duyệt hoặc gửi đề xuất tiền, yêu cầu sẽ hiển thị ngay tại đây.
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {filteredRequests.map((req) => {
            const catMeta = CATEGORY_META[req.category];
            const CatIcon = catMeta.icon;
            const summaryLines = summarizePayload(req.payload, isOwnerAdmin);
            const isPendingRow = req.status === "pending";

            return (
              <article
                key={req.id}
                data-testid={`approval-request-${req.id}`}
                className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-xs"
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span
                        className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${catMeta.badgeCls}`}
                      >
                        <CatIcon className="h-3 w-3" />
                        <span>{catMeta.label}</span>
                      </span>
                      <span
                        className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${STATUS_BADGE[req.status]}`}
                      >
                        {STATUS_LABEL[req.status]}
                      </span>
                      <span className="rounded-md bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-600">
                        {req.actionLabel}
                      </span>
                    </div>

                    <h3 className="text-sm font-bold text-slate-900">
                      {req.title}
                    </h3>
                    <p className="text-[11px] text-slate-500">
                      Người gửi:{" "}
                      <strong className="font-mono text-slate-800">
                        @{req.requesterHandle}
                      </strong>{" "}
                      · Lúc {formatVnDate(req.createdAt)}
                      {req.targetId ? ` · ID: ${req.targetId.slice(0, 8)}` : ""}
                    </p>
                  </div>

                  {!isOwnerAdmin && isPendingRow && req.requesterId === currentUserId && (
                    <button
                      type="button"
                      disabled={isPending}
                      onClick={() => handleCancelOwn(req.id)}
                      className="inline-flex min-h-8 items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-3 py-1 text-xs font-semibold text-slate-700 hover:border-rose-300 hover:text-rose-700"
                    >
                      <XCircle className="h-3.5 w-3.5" />
                      <span>Hủy đề xuất</span>
                    </button>
                  )}
                </div>

                {req.requesterNote && (
                  <div className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-700">
                    <strong className="text-slate-900">Ghi chú của QTV:</strong>{" "}
                    {req.requesterNote}
                  </div>
                )}

                {summaryLines.length > 0 && (
                  <ul className="space-y-1 rounded-xl border border-slate-200 bg-slate-50/70 px-3.5 py-2.5 text-xs text-slate-700">
                    {summaryLines.map((line, i) => (
                      <li key={i} className="break-words font-mono text-[11px]">
                        • {line}
                      </li>
                    ))}
                  </ul>
                )}

                {req.reviewNote && !isPendingRow && (
                  <div className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs text-slate-600">
                    <strong className="text-slate-900">
                      Phản hồi Admin
                      {req.reviewerHandle ? ` (@${req.reviewerHandle})` : ""}:
                    </strong>{" "}
                    {req.reviewNote}{" "}
                    {req.reviewedAt ? `(${formatVnDate(req.reviewedAt)})` : ""}
                  </div>
                )}

                {isOwnerAdmin && isPendingRow && (
                  <div className="flex flex-col gap-2 border-t border-slate-200 pt-3 sm:flex-row sm:items-center">
                    <input
                      type="text"
                      value={reviewNotes[req.id] ?? ""}
                      onChange={(e) =>
                        setReviewNotes((prev) => ({
                          ...prev,
                          [req.id]: e.target.value,
                        }))
                      }
                      placeholder="Ghi chú duyệt hoặc lý do từ chối (tùy chọn)..."
                      className="h-9 min-w-0 flex-1 rounded-xl border border-slate-200 bg-slate-50 px-3 text-xs text-slate-900 placeholder:text-slate-400 focus:border-[#1447E6] focus:bg-white focus:outline-none"
                    />
                    <div className="flex shrink-0 items-center gap-2">
                      <button
                        type="button"
                        disabled={isPending}
                        onClick={() => handleReview(req.id, "approve")}
                        className="inline-flex min-h-9 items-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 py-1.5 text-xs font-semibold text-white transition hover:bg-emerald-700 disabled:opacity-60"
                      >
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        <span>Duyệt &amp; Áp dụng</span>
                      </button>
                      <button
                        type="button"
                        disabled={isPending}
                        onClick={() => handleReview(req.id, "reject")}
                        className="inline-flex min-h-9 items-center gap-1.5 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-1.5 text-xs font-semibold text-rose-700 transition hover:bg-rose-100 disabled:opacity-60"
                      >
                        <XCircle className="h-3.5 w-3.5" />
                        <span>Từ chối</span>
                      </button>
                    </div>
                  </div>
                )}
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
