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
import { isSafePublicMediaUrl } from "@/lib/utils/public-media-url";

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
      <div className="mx-auto max-w-7xl px-4 pt-10 pb-20 sm:px-6">
        <div className="grid gap-8 sm:grid-cols-2 lg:grid-cols-4">
          <div className="space-y-3">
            <Link
              href="/"
              className="inline-flex min-h-11 items-center gap-2.5 py-1.5 text-sm font-bold text-slate-900 sm:min-h-9 sm:py-1"
            >
              {safeLogoUrl ? (
                <span className="relative flex h-7 w-7 shrink-0 overflow-hidden rounded-lg border border-slate-200 bg-slate-50">
                  <Image
                    src={safeLogoUrl}
                    alt={storeName}
                    fill
                    sizes="28px"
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
            <p className="text-xs leading-relaxed text-slate-500">{storeTagline}</p>
            <div className="inline-flex items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50 px-3 py-1 text-[11px] font-semibold text-emerald-700">
              <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" aria-hidden="true" />
              <span>Giao tự động 24/7</span>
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
              {effectiveAuthenticated ? "Cửa hàng & Ví" : "Mua sắm nhanh"}
            </h2>
            {effectiveAuthenticated ? (
              <ul className="space-y-0.5 text-xs text-slate-500">
                <li>
                  <Link href="/store" className="inline-flex min-h-11 items-center py-1.5 transition-colors hover:text-[var(--accent-primary)] sm:min-h-9 sm:py-1">
                    Danh mục sản phẩm
                  </Link>
                </li>
                <li>
                  <Link href="/deposit" className="inline-flex min-h-11 items-center py-1.5 transition-colors hover:text-[var(--accent-primary)] sm:min-h-9 sm:py-1">
                    Ví &amp; Nạp tiền
                  </Link>
                </li>
                <li>
                  <Link href="/orders" className="inline-flex min-h-11 items-center py-1.5 transition-colors hover:text-[var(--accent-primary)] sm:min-h-9 sm:py-1">
                    Đơn hàng &amp; Sản phẩm đã mua
                  </Link>
                </li>
                <li>
                  <Link href="/account" className="inline-flex min-h-11 items-center py-1.5 transition-colors hover:text-[var(--accent-primary)] sm:min-h-9 sm:py-1">
                    Tài khoản thành viên
                  </Link>
                </li>
              </ul>
            ) : (
              <ul className="space-y-0.5 text-xs text-slate-500">
                <li>
                  <Link href="/store" className="inline-flex min-h-11 items-center py-1.5 transition-colors hover:text-[var(--accent-primary)] sm:min-h-9 sm:py-1">
                    Danh mục sản phẩm
                  </Link>
                </li>
                <li>
                  <Link href="/cart" className="inline-flex min-h-11 items-center py-1.5 transition-colors hover:text-[var(--accent-primary)] sm:min-h-9 sm:py-1">
                    Giỏ hàng &amp; Thanh toán
                  </Link>
                </li>
                <li>
                  <Link href="/support" className="inline-flex min-h-11 items-center py-1.5 transition-colors hover:text-[var(--accent-primary)] sm:min-h-9 sm:py-1">
                    Hướng dẫn mua &amp; FAQ
                  </Link>
                </li>
                <li>
                  <Link href="/login" className="inline-flex min-h-11 items-center py-1.5 transition-colors hover:text-[var(--accent-primary)] sm:min-h-9 sm:py-1">
                    Đăng nhập thành viên
                  </Link>
                </li>
              </ul>
            )}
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
              {isSafeExternalLink(discordUrl) && (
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
              {isSafeExternalLink(telegramUrl) && (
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
              {isSafeExternalLink(facebookUrl) && (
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
              {isSafeExternalLink(youtubeUrl) && (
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
              {isSafeExternalLink(zaloUrl) && (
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
              {isSafeExternalLink(tiktokUrl) && (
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

        <div className="mt-8 flex flex-col items-start justify-between gap-2 border-t border-slate-300 pt-6 text-xs text-slate-500 dark:border-[#272D3D] dark:text-[#9F9FA9] sm:flex-row sm:items-center">
          <p>
            © 2026 {storeName}. {copyrightText}
          </p>
          <p>{complianceNote}</p>
        </div>
      </div>
    </footer>
  );
}
