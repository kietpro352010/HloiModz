"use client";

import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Clock,
  Eye,
  FileText,
  KeyRound,
  LayoutGrid,
  Package,
  ShieldCheck,
  Sparkles,
  Store,
  Tag,
  Wrench,
} from "lucide-react";
import { useState } from "react";
import type { SellerProductApprovalStatus } from "@/lib/auth/roles";
import type {
  OperationalStatus,
  ProductMode,
  ServiceFieldConfig,
  VolumeTierConfig,
} from "@/lib/supabase/types";

export interface ProductPreviewData {
  name: string;
  slug: string;
  categoryName?: string | null;
  shortDescription?: string | null;
  description?: string | null;
  productMode: ProductMode;
  isFixedAuto?: boolean;
  price: number;
  originalPrice?: number | null;
  flashSalePrice?: number | null;
  flashSaleEndsAt?: string | null;
  badgeText?: string | null;
  thumbnailUrl?: string | null;
  galleryUrls?: string[];
  availableKeys?: number;
  stockLimit?: number | null;
  operationalStatus?: OperationalStatus;
  slaLabel?: string | null;
  customSpecs?: Array<{ label: string; value: string }>;
  volumeTiers?: VolumeTierConfig[];
  serviceFields?: ServiceFieldConfig[];
  sellerHandle?: string | null;
  approvalStatus?: SellerProductApprovalStatus;
  rejectionReason?: string | null;
}

interface ProductLivePreviewProps {
  product: ProductPreviewData;
  defaultTab?: "card" | "detail";
}

function resolvePreviewDiscount(
  price: number,
  originalPrice: number | null | undefined,
  flashSalePrice: number | null | undefined,
  flashSaleEndsAt: string | null | undefined,
  nowMs: number
): {
  effectivePrice: number;
  strikePrice: number | null;
  discountPercent: number | null;
  isFlashActive: boolean;
} {
  const safePrice = Math.max(0, Number.isFinite(price) ? price : 0);
  const flashValid =
    typeof flashSalePrice === "number" &&
    flashSalePrice >= 0 &&
    flashSalePrice < safePrice &&
    (!flashSaleEndsAt ||
      (!Number.isNaN(Date.parse(flashSaleEndsAt)) &&
        Date.parse(flashSaleEndsAt) > nowMs));

  if (flashValid && typeof flashSalePrice === "number") {
    const baseStrike =
      typeof originalPrice === "number" && originalPrice > flashSalePrice
        ? originalPrice
        : safePrice;
    const pct =
      baseStrike > flashSalePrice
        ? Math.round(((baseStrike - flashSalePrice) / baseStrike) * 100)
        : null;
    return {
      effectivePrice: flashSalePrice,
      strikePrice: baseStrike > flashSalePrice ? baseStrike : null,
      discountPercent: pct && pct > 0 ? pct : null,
      isFlashActive: true,
    };
  }

  const hasOrig =
    typeof originalPrice === "number" && originalPrice > safePrice;
  const pct = hasOrig
    ? Math.round(((originalPrice! - safePrice) / originalPrice!) * 100)
    : null;
  return {
    effectivePrice: safePrice,
    strikePrice: hasOrig ? originalPrice! : null,
    discountPercent: pct && pct > 0 ? pct : null,
    isFlashActive: false,
  };
}

export function ProductLivePreview({
  product,
  defaultTab = "card",
}: ProductLivePreviewProps) {
  const [viewMode, setViewMode] = useState<"card" | "detail">(defaultTab);
  const [activeImageIdx, setActiveImageIdx] = useState(0);
  const [nowMs] = useState(() => Date.now());

  const isFree =
    product.productMode === "free_link" || product.productMode === "free_direct";
  const isAuto = product.productMode === "paid_auto";
  const modeLabel = isFree
    ? "Miễn phí"
    : isAuto
      ? "Hàng tự động"
      : "Hàng thủ công";

  const images = Array.from(
    new Set(
      [product.thumbnailUrl, ...(product.galleryUrls ?? [])]
        .map((u) => (typeof u === "string" ? u.trim() : ""))
        .filter((u) => u.length > 0 && (u.startsWith("https://") || u.startsWith("/")))
    )
  );
  const safeImageIdx =
    activeImageIdx >= 0 && activeImageIdx < images.length ? activeImageIdx : 0;
  const currentImg = images[safeImageIdx] ?? null;

  const { effectivePrice, strikePrice, discountPercent, isFlashActive } =
    resolvePreviewDiscount(
      product.price,
      product.originalPrice,
      product.flashSalePrice,
      product.flashSaleEndsAt,
      nowMs
    );

  const stockLabel = (() => {
    if (isFree) return "Nhận miễn phí";
    if (isAuto) {
      if (product.isFixedAuto) {
        return typeof product.stockLimit === "number"
          ? `Còn ${product.stockLimit} suất`
          : "Giao tự động tức thì";
      }
      const keys = product.availableKeys ?? 0;
      return keys > 0 ? `Sẵn kho ${keys} mã` : "Đang chờ nạp kho";
    }
    if (typeof product.stockLimit === "number") {
      return product.stockLimit > 0 ? `Còn ${product.stockLimit} suất` : "Tạm hết suất";
    }
    return product.slaLabel?.trim() || "Duyệt & giao thủ công";
  })();

  const statusBadge =
    product.operationalStatus === "maintenance"
      ? { label: "Tạm bảo trì", cls: "border-rose-500/35 bg-rose-500/15 text-rose-200" }
      : product.operationalStatus === "updating"
        ? { label: "Đang cập nhật", cls: "border-amber-500/35 bg-amber-500/15 text-amber-200" }
        : { label: "Hoạt động ổn", cls: "border-emerald-500/35 bg-emerald-500/15 text-emerald-300" };

  const customSpecs = (product.customSpecs ?? []).filter(
    (s) => s.label.trim() && s.value.trim()
  );
  const serviceFields = (product.serviceFields ?? []).filter((f) =>
    f.label.trim()
  );
  const volumeTiers = product.volumeTiers ?? [];

  return (
    <div className="space-y-4">
      {/* Preview Mode Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-white/10 bg-[#09090B] p-2.5 text-xs">
        <div className="flex items-center gap-2 text-zinc-300">
          <Eye className="h-4 w-4 text-violet-300" aria-hidden="true" />
          <span className="font-semibold text-white">
            Xem trước hiển thị ngoài Cửa hàng
          </span>
          {product.approvalStatus === "pending" && (
            <span className="inline-flex items-center gap-1 rounded-full border border-amber-500/35 bg-amber-500/15 px-2 py-0.5 text-[10px] font-semibold text-amber-200">
              <Clock className="h-3 w-3" />
              <span>Chờ Admin duyệt</span>
            </span>
          )}
          {product.approvalStatus === "rejected" && (
            <span className="inline-flex items-center gap-1 rounded-full border border-rose-500/35 bg-rose-500/15 px-2 py-0.5 text-[10px] font-semibold text-rose-200">
              <AlertTriangle className="h-3 w-3" />
              <span>Bị từ chối</span>
            </span>
          )}
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setViewMode("card")}
            className={`inline-flex min-h-8 items-center gap-1.5 rounded-lg border px-2.5 py-1 font-medium transition ${
              viewMode === "card"
                ? "border-[#8B5CF6] bg-[#8B5CF6]/20 text-white"
                : "border-white/10 bg-[#121217] text-zinc-300 hover:border-white/25"
            }`}
          >
            <LayoutGrid className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Thẻ trên Cửa hàng</span>
          </button>
          <button
            type="button"
            onClick={() => setViewMode("detail")}
            className={`inline-flex min-h-8 items-center gap-1.5 rounded-lg border px-2.5 py-1 font-medium transition ${
              viewMode === "detail"
                ? "border-[#8B5CF6] bg-[#8B5CF6]/20 text-white"
                : "border-white/10 bg-[#121217] text-zinc-300 hover:border-white/25"
            }`}
          >
            <FileText className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Trang Chi tiết SP</span>
          </button>
        </div>
      </div>

      {product.approvalStatus === "rejected" && product.rejectionReason && (
        <div className="rounded-xl border border-rose-500/35 bg-rose-500/10 px-3.5 py-2.5 text-xs text-rose-100">
          <strong className="font-semibold text-rose-200">Lý do Admin từ chối: </strong>
          {product.rejectionReason}
        </div>
      )}

      {viewMode === "card" ? (
        <div className="mx-auto max-w-sm">
          <article className="overflow-hidden rounded-2xl border border-white/12 bg-[#121217] shadow-xl">
            <div className="relative aspect-video w-full overflow-hidden border-b border-white/10 bg-[#09090B]">
              {currentImg ? (
                /* eslint-disable-next-line @next/next/no-img-element */
                <img
                  src={currentImg}
                  alt={product.name || "Ảnh sản phẩm"}
                  className="h-full w-full object-cover"
                />
              ) : (
                <div className="flex h-full w-full flex-col items-center justify-center gap-2 text-zinc-500">
                  <Package className="h-7 w-7 opacity-60" aria-hidden="true" />
                  <span className="text-[11px]">Chưa có ảnh xem trước</span>
                </div>
              )}

              <div className="absolute top-2.5 left-2.5 flex flex-wrap gap-1.5">
                {product.badgeText?.trim() && (
                  <span className="rounded-md bg-[#7C3AED] px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-white shadow">
                    {product.badgeText.trim()}
                  </span>
                )}
                {isFlashActive && (
                  <span className="rounded-md bg-rose-500 px-2 py-0.5 text-[10px] font-bold uppercase text-white shadow">
                    Flash Sale
                  </span>
                )}
              </div>

              {discountPercent && (
                <span className="absolute top-2.5 right-2.5 rounded-md border border-emerald-400/40 bg-emerald-500/20 px-2 py-0.5 font-mono text-[10px] font-bold text-emerald-200">
                  -{discountPercent}%
                </span>
              )}
            </div>

            <div className="space-y-3 p-4">
              <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                <span className="inline-flex items-center gap-1 rounded-full border border-white/10 bg-[#09090B] px-2.5 py-0.5 text-zinc-300">
                  {isAuto ? (
                    <KeyRound className="h-3 w-3 text-violet-300" aria-hidden="true" />
                  ) : (
                    <Wrench className="h-3 w-3 text-cyan-300" aria-hidden="true" />
                  )}
                  <span>{modeLabel}</span>
                </span>
                <span className="text-emerald-300">{stockLabel}</span>
              </div>

              <div>
                <p className="text-[11px] font-medium text-zinc-400">
                  {product.categoryName?.trim() || "Sản phẩm số"}
                  {product.sellerHandle ? ` · Đối tác @${product.sellerHandle}` : ""}
                </p>
                <h3 className="mt-1 line-clamp-2 text-base font-bold text-white">
                  {product.name.trim() || "Tên sản phẩm mẫu"}
                </h3>
                {product.shortDescription?.trim() && (
                  <p className="mt-1 line-clamp-2 text-xs leading-relaxed text-zinc-400">
                    {product.shortDescription.trim()}
                  </p>
                )}
              </div>

              <div className="flex items-center justify-between gap-3 border-t border-white/10 pt-3">
                <div>
                  <p className="font-mono text-lg font-bold text-white tabular-nums">
                    {isFree
                      ? "Miễn phí"
                      : `${effectivePrice.toLocaleString("vi-VN")} ₫`}
                  </p>
                  {strikePrice && !isFree && (
                    <p className="font-mono text-[11px] text-zinc-500 line-through tabular-nums">
                      {strikePrice.toLocaleString("vi-VN")} ₫
                    </p>
                  )}
                </div>

                <span className="inline-flex min-h-9 items-center gap-1.5 rounded-xl bg-[#7C3AED] px-3.5 py-2 text-xs font-semibold text-white">
                  <span>{isFree ? "Nhận ngay" : "Mua ngay"}</span>
                  <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                </span>
              </div>
            </div>
          </article>
        </div>
      ) : (
        <div className="grid gap-5 rounded-2xl border border-white/10 bg-[#09090B] p-4 sm:p-5 lg:grid-cols-12">
          {/* Media Column */}
          <div className="space-y-2.5 lg:col-span-5">
            <div className="aspect-video w-full overflow-hidden rounded-xl border border-white/10 bg-[#121217]">
              {currentImg ? (
                /* eslint-disable-next-line @next/next/no-img-element */
                <img
                  src={currentImg}
                  alt={product.name || "Ảnh sản phẩm"}
                  className="h-full w-full object-cover"
                />
              ) : (
                <div className="flex h-full w-full flex-col items-center justify-center gap-2 text-zinc-500">
                  <Package className="h-8 w-8 opacity-60" aria-hidden="true" />
                  <span className="text-xs">Chưa có ảnh sản phẩm</span>
                </div>
              )}
            </div>
            {images.length > 1 && (
              <div className="flex flex-wrap gap-2">
                {images.map((imgUrl, idx) => (
                  <button
                    key={`${imgUrl}-${idx}`}
                    type="button"
                    onClick={() => setActiveImageIdx(idx)}
                    className={`h-12 w-16 overflow-hidden rounded-lg border transition ${
                      idx === safeImageIdx
                        ? "border-[#8B5CF6] ring-1 ring-[#8B5CF6]"
                        : "border-white/10 opacity-70 hover:opacity-100"
                    }`}
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={imgUrl}
                      alt={`Ảnh phụ ${idx + 1}`}
                      className="h-full w-full object-cover"
                    />
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Info Column */}
          <div className="space-y-4 text-xs lg:col-span-7">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1 rounded-full border border-white/10 bg-[#121217] px-2.5 py-1 text-[11px] text-zinc-300">
                <Tag className="h-3 w-3 text-violet-300" aria-hidden="true" />
                <span>{product.categoryName?.trim() || "Sản phẩm số"}</span>
              </span>
              <span
                className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-[11px] font-medium ${statusBadge.cls}`}
              >
                <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
                <span>{statusBadge.label}</span>
              </span>
              {product.sellerHandle && (
                <span className="inline-flex items-center gap-1 rounded-full border border-cyan-500/35 bg-cyan-500/15 px-2.5 py-1 text-[11px] text-cyan-200">
                  <Store className="h-3 w-3" aria-hidden="true" />
                  <span>Cung cấp bởi @{product.sellerHandle}</span>
                </span>
              )}
            </div>

            <div>
              <h3 className="text-lg font-bold text-white sm:text-xl">
                {product.name.trim() || "Tên sản phẩm mẫu"}
              </h3>
              <p className="mt-0.5 font-mono text-[11px] text-zinc-500">
                /store/{product.slug.trim() || "ten-san-pham"}
              </p>
              {product.shortDescription?.trim() && (
                <p className="mt-2 leading-relaxed text-zinc-300">
                  {product.shortDescription.trim()}
                </p>
              )}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-white/10 bg-[#121217] p-3.5">
              <div>
                <p className="text-[11px] text-zinc-400">
                  {isFlashActive ? "Giá ưu đãi Flash Sale" : "Giá bán hiện tại"}
                </p>
                <div className="mt-0.5 flex flex-wrap items-baseline gap-2">
                  <span className="font-mono text-xl font-bold text-[#c084fc] tabular-nums">
                    {isFree
                      ? "Miễn phí"
                      : `${effectivePrice.toLocaleString("vi-VN")} ₫`}
                  </span>
                  {strikePrice && !isFree && (
                    <span className="font-mono text-xs text-zinc-500 line-through tabular-nums">
                      {strikePrice.toLocaleString("vi-VN")} ₫
                    </span>
                  )}
                  {discountPercent && (
                    <span className="rounded bg-emerald-500/15 px-1.5 py-0.5 font-mono text-[10px] font-bold text-emerald-300">
                      -{discountPercent}%
                    </span>
                  )}
                </div>
              </div>

              <div className="text-right">
                <p className="text-[11px] text-zinc-400">{modeLabel}</p>
                <p className="mt-0.5 font-medium text-emerald-300">{stockLabel}</p>
              </div>
            </div>

            {customSpecs.length > 0 && (
              <div className="space-y-1.5">
                <p className="font-semibold text-zinc-200">
                  Thông số sản phẩm ({customSpecs.length})
                </p>
                <div className="grid gap-2 sm:grid-cols-2">
                  {customSpecs.map((spec, idx) => (
                    <div
                      key={`${spec.label}-${idx}`}
                      className="rounded-lg border border-white/10 bg-[#121217] px-3 py-2"
                    >
                      <p className="text-[10px] uppercase text-zinc-400">
                        {spec.label}
                      </p>
                      <p className="mt-0.5 font-medium text-white">{spec.value}</p>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {volumeTiers.length > 0 && !isFree && (
              <div className="space-y-1.5">
                <p className="flex items-center gap-1.5 font-semibold text-zinc-200">
                  <Sparkles className="h-3.5 w-3.5 text-amber-400" aria-hidden="true" />
                  <span>Bảng giá sỉ theo số lượng</span>
                </p>
                <div className="overflow-x-auto rounded-lg border border-white/10 bg-[#121217]">
                  <table className="w-full border-collapse text-left text-[11px]">
                    <thead>
                      <tr className="border-b border-white/10 text-zinc-400">
                        <th scope="col" className="px-3 py-1.5 font-medium">
                          Từ số lượng
                        </th>
                        <th scope="col" className="px-3 py-1.5 font-medium">
                          Đơn giá ưu đãi
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-white/5">
                      {volumeTiers.map((tier, idx) => (
                        <tr key={`${tier.min_qty}-${idx}`}>
                          <td className="px-3 py-1.5 font-mono text-zinc-200">
                            Từ {tier.min_qty} SP
                          </td>
                          <td className="px-3 py-1.5 font-mono font-semibold text-emerald-300 tabular-nums">
                            {tier.unit_price.toLocaleString("vi-VN")} ₫/SP
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {serviceFields.length > 0 && (
              <div className="space-y-1.5 rounded-xl border border-cyan-500/25 bg-cyan-500/5 p-3">
                <p className="font-semibold text-cyan-200">
                  Thông tin khách cần nhập khi đặt mua ({serviceFields.length} trường)
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {serviceFields.map((f) => (
                    <span
                      key={f.id}
                      className="rounded-md border border-cyan-500/30 bg-[#09090B] px-2 py-1 text-[11px] text-cyan-100"
                    >
                      {f.label}
                      {f.required !== false ? " *" : ""}
                    </span>
                  ))}
                </div>
              </div>
            )}

            {product.description?.trim() && (
              <div className="rounded-xl border border-white/10 bg-[#121217] p-3">
                <p className="mb-1 flex items-center gap-1.5 font-semibold text-zinc-200">
                  <ShieldCheck className="h-3.5 w-3.5 text-emerald-400" aria-hidden="true" />
                  <span>Mô tả chi tiết</span>
                </p>
                <p className="line-clamp-5 whitespace-pre-line leading-relaxed text-zinc-300">
                  {product.description.trim()}
                </p>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
