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
  const completedOrders = orderList.filter((o) => o.status === "completed");
  const keysByOrderId = new Map<
    string,
    Pick<ProductKey, "id" | "key_value" | "status" | "sold_at">[]
  >();

  if (completedOrders.length > 0) {
    const keyResponses = await Promise.all(
      completedOrders.map(async (order) => {
        const { data, error } = await supabase.rpc("get_my_order_keys", {
          p_order_id: order.id,
        });
        return {
          orderId: order.id,
          rows: !error && Array.isArray(data) ? data : [],
        };
      })
    );

    for (const { orderId, rows } of keyResponses) {
      const list = rows
        .filter((row) => row.status === "sold")
        .map((row) => ({
          id: row.key_id,
          key_value: row.key_value,
          status: row.status,
          sold_at: row.sold_at,
        }));
      if (list.length > 0) {
        keysByOrderId.set(orderId, list);
      }
    }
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
