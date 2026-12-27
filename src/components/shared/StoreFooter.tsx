"use client";

import {
  ExternalLink,
  Headphones,
  LifeBuoy,
  Mail,
  Music2,
  ShieldCheck,
} from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { usePaletteAuth } from "@/components/shared/CommandPalette";
import { withLocalCatalogAssetVersion } from "@/lib/utils/product-media";
import { isSafePublicMediaUrl } from "@/lib/utils/public-media-url";
import type { FloatingDockButton } from "@/lib/validation/settings";

export interface StoreFooterProps {
  storeName: string;
  storeTagline: string;
  logoUrl?: string | null;
  supportEmail: string;
  discordUrl: string;
  telegramUrl: string;
  facebookUrl?: string;
  youtubeUrl?: string;
  zaloUrl?: string;
  tiktokUrl?: string;
  communityButtons?: readonly FloatingDockButton[];
  workingHoursStart?: string;
  workingHoursEnd?: string;
  footerSettings?: {
    copyright_text?: string;
    compliance_note?: string;
    custom_links?: readonly { label: string; href: string }[];
  };
  hasActiveMusicTracks?: boolean;
  musicWidgetEnabled?: boolean;
  isAuthenticated?: boolean;
}

function isSafeExternalLink(href: string | undefined): href is string {
  if (!href) return false;
  try {
    const u = new URL(href);
    return u.protocol === "https:" || u.protocol === "http:";
  } catch {
    return false;
  }
}

function isSafeLogoUrl(url: string | null | undefined): url is string {
  return Boolean(url && isSafePublicMediaUrl(url));
}

function isTechnicalDocFooterLink(href: string): boolean {
  const normalized = href.trim().toLowerCase().split("#")[0]?.split("?")[0] ?? "";
  return (
    normalized === "llms.txt" ||
    normalized === "llms-full.txt" ||
    normalized.endsWith("/llms.txt") ||
    normalized.endsWith("/llms-full.txt") ||
    normalized.endsWith("/sitemap.xml") ||
    normalized.endsWith("/robots.txt") ||
    normalized.startsWith("/api/")
  );
}

export function StoreFooter({
  storeName,
  storeTagline,
  logoUrl = null,
  supportEmail,
  discordUrl,
  telegramUrl,
  facebookUrl = "",
  youtubeUrl = "",
  zaloUrl = "",
  tiktokUrl = "",
  communityButtons,
  workingHoursStart = "08:00",
  workingHoursEnd = "23:00",
  footerSettings,
  hasActiveMusicTracks = false,
  musicWidgetEnabled = false,
  isAuthenticated = false,
}: StoreFooterProps) {
  const syncedAuth = usePaletteAuth();
  const effectiveAuthenticated = isAuthenticated || syncedAuth.isAuthenticated;
  const safeLogoUrl = isSafeLogoUrl(logoUrl) ? logoUrl : null;
  const enabledCommunityButtons = (communityButtons ?? []).filter(
    (btn) => btn.enabled && isSafeExternalLink(btn.url)
  );
  const coveredSocialIcons = new Set(
    enabledCommunityButtons.map((btn) => btn.icon)
  );
  const customFooterLinks = (footerSettings?.custom_links ?? []).filter(
    (item) => !isTechnicalDocFooterLink(item.href)
  );
  const hoursStart = workingHoursStart?.trim() || "08:00";
  const hoursEnd = workingHoursEnd?.trim() || "23:00";
  const copyrightText =
    footerSettings?.copyright_text?.trim() ||
    `Giao sản phẩm tự động qua số dư ví 24/7 · Trực duyệt chuyển khoản & hỗ trợ ${hoursStart}–${hoursEnd} (GMT+7).`;
  const complianceNote =
    footerSettings?.compliance_note?.trim() ||
    "Tuân thủ bảo vệ dữ liệu cá nhân theo Nghị định 13/2023/NĐ-CP.";

  function handleEnableMusic() {
    if (typeof window === "undefined") return;
    window.dispatchEvent(new CustomEvent("hloi:music-enable"));
  }

  return (
    <footer className="border-t-[1.5px] border-slate-900/80 bg-white text-slate-600 dark:border-t dark:border-[#272D3D] dark:bg-[#111622] dark:text-[#9F9FA9] print:hidden">
      <div className="mx-auto max-w-7xl px-3.5 pt-6 pb-24 sm:px-6 sm:pt-10 lg:pb-14">
        <div className="grid grid-cols-2 gap-x-4 gap-y-5 lg:grid-cols-4 lg:gap-8">
          <div className="col-span-2 space-y-2.5 lg:col-span-1 lg:space-y-3">
            <Link
              href="/"
              className="inline-flex min-h-11 items-center gap-2.5 py-1.5 text-sm font-bold text-slate-900 sm:min-h-9 sm:py-1"
            >
              {safeLogoUrl ? (
                <span className="relative flex h-8 w-8 shrink-0 overflow-hidden rounded-full border border-purple-500/40 bg-slate-950">
                  <Image
                    src={withLocalCatalogAssetVersion(safeLogoUrl)}
                    alt={storeName}
                    fill
                    sizes="32px"
                    className="object-cover"
                  />
                </span>
              ) : (
                <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-[var(--accent-primary)] text-white">
                  <ShieldCheck className="h-4 w-4 text-white" aria-hidden="true" />
                </span>
              )}
              <span>{storeName}</span>
            </Link>
            <p className="line-clamp-2 text-xs leading-relaxed text-slate-500">{storeTagline}</p>
            <div className="hidden items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50 px-3 py-1 text-[11px] font-semibold text-emerald-700 sm:inline-flex">
              <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" aria-hidden="true" />
              <span>Cày thuê Blox Fruits · Nạp ví 24/7</span>
            </div>
            {musicWidgetEnabled && hasActiveMusicTracks && (
              <button
                type="button"
                onClick={handleEnableMusic}
                className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:border-[#1447E6]/40 hover:text-[#1447E6] sm:min-h-10"
              >
                <Music2 className="h-3.5 w-3.5 text-[var(--accent-primary)]" aria-hidden="true" />
                <span>Mở trình phát nhạc</span>
              </button>
            )}
          </div>

          <div className="space-y-2">
            <h2 className="text-xs font-bold uppercase tracking-wider text-slate-900">
              Dịch vụ Game
            </h2>
            <ul className="space-y-0.5 text-xs text-slate-500">
              <li>
                <Link href="/store?service=boosting" className="inline-flex min-h-11 items-center py-1.5 font-medium text-slate-700 transition-colors hover:text-[var(--accent-primary)] dark:text-slate-200 sm:min-h-9 sm:py-1">
                  Cày thuê Blox Fruits
                </Link>
              </li>
              <li>
                <Link href="/store?service=acc" className="inline-flex min-h-11 items-center py-1.5 transition-colors hover:text-[var(--accent-primary)] sm:min-h-9 sm:py-1">
                  Bán Acc Game (24/7)
                </Link>
              </li>
              <li>
                <Link href="/store?service=item" className="inline-flex min-h-11 items-center py-1.5 transition-colors hover:text-[var(--accent-primary)] sm:min-h-9 sm:py-1">
                  Vật phẩm Ingame / Gamepass
                </Link>
              </li>
              {effectiveAuthenticated ? (
                <li>
                  <Link href="/deposit" className="inline-flex min-h-11 items-center py-1.5 transition-colors hover:text-[var(--accent-primary)] sm:min-h-9 sm:py-1">
                    Ví &amp; Nạp tiền
                  </Link>
                </li>
              ) : (
                <li>
                  <Link href="/store" className="inline-flex min-h-11 items-center py-1.5 transition-colors hover:text-[var(--accent-primary)] sm:min-h-9 sm:py-1">
                    Tất cả danh mục Game
                  </Link>
                </li>
              )}
            </ul>
          </div>

          <div className="space-y-2">
            <h2 className="text-xs font-bold uppercase tracking-wider text-slate-900">
              Chính sách &amp; Pháp lý
            </h2>
            <ul className="space-y-0.5 text-xs text-slate-500">
              <li>
                <Link href="/terms" className="inline-flex min-h-11 items-center py-1.5 transition-colors hover:text-[var(--accent-primary)] sm:min-h-9 sm:py-1">
                  Điều khoản sử dụng
                </Link>
              </li>
              <li>
                <Link href="/privacy" className="inline-flex min-h-11 items-center py-1.5 transition-colors hover:text-[var(--accent-primary)] sm:min-h-9 sm:py-1">
                  Chính sách bảo mật
                </Link>
              </li>
              <li>
                <Link href="/refund-policy" className="inline-flex min-h-11 items-center py-1.5 transition-colors hover:text-[var(--accent-primary)] sm:min-h-9 sm:py-1">
                  Chính sách hoàn tiền
                </Link>
              </li>
              {customFooterLinks.map((item, idx) => (
                <li key={`footer-link-${item.href}-${idx}`}>
                  {isSafeExternalLink(item.href) ? (
                    <a
                      href={item.href}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex min-h-11 items-center gap-1 py-1.5 transition-colors hover:text-[var(--accent-primary)] sm:min-h-9 sm:py-1"
                    >
                      <span>{item.label}</span>
                      <ExternalLink className="h-3 w-3 opacity-70" aria-hidden="true" />
                    </a>
                  ) : (
                    <Link href={item.href} className="inline-flex min-h-11 items-center py-1.5 transition-colors hover:text-[var(--accent-primary)] sm:min-h-9 sm:py-1">
                      {item.label}
                    </Link>
                  )}
                </li>
              ))}
            </ul>
          </div>

          <div className="space-y-2">
            <h2 className="text-xs font-bold uppercase tracking-wider text-slate-900">
              Liên hệ hỗ trợ
            </h2>
            <ul className="space-y-0.5 text-xs text-slate-500">
              <li>
                <Link href="/support" className="inline-flex min-h-11 items-center gap-1.5 py-1.5 transition-colors hover:text-[var(--accent-primary)] sm:min-h-9 sm:py-1">
                  <Headphones className="h-3.5 w-3.5 shrink-0 text-[var(--accent-primary)]" aria-hidden="true" />
                  <span>Trung tâm hỗ trợ ({hoursStart}–{hoursEnd})</span>
                </Link>
              </li>
              <li>
                <Link href="/tickets" className="inline-flex min-h-11 items-center gap-1.5 py-1.5 transition-colors hover:text-[var(--accent-primary)] sm:min-h-9 sm:py-1">
                  <LifeBuoy className="h-3.5 w-3.5 shrink-0 text-sky-600" aria-hidden="true" />
                  <span>Chat hỗ trợ trực tiếp</span>
                </Link>
              </li>
              {supportEmail && (
                <li>
                  <a
                    href={`mailto:${supportEmail}`}
                    className="inline-flex min-h-11 items-center gap-1.5 py-1.5 transition-colors hover:text-[var(--accent-primary)] sm:min-h-9 sm:py-1"
                  >
                    <Mail className="h-3.5 w-3.5 shrink-0 text-[var(--accent-primary)]" aria-hidden="true" />
                    <span className="break-all">{supportEmail}</span>
                  </a>
                </li>
              )}
              {enabledCommunityButtons.map((btn) => (
                <li key={`footer-community-${btn.id}`}>
                  <a
                    href={btn.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex min-h-11 items-center gap-1.5 py-1.5 transition-colors hover:text-[var(--accent-primary)] sm:min-h-9 sm:py-1"
                  >
                    <ExternalLink className="h-3.5 w-3.5 shrink-0 text-sky-600" aria-hidden="true" />
                    <span>{btn.label.trim() || btn.icon}</span>
                  </a>
                </li>
              ))}
              {!coveredSocialIcons.has("discord") && isSafeExternalLink(discordUrl) && (
                <li>
                  <a
                    href={discordUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex min-h-11 items-center gap-1.5 py-1.5 transition-colors hover:text-[var(--accent-primary)] sm:min-h-9 sm:py-1"
                  >
                    <ExternalLink className="h-3.5 w-3.5 shrink-0 text-sky-600" aria-hidden="true" />
                    <span>Discord cộng đồng</span>
                  </a>
                </li>
              )}
              {!coveredSocialIcons.has("telegram") && isSafeExternalLink(telegramUrl) && (
                <li>
                  <a
                    href={telegramUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex min-h-11 items-center gap-1.5 py-1.5 transition-colors hover:text-[var(--accent-primary)] sm:min-h-9 sm:py-1"
                  >
                    <ExternalLink className="h-3.5 w-3.5 shrink-0 text-sky-600" aria-hidden="true" />
                    <span>Telegram hỗ trợ</span>
                  </a>
                </li>
              )}
              {!coveredSocialIcons.has("facebook") && isSafeExternalLink(facebookUrl) && (
                <li>
                  <a
                    href={facebookUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex min-h-11 items-center gap-1.5 py-1.5 transition-colors hover:text-[var(--accent-primary)] sm:min-h-9 sm:py-1"
                  >
                    <ExternalLink className="h-3.5 w-3.5 shrink-0 text-sky-600" aria-hidden="true" />
                    <span>Facebook</span>
                  </a>
                </li>
              )}
              {!coveredSocialIcons.has("youtube") && isSafeExternalLink(youtubeUrl) && (
                <li>
                  <a
                    href={youtubeUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex min-h-11 items-center gap-1.5 py-1.5 transition-colors hover:text-[var(--accent-primary)] sm:min-h-9 sm:py-1"
                  >
                    <ExternalLink className="h-3.5 w-3.5 shrink-0 text-sky-600" aria-hidden="true" />
                    <span>YouTube</span>
                  </a>
                </li>
              )}
              {!coveredSocialIcons.has("zalo") && isSafeExternalLink(zaloUrl) && (
                <li>
                  <a
                    href={zaloUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex min-h-11 items-center gap-1.5 py-1.5 transition-colors hover:text-[var(--accent-primary)] sm:min-h-9 sm:py-1"
                  >
                    <ExternalLink className="h-3.5 w-3.5 shrink-0 text-sky-600" aria-hidden="true" />
                    <span>Zalo</span>
                  </a>
                </li>
              )}
              {!coveredSocialIcons.has("tiktok") && isSafeExternalLink(tiktokUrl) && (
                <li>
                  <a
                    href={tiktokUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex min-h-11 items-center gap-1.5 py-1.5 transition-colors hover:text-[var(--accent-primary)] sm:min-h-9 sm:py-1"
                  >
                    <ExternalLink className="h-3.5 w-3.5 shrink-0 text-sky-600" aria-hidden="true" />
                    <span>TikTok</span>
                  </a>
                </li>
              )}
              {effectiveAuthenticated ? (
                <li>
                  <Link href="/orders" className="inline-flex min-h-11 items-center py-1.5 transition-colors hover:text-[var(--accent-primary)] sm:min-h-9 sm:py-1">
                    Đơn hàng &amp; Sản phẩm đã mua
                  </Link>
                </li>
              ) : (
                <li>
                  <Link href="/login" className="inline-flex min-h-11 items-center py-1.5 transition-colors hover:text-[var(--accent-primary)] sm:min-h-9 sm:py-1">
                    Đăng nhập / Đăng ký
                  </Link>
                </li>
              )}
            </ul>
          </div>
        </div>

        <div className="mt-5 flex flex-col items-start justify-between gap-1.5 border-t border-slate-300 pt-4 text-[11px] text-slate-500 dark:border-[#272D3D] dark:text-[#9F9FA9] sm:mt-8 sm:flex-row sm:items-center sm:gap-2 sm:pt-6 sm:text-xs">
          <p>
            © 2026 {storeName}. {copyrightText}
          </p>
          <p className="hidden sm:block">{complianceNote}</p>
        </div>
      </div>
    </footer>
  );
}
