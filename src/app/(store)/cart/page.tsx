import type { Metadata } from "next";
import { Suspense } from "react";
import { connection } from "next/server";
import { getCartViewerContextAction } from "@/app/(store)/cart/actions";
import { PageSectionSkeleton } from "@/components/shared/PageSectionSkeleton";
import { CartPageClient } from "@/components/store/CartPageClient";

export const metadata: Metadata = {
  title: "Giỏ hàng",
  description:
    "Thanh toán nhiều sản phẩm kỹ thuật số & dịch vụ cùng lúc bằng số dư ví hoặc VietQR 1 bước.",
};

async function CartPageContent() {
  await connection();
  const viewer = await getCartViewerContextAction();

  return (
    <CartPageClient
      initialAuthenticated={viewer.authenticated}
      initialBalance={viewer.balance}
      initialPublicCoupons={viewer.publicCoupons}
    />
  );
}

export default function CartPage() {
  return (
    <div className="mx-auto max-w-6xl px-4 py-10 sm:px-6">
      <Suspense fallback={<PageSectionSkeleton />}>
        <CartPageContent />
      </Suspense>
    </div>
  );
}
