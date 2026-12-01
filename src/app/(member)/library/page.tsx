import type { Metadata } from "next";
import { Suspense } from "react";
import {
  LibraryClient,
  type LibraryOrderWithKeys,
} from "@/components/member/LibraryClient";
import { ErrorState } from "@/components/shared/ErrorState";
import { PageSectionSkeleton } from "@/components/shared/PageSectionSkeleton";
import { requireUserOrRedirect } from "@/lib/auth/guards";
import { tryCreateClient } from "@/lib/supabase/server";
import type { ProductKey } from "@/lib/supabase/types";

export const metadata: Metadata = {
  title: "Kho sản phẩm đã mua",
  description:
    "Truy cập tập trung toàn bộ License Key, tài khoản, Loader và dịch vụ đã thanh toán.",
};

async function LibraryContent() {
  const [ctx, supabase] = await Promise.all([
    requireUserOrRedirect("/library"),
    tryCreateClient(),
  ]);

  if (!supabase) {
    return (
      <div>
        <ErrorState
          title="Hệ thống tạm thời gián đoạn"
          message="Không thể tải Kho đã mua lúc này. Vui lòng thử lại sau."
        />
      </div>
    );
  }

  const { data: orders, error: ordersError } = await supabase
    .from("orders")
    .select("*")
    .eq("user_id", ctx.userId)
    .in("status", ["completed", "in_progress", "pending_approval"])
    .order("created_at", { ascending: false })
    .limit(60);

  if (ordersError) {
    return (
      <div>
        <ErrorState
          title="Không thể tải Kho sản phẩm"
          message="Đã xảy ra lỗi khi đọc dữ liệu đơn hàng của bạn."
        />
      </div>
    );
  }

  const orderList = orders ?? [];
  const orderIds = orderList.map((o) => o.id);
  const { data: keys } =
    orderIds.length > 0
      ? await supabase
          .from("product_keys")
          .select("id, order_id, key_value, status, sold_at")
          .eq("sold_to", ctx.userId)
          .eq("status", "sold")
          .in("order_id", orderIds)
          .order("sold_at", { ascending: false })
          .limit(600)
      : { data: [] };

  const keysByOrderId = new Map<
    string,
    Pick<ProductKey, "id" | "key_value" | "status" | "sold_at">[]
  >();
  for (const keyRow of keys ?? []) {
    if (!keyRow.order_id) continue;
    const list = keysByOrderId.get(keyRow.order_id) ?? [];
    list.push({
      id: keyRow.id,
      key_value: keyRow.key_value,
      status: keyRow.status,
      sold_at: keyRow.sold_at,
    });
    keysByOrderId.set(keyRow.order_id, list);
  }

  const entries: LibraryOrderWithKeys[] = orderList.map((order) => ({
    order,
    keys: keysByOrderId.get(order.id) ?? [],
  }));

  return (
    <div>
      <LibraryClient entries={entries} />
    </div>
  );
}

export default function LibraryPage() {
  return (
    <Suspense fallback={<PageSectionSkeleton />}>
      <LibraryContent />
    </Suspense>
  );
}
