import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { PageSectionSkeleton } from "@/components/shared/PageSectionSkeleton";
import { OrderInvoiceClient } from "@/components/member/OrderInvoiceClient";
import { ErrorState } from "@/components/shared/ErrorState";
import { requireUserOrRedirect } from "@/lib/auth/guards";
import { formatAccountHandle } from "@/lib/auth/username";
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
      <div className="space-y-6">
        <ErrorState
          title="Hệ thống tạm thời gián đoạn"
          message="Không thể tải chi tiết đơn hàng lúc này. Vui lòng thử lại sau."
        />
      </div>
    );
  }

  const isUuid =
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
      orderCode
    );
  const { data: order, error: orderError } = await supabase
    .from("orders")
    .select("*")
    .eq(isUuid ? "id" : "order_code", orderCode)
    .eq("user_id", ctx.userId)
    .maybeSingle();

  if (orderError) {
    return (
      <div className="space-y-6">
        <ErrorState
          title="Không thể tải hóa đơn"
          message="Đã xảy ra lỗi khi truy vấn thông tin đơn hàng. Vui lòng thử lại sau."
        />
      </div>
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
    <div className="print:max-w-none print:p-0">
      <OrderInvoiceClient
        order={order}
        buyerEmail={
          ctx.username
            ? `@${ctx.username}`
            : `@${formatAccountHandle({ username: ctx.username, email: ctx.email })}`
        }
        keys={keys}
        keysError={keysError}
      />
    </div>
  );
}

export default function OrderDetailPage(props: OrderDetailPageProps) {
  return (
    <Suspense fallback={<PageSectionSkeleton />}>
      <OrderDetailContent paramsPromise={props.params} />
    </Suspense>
  );
}
