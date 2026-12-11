"use client";

import {
  ExternalLink,
  Package,
  Search,
  ShoppingBag,
  Store,
  TicketPercent,
  Users,
} from "lucide-react";
import Link from "next/link";
import { useMemo, useState } from "react";

export interface AdminSellerDirectoryRow {
  id: string;
  handle: string;
  fullName: string | null;
  isBanned: boolean;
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

type SellerFilterMode = "all" | "pending_products" | "pending_payout" | "pending_manual";

export function AdminSellersClient({
  sellers,
  isOwnerAdmin,
  canProducts,
  canOrders,
  canUsers,
}: AdminSellersClientProps) {
  const [search, setSearch] = useState("");
  const [filterMode, setFilterMode] = useState<SellerFilterMode>("all");

  const filtered = useMemo(() => {
    const q = search.trim().replace(/^@+/, "").toLowerCase();
    return sellers.filter((s) => {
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
  }, [sellers, search, filterMode]);

  const filterPills: ReadonlyArray<{
    id: SellerFilterMode;
    label: string;
    count: number;
  }> = [
    { id: "all", label: "Tất cả Seller", count: sellers.length },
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

  return (
    <section className="vault-card space-y-4 rounded-2xl p-5">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-3">
        <div>
          <h2 className="text-sm font-bold text-slate-900">
            Danh sách &amp; Hiệu suất từng Đối tác Seller ({sellers.length})
          </h2>
          <p className="text-[11px] text-slate-500">
            Theo dõi toàn bộ sản phẩm, đơn hàng, mã giảm giá, doanh thu và truy cập thẳng kênh vận hành của từng Seller.
          </p>
        </div>

        <div className="relative w-full max-w-xs text-xs">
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

      {/* Filter Pills */}
      <div className="flex flex-wrap items-center gap-1.5 text-xs">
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
                  : "border-slate-200 bg-slate-50 text-slate-600 hover:border-slate-200"
              }`}
            >
              <span>{pill.label}</span>
              <span className="rounded bg-slate-100/80 px-1.5 py-0.5 font-mono text-[10px] tabular-nums text-slate-600">
                {pill.count}
              </span>
            </button>
          );
        })}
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
                    className={`rounded-full border px-2 py-0.5 text-[10px] font-medium ${
                      s.isBanned
                        ? "border-rose-500/35 bg-rose-500/15 text-rose-700 dark:text-rose-300"
                        : "border-emerald-500/35 bg-emerald-500/15 text-emerald-700 dark:text-emerald-300"
                    }`}
                  >
                    {s.isBanned ? "Đang khóa" : "Hoạt động"}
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
                      <Package className="h-3 w-3 text-amber-400" aria-hidden="true" />
                      <span>SP ({s.totalProducts})</span>
                    </Link>
                  )}
                  {canOrders && (
                    <Link
                      href={`/admin/orders?sellerId=${encodeURIComponent(s.id)}`}
                      className="inline-flex min-h-8 items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-slate-800"
                    >
                      <ShoppingBag className="h-3 w-3 text-emerald-400" aria-hidden="true" />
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
                        {s.isBanned && (
                          <span className="rounded-full border border-rose-200 bg-rose-500/15 px-1.5 py-0.5 text-[10px] text-rose-700">
                            Đã khóa
                          </span>
                        )}
                      </div>
                      {s.fullName && (
                        <p className="mt-0.5 text-[11px] text-slate-500">{s.fullName}</p>
                      )}
                      <p className="mt-0.5 text-[10px] text-zinc-500">
                        {s.couponCount} mã giảm giá
                      </p>
                    </td>

                    <td className="py-3 pr-4 align-top font-mono tabular-nums">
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

                    <td className="py-3 pr-4 align-top font-mono tabular-nums">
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
                        <td className="py-3 pr-4 align-top font-mono tabular-nums">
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

                        <td className="py-3 pr-4 align-top font-mono font-semibold text-slate-900 tabular-nums">
                          {s.walletBalance.toLocaleString("vi-VN")} ₫
                        </td>
                      </>
                    )}

                    <td className="py-3 text-right align-top">
                      <div className="inline-flex flex-wrap justify-end gap-1.5">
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
                            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-slate-800 hover:border-slate-200"
                          >
                            <Package className="h-3.5 w-3.5 text-amber-400" aria-hidden="true" />
                            <span>SP</span>
                          </Link>
                        )}
                        {canOrders && (
                          <Link
                            href={`/admin/orders?sellerId=${encodeURIComponent(s.id)}`}
                            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-slate-800 hover:border-slate-200"
                          >
                            <ShoppingBag className="h-3.5 w-3.5 text-emerald-400" aria-hidden="true" />
                            <span>Đơn</span>
                          </Link>
                        )}
                        {canProducts && (
                          <Link
                            href={`/admin/coupons?sellerId=${encodeURIComponent(s.id)}`}
                            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-slate-800 hover:border-slate-200"
                          >
                            <TicketPercent className="h-3.5 w-3.5 text-[#1447E6]" aria-hidden="true" />
                            <span>Mã GG</span>
                          </Link>
                        )}
                        {canUsers && (
                          <Link
                            href={`/admin/users?q=${encodeURIComponent(s.handle)}`}
                            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-slate-800 hover:border-slate-200"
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
    </section>
  );
}
