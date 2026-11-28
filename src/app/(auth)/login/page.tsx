import type { Metadata } from "next";
import { Suspense } from "react";
import { LoginForm } from "../_components/LoginForm";

export const metadata: Metadata = {
  title: "Đăng nhập — HLoi Mods",
  description: "Đăng nhập tài khoản HLoi Mods để nạp ví và mua License Key.",
};

export default function LoginPage() {
  return (
    <Suspense
      fallback={
        <div className="space-y-4 py-8 text-center text-sm text-slate-400">
          Đang tải biểu mẫu đăng nhập...
        </div>
      }
    >
      <LoginForm />
    </Suspense>
  );
}
