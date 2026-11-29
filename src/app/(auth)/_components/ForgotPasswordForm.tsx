"use client";

import { ArrowLeft, LifeBuoy, ShieldCheck } from "lucide-react";
import Link from "next/link";

export function ForgotPasswordForm() {
  return (
    <div className="space-y-6">
      <div className="space-y-1.5 text-center">
        <div className="mx-auto mb-2 flex h-11 w-11 items-center justify-center rounded-2xl border border-[#A855F7]/30 bg-[#A855F7]/15">
          <ShieldCheck className="h-5 w-5 text-[#A855F7]" />
        </div>
        <h1 className="text-2xl font-bold tracking-tight text-[#F8FAFC]">
          Quên mật khẩu
        </h1>
        <p className="text-sm text-slate-400">
          Hệ thống đăng nhập bằng <strong className="text-slate-200">Tên đăng nhập</strong> (không liên kết Gmail)
        </p>
      </div>

      <div className="space-y-3 rounded-2xl border border-white/10 bg-[#06060A] p-4 text-xs leading-relaxed text-slate-300">
        <p>
          • Nếu bạn đang đăng nhập và muốn tự đổi mật khẩu, hãy vào mục{" "}
          <Link
            href="/account#change-password"
            className="font-semibold text-[#c084fc] underline"
          >
            Tài khoản → Đổi mật khẩu
          </Link>
          .
        </p>
        <p>
          • Nếu bạn quên mật khẩu và chưa thể đăng nhập, vui lòng nhắn tin cho
          Admin qua <strong>Zalo</strong> hoặc <strong>Discord</strong> (hoặc trang
          Hỗ trợ) kèm tên đăng nhập để Admin cấp lại mật khẩu mới.
        </p>
      </div>

      <div className="space-y-2.5">
        <Link
          href="/support"
          className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-[#A855F7] to-[#3B82F6] px-4 py-2.5 text-sm font-semibold text-white transition hover:opacity-95"
        >
          <LifeBuoy className="h-4 w-4" />
          <span>Liên hệ Admin cấp lại mật khẩu</span>
        </Link>

        <Link
          href="/login"
          className="inline-flex w-full items-center justify-center gap-2 rounded-xl border border-white/10 bg-[#06060A] px-4 py-2.5 text-sm font-medium text-slate-200 transition hover:border-white/25"
        >
          <ArrowLeft className="h-4 w-4" />
          <span>Quay lại Đăng nhập</span>
        </Link>
      </div>
    </div>
  );
}
