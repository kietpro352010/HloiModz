import type { Metadata } from "next";
import { Suspense } from "react";
import { RegisterForm } from "../_components/RegisterForm";

export const metadata: Metadata = {
  title: "Đăng ký",
  description:
    "Tạo tài khoản HLoi Mods để nạp ví VietQR, đặt mua License Key và theo dõi đơn hàng.",
};

export default function RegisterPage() {
  return (
    <Suspense
      fallback={
        <div className="space-y-4 py-8 text-center text-sm text-slate-400">
          Đang tải biểu mẫu đăng ký...
        </div>
      }
    >
      <RegisterForm />
    </Suspense>
  );
}
