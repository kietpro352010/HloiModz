import type { Metadata } from "next";
import { Suspense } from "react";
import { connection } from "next/server";
import { getCartViewerContextAction } from "@/app/(store)/cart/actions";
import { PageSectionSkeleton } from "@/components/shared/PageSectionSkeleton";
import { CartPageClient } from "@/components/store/CartPageClient";
import { RecentlyViewedSection } from "@/components/store/RecentlyViewedSection";

export const metadata: Metadata = {
  title: "Giỏ hàng",
  description:
    "Thanh toán nhiều sản phẩm kỹ thuật số & dịch vụ cùng lúc bằng số dư ví Shop ZeroxHL (tự động chuyển nạp VietQR / Thẻ cào khi thiếu số dư).",
  robots: {
    index: false,
    follow: false,
  },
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
    <div className="mx-auto min-h-[70dvh] max-w-6xl space-y-5 px-3 py-4 sm:space-y-10 sm:px-6 sm:py-10">
      <div className="min-h-[calc(100dvh-6.5rem)]">
        <Suspense
          fallback={<PageSectionSkeleton className="min-h-[calc(100dvh-11rem)] py-2" />}
        >
          <CartPageContent />
        </Suspense>
      </div>
      <RecentlyViewedSection />
    </div>
  );
}
