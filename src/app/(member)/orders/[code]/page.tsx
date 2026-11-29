import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { PageSectionSkeleton } from "@/components/shared/PageSectionSkeleton";
import { OrderInvoiceClient } from "@/components/member/OrderInvoiceClient";
import { ErrorState } from "@/components/shared/ErrorState";
import { requireUserOrRedirect } from "@/lib/auth/guards";
import { tryCreateClient } from "@/lib/supabase/server";
import type { OrderKeyRow } from "@/lib/supabase/types";
import { mapRpcErrorToVietnamese } from "@/lib/utils/errors";

export const metadata: Metadata = {
  title: "Chi tiết hóa đơn",
  description: "Hóa đơn đơn hàng điện tử và danh sách License Key đã mua.",
};

interface OrderDetailPageProps {
  params: Promise<{ code: string }>;
}

async function OrderDetailContent({
  paramsPromise,
}: {
  paramsPromise: Promise<{ code: string }>;
}) {
  const { code } = await paramsPromise;
  let orderCode = "";
  try {
    orderCode = decodeURIComponent(code).trim();
  } catch {
    notFound();
  }
  const [ctx, supabase] = await Promise.all([
    requireUserOrRedirect(`/orders/${encodeURIComponent(orderCode)}`),
    tryCreateClient(),
  ]);

  if (!orderCode) {
    notFound();
  }

  if (!supabase) {
    return (
      <main className="mx-auto max-w-4xl px-4 py-10">
        <ErrorState
          title="Chưa cấu hình cơ sở dữ liệu"
          message="Không thể tải chi tiết đơn hàng do thiếu cấu hình Supabase."
        />
      </main>
    );
  }

  const { data: order, error: orderError } = await supabase
    .from("orders")
    .select("*")
    .eq("order_code", orderCode)
    .eq("user_id", ctx.userId)
    .maybeSingle();

  if (orderError) {
    return (
      <main className="mx-auto max-w-4xl px-4 py-10">
        <ErrorState
          title="Không thể tải hóa đơn"
          message="Đã xảy ra lỗi khi truy vấn thông tin đơn hàng. Vui lòng thử lại sau."
        />
      </main>
    );
  }

  if (!order) {
    notFound();
  }

  let keys: OrderKeyRow[] = [];
  let keysError: string | null = null;

  if (order.status === "completed") {
    const { data: rpcKeys, error: rpcKeysError } = await supabase.rpc(
      "get_my_order_keys",
      { p_order_id: order.id }
    );

    if (rpcKeysError) {
      keysError = mapRpcErrorToVietnamese(rpcKeysError);
    } else if (Array.isArray(rpcKeys)) {
      keys = rpcKeys;
    }
  }

  return (
    <main className="mx-auto max-w-4xl px-4 py-8 sm:py-12 print:max-w-none print:p-0">
      <div className="space-y-6">
        <nav
          aria-label="Điều hướng thành viên"
          className="flex flex-wrap items-center gap-2 text-xs font-medium print:hidden"
        >
          <Link
            href="/account"
            className="rounded-xl border border-white/10 bg-[var(--bg-secondary)] px-3.5 py-2 text-slate-300 transition hover:border-white/25 hover:text-white"
          >
            Tài khoản
          </Link>
          <Link
            href="/deposit"
            className="rounded-xl border border-white/10 bg-[var(--bg-secondary)] px-3.5 py-2 text-slate-300 transition hover:border-white/25 hover:text-white"
          >
            Nạp tiền
          </Link>
          <Link
            href="/transactions"
            className="rounded-xl border border-white/10 bg-[var(--bg-secondary)] px-3.5 py-2 text-slate-300 transition hover:border-white/25 hover:text-white"
          >
            Lịch sử ví
          </Link>
          <Link
            href="/orders"
            className="rounded-xl border border-[var(--accent-primary)]/40 bg-[var(--accent-primary)]/15 px-3.5 py-2 text-[var(--text-primary)]"
          >
            Đơn hàng
          </Link>
          <Link
            href="/store"
            className="rounded-xl border border-white/10 bg-[var(--bg-secondary)] px-3.5 py-2 text-slate-300 transition hover:border-white/25 hover:text-white"
          >
            Cửa hàng
          </Link>
        </nav>

        <OrderInvoiceClient
          order={order}
          buyerEmail={ctx.email}
          keys={keys}
          keysError={keysError}
        />
      </div>
    </main>
  );
}

export default function OrderDetailPage(props: OrderDetailPageProps) {
  return (
    <Suspense
      fallback={
        <PageSectionSkeleton className="mx-auto max-w-4xl px-4 py-8 sm:py-12" />
      }
    >
      <OrderDetailContent paramsPromise={props.params} />
    </Suspense>
  );
}
