"use client";

import { ArrowLeft, LifeBuoy, ShieldCheck } from "lucide-react";
import Link from "next/link";

export function ForgotPasswordForm() {
  return (
    <div className="space-y-6">
      <div className="space-y-1.5 text-center">
        <div className="mx-auto mb-2 flex h-11 w-11 items-center justify-center rounded-2xl border border-[#8B5CF6]/30 bg-[#8B5CF6]/15">
          <ShieldCheck className="h-5 w-5 text-[var(--accent-text)]" aria-hidden="true" />
        </div>
        <h1 className="text-2xl font-bold tracking-tight text-[#FAFAFA]">
          Quên mật khẩu
        </h1>
        <p className="text-sm text-zinc-400">
          Hệ thống đăng nhập bằng <strong className="text-zinc-200">Tên đăng nhập</strong> (không liên kết Gmail)
        </p>
      </div>

      <div className="space-y-3 rounded-2xl border border-white/[0.1] bg-[#09090B] p-4 text-xs leading-relaxed text-zinc-300">
        <p>
          • Nếu bạn đang đăng nhập và muốn tự đổi mật khẩu, hãy vào mục{" "}
          <Link
            href="/account#change-password"
            className="font-semibold text-[var(--accent-text)] underline hover:text-violet-300"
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
          className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl bg-[var(--accent-solid)] px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-violet-500"
        >
          <LifeBuoy className="h-4 w-4" aria-hidden="true" />
          <span>Liên hệ Admin cấp lại mật khẩu</span>
        </Link>

        <Link
          href="/login"
          className="inline-flex w-full items-center justify-center gap-2 rounded-xl border border-white/[0.1] bg-[#09090B] px-4 py-2.5 text-sm font-medium text-zinc-200 transition hover:border-white/25 hover:text-white"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          <span>Quay lại Đăng nhập</span>
        </Link>
      </div>
    </div>
  );
}
