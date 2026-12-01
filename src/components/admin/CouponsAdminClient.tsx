"use client";

import {
  AlertCircle,
  CheckCircle2,
  Pencil,
  Plus,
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
import type { Coupon, CouponDiscountType } from "@/lib/supabase/types";

interface CouponProductOption {
  id: string;
  name: string;
}

interface CouponsAdminClientProps {
  coupons: Coupon[];
  productOptions: CouponProductOption[];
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
  is_public_hint: true,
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
}: CouponsAdminClientProps) {
  const router = useRouter();
  const [modalOpen, setModalOpen] = useState(false);
  const [form, setForm] = useState<CouponFormState>(EMPTY_FORM);
  const [search, setSearch] = useState("");
  const [feedback, setFeedback] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);
  const [isPending, startTransition] = useTransition();

  const productNameById = new Map(productOptions.map((p) => [p.id, p.name]));

  const filteredCoupons = coupons.filter((c) => {
    const q = search.trim().toLowerCase();
    if (!q) return true;
    return (
      c.code.toLowerCase().includes(q) || c.title.toLowerCase().includes(q)
    );
  });

  const openCreate = () => {
    setFeedback(null);
    setForm(EMPTY_FORM);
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
    const parsedMaxDiscount = form.max_discount_amount.trim()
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

  const handleDelete = (c: Coupon) => {
    if (!window.confirm(`Xóa mã giảm giá "${c.code}"?`)) return;
    setFeedback(null);
    startTransition(async () => {
      const res = await deleteCouponAction(c.id);
      setFeedback({ type: res.ok ? "success" : "error", text: res.message });
      if (res.ok) router.refresh();
    });
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-white/10 bg-[#121217] p-5">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-[#8B5CF6]/30 bg-[#8B5CF6]/15">
            <TicketPercent className="h-5 w-5 text-[#8B5CF6]" aria-hidden="true" />
          </div>
          <div>
            <h1 className="text-xl font-bold text-[#FAFAFA]">
              Quản lý Mã giảm giá (Coupons)
            </h1>
            <p className="text-xs text-slate-400">
              Cấu hình mã giảm % / tiền cố định, giới hạn lượt dùng và gắn chip gợi ý 1-chạm ở Modal mua hàng.
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={openCreate}
          className="inline-flex items-center gap-2 rounded-xl bg-[#8B5CF6] hover:brightness-110 active:scale-[0.98] px-4 py-2.5 text-xs font-semibold text-white transition hover:brightness-110"
        >
          <Plus className="h-4 w-4" aria-hidden="true" />
          <span>Tạo mã giảm giá</span>
        </button>
      </div>

      {feedback && (
        <div
          role={feedback.type === "error" ? "alert" : "status"}
          className={`flex items-center gap-2 rounded-xl border p-3.5 text-xs ${
            feedback.type === "success"
              ? "border-emerald-500/35 bg-emerald-500/10 text-emerald-200"
              : "border-rose-500/35 bg-rose-500/10 text-rose-200"
          }`}
        >
          {feedback.type === "success" ? (
            <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400" />
          ) : (
            <AlertCircle className="h-4 w-4 shrink-0 text-rose-400" />
          )}
          <span>{feedback.text}</span>
        </div>
      )}

      <div className="rounded-2xl border border-white/10 bg-[#121217] p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Tìm theo mã hoặc mô tả..."
            className="w-full max-w-sm rounded-xl border border-white/10 bg-[#09090B] px-3.5 py-2 text-xs text-[#FAFAFA] placeholder:text-slate-500"
          />
          <span className="text-xs text-slate-400">
            Tổng: {filteredCoupons.length} mã
          </span>
        </div>

        {filteredCoupons.length === 0 ? (
          <p className="py-8 text-center text-xs text-slate-400">
            Chưa có mã giảm giá nào. Nhấn &ldquo;Tạo mã giảm giá&rdquo; để bắt đầu.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-white/10 uppercase text-slate-400">
                  <th className="py-2.5 pr-4 font-medium">Mã / Mô tả</th>
                  <th className="py-2.5 pr-4 font-medium">Mức giảm</th>
                  <th className="py-2.5 pr-4 font-medium">Phạm vi</th>
                  <th className="py-2.5 pr-4 font-medium">Lượt dùng</th>
                  <th className="py-2.5 pr-4 font-medium">Trạng thái</th>
                  <th className="py-2.5 text-right font-medium">Thao tác</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/5">
                {filteredCoupons.map((c) => {
                  const scopeName = c.product_id
                    ? (productNameById.get(c.product_id) ?? "Sản phẩm riêng")
                    : "Toàn bộ cửa hàng";
                  return (
                    <tr key={c.id} className="align-middle">
                      <td className="py-3 pr-4">
                        <div className="flex items-center gap-2">
                          <span className="rounded border border-violet-500/40 bg-violet-500/15 px-2 py-0.5 font-mono font-bold text-violet-200">
                            {c.code}
                          </span>
                          {c.is_public_hint && (
                            <span className="rounded-full border border-cyan-500/30 bg-cyan-500/10 px-2 py-0.5 text-[10px] text-cyan-200">
                              Gợi ý công khai
                            </span>
                          )}
                        </div>
                        {c.title && (
                          <p className="mt-1 text-slate-400">{c.title}</p>
                        )}
                      </td>
                      <td className="py-3 pr-4 font-mono text-slate-200 tabular-nums">
                        {c.discount_type === "percent"
                          ? `-${c.discount_value}%${
                              c.max_discount_amount
                                ? ` (tối đa ${c.max_discount_amount.toLocaleString("vi-VN")} ₫)`
                                : ""
                            }`
                          : `-${c.discount_value.toLocaleString("vi-VN")} ₫`}
                        {c.min_order_amount > 0 && (
                          <p className="text-[11px] text-slate-400">
                            Đơn từ {c.min_order_amount.toLocaleString("vi-VN")} ₫
                          </p>
                        )}
                      </td>
                      <td className="py-3 pr-4 text-slate-300">{scopeName}</td>
                      <td className="py-3 pr-4 font-mono text-slate-300 tabular-nums">
                        {c.used_count} / {c.max_uses ?? "∞"}
                        <p className="text-[11px] text-slate-500">
                          {c.max_uses_per_user}/người
                        </p>
                      </td>
                      <td className="py-3 pr-4">
                        <span
                          className={`rounded-full border px-2 py-0.5 text-[11px] ${
                            c.is_active
                              ? "border-emerald-500/35 bg-emerald-500/10 text-emerald-300"
                              : "border-slate-500/35 bg-slate-500/10 text-slate-400"
                          }`}
                        >
                          {c.is_active ? "Đang bật" : "Tạm dừng"}
                        </span>
                      </td>
                      <td className="py-3 text-right">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => openEdit(c)}
                            className="inline-flex items-center gap-1 rounded-lg border border-white/10 bg-[#09090B] px-2.5 py-1.5 text-slate-200 hover:border-white/25"
                          >
                            <Pencil className="h-3.5 w-3.5" />
                            <span>Sửa</span>
                          </button>
                          <button
                            type="button"
                            disabled={isPending}
                            onClick={() => handleToggle(c)}
                            className="rounded-lg border border-white/10 bg-[#09090B] px-2.5 py-1.5 text-slate-200 hover:border-white/25"
                          >
                            {c.is_active ? "Tạm dừng" : "Bật"}
                          </button>
                          <button
                            type="button"
                            disabled={isPending}
                            onClick={() => handleDelete(c)}
                            className="inline-flex items-center rounded-lg border border-red-500/30 bg-red-500/10 px-2.5 py-1.5 text-red-300 hover:bg-red-500/20"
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
        )}
      </div>

      {modalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Biểu mẫu mã giảm giá"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
        >
          <div className="max-h-[90vh] w-full max-w-xl overflow-y-auto rounded-2xl border border-white/15 bg-[#121217] p-6 shadow-2xl">
            <div className="flex items-center justify-between border-b border-white/10 pb-3">
              <h2 className="text-base font-bold text-[#FAFAFA]">
                {form.id ? "Chỉnh sửa mã giảm giá" : "Tạo mã giảm giá mới"}
              </h2>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="rounded-lg border border-white/10 p-1.5 text-slate-300 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleSave} className="mt-4 space-y-4 text-xs">
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="space-y-1">
                  <label className="block font-medium text-slate-200">
                    Mã giảm giá * (IN HOA)
                  </label>
                  <input
                    type="text"
                    required
                    minLength={3}
                    maxLength={40}
                    value={form.code}
                    onChange={(e) =>
                      setForm((p) => ({
                        ...p,
                        code: e.target.value.toUpperCase(),
                      }))
                    }
                    placeholder="VD: HLOI10, SALE50K"
                    className="w-full rounded-xl border border-white/10 bg-[#09090B] px-3 py-2 font-mono uppercase text-[#FAFAFA]"
                  />
                </div>

                <div className="space-y-1">
                  <label className="block font-medium text-slate-200">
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
                    className="w-full rounded-xl border border-white/10 bg-[#09090B] px-3 py-2 text-[#FAFAFA]"
                  />
                </div>
              </div>

              <div className="grid gap-3 sm:grid-cols-3">
                <div className="space-y-1">
                  <label className="block font-medium text-slate-200">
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
                    className="w-full rounded-xl border border-white/10 bg-[#09090B] px-3 py-2 text-[#FAFAFA]"
                  >
                    <option value="percent">Theo phần trăm (%)</option>
                    <option value="fixed">Số tiền cố định (VND)</option>
                  </select>
                </div>

                <div className="space-y-1">
                  <label className="block font-medium text-slate-200">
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
                    className="w-full rounded-xl border border-white/10 bg-[#09090B] px-3 py-2 font-mono text-[#FAFAFA]"
                  />
                </div>

                <div className="space-y-1">
                  <label className="block font-medium text-slate-200">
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
                    className="w-full rounded-xl border border-white/10 bg-[#09090B] px-3 py-2 font-mono text-[#FAFAFA] disabled:opacity-40"
                  />
                </div>
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <div className="space-y-1">
                  <label className="block font-medium text-slate-200">
                    Áp dụng cho sản phẩm
                  </label>
                  <select
                    value={form.product_id}
                    onChange={(e) =>
                      setForm((p) => ({ ...p, product_id: e.target.value }))
                    }
                    className="w-full rounded-xl border border-white/10 bg-[#09090B] px-3 py-2 text-[#FAFAFA]"
                  >
                    <option value="">Toàn bộ sản phẩm trả phí</option>
                    {productOptions.map((opt) => (
                      <option key={opt.id} value={opt.id}>
                        {opt.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="space-y-1">
                  <label className="block font-medium text-slate-200">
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
                    className="w-full rounded-xl border border-white/10 bg-[#09090B] px-3 py-2 font-mono text-[#FAFAFA]"
                  />
                </div>
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <div className="space-y-1">
                  <label className="block font-medium text-slate-200">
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
                    className="w-full rounded-xl border border-white/10 bg-[#09090B] px-3 py-2 font-mono text-[#FAFAFA]"
                  />
                </div>

                <div className="space-y-1">
                  <label className="block font-medium text-slate-200">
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
                    className="w-full rounded-xl border border-white/10 bg-[#09090B] px-3 py-2 font-mono text-[#FAFAFA]"
                  />
                </div>
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <div className="space-y-1">
                  <label className="block font-medium text-slate-200">
                    Bắt đầu hiệu lực (GMT+7)
                  </label>
                  <input
                    type="datetime-local"
                    value={form.starts_at}
                    onChange={(e) =>
                      setForm((p) => ({ ...p, starts_at: e.target.value }))
                    }
                    className="w-full rounded-xl border border-white/10 bg-[#09090B] px-3 py-2 font-mono text-[#FAFAFA]"
                  />
                </div>
                <div className="space-y-1">
                  <label className="block font-medium text-slate-200">
                    Hết hạn lúc (GMT+7)
                  </label>
                  <input
                    type="datetime-local"
                    value={form.expires_at}
                    onChange={(e) =>
                      setForm((p) => ({ ...p, expires_at: e.target.value }))
                    }
                    className="w-full rounded-xl border border-white/10 bg-[#09090B] px-3 py-2 font-mono text-[#FAFAFA]"
                  />
                </div>
              </div>

              <div className="flex flex-wrap gap-4 pt-1">
                <label className="inline-flex items-center gap-2 text-slate-200">
                  <input
                    type="checkbox"
                    checked={form.is_active}
                    onChange={(e) =>
                      setForm((p) => ({ ...p, is_active: e.target.checked }))
                    }
                  />
                  <span>Đang hoạt động</span>
                </label>

                <label className="inline-flex items-center gap-2 text-slate-200">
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

              <div className="flex justify-end gap-2 border-t border-white/10 pt-4">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="rounded-xl border border-white/10 px-4 py-2 text-slate-300"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  disabled={isPending}
                  className="rounded-xl bg-[#8B5CF6] hover:brightness-110 active:scale-[0.98] px-5 py-2 font-semibold text-white disabled:opacity-50"
                >
                  {isPending ? "Đang lưu..." : "Lưu mã giảm giá"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
