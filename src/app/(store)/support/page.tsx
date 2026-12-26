import {
  ArrowRight,
  ChevronRight,
  Clock,
  ExternalLink,
  FileText,
  Globe,
  Landmark,
  LifeBuoy,
  Mail,
  MessageSquare,
  PackageSearch,
  PlaySquare,
  Send,
  ShieldAlert,
  ShieldCheck,
  Wallet,
} from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import type { ReactNode } from "react";
import { BreadcrumbNav } from "@/components/shared/BreadcrumbNav";
import { MarkdownContent } from "@/components/shared/MarkdownContent";
import { CommercialFaqSection } from "@/components/store/CommercialFaqSection";
import { SupportBankCopyButton } from "@/components/store/SupportBankCopyButton";
import {
  buildPublicSubpageMetadata,
  resolveRuntimeSiteBaseUrl,
} from "@/lib/seo/site-url";
import { resolveEffectiveBankAccount } from "@/lib/payments/vietqr";
import { getSiteSettings } from "@/lib/settings/site-settings";

export async function generateMetadata(): Promise<Metadata> {
  const [settings, baseUrl] = await Promise.all([
    getSiteSettings(),
    resolveRuntimeSiteBaseUrl(),
  ]);
  return buildPublicSubpageMetadata({
    baseUrl,
    storeName: settings.store_name,
    ogImageUrl: settings.og_image_url,
    title: "Trung tâm hỗ trợ",
    description: `Liên hệ hỗ trợ, xem đơn hàng và nạp ví tại ${settings.store_name}.`,
    pathname: "/support",
  });
}

function isSafeExternalUrl(href: string): boolean {
  if (!href) return false;
  try {
    const parsed = new URL(href);
    if (parsed.username || parsed.password) return false;
    return parsed.protocol === "https:" || parsed.protocol === "http:";
  } catch {
    return false;
  }
}

function DiscordGlyph() {
  return (
    <svg
      viewBox="0 0 24 24"
      className="h-4 w-4 shrink-0 text-[#1447E6]"
      fill="currentColor"
      aria-hidden="true"
    >
      <path d="M20.317 4.37a19.791 19.791 0 0 0-4.885-1.515.074.074 0 0 0-.079.037c-.21.375-.444.864-.608 1.25a18.27 18.27 0 0 0-5.487 0 12.64 12.64 0 0 0-.617-1.25.077.077 0 0 0-.079-.037A19.736 19.736 0 0 0 3.677 4.37a.07.07 0 0 0-.032.027C.533 9.046-.32 13.58.099 18.057a.082.082 0 0 0 .031.057 19.9 19.9 0 0 0 5.993 3.03.078.078 0 0 0 .084-.028c.462-.63.874-1.295 1.226-1.994.021-.041.001-.09-.041-.106a13.107 13.107 0 0 1-1.872-.892.077.077 0 0 1-.008-.128 10.2 10.2 0 0 0 .372-.292.074.074 0 0 1 .077-.01c3.928 1.793 8.18 1.793 12.062 0a.074.074 0 0 1 .078.01c.12.098.246.198.373.292a.077.077 0 0 1-.006.127 12.299 12.299 0 0 1-1.873.892.077.077 0 0 0-.041.107c.36.698.772 1.362 1.225 1.993a.076.076 0 0 0 .084.028 19.839 19.839 0 0 0 6.002-3.03.077.077 0 0 0 .032-.054c.5-5.177-.838-9.674-3.549-13.66a.061.061 0 0 0-.031-.028zM8.02 15.33c-1.183 0-2.157-1.085-2.157-2.419 0-1.333.956-2.419 2.157-2.419 1.21 0 2.176 1.096 2.157 2.42 0 1.333-.956 2.418-2.157 2.418zm7.975 0c-1.183 0-2.157-1.085-2.157-2.419 0-1.333.955-2.419 2.157-2.419 1.21 0 2.176 1.096 2.157 2.42 0 1.333-.946 2.418-2.157 2.418z" />
    </svg>
  );
}

function ZaloGlyph() {
  return (
    <svg
      viewBox="0 0 24 24"
      className="h-4 w-4 shrink-0 text-[#1447E6]"
      fill="none"
      aria-hidden="true"
    >
      <path
        d="M12 2.5C6.75 2.5 2.5 6.32 2.5 11.04c0 2.59 1.29 4.92 3.35 6.48-.12 1.19-.64 2.46-1.45 3.32a.5.5 0 0 0 .45.84c1.73-.32 3.24-.97 4.46-1.76.86.2 1.76.31 2.69.31 5.25 0 9.5-3.82 9.5-8.54S17.25 2.5 12 2.5Z"
        stroke="currentColor"
        strokeWidth="1.85"
      />
      <path
        d="M8.5 9.1h7L8.6 15h6.9"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function TiktokGlyph() {
  return (
    <svg
      viewBox="0 0 24 24"
      className="h-4 w-4 shrink-0 text-[#1447E6]"
      fill="currentColor"
      aria-hidden="true"
    >
      <path d="M19.59 6.69a4.83 4.83 0 0 1-3.77-4.25V2h-3.45v13.67a2.89 2.89 0 0 1-5.2 1.74 2.89 2.89 0 0 1 2.31-4.64 2.93 2.93 0 0 1 .88.13V9.4a6.84 6.84 0 0 0-1-.05A6.33 6.33 0 0 0 5 20.1a6.34 6.34 0 0 0 10.86-4.43v-7a8.16 8.16 0 0 0 4.77 1.52v-3.4a4.85 4.85 0 0 1-1-.1z" />
    </svg>
  );
}

interface ChannelRowItem {
  key: string;
  label: string;
  subtitle: string;
  href: string | null;
  actionLabel: string;
  isMailto?: boolean;
  icon: ReactNode;
  iconBoxClass: string;
}

export default async function SupportPage() {
  const [settings, baseUrl] = await Promise.all([
    getSiteSettings(),
    resolveRuntimeSiteBaseUrl(),
  ]);
  const {
    email,
    discord_url,
    telegram_url,
    facebook_url,
    youtube_url,
    zalo_url,
    tiktok_url,
    floating_dock_buttons,
    working_hours_start,
    working_hours_end,
    anti_phishing_note,
    content_md,
  } = settings.support;
  const bankInfo = settings.bank_info;
  const effectiveBankAccount = resolveEffectiveBankAccount(bankInfo);
  const usingOfficialVa = Boolean(bankInfo.va_account_number?.trim());

  const hoursStart = working_hours_start?.trim() || "08:00";
  const hoursEnd = working_hours_end?.trim() || "23:00";
  const antiPhishingText = anti_phishing_note?.trim() || "";

  const quickActions = [
    {
      href: "/tickets",
      title: "Chat hỗ trợ trực tiếp",
      description: "Mở khung chat trực tiếp với Admin kèm hình ảnh, mã đơn & nội dung chi tiết.",
      icon: LifeBuoy,
      accentClass: "text-[var(--accent-primary)] border-[var(--accent-primary)]/30 bg-[var(--accent-primary)]/12",
    },
    {
      href: "/orders",
      title: "Đơn hàng, Acc & Tiến độ cày",
      description: "Xem lại TK | MK đã mua, ảnh chụp bàn giao cày thuê và trạng thái đơn.",
      icon: PackageSearch,
      accentClass: "text-[#1447E6] border-blue-200 bg-blue-50",
    },
    {
      href: "/deposit",
      title: "Ví & Nạp tiền",
      description: `Vào Ví nạp tiền bội số 1.000 ₫ qua VietQR tự động hoặc thẻ cào 75% (${hoursStart}–${hoursEnd}).`,
      icon: Wallet,
      accentClass: "text-emerald-700 border-emerald-200 bg-emerald-500/12",
    },
    {
      href: "/refund-policy",
      title: "Chính sách hoàn tiền",
      description: "Xem quy định hỗ trợ và xử lý đơn hàng gặp sự cố.",
      icon: FileText,
      accentClass: "text-amber-800 border-amber-200 bg-amber-500/12",
    },
  ] as const;

  const coreChannels: ChannelRowItem[] = [
    {
      key: "tickets",
      label: "Chat hỗ trợ trực tiếp",
      subtitle: `Nhắn tin 2 chiều với Admin kèm chữ, số & hình ảnh (${hoursStart}–${hoursEnd} GMT+7).`,
      href: "/tickets",
      actionLabel: "Mở Chat",
      icon: <LifeBuoy className="h-4 w-4 text-[var(--accent-text)]" aria-hidden="true" />,
      iconBoxClass: "border-[var(--accent-primary)]/30 bg-[var(--accent-primary)]/12",
    },
    {
      key: "orders",
      label: "Tra cứu Đơn hàng & Nhận lại sản phẩm",
      subtitle: "Xem lịch sử hóa đơn, sao chép hoặc tải lại sản phẩm đã mua 24/7.",
      href: "/orders",
      actionLabel: "Tra cứu",
      icon: <PackageSearch className="h-4 w-4 text-emerald-700" aria-hidden="true" />,
      iconBoxClass: "border-emerald-200 bg-emerald-500/12",
    },
  ];

  const configuredDockButtons = (floating_dock_buttons ?? []).filter(
    (btn) => btn.enabled && isSafeExternalUrl(btn.url)
  );
  const configuredDockIcons = new Set(configuredDockButtons.map((btn) => btn.icon));

  const dockChannelRows: ChannelRowItem[] = configuredDockButtons.map((btn) => {
    switch (btn.icon) {
      case "zalo":
        return {
          key: `dock-${btn.id}`,
          label: btn.label.trim() || "Zalo hỗ trợ",
          subtitle:
            btn.description.trim() || "Liên hệ trực tiếp qua Zalo chính thức.",
          href: btn.url,
          actionLabel: "Mở Zalo",
          icon: <ZaloGlyph />,
          iconBoxClass: "border-blue-200 bg-blue-50",
        };
      case "tiktok":
        return {
          key: `dock-${btn.id}`,
          label: btn.label.trim() || "TikTok chính thức",
          subtitle:
            btn.description.trim() ||
            "Thông báo mới nhất, hướng dẫn & hỗ trợ khách.",
          href: btn.url,
          actionLabel: "Xem kênh",
          icon: <TiktokGlyph />,
          iconBoxClass: "border-fuchsia-400/30 bg-fuchsia-500/12",
        };
      case "telegram":
        return {
          key: `dock-${btn.id}`,
          label: btn.label.trim() || "Telegram",
          subtitle:
            btn.description.trim() ||
            "Hỗ trợ trực tiếp qua tin nhắn Telegram chính thức.",
          href: btn.url,
          actionLabel: "Mở chat",
          icon: <Send className="h-4 w-4 text-sky-700" aria-hidden="true" />,
          iconBoxClass: "border-sky-200 bg-sky-500/12",
        };
      case "discord":
        return {
          key: `dock-${btn.id}`,
          label: btn.label.trim() || "Discord cộng đồng",
          subtitle:
            btn.description.trim() ||
            "Thông báo cập nhật & thảo luận cộng đồng chính thức.",
          href: btn.url,
          actionLabel: "Tham gia",
          icon: <DiscordGlyph />,
          iconBoxClass: "border-blue-200 bg-blue-50",
        };
      case "youtube":
        return {
          key: `dock-${btn.id}`,
          label: btn.label.trim() || "YouTube",
          subtitle:
            btn.description.trim() || "Video hướng dẫn & cập nhật mới nhất.",
          href: btn.url,
          actionLabel: "Xem kênh",
          icon: (
            <PlaySquare className="h-4 w-4 text-rose-700" aria-hidden="true" />
          ),
          iconBoxClass: "border-rose-200 bg-rose-500/12",
        };
      default:
        return {
          key: `dock-${btn.id}`,
          label: btn.label.trim() || "Cộng đồng",
          subtitle:
            btn.description.trim() || "Kênh cộng đồng chính thức của shop.",
          href: btn.url,
          actionLabel: "Mở link",
          icon: (
            <Globe className="h-4 w-4 text-[#1447E6]" aria-hidden="true" />
          ),
          iconBoxClass: "border-blue-200 bg-blue-500/12",
        };
    }
  });

  const optionalChannels: ChannelRowItem[] = [
    ...(email
      ? [
          {
            key: "email",
            label: "Email hỗ trợ",
            subtitle: email,
            href: `mailto:${email}`,
            actionLabel: "Gửi email",
            isMailto: true,
            icon: <Mail className="h-4 w-4 text-[var(--accent-text)]" aria-hidden="true" />,
            iconBoxClass: "border-[var(--accent-primary)]/30 bg-[var(--accent-primary)]/12",
          },
        ]
      : []),
    ...dockChannelRows,
    ...(!configuredDockIcons.has("discord") && isSafeExternalUrl(discord_url)
      ? [
          {
            key: "discord",
            label: "Discord cộng đồng",
            subtitle: "Thông báo cập nhật & thảo luận cộng đồng chính thức.",
            href: discord_url,
            actionLabel: "Tham gia",
            icon: <DiscordGlyph />,
            iconBoxClass: "border-blue-200 bg-blue-50",
          },
        ]
      : []),
    ...(!configuredDockIcons.has("telegram") && isSafeExternalUrl(telegram_url)
      ? [
          {
            key: "telegram",
            label: "Telegram",
            subtitle: "Hỗ trợ trực tiếp qua tin nhắn Telegram chính thức.",
            href: telegram_url,
            actionLabel: "Mở chat",
            icon: <Send className="h-4 w-4 text-sky-700" aria-hidden="true" />,
            iconBoxClass: "border-sky-200 bg-sky-500/12",
          },
        ]
      : []),
    ...(!configuredDockIcons.has("zalo") && isSafeExternalUrl(zalo_url)
      ? [
          {
            key: "zalo",
            label: "Zalo",
            subtitle: "Trao đổi nhanh qua kênh Zalo chính thức.",
            href: zalo_url,
            actionLabel: "Liên hệ",
            icon: <MessageSquare className="h-4 w-4 text-sky-700" aria-hidden="true" />,
            iconBoxClass: "border-sky-200 bg-cyan-500/12",
          },
        ]
      : []),
    ...(!configuredDockIcons.has("facebook") && isSafeExternalUrl(facebook_url)
      ? [
          {
            key: "facebook",
            label: "Facebook Fanpage",
            subtitle: "Cập nhật phiên bản mới và hỗ trợ tin nhắn Fanpage.",
            href: facebook_url,
            actionLabel: "Mở trang",
            icon: <Globe className="h-4 w-4 text-[#1447E6]" aria-hidden="true" />,
            iconBoxClass: "border-blue-200 bg-blue-500/12",
          },
        ]
      : []),
    ...(!configuredDockIcons.has("youtube") && isSafeExternalUrl(youtube_url)
      ? [
          {
            key: "youtube",
            label: "YouTube hướng dẫn",
            subtitle: "Video review Acc, hướng dẫn giao dịch và mẹo chơi game.",
            href: youtube_url,
            actionLabel: "Xem kênh",
            icon: <PlaySquare className="h-4 w-4 text-rose-700" aria-hidden="true" />,
            iconBoxClass: "border-rose-200 bg-rose-500/12",
          },
        ]
      : []),
    ...(!configuredDockIcons.has("tiktok") && isSafeExternalUrl(tiktok_url)
      ? [
          {
            key: "tiktok",
            label: "TikTok",
            subtitle: "Review Acc game, cập nhật vật phẩm & thông báo sự kiện.",
            href: tiktok_url,
            actionLabel: "Xem kênh",
            icon: <TiktokGlyph />,
            iconBoxClass: "border-fuchsia-400/30 bg-fuchsia-500/12",
          },
        ]
      : []),
  ];

  const allChannels = [...coreChannels, ...optionalChannels];

  return (
    <div className="mx-auto max-w-6xl space-y-3.5 px-3 py-3.5 sm:space-y-6 sm:px-6 sm:py-10">
      <BreadcrumbNav
        items={[
          { label: "Trang chủ", href: "/" },
          { label: "Trung tâm hỗ trợ" },
        ]}
        baseUrl={baseUrl}
        includeJsonLd
      />

      {/* Support Hero Header */}
      <section className="rounded-2xl border border-slate-200 bg-[var(--bg-secondary)] p-3.5 sm:p-7">
        <div className="flex flex-col justify-between gap-3.5 sm:gap-6 lg:flex-row lg:items-center">
          <div className="min-w-0 space-y-2 sm:space-y-3">
            <div className="flex flex-wrap items-center gap-2 sm:gap-2.5">
              <span className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-[var(--accent-primary)]/35 bg-[var(--accent-primary)]/12 sm:h-10 sm:w-10 sm:rounded-xl">
                <LifeBuoy className="h-4 w-4 text-[var(--accent-primary)] sm:h-5 sm:w-5" aria-hidden="true" />
              </span>
              <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-500/10 px-2.5 py-0.5 font-mono text-[10.5px] font-semibold text-emerald-700 tabular-nums sm:px-3 sm:py-1 sm:text-[11px]">
                <Clock className="h-3 w-3 sm:h-3.5 sm:w-3.5" aria-hidden="true" />
                <span>
                  Giờ hỗ trợ: {hoursStart} – {hoursEnd} (GMT+7)
                </span>
              </span>
            </div>

            <div>
              <h1 className="text-lg font-bold tracking-tight text-[var(--text-primary)] sm:text-3xl">
                Trung tâm hỗ trợ
              </h1>
              <p className="mt-1 max-w-2xl text-[11.5px] leading-snug text-slate-500 sm:mt-1.5 sm:text-sm sm:leading-relaxed">
                Hỗ trợ đơn Cày thuê Blox Fruits, theo dõi tiến độ, tra cứu đơn hàng và nạp ví VietQR / thẻ cào tại {settings.store_name}.
              </p>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap sm:items-center sm:gap-2.5 lg:shrink-0">
            <Link
              href="/tickets"
              className="inline-flex h-9.5 shrink-0 whitespace-nowrap items-center justify-center gap-1.5 rounded-xl bg-[var(--accent-solid)] px-3 text-xs font-semibold text-white transition hover:opacity-95 sm:min-h-11 sm:gap-2 sm:px-4"
            >
              <LifeBuoy className="h-3.5 w-3.5 sm:h-4 sm:w-4" aria-hidden="true" />
              <span>Mở Chat hỗ trợ</span>
            </Link>
            <Link
              href="/orders"
              className="inline-flex h-9.5 shrink-0 whitespace-nowrap items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-[var(--bg-primary)] px-3 text-xs font-semibold text-slate-800 transition-colors hover:border-slate-200 hover:text-slate-900 sm:min-h-11 sm:gap-2 sm:px-4"
            >
              <PackageSearch className="h-3.5 w-3.5 text-emerald-400 sm:h-4 sm:w-4" aria-hidden="true" />
              <span>Xem đơn hàng</span>
            </Link>
          </div>
        </div>
      </section>

      {/* Anti-Phishing Notice */}
      {antiPhishingText && (
        <div
          role="note"
          className="flex items-start gap-3 rounded-2xl border border-amber-200 bg-amber-500/[0.08] px-4 py-3.5 text-xs leading-relaxed text-amber-800 sm:px-5"
        >
          <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" aria-hidden="true" />
          <div className="min-w-0">
            <span className="font-semibold text-amber-800">Lưu ý an toàn: </span>
            <span>{antiPhishingText}</span>
          </div>
        </div>
      )}

      {/* Official Anti-Scam & 24h Warranty Transparency Box */}
      <section
        aria-label="Cảnh báo giả mạo & Quy tắc bảo hành 24h"
        data-testid="support-warranty-rules"
        className="grid gap-3 rounded-2xl border border-blue-200/80 bg-blue-50/45 p-4 text-xs dark:border-blue-500/30 dark:bg-blue-500/10 sm:grid-cols-2 sm:p-5"
      >
        <div className="space-y-1.5">
          <p className="inline-flex items-center gap-1.5 font-bold text-slate-900 dark:text-white">
            <ShieldAlert className="h-4 w-4 shrink-0 text-rose-600 dark:text-rose-400" aria-hidden="true" />
            <span>Nhận diện chính chủ {settings.store_name}</span>
          </p>
          <ul className="list-disc space-y-1 pl-4 leading-relaxed text-slate-700 dark:text-slate-300">
            <li>
              Chỉ dùng <strong>Zalo 0338.847.237</strong>, <strong>TikTok @zeroxhl</strong> và mục Chat hỗ trợ trực tiếp trên website.
            </li>
            <li>
              Tuyệt đối <strong>không nhắn tin trước</strong> xin mật khẩu, mã OTP hay chuyển khoản ngoài VietQR hiển thị trên web.
            </li>
          </ul>
        </div>
        <div className="space-y-1.5">
          <p className="inline-flex items-center gap-1.5 font-bold text-slate-900 dark:text-white">
            <ShieldCheck className="h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
            <span>Quy tắc bảo hành 24h minh bạch</span>
          </p>
          <ul className="list-disc space-y-1 pl-4 leading-relaxed text-slate-700 dark:text-slate-300">
            <li>
              <strong>Acc Random / Acc Game:</strong> Vui lòng quay video liền mạch từ lúc mở đơn đến lúc đăng nhập game để được đổi/hoàn trong 24h nếu sai thông tin.
            </li>
            <li>
              <strong>Cày thuê &amp; Gift:</strong> Kiểm tra kỹ tên nick Roblox (có nút tự kiểm tra Avatar ngay lúc đặt); không đăng nhập game khi đơn đang chạy.
            </li>
          </ul>
        </div>
      </section>

      {/* 4-Column Self-Service Quick Actions */}
      <section aria-labelledby="self-service-heading" className="space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h2
            id="self-service-heading"
            className="text-xs font-semibold uppercase tracking-wider text-slate-500"
          >
            Tự xử lý &amp; Tra cứu nhanh
          </h2>
        </div>

        <div className="grid grid-cols-2 gap-2 sm:gap-3 lg:grid-cols-4">
          {quickActions.map((item) => {
            const Icon = item.icon;
            return (
              <Link
                key={item.href}
                href={item.href}
                className="group flex flex-col justify-between gap-2 rounded-xl border border-slate-200 bg-[var(--bg-secondary)] p-3 transition-colors hover:border-[var(--accent-primary)]/45 sm:gap-3 sm:p-4"
              >
                <div className="space-y-1.5 sm:space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <span
                      className={`inline-flex h-8 w-8 items-center justify-center rounded-lg border sm:h-9 sm:w-9 ${item.accentClass}`}
                    >
                      <Icon className="h-4 w-4" aria-hidden="true" />
                    </span>
                    <ArrowRight
                      className="h-3.5 w-3.5 text-slate-500 transition-transform group-hover:translate-x-0.5 group-hover:text-slate-900 sm:h-4 sm:w-4"
                      aria-hidden="true"
                    />
                  </div>
                  <h3 className="text-xs font-semibold leading-snug text-[var(--text-primary)] sm:text-sm">
                    {item.title}
                  </h3>
                  <p className="line-clamp-2 text-[10.5px] leading-snug text-slate-500 sm:line-clamp-none sm:text-xs sm:leading-relaxed">
                    {item.description}
                  </p>
                </div>
              </Link>
            );
          })}
        </div>
      </section>

      {/* Main 2-Column Content: Guide + Bank Reference | Official Contact Channels */}
      <div className="grid gap-6 lg:grid-cols-12 lg:items-start">
        <div className="min-w-0 space-y-6 lg:col-span-7">
          <article className="rounded-2xl border border-slate-200 bg-[var(--bg-secondary)] p-6 sm:p-7">
            <MarkdownContent content={content_md} />
          </article>

          {bankInfo.enabled && (
            <section
              aria-labelledby="bank-info-heading"
              className="space-y-4 rounded-2xl border border-[var(--accent-secondary)]/30 bg-[var(--bg-secondary)] p-6"
            >
              <div className="flex items-center gap-3">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-[var(--accent-secondary)]/35 bg-[var(--accent-secondary)]/15">
                  <Landmark className="h-5 w-5 text-[var(--accent-secondary)]" aria-hidden="true" />
                </div>
                <div>
                  <h2
                    id="bank-info-heading"
                    className="text-base font-bold text-[var(--text-primary)]"
                  >
                    Thông tin ngân hàng tham khảo
                  </h2>
                  <p className="text-xs text-slate-500">
                    Thông tin tài khoản ngân hàng chính thức để đối chiếu khi quét mã VietQR nạp tiền trong Ví.
                  </p>
                </div>
              </div>

              <dl className="grid gap-3 rounded-xl border border-slate-200 bg-[var(--bg-primary)] p-4 text-xs sm:grid-cols-3">
                <div>
                  <dt className="text-slate-500">Ngân hàng</dt>
                  <dd className="mt-1 font-semibold text-[var(--text-primary)]">
                    {bankInfo.bank_name || "Chưa cập nhật"}
                  </dd>
                </div>
                <div>
                  <dt className="text-slate-500">
                    {usingOfficialVa ? "Số tài khoản (VA)" : "Số tài khoản"}
                  </dt>
                  <dd className="mt-1">
                    <span className="block select-all font-mono font-semibold text-[var(--accent-primary)] tabular-nums">
                      {effectiveBankAccount || "Chưa cập nhật"}
                    </span>
                    {effectiveBankAccount && (
                      <SupportBankCopyButton
                        accountNumber={effectiveBankAccount}
                      />
                    )}
                  </dd>
                </div>
                <div>
                  <dt className="text-slate-500">Chủ tài khoản</dt>
                  <dd className="mt-1 font-semibold text-[var(--text-primary)]">
                    {bankInfo.account_holder || "Chưa cập nhật"}
                  </dd>
                </div>
              </dl>

              {bankInfo.note && (
                <p className="text-xs leading-relaxed text-slate-500">
                  {bankInfo.note}
                </p>
              )}
            </section>
          )}
        </div>

        <aside
          aria-labelledby="channels-heading"
          className="space-y-4 rounded-2xl border border-slate-200 bg-[var(--bg-secondary)] p-5 sm:p-6 lg:col-span-5"
        >
          <div className="flex items-center justify-between gap-2 border-b border-slate-200 pb-3.5">
            <div>
              <h2
                id="channels-heading"
                className="text-base font-bold text-[var(--text-primary)]"
              >
                Kênh liên hệ chính thức
              </h2>
              <p className="mt-0.5 text-xs text-slate-500">
                Chỉ liên hệ qua các kênh chính thức dưới đây.
              </p>
            </div>
            <ShieldCheck
              className="h-5 w-5 shrink-0 text-emerald-400"
              aria-hidden="true"
            />
          </div>

          <ul className="space-y-2.5">
            {allChannels.map((ch) => (
              <li
                key={ch.key}
                className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 bg-[var(--bg-primary)] p-3.5"
              >
                <div className="flex min-w-0 items-center gap-3">
                  <span
                    className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border ${ch.iconBoxClass}`}
                  >
                    {ch.icon}
                  </span>
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-[var(--text-primary)]">
                      {ch.label}
                    </p>
                    <p className="mt-0.5 text-[11px] leading-relaxed text-slate-500">
                      {ch.subtitle}
                    </p>
                  </div>
                </div>

                {ch.href ? (
                  ch.isMailto ? (
                    <a
                      href={ch.href}
                      className="inline-flex min-h-9 shrink-0 whitespace-nowrap items-center gap-1 rounded-lg border border-[var(--accent-primary)]/35 bg-[var(--accent-primary)]/12 px-3 text-[11px] font-semibold text-[var(--accent-text)] transition hover:bg-[var(--accent-primary)]/20"
                    >
                      <span>{ch.actionLabel}</span>
                      <ChevronRight className="h-3 w-3" aria-hidden="true" />
                    </a>
                  ) : ch.href.startsWith("/") ? (
                    <Link
                      href={ch.href}
                      className="inline-flex min-h-9 shrink-0 whitespace-nowrap items-center gap-1 rounded-lg border border-slate-200 bg-[var(--bg-secondary)] px-3 text-[11px] font-semibold text-slate-800 transition hover:border-[var(--accent-primary)]/45 hover:text-slate-900"
                    >
                      <span>{ch.actionLabel}</span>
                      <ChevronRight className="h-3 w-3" aria-hidden="true" />
                    </Link>
                  ) : (
                    <a
                      href={ch.href}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex min-h-9 shrink-0 whitespace-nowrap items-center gap-1 rounded-lg border border-slate-200 bg-[var(--bg-secondary)] px-3 text-[11px] font-semibold text-slate-800 transition hover:border-[var(--accent-primary)]/45 hover:text-slate-900"
                    >
                      <span>{ch.actionLabel}</span>
                      <ExternalLink className="h-3 w-3" aria-hidden="true" />
                    </a>
                  )
                ) : null}
              </li>
            ))}
          </ul>

          <div className="rounded-xl border border-slate-200 bg-[var(--bg-primary)]/70 p-3.5 text-[11px] leading-relaxed text-slate-500">
            <p className="font-semibold text-slate-800">Mẹo nhận phản hồi nhanh</p>
            <p className="mt-1">
              Khi nhắn hỗ trợ, vui lòng đính kèm{" "}
              <span className="font-mono text-slate-800">Mã đơn hàng</span> hoặc ảnh biên lai chuyển khoản. Với đơn Cày thuê Blox Fruits, tuyệt đối không đăng nhập game khi đơn đang chạy và chỉ gửi Mã dự phòng 2FA trong khung đơn hàng trên web.
            </p>
          </div>
        </aside>
      </div>

      <CommercialFaqSection
        items={settings.faq_items}
        supportEmail={email}
        discordUrl={discord_url}
        hideSupportCenterLink
        noOuterPadding
      />
    </div>
  );
}
