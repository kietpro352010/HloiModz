import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { OrderInvoiceClient } from "@/components/member/OrderInvoiceClient";
import { ErrorState } from "@/components/shared/ErrorState";
import { PageSectionSkeleton } from "@/components/shared/PageSectionSkeleton";
import { requireUserOrRedirect } from "@/lib/auth/guards";
import { formatAccountHandle } from "@/lib/auth/username";
import { tryCreateClient } from "@/lib/supabase/server";
import type { Json, OrderKeyRow } from "@/lib/supabase/types";
import { mapRpcErrorToVietnamese } from "@/lib/utils/errors";
import {
  signOrderKeysAssets,
  signStructuredDeliveryNoteAssets,
} from "@/lib/utils/private-vault";
import { parseProductSnapshot } from "@/lib/validation/order";

export const metadata: Metadata = {
  title: "Chi tiết hóa đơn",
  description: "Hóa đơn đơn hàng điện tử và danh sách License Key đã mua.",
};

interface OrderDetailPageProps {
  params: Promise<{ code: string }>;
}

function detectHwidLockFromSpecs(specs: Json | null | undefined): boolean {
  if (!specs || typeof specs !== "object" || Array.isArray(specs)) return false;
  const rec = specs as Record<string, Json | undefined>;
  return rec.hwid_lock === true || rec.require_hwid === true;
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

  const snapshot = parseProductSnapshot(order.product_snapshot);
  let resolvedProductSlug: string | null = snapshot.slug ?? null;
  let hwidLockEnabled = false;
  let keys: OrderKeyRow[] = [];
  let keysError: string | null = null;
  let signedDeliveryNote: string | null =
    order.status === "completed" ? order.admin_delivery_note : null;
  let existingReview: {
    id: string;
    rating: number;
    comment: string;
    is_visible: boolean;
    created_at: string;
  } | null = null;

  if (order.status === "completed") {
    const [rpcKeysRes, ownReviewRes, productMetaRes, signedNoteRes] =
      await Promise.all([
        supabase.rpc("get_my_order_keys", { p_order_id: order.id }),
        supabase
          .from("reviews")
          .select("id, rating, comment, is_visible, created_at")
          .eq("product_id", order.product_id)
          .eq("user_id", ctx.userId)
          .maybeSingle(),
        supabase
          .from("products_public")
          .select("slug, product_specs")
          .eq("id", order.product_id)
          .maybeSingle(),
        signStructuredDeliveryNoteAssets(order.admin_delivery_note),
      ]);

    signedDeliveryNote = signedNoteRes;

    if (rpcKeysRes.error) {
      keysError = mapRpcErrorToVietnamese(rpcKeysRes.error);
    } else if (Array.isArray(rpcKeysRes.data)) {
      const soldOnly = rpcKeysRes.data.filter((k) => k.status === "sold");
      keys = await signOrderKeysAssets(soldOnly);
    }

    existingReview = ownReviewRes.data ?? null;
    if (!resolvedProductSlug && productMetaRes.data?.slug) {
      resolvedProductSlug = productMetaRes.data.slug;
    }
    if (productMetaRes.data?.product_specs) {
      hwidLockEnabled = detectHwidLockFromSpecs(
        productMetaRes.data.product_specs
      );
    }
  }

  const safeOrder = {
    ...order,
    admin_delivery_note:
      order.status === "completed" ? signedDeliveryNote : null,
  };

  return (
    <div className="print:max-w-none print:p-0">
      <OrderInvoiceClient
        order={safeOrder}
        buyerEmail={
          ctx.username
            ? `@${ctx.username}`
            : `@${formatAccountHandle({ username: ctx.username, email: ctx.email })}`
        }
        keys={keys}
        keysError={keysError}
        productSlug={resolvedProductSlug}
        existingReview={existingReview}
        hwidLockEnabled={hwidLockEnabled}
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
