"use client";

import {
  ArrowLeft,
  Clock,
  ExternalLink,
  LifeBuoy,
  Mail,
  MessageCircle,
  ShieldCheck,
  Ticket,
} from "lucide-react";
import Link from "next/link";

export interface ForgotPasswordFormProps {
  email?: string;
  discordUrl?: string;
  zaloUrl?: string;
  telegramUrl?: string;
  workingHoursStart?: string;
  workingHoursEnd?: string;
}

function getSafeHttpUrl(raw?: string): string | null {
  const trimmed = raw?.trim() ?? "";
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === "https:" || parsed.protocol === "http:"
      ? parsed.toString()
      : null;
  } catch {
    return null;
  }
}

export function ForgotPasswordForm({
  email = "",
  discordUrl = "",
  zaloUrl = "",
  telegramUrl = "",
  workingHoursStart = "08:00",
  workingHoursEnd = "23:00",
}: ForgotPasswordFormProps) {
  const safeEmail = email.trim();
  const safeZalo = getSafeHttpUrl(zaloUrl);
  const safeDiscord = getSafeHttpUrl(discordUrl);
  const safeTelegram = getSafeHttpUrl(telegramUrl);

  const verifiedExternalChannels = [
    ...(safeZalo ? [{ label: "Nhắn Admin qua Zalo", href: safeZalo }] : []),
    ...(safeDiscord
      ? [{ label: "Nhắn Admin qua Discord", href: safeDiscord }]
      : []),
    ...(safeTelegram
      ? [{ label: "Nhắn Admin qua Telegram", href: safeTelegram }]
      : []),
  ];

  const hasVerifiedDirectChannel =
    verifiedExternalChannels.length > 0 || Boolean(safeEmail);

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

        {hasVerifiedDirectChannel ? (
          <p>
            • Nếu chưa thể đăng nhập, hãy liên hệ Admin qua các kênh hỗ trợ đã xác minh bên dưới kèm{" "}
            <strong className="text-zinc-100">Tên đăng nhập</strong> và mã giao dịch gần nhất để được cấp lại mật khẩu.
          </p>
        ) : (
          <p>
            • Nếu bạn chưa thể đăng nhập, hãy tạo nhanh một tài khoản phụ (10 giây) để gửi{" "}
            <Link
              href="/tickets"
              className="font-semibold text-[var(--accent-text)] underline hover:text-violet-300"
            >
              Ticket cấp lại mật khẩu
            </Link>{" "}
            hoặc xem kênh hỗ trợ mới nhất tại{" "}
            <Link
              href="/support"
              className="font-semibold text-[var(--accent-text)] underline hover:text-violet-300"
            >
              Trung tâm Hỗ trợ
            </Link>
            , kèm <strong className="text-zinc-100">Tên đăng nhập cũ</strong> và ảnh/mã giao dịch đối soát.
          </p>
        )}

        <p className="flex items-center gap-1.5 text-[11px] text-zinc-400">
          <Clock className="h-3.5 w-3.5 shrink-0 text-[var(--accent-text)]" aria-hidden="true" />
          <span>
            Giờ tiếp nhận &amp; xử lý trực tiếp: {workingHoursStart}–{workingHoursEnd} (GMT+7)
          </span>
        </p>
      </div>

      <div className="space-y-2.5">
        {verifiedExternalChannels.map((channel) => (
          <a
            key={channel.href}
            href={channel.href}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl bg-[var(--accent-solid)] px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-violet-500"
          >
            <MessageCircle className="h-4 w-4" aria-hidden="true" />
            <span>{channel.label}</span>
            <ExternalLink className="h-3.5 w-3.5 opacity-80" aria-hidden="true" />
          </a>
        ))}

        {safeEmail && (
          <a
            href={`mailto:${safeEmail}?subject=${encodeURIComponent("Yêu cầu cấp lại mật khẩu HLoi Mods")}`}
            className={`inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-sm font-semibold transition ${
              verifiedExternalChannels.length > 0
                ? "border border-white/[0.12] bg-[#09090B] text-zinc-100 hover:border-white/25 hover:text-white"
                : "bg-[var(--accent-solid)] text-white hover:bg-violet-500"
            }`}
          >
            <Mail className="h-4 w-4" aria-hidden="true" />
            <span>Gửi Email: {safeEmail}</span>
          </a>
        )}

        {!hasVerifiedDirectChannel && (
          <Link
            href="/tickets"
            className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl bg-[var(--accent-solid)] px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-violet-500"
          >
            <Ticket className="h-4 w-4" aria-hidden="true" />
            <span>Gửi Ticket xác minh cấp lại mật khẩu</span>
          </Link>
        )}

        <Link
          href="/support"
          className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl border border-white/[0.12] bg-[#09090B] px-4 py-2.5 text-sm font-medium text-zinc-200 transition hover:border-white/25 hover:text-white"
        >
          <LifeBuoy className="h-4 w-4 text-[var(--accent-text)]" aria-hidden="true" />
          <span>Xem Trung tâm Hỗ trợ</span>
        </Link>

        <Link
          href="/login"
          className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl border border-white/[0.1] bg-[#09090B] px-4 py-2.5 text-sm font-medium text-zinc-200 transition hover:border-white/25 hover:text-white"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          <span>Quay lại Đăng nhập</span>
        </Link>
      </div>
    </div>
  );
}
