import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { OrderInvoiceClient } from "@/components/member/OrderInvoiceClient";
import { ErrorState } from "@/components/shared/ErrorState";
import { PageSectionSkeleton } from "@/components/shared/PageSectionSkeleton";
import { requireUserOrRedirect } from "@/lib/auth/guards";
import { isProductHwidLockEnabled } from "@/lib/auth/license";
import { formatAccountHandle } from "@/lib/auth/username";
import { tryCreateAdminClient } from "@/lib/supabase/admin";
import { tryCreateClient } from "@/lib/supabase/server";
import type { Json, OrderKeyRow } from "@/lib/supabase/types";
import { mapRpcErrorToVietnamese } from "@/lib/utils/errors";
import {
  signOrderKeysAssets,
  signPrivateVaultAssetUrl,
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

function resolveOrderHwidLockEnabled(
  rawSnapshot: Json | null | undefined,
  liveSpecs?: Json | null | undefined
): boolean {
  if (liveSpecs !== undefined && liveSpecs !== null) {
    return isProductHwidLockEnabled(liveSpecs);
  }
  if (
    !rawSnapshot ||
    typeof rawSnapshot !== "object" ||
    Array.isArray(rawSnapshot)
  ) {
    return false;
  }
  const snapRec = rawSnapshot as Record<string, Json | undefined>;
  if (typeof snapRec.hwid_lock === "boolean") {
    if (snapRec.hwid_lock) return true;
    if (snapRec.product_specs !== undefined) {
      return isProductHwidLockEnabled(snapRec.product_specs);
    }
    return false;
  }
  if (snapRec.hwid_lock_enabled === true) {
    return true;
  }
  if (isProductHwidLockEnabled(snapRec.product_specs)) {
    return true;
  }
  return isProductHwidLockEnabled(snapRec);
}

async function fetchServerSnapshotNowMs(): Promise<number> {
  return Date.now();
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
  const serverNowMs = await fetchServerSnapshotNowMs();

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
  let signedDownloadUrl: string | null =
    order.status === "completed" ? snapshot.download_url : null;
  let existingReview: {
    id: string;
    rating: number;
    comment: string;
    is_visible: boolean;
    created_at: string;
  } | null = null;

  if (order.status === "completed") {
    const [
      rpcKeysRes,
      ownReviewRes,
      productMetaRes,
      signedNoteRes,
      signedDownloadRes,
    ] = await Promise.all([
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
      snapshot.download_url
        ? signPrivateVaultAssetUrl(snapshot.download_url)
        : Promise.resolve(null),
    ]);

    signedDeliveryNote = signedNoteRes;
    signedDownloadUrl = signedDownloadRes;

    if (rpcKeysRes.error) {
      keysError = mapRpcErrorToVietnamese(rpcKeysRes.error);
    } else if (Array.isArray(rpcKeysRes.data)) {
      const soldOnly = rpcKeysRes.data.filter((k) => k.status === "sold");
      keys = await signOrderKeysAssets(soldOnly);
    }

    existingReview = ownReviewRes.data ?? null;
    let liveProductSpecs: Json | null | undefined =
      productMetaRes.data?.product_specs;
    if (!resolvedProductSlug && productMetaRes.data?.slug) {
      resolvedProductSlug = productMetaRes.data.slug;
    }

    if (!productMetaRes.data) {
      const admin = tryCreateAdminClient();
      if (admin) {
        try {
          const { data: hiddenProd } = await admin
            .from("products")
            .select("slug, product_specs")
            .eq("id", order.product_id)
            .maybeSingle();
          if (hiddenProd) {
            liveProductSpecs = hiddenProd.product_specs;
            if (!resolvedProductSlug && hiddenProd.slug) {
              resolvedProductSlug = hiddenProd.slug;
            }
          }
        } catch {
          // Ignore fallback errors in isolated test mocks
        }
      }
    }

    hwidLockEnabled = resolveOrderHwidLockEnabled(
      order.product_snapshot,
      liveProductSpecs
    );
  }

  const enrichedSnapshot =
    order.status === "completed" &&
    signedDownloadUrl &&
    signedDownloadUrl !== snapshot.download_url &&
    order.product_snapshot &&
    typeof order.product_snapshot === "object" &&
    !Array.isArray(order.product_snapshot)
      ? {
          ...(order.product_snapshot as Record<string, Json | undefined>),
          download_url: signedDownloadUrl,
        }
      : order.product_snapshot;

  const safeOrder = {
    ...order,
    product_snapshot: enrichedSnapshot,
    admin_delivery_note:
      order.status === "completed" ? signedDeliveryNote : null,
  };

  return (
    <div className="min-w-0 max-w-full overflow-x-clip [&_.flex]:flex-wrap print:max-w-none print:overflow-visible print:p-0">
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
        serverNowMs={serverNowMs}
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
