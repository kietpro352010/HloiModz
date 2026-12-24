"use client";

import {
  CheckCircle2,
  Pencil,
  Plus,
  Search,
  TicketPercent,
  Trash2,
  X,
} from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import {
  deleteCouponAction,
  toggleCouponActiveAction,
  upsertCouponAction,
} from "@/app/admin/coupons/actions";
import { AdminConfirmDialog, AdminDialog } from "@/components/admin/AdminDialog";
import { AdminFeedbackBanner } from "@/components/admin/AdminFeedbackBanner";
import { PaginationBar } from "@/components/shared/PaginationBar";
import type { Coupon, CouponDiscountType } from "@/lib/supabase/types";
import { DEFAULT_PAGE_SIZE } from "@/lib/utils/pagination";

interface CouponProductOption {
  id: string;
  name: string;
}

interface CouponsAdminClientProps {
  coupons: Coupon[];
  productOptions: CouponProductOption[];
  isSeller?: boolean;
  creatorHandles?: Record<string, string>;
  filterSellerId?: string;
  basePath?: string;
  searchQuery?: string;
  currentPage?: number;
  totalPages?: number;
  totalItems?: number;
}

interface CouponFormState {
  id?: string;
  code: string;
  title: string;
  discount_type: CouponDiscountType;
  discount_value: string;
  max_discount_amount: string;
  min_order_amount: string;
  product_id: string;
  max_uses: string;
  max_uses_per_user: string;
  starts_at: string;
  expires_at: string;
  is_active: boolean;
  is_public_hint: boolean;
}

const EMPTY_FORM: CouponFormState = {
  code: "",
  title: "",
  discount_type: "percent",
  discount_value: "10",
  max_discount_amount: "",
  min_order_amount: "0",
  product_id: "",
  max_uses: "",
  max_uses_per_user: "1",
  starts_at: "",
  expires_at: "",
  is_active: true,
  is_public_hint: false,
};

function toDateTimeLocalInput(iso: string | null): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const offsetMs = 7 * 60 * 60 * 1000;
  const vn = new Date(d.getTime() + offsetMs);
  return vn.toISOString().slice(0, 16);
}

function fromDateTimeLocalInput(value: string): string | null {
  const trimmed = value.trim();
  if (!trimmed) return null;
  if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(trimmed)) {
    return `${trimmed}:00+07:00`;
  }
  return trimmed;
}

export function CouponsAdminClient({
  coupons,
  productOptions,
  isSeller = false,
  creatorHandles = {},
  filterSellerId = "",
  basePath = "/admin/coupons",
  searchQuery = "",
  currentPage = 1,
  totalPages = 1,
  totalItems,
}: CouponsAdminClientProps) {
  const router = useRouter();
  const [modalOpen, setModalOpen] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<Coupon | null>(null);
  const [form, setForm] = useState<CouponFormState>(EMPTY_FORM);
  const [search, setSearch] = useState(searchQuery);
  const [feedback, setFeedback] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);
  const [isPending, startTransition] = useTransition();

  const productNameById = new Map(productOptions.map((p) => [p.id, p.name]));

  const filteredCoupons = coupons.filter((c) => {
    const q = search.trim().toLowerCase();
    if (!q || q === searchQuery.trim().toLowerCase()) return true;
    return (
      c.code.toLowerCase().includes(q) || c.title.toLowerCase().includes(q)
    );
  });

  const handleSearchSubmit = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const trimmed = search.trim();
    const params = new URLSearchParams();
    if (filterSellerId) params.set("sellerId", filterSellerId);
    if (trimmed) params.set("q", trimmed);
    const qs = params.toString();
    startTransition(() => {
      router.push(qs ? `${basePath}?${qs}` : basePath, { scroll: false });
    });
  };

  const openCreate = () => {
    setFeedback(null);
    setForm({
      ...EMPTY_FORM,
      product_id: isSeller ? (productOptions[0]?.id ?? "") : "",
    });
    setModalOpen(true);
  };

  const openEdit = (c: Coupon) => {
    setFeedback(null);
    setForm({
      id: c.id,
      code: c.code,
      title: c.title,
      discount_type: c.discount_type,
      discount_value: String(c.discount_value),
      max_discount_amount:
        typeof c.max_discount_amount === "number"
          ? String(c.max_discount_amount)
          : "",
      min_order_amount: String(c.min_order_amount),
      product_id: c.product_id ?? "",
      max_uses: typeof c.max_uses === "number" ? String(c.max_uses) : "",
      max_uses_per_user: String(c.max_uses_per_user),
      starts_at: toDateTimeLocalInput(c.starts_at),
      expires_at: toDateTimeLocalInput(c.expires_at),
      is_active: c.is_active,
      is_public_hint: c.is_public_hint,
    });
    setModalOpen(true);
  };

  const handleSave = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setFeedback(null);
    const parsedDiscount = Number.parseInt(form.discount_value, 10);
    const parsedMaxDiscount =
      form.discount_type === "percent" && form.max_discount_amount.trim()
        ? Number.parseInt(form.max_discount_amount, 10)
        : null;
    const parsedMinOrder = form.min_order_amount.trim()
      ? Number.parseInt(form.min_order_amount, 10)
      : 0;
    const parsedMaxUses = form.max_uses.trim()
      ? Number.parseInt(form.max_uses, 10)
      : null;
    const parsedMaxPerUser = form.max_uses_per_user.trim()
      ? Number.parseInt(form.max_uses_per_user, 10)
      : 1;

    startTransition(async () => {
      const res = await upsertCouponAction({
        id: form.id,
        code: form.code,
        title: form.title,
        discount_type: form.discount_type,
        discount_value: Number.isFinite(parsedDiscount) ? parsedDiscount : 0,
        max_discount_amount: parsedMaxDiscount,
        min_order_amount: Number.isFinite(parsedMinOrder) ? parsedMinOrder : 0,
        product_id: form.product_id || null,
        max_uses: parsedMaxUses,
        max_uses_per_user: Number.isFinite(parsedMaxPerUser)
          ? parsedMaxPerUser
          : 1,
        is_active: form.is_active,
        is_public_hint: form.is_public_hint,
        starts_at: fromDateTimeLocalInput(form.starts_at),
        expires_at: fromDateTimeLocalInput(form.expires_at),
      });

      setFeedback({ type: res.ok ? "success" : "error", text: res.message });
      if (res.ok) {
        setModalOpen(false);
        router.refresh();
      }
    });
  };

  const handleToggle = (c: Coupon) => {
    setFeedback(null);
    startTransition(async () => {
      const res = await toggleCouponActiveAction(c.id, !c.is_active);
      setFeedback({ type: res.ok ? "success" : "error", text: res.message });
      if (res.ok) router.refresh();
    });
  };

  const handleConfirmDelete = () => {
    if (!deleteTarget) return;
    const target = deleteTarget;
    setFeedback(null);
    startTransition(async () => {
      const res = await deleteCouponAction(target.id);
      setFeedback({ type: res.ok ? "success" : "error", text: res.message });
      setDeleteTarget(null);
      if (res.ok) router.refresh();
    });
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-slate-200 bg-white p-5">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-[#1447E6]/30 bg-[#1447E6]/15">
            <TicketPercent className="h-5 w-5 text-[#1447E6]" aria-hidden="true" />
          </div>
          <div>
            <h1 className="text-xl font-bold text-slate-900">
              Quản lý Mã giảm giá (Coupons)
            </h1>
            <p className="text-xs text-slate-500">
              Cấu hình mã giảm % / tiền cố định, giới hạn lượt dùng và gắn chip gợi ý 1-chạm ở Modal mua hàng.
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={openCreate}
          className="inline-flex items-center gap-2 rounded-xl bg-[var(--accent-solid,#193CB8)] hover:brightness-110 active:scale-[0.98] px-4 py-2.5 text-xs font-semibold text-white transition"
        >
          <Plus className="h-4 w-4" aria-hidden="true" />
          <span>Tạo mã giảm giá</span>
        </button>
      </div>

      {feedback?.type === "error" && !modalOpen && !deleteTarget && (
        <AdminFeedbackBanner
          feedback={feedback}
          onDismiss={() => setFeedback(null)}
        />
      )}
      {feedback?.type === "success" && (
        <div
          role="status"
          aria-live="polite"
          className="pointer-events-auto fixed right-4 bottom-4 z-[100] flex max-w-md items-start gap-2.5 rounded-xl border border-emerald-200 bg-slate-50 px-4 py-3 text-xs font-medium text-emerald-700 shadow-2xl backdrop-blur-md [body:has(dialog[open])_&:not(dialog_*)]:hidden"
        >
          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" />
          <span className="line-clamp-3 leading-relaxed">{feedback.text}</span>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            aria-label="Đóng thông báo"
            className="ml-1 rounded p-0.5 text-slate-500 hover:text-slate-900"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      <div className="rounded-2xl border border-slate-200 bg-white p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <form onSubmit={handleSearchSubmit} className="flex w-full max-w-md items-center gap-2">
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-slate-500" />
              <input
                type="search"
                suppressHydrationWarning
                autoCorrect="off"
                autoCapitalize="none"
                spellCheck={false}
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Tìm theo mã hoặc mô tả..."
                className="w-full rounded-xl border border-slate-200 bg-slate-50 py-2 pr-3.5 pl-8 text-xs text-slate-900 placeholder:text-slate-500"
              />
            </div>
            <button
              type="submit"
              className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-medium text-slate-800 hover:border-slate-200"
            >
              Tìm
            </button>
          </form>
          <span className="text-xs text-slate-500">
            Tổng: {(totalItems ?? filteredCoupons.length).toLocaleString("vi-VN")} mã
          </span>
        </div>

        {filteredCoupons.length === 0 ? (
          <p className="py-8 text-center text-xs text-slate-500">
            Chưa có mã giảm giá nào. Nhấn &ldquo;Tạo mã giảm giá&rdquo; để bắt đầu.
          </p>
        ) : (
          <>
            {/* Mobile Cards (375px) */}
            <div className="space-y-3 md:hidden">
              {filteredCoupons.map((c) => {
                const scopeName = c.product_id
                  ? (productNameById.get(c.product_id) ?? "Sản phẩm riêng")
                  : "Toàn bộ cửa hàng";
                return (
                  <div
                    key={`mob-${c.id}`}
                    className="space-y-2.5 rounded-xl border border-slate-200 bg-slate-50 p-3.5 text-xs"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="space-y-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="rounded border border-blue-200 bg-blue-50 px-2 py-0.5 font-mono font-bold text-[#1447E6]">
                            {c.code}
                          </span>
                          {c.is_public_hint && (
                            <span className="rounded-full border border-sky-200 bg-cyan-500/10 px-2 py-0.5 text-[10px] text-sky-700">
                              Gợi ý công khai
                            </span>
                          )}
                          {!isSeller && c.created_by && creatorHandles[c.created_by] && (
                            <span className="rounded-full border border-blue-200 bg-blue-50 px-2 py-0.5 font-mono text-[10px] text-[#1447E6]">
                              Seller: @{creatorHandles[c.created_by]}
                            </span>
                          )}
                        </div>
                        {c.title && (
                          <p className="text-[11px] text-slate-500">{c.title}</p>
                        )}
                      </div>
                      {(() => {
                        const isExpired =
                          Boolean(c.expires_at) &&
                          Date.parse(c.expires_at!) < Date.now();
                        const isExhausted =
                          typeof c.max_uses === "number" &&
                          c.used_count >= c.max_uses;
                        const label = !c.is_active
                          ? "Tạm dừng"
                          : isExpired
                            ? "Hết hạn"
                            : isExhausted
                              ? "Hết lượt"
                              : "Đang bật";
                        const toneClass = !c.is_active
                          ? "border-slate-500/35 bg-slate-500/10 text-slate-500"
                          : isExpired || isExhausted
                            ? "border-amber-500/35 bg-amber-500/10 text-amber-800 dark:text-amber-300"
                            : "border-emerald-500/35 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300";
                        return (
                          <span
                            className={`shrink-0 whitespace-nowrap rounded-full border px-2 py-0.5 text-[11px] font-medium ${toneClass}`}
                          >
                            {label}
                          </span>
                        );
                      })()}
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2">
                      <div className="font-mono font-semibold text-slate-800 tabular-nums">
                        {c.discount_type === "percent"
                          ? `-${c.discount_value}%${
                              c.max_discount_amount
                                ? ` (tối đa ${c.max_discount_amount.toLocaleString("vi-VN")} ₫)`
                                : ""
                            }`
                          : `-${c.discount_value.toLocaleString("vi-VN")} ₫`}
                      </div>
                      <div className="font-mono text-[11px] text-slate-500 tabular-nums">
                        {c.used_count}/{c.max_uses ?? "∞"} lượt · {c.max_uses_per_user}/người
                      </div>
                    </div>

                    <p className="text-[11px] text-slate-500">
                      Phạm vi: <span className="text-slate-800">{scopeName}</span>
                      {c.min_order_amount > 0
                        ? ` · Đơn từ ${c.min_order_amount.toLocaleString("vi-VN")} ₫`
                        : ""}
                      {c.expires_at
                        ? ` · HSD: ${new Intl.DateTimeFormat("vi-VN", { dateStyle: "short", timeZone: "Asia/Ho_Chi_Minh" }).format(new Date(c.expires_at))}`
                        : ""}
                    </p>

                    <div className="flex flex-wrap items-center justify-end gap-1.5 border-t border-slate-200 pt-2">
                      <button
                        type="button"
                        onClick={() => openEdit(c)}
                        className="inline-flex min-h-9 items-center gap-1 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-slate-800 hover:border-slate-200"
                      >
                        <Pencil className="h-3.5 w-3.5" />
                        <span>Sửa</span>
                      </button>
                      <button
                        type="button"
                        disabled={isPending}
                        onClick={() => handleToggle(c)}
                        className="min-h-9 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-slate-800 hover:border-slate-200"
                      >
                        {c.is_active ? "Tạm dừng" : "Bật"}
                      </button>
                      <button
                        type="button"
                        disabled={isPending}
                        onClick={() => setDeleteTarget(c)}
                        aria-label={`Xóa mã ${c.code}`}
                        className="inline-flex min-h-9 items-center rounded-lg border border-rose-200 bg-red-500/10 px-3 py-1.5 text-rose-700 hover:bg-red-500/20"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Desktop Table */}
            <div className="hidden overflow-x-auto md:block">
            <table className="w-full border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 uppercase text-slate-500">
                  <th scope="col" className="py-2.5 pr-4 font-medium">Mã / Mô tả</th>
                  <th scope="col" className="py-2.5 pr-4 font-medium">Mức giảm</th>
                  <th scope="col" className="py-2.5 pr-4 font-medium">Phạm vi</th>
                  <th scope="col" className="py-2.5 pr-4 font-medium">Lượt dùng</th>
                  <th scope="col" className="py-2.5 pr-4 font-medium">Trạng thái</th>
                  <th scope="col" className="py-2.5 text-right font-medium">Thao tác</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {filteredCoupons.map((c) => {
                  const scopeName = c.product_id
                    ? (productNameById.get(c.product_id) ?? "Sản phẩm riêng")
                    : "Toàn bộ cửa hàng";
                  return (
                    <tr key={c.id} className="align-middle">
                      <td className="py-3 pr-4">
                        <div className="flex items-center gap-2">
                          <span className="rounded border border-blue-200 bg-blue-50 px-2 py-0.5 font-mono font-bold text-[#1447E6]">
                            {c.code}
                          </span>
                          {c.is_public_hint && (
                            <span className="rounded-full border border-sky-200 bg-cyan-500/10 px-2 py-0.5 text-[10px] text-sky-700">
                              Gợi ý công khai
                            </span>
                          )}
                          {!isSeller && c.created_by && creatorHandles[c.created_by] && (
                            <span className="rounded-full border border-blue-200 bg-blue-50 px-2 py-0.5 font-mono text-[10px] text-[#1447E6]">
                              Seller: @{creatorHandles[c.created_by]}
                            </span>
                          )}
                        </div>
                        {c.title && (
                          <p className="mt-1 text-slate-500">{c.title}</p>
                        )}
                      </td>
                      <td className="py-3 pr-4 font-mono text-slate-800 tabular-nums">
                        {c.discount_type === "percent"
                          ? `-${c.discount_value}%${
                              c.max_discount_amount
                                ? ` (tối đa ${c.max_discount_amount.toLocaleString("vi-VN")} ₫)`
                                : ""
                            }`
                          : `-${c.discount_value.toLocaleString("vi-VN")} ₫`}
                        {c.min_order_amount > 0 && (
                          <p className="text-[11px] text-slate-500">
                            Đơn từ {c.min_order_amount.toLocaleString("vi-VN")} ₫
                          </p>
                        )}
                      </td>
                      <td className="py-3 pr-4 text-slate-600">{scopeName}</td>
                      <td className="py-3 pr-4 font-mono text-slate-600 tabular-nums">
                        {c.used_count} / {c.max_uses ?? "∞"}
                        <p className="text-[11px] text-slate-500">
                          {c.max_uses_per_user}/người
                        </p>
                      </td>
                      <td className="py-3 pr-4">
                        {(() => {
                          const isExpired =
                            Boolean(c.expires_at) &&
                            Date.parse(c.expires_at!) < Date.now();
                          const isExhausted =
                            typeof c.max_uses === "number" &&
                            c.used_count >= c.max_uses;
                          const label = !c.is_active
                            ? "Tạm dừng"
                            : isExpired
                              ? "Hết hạn"
                              : isExhausted
                                ? "Hết lượt"
                                : "Đang bật";
                          const toneClass = !c.is_active
                            ? "border-slate-500/35 bg-slate-500/10 text-slate-500"
                            : isExpired || isExhausted
                              ? "border-amber-500/35 bg-amber-500/10 text-amber-800 dark:text-amber-300"
                              : "border-emerald-500/35 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300";
                          return (
                            <div className="space-y-1">
                              <span
                                className={`inline-flex whitespace-nowrap rounded-full border px-2 py-0.5 text-[11px] font-medium ${toneClass}`}
                              >
                                {label}
                              </span>
                              {c.expires_at && (
                                <p className="whitespace-nowrap font-mono text-[10.5px] text-slate-500 tabular-nums">
                                  HSD:{" "}
                                  {new Intl.DateTimeFormat("vi-VN", {
                                    dateStyle: "short",
                                    timeZone: "Asia/Ho_Chi_Minh",
                                  }).format(new Date(c.expires_at))}
                                </p>
                              )}
                            </div>
                          );
                        })()}
                      </td>
                      <td className="py-3 text-right">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => openEdit(c)}
                            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-slate-800 hover:border-slate-200"
                          >
                            <Pencil className="h-3.5 w-3.5" />
                            <span>Sửa</span>
                          </button>
                          <button
                            type="button"
                            disabled={isPending}
                            onClick={() => handleToggle(c)}
                            className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-slate-800 hover:border-slate-200"
                          >
                            {c.is_active ? "Tạm dừng" : "Bật"}
                          </button>
                          <button
                            type="button"
                            disabled={isPending}
                            onClick={() => setDeleteTarget(c)}
                            aria-label={`Xóa mã ${c.code}`}
                            className="inline-flex items-center rounded-lg border border-rose-200 bg-red-500/10 px-2.5 py-1.5 text-rose-700 hover:bg-red-500/20"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          </>
        )}

        <PaginationBar
          currentPage={currentPage}
          totalPages={totalPages}
          totalItems={totalItems ?? filteredCoupons.length}
          pageSize={DEFAULT_PAGE_SIZE}
          basePath={basePath}
          queryParams={{
            q: searchQuery || undefined,
            sellerId: filterSellerId || undefined,
          }}
        />
      </div>

      <AdminDialog
        open={modalOpen}
        onClose={() => {
          setModalOpen(false);
          setFeedback((prev) => (prev?.type === "error" ? null : prev));
        }}
        disableBackdropClose={isPending}
        maxWidthClassName="max-w-xl"
        title={form.id ? "Chỉnh sửa mã giảm giá" : "Tạo mã giảm giá mới"}
      >
        <form onSubmit={handleSave} className="space-y-4 text-xs">
          {feedback?.type === "error" && (
            <AdminFeedbackBanner
              feedback={feedback}
              onDismiss={() => setFeedback(null)}
              inlineOnly
            />
          )}
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="space-y-1">
                  <label className="block font-medium text-slate-800">
                    Mã giảm giá * (IN HOA)
                  </label>
                  <input
                    type="text"
                    required
                    minLength={3}
                    maxLength={40}
                    autoCorrect="off"
                    autoCapitalize="none"
                    spellCheck={false}
                    value={form.code}
                    onChange={(e) =>
                      setForm((p) => ({
                        ...p,
                        code: e.target.value.toUpperCase(),
                      }))
                    }
                    placeholder="VD: KET10, SALE50K"
                    className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 font-mono uppercase text-slate-900"
                  />
                </div>

                <div className="space-y-1">
                  <label className="block font-medium text-slate-800">
                    Mô tả ngắn
                  </label>
                  <input
                    type="text"
                    maxLength={120}
                    value={form.title}
                    onChange={(e) =>
                      setForm((p) => ({ ...p, title: e.target.value }))
                    }
                    placeholder="Ưu đãi thành viên mới..."
                    className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-slate-900"
                  />
                </div>
              </div>

              <div className="grid gap-3 sm:grid-cols-3">
                <div className="space-y-1">
                  <label className="block font-medium text-slate-800">
                    Loại giảm giá
                  </label>
                  <select
                    value={form.discount_type}
                    onChange={(e) =>
                      setForm((p) => ({
                        ...p,
                        discount_type: e.target.value as CouponDiscountType,
                      }))
                    }
                    className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-slate-900"
                  >
                    <option value="percent">Theo phần trăm (%)</option>
                    <option value="fixed">Số tiền cố định (VND)</option>
                  </select>
                </div>

                <div className="space-y-1">
                  <label className="block font-medium text-slate-800">
                    Giá trị giảm *
                  </label>
                  <input
                    type="number"
                    required
                    min={1}
                    max={form.discount_type === "percent" ? 100 : 1000000000}
                    value={form.discount_value}
                    onChange={(e) =>
                      setForm((p) => ({ ...p, discount_value: e.target.value }))
                    }
                    className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 font-mono text-slate-900"
                  />
                </div>

                <div className="space-y-1">
                  <label className="block font-medium text-slate-800">
                    Giảm tối đa (VND, nếu %)
                  </label>
                  <input
                    type="number"
                    min={1}
                    disabled={form.discount_type !== "percent"}
                    value={form.max_discount_amount}
                    onChange={(e) =>
                      setForm((p) => ({
                        ...p,
                        max_discount_amount: e.target.value,
                      }))
                    }
                    placeholder="Không giới hạn"
                    className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 font-mono text-slate-900 disabled:opacity-40"
                  />
                </div>
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <div className="space-y-1">
                  <label className="block font-medium text-slate-800">
                    Áp dụng cho sản phẩm {isSeller ? "*" : ""}
                  </label>
                  <select
                    required={isSeller}
                    value={form.product_id}
                    onChange={(e) =>
                      setForm((p) => ({ ...p, product_id: e.target.value }))
                    }
                    className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-slate-900"
                  >
                    {!isSeller ? (
                      <option value="">Toàn bộ sản phẩm trả phí</option>
                    ) : productOptions.length === 0 ? (
                      <option value="">
                        Cần tạo ít nhất 1 sản phẩm trả phí trước
                      </option>
                    ) : null}
                    {productOptions.map((opt) => (
                      <option key={opt.id} value={opt.id}>
                        {opt.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="space-y-1">
                  <label className="block font-medium text-slate-800">
                    Đơn tối thiểu (VND)
                  </label>
                  <input
                    type="number"
                    min={0}
                    value={form.min_order_amount}
                    onChange={(e) =>
                      setForm((p) => ({
                        ...p,
                        min_order_amount: e.target.value,
                      }))
                    }
                    className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 font-mono text-slate-900"
                  />
                </div>
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <div className="space-y-1">
                  <label className="block font-medium text-slate-800">
                    Tổng lượt toàn hệ thống
                  </label>
                  <input
                    type="number"
                    min={1}
                    value={form.max_uses}
                    onChange={(e) =>
                      setForm((p) => ({ ...p, max_uses: e.target.value }))
                    }
                    placeholder="Để trống = Không giới hạn"
                    className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 font-mono text-slate-900"
                  />
                </div>

                <div className="space-y-1">
                  <label className="block font-medium text-slate-800">
                    Tối đa mỗi người dùng
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={100}
                    value={form.max_uses_per_user}
                    onChange={(e) =>
                      setForm((p) => ({
                        ...p,
                        max_uses_per_user: e.target.value,
                      }))
                    }
                    className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 font-mono text-slate-900"
                  />
                </div>
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <div className="space-y-1">
                  <label className="block font-medium text-slate-800">
                    Bắt đầu hiệu lực (GMT+7)
                  </label>
                  <input
                    type="datetime-local"
                    value={form.starts_at}
                    onChange={(e) =>
                      setForm((p) => ({ ...p, starts_at: e.target.value }))
                    }
                    className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 font-mono text-slate-900"
                  />
                </div>
                <div className="space-y-1">
                  <label className="block font-medium text-slate-800">
                    Hết hạn lúc (GMT+7)
                  </label>
                  <input
                    type="datetime-local"
                    value={form.expires_at}
                    onChange={(e) =>
                      setForm((p) => ({ ...p, expires_at: e.target.value }))
                    }
                    className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 font-mono text-slate-900"
                  />
                </div>
              </div>

              <div className="flex flex-wrap gap-4 pt-1">
                <label className="inline-flex items-center gap-2 text-slate-800">
                  <input
                    type="checkbox"
                    checked={form.is_active}
                    onChange={(e) =>
                      setForm((p) => ({ ...p, is_active: e.target.checked }))
                    }
                  />
                  <span>Đang hoạt động</span>
                </label>

                <label className="inline-flex items-center gap-2 text-slate-800">
                  <input
                    type="checkbox"
                    checked={form.is_public_hint}
                    onChange={(e) =>
                      setForm((p) => ({
                        ...p,
                        is_public_hint: e.target.checked,
                      }))
                    }
                  />
                  <span>Hiển thị chip gợi ý 1-chạm ở Modal thanh toán</span>
                </label>
              </div>

              <div className="flex justify-end gap-2 border-t border-slate-200 pt-4">
                <button
                  type="button"
                  onClick={() => {
                    setModalOpen(false);
                    setFeedback((prev) => (prev?.type === "error" ? null : prev));
                  }}
                  className="rounded-xl border border-slate-200 px-4 py-2 text-slate-600"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  disabled={isPending}
                  className="rounded-xl bg-[var(--accent-solid,#193CB8)] hover:brightness-110 active:scale-[0.98] px-5 py-2 font-semibold text-white disabled:opacity-50"
                >
                  {isPending ? "Đang lưu..." : "Lưu mã giảm giá"}
                </button>
              </div>
            </form>
      </AdminDialog>

      <AdminConfirmDialog
        open={Boolean(deleteTarget)}
        onClose={() => {
          setDeleteTarget(null);
          setFeedback((prev) => (prev?.type === "error" ? null : prev));
        }}
        onConfirm={handleConfirmDelete}
        title="Xóa mã giảm giá"
        feedback={feedback?.type === "error" ? feedback : null}
        onDismissFeedback={() => setFeedback(null)}
        description={
          deleteTarget ? (
            <p>
              Bạn có chắc chắn muốn xóa mã giảm giá{" "}
              <strong className="font-mono text-slate-900">{deleteTarget.code}</strong>? Hành động này sẽ được ghi vào nhật ký kiểm toán.
            </p>
          ) : null
        }
        confirmLabel="Xóa mã giảm giá"
        tone="danger"
        isPending={isPending}
      />
    </div>
  );
}
