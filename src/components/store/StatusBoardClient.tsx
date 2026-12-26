"use client";

import {
  Activity,
  AlertTriangle,
  ArrowUpRight,
  Download,
  Lock,
  Search,
  Wrench,
} from "lucide-react";
import Link from "next/link";
import { useMemo, useState } from "react";
import type { Category, OperationalStatus, ProductPublic } from "@/lib/supabase/types";
import { resolveEffectiveUnitPriceClient } from "@/lib/utils/credential-format";
import { isFixedAutoProduct } from "@/lib/utils/product-media";

interface StatusBoardClientProps {
  products: ProductPublic[];
  categories: Category[];
}

type StatusFilter = "all" | OperationalStatus;

const STATUS_META: Record<
  OperationalStatus,
  { label: string; badgeClass: string; dotClass: string }
> = {
  working: {
    label: "Hoạt động",
    badgeClass:
      "border-emerald-200 bg-emerald-500/10 text-emerald-700",
    dotClass: "bg-emerald-400",
  },
  updating: {
    label: "Đang cập nhật",
    badgeClass: "border-amber-200 bg-amber-500/15 text-amber-800",
    dotClass: "bg-amber-400",
  },
  maintenance: {
    label: "Bảo trì",
    badgeClass: "border-rose-200 bg-rose-500/15 text-rose-700",
    dotClass: "bg-rose-400",
  },
};

export function StatusBoardClient({
  products,
  categories,
}: StatusBoardClientProps) {
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("all");
  const [categoryId, setCategoryId] = useState<string>("all");
  const [search, setSearch] = useState("");

  const categoryNameById = useMemo(() => {
    const map = new Map<string, string>();
    for (const c of categories) {
      map.set(c.id, c.name);
    }
    return map;
  }, [categories]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return products.filter((item) => {
      const opStatus: OperationalStatus = item.operational_status ?? "working";
      if (statusFilter !== "all" && opStatus !== statusFilter) return false;
      if (categoryId !== "all" && item.category_id !== categoryId) return false;
      if (q) {
        const hay = `${item.name} ${item.variant_label} ${item.version_label}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [products, statusFilter, categoryId, search]);

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 rounded-2xl border border-slate-200 bg-[var(--bg-secondary)] p-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-wrap items-center gap-1.5">
          {(
            [
              { key: "all", label: "Tất cả" },
              { key: "working", label: "Hoạt động" },
              { key: "updating", label: "Đang cập nhật" },
              { key: "maintenance", label: "Bảo trì" },
            ] as const
          ).map((tab) => {
            const active = statusFilter === tab.key;
            return (
              <button
                key={tab.key}
                type="button"
                onClick={() => setStatusFilter(tab.key)}
                className={`rounded-xl border px-3 py-1.5 text-xs font-semibold transition ${
                  active
                    ? "border-[var(--accent-primary)] bg-[var(--accent-primary)]/20 text-[var(--accent-primary)] font-semibold"
                    : "border-slate-200 bg-[var(--bg-primary)] text-slate-600 hover:border-slate-200 hover:text-slate-900"
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>

        <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
          <div className="relative min-w-0 sm:w-56">
            <Search
              className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-slate-500"
              aria-hidden="true"
            />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Tìm gói cày thuê, dịch vụ..."
              className="w-full rounded-xl border border-slate-200 bg-[var(--bg-primary)] py-2 pr-3 pl-8 text-xs text-[var(--text-primary)] placeholder:text-slate-500"
            />
          </div>

          <select
            aria-label="Lọc theo danh mục"
            value={categoryId}
            onChange={(e) => setCategoryId(e.target.value)}
            className="rounded-xl border border-slate-200 bg-[var(--bg-primary)] px-3 py-2 text-xs text-[var(--text-primary)]"
          >
            <option value="all">Tất cả danh mục</option>
            {categories.map((cat) => (
              <option key={cat.id} value={cat.id}>
                {cat.name}
              </option>
            ))}
          </select>
        </div>
      </div>

      {filtered.length === 0 ? (
        <div className="rounded-2xl border border-slate-200 bg-[var(--bg-secondary)] p-8 text-center text-sm text-slate-500">
          Không có dịch vụ nào khớp với bộ lọc hiện tại.
        </div>
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {filtered.map((item) => {
            const opStatus: OperationalStatus =
              item.operational_status ?? "working";
            const meta = STATUS_META[opStatus];
            const catName = item.category_id
              ? categoryNameById.get(item.category_id)
              : null;
            const isFree =
              item.product_mode === "free_link" ||
              item.product_mode === "free_direct";
            const isManual = item.product_mode === "paid_manual";
            const isService = item.product_mode === "service";
            const isFixedAuto = isFixedAutoProduct(item);
            const effectiveUnitPrice = isFree
              ? 0
              : resolveEffectiveUnitPriceClient(item, 1).unitPrice;
            const downloadUrl = item.public_download_url;
            const isExternal = Boolean(
              downloadUrl &&
                (downloadUrl.startsWith("https://") ||
                  downloadUrl.startsWith("http://"))
            );

            return (
              <article
                key={item.id}
                className="flex flex-col justify-between gap-4 rounded-2xl border border-slate-200 bg-[var(--bg-secondary)] p-5"
              >
                <div className="space-y-3">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="min-w-0">
                      <Link
                        href={`/store/${item.slug}`}
                        prefetch={false}
                        className="text-base font-bold text-[var(--text-primary)] transition-colors hover:text-[var(--accent-primary)]"
                      >
                        {item.name}
                      </Link>
                      <div className="mt-1 flex flex-wrap items-center gap-2 text-[11px] text-slate-500">
                        {catName && <span>{catName}</span>}
                        {item.variant_label && (
                          <span className="rounded border border-slate-200 bg-[var(--bg-primary)] px-1.5 py-0.5 text-slate-800">
                            {item.variant_label}
                          </span>
                        )}
                        {item.version_label && (
                          <span className="rounded border border-sky-200 bg-cyan-500/10 px-1.5 py-0.5 font-mono text-sky-700">
                            {item.version_label}
                          </span>
                        )}
                      </div>
                    </div>

                    <span
                      className={`inline-flex shrink-0 items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-semibold ${meta.badgeClass}`}
                    >
                      {opStatus === "maintenance" ? (
                        <Wrench className="h-3 w-3" aria-hidden="true" />
                      ) : opStatus === "updating" ? (
                        <AlertTriangle className="h-3 w-3" aria-hidden="true" />
                      ) : (
                        <Activity className="h-3 w-3" aria-hidden="true" />
                      )}
                      {meta.label}
                    </span>
                  </div>

                  <div className="grid grid-cols-2 gap-2 rounded-xl border border-slate-200 bg-[var(--bg-primary)] p-3 text-xs">
                    <div>
                      <p className="text-[11px] text-slate-500">Kho / Chế độ</p>
                      <p className="mt-0.5 font-semibold text-slate-800 tabular-nums">
                        {opStatus === "maintenance"
                          ? "Khóa tạm"
                          : isFree
                            ? "Miễn phí"
                            : isService
                              ? item.is_on_sale
                                ? item.sla_label?.trim() || "Xử lý thủ công"
                                : "Tạm ngưng"
                              : isManual
                                ? item.is_on_sale
                                  ? "Duyệt tay"
                                  : "Tạm ngưng"
                                : item.in_stock
                                  ? isFixedAuto
                                    ? "Giao tự động"
                                    : `Còn ${item.available_keys} sản phẩm`
                                  : item.allow_preorder
                                    ? "Đặt trước"
                                    : "Hết hàng"}
                      </p>
                    </div>
                    <div>
                      <p className="text-[11px] text-slate-500">Bảo hành &amp; Giá</p>
                      <p className="mt-0.5 font-semibold text-slate-800 tabular-nums">
                        {item.warranty_label
                          ? item.warranty_label
                          : isFree
                            ? "0 ₫"
                            : `${effectiveUnitPrice.toLocaleString("vi-VN")} ₫`}
                      </p>
                    </div>
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 pt-3 text-xs">
                  {downloadUrl ? (
                    isExternal ? (
                      <a
                        href={downloadUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 rounded-xl border border-sky-200 bg-cyan-500/10 px-3 py-1.5 font-semibold text-sky-700 transition hover:bg-cyan-500/20"
                      >
                        <Download className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Tải Loader</span>
                      </a>
                    ) : (
                      <Link
                        href={downloadUrl}
                        className="inline-flex items-center gap-1.5 rounded-xl border border-sky-200 bg-cyan-500/10 px-3 py-1.5 font-semibold text-sky-700 transition hover:bg-cyan-500/20"
                      >
                        <Download className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Tải Loader</span>
                      </Link>
                    )
                  ) : (
                    <span className="inline-flex items-center gap-1 text-[11px] text-slate-500">
                      <Lock className="h-3 w-3 text-slate-500" aria-hidden="true" />
                      {item.download_visibility === "public"
                        ? "Chưa gắn link tải"
                        : "Loader cấp trong hóa đơn"}
                    </span>
                  )}

                  <div className="flex items-center gap-3">
                    <span className="text-[11px] text-slate-500">
                      Cập nhật{" "}
                      {new Date(item.updated_at).toLocaleDateString("vi-VN")}
                    </span>
                    <Link
                      href={`/store/${item.slug}`}
                      prefetch={false}
                      className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-[var(--bg-primary)] px-3 py-1.5 font-semibold text-slate-800 transition hover:border-[var(--accent-primary)]/50 hover:text-slate-900"
                    >
                      <span>Xem gói</span>
                      <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
                    </Link>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
