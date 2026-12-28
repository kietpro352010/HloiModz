"use client";

import {
  Calculator,
  Check,
  Copy,
  ExternalLink,
  Radar,
  ShieldCheck,
  Sparkles,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useOptionalPdpVariant } from "@/components/store/PdpVariantContext";
import { RobloxGamepassScanner } from "@/components/store/RobloxGamepassScanner";
import {
  RobloxUsernameVerifyCard,
  type RobloxVerifiedProfile,
} from "@/components/store/RobloxUsernameVerifyCard";
import {
  calcNetRobuxFromGamepassPrice,
  extractRobux120hTargetFromProduct,
  ROBUX_120H_PACKAGE_SPECS,
} from "@/lib/roblox/gamepass";

export interface Robux120hVisualCalculatorProps {
  currentSlug: string;
  currentName: string;
  currentVariantLabel?: string | null;
}

export function Robux120hVisualCalculator({
  currentSlug,
  currentName,
  currentVariantLabel = null,
}: Robux120hVisualCalculatorProps) {
  const pdpCtx = useOptionalPdpVariant();
  const activeSlug = pdpCtx?.activeVariant.slug ?? currentSlug;
  const activeName = pdpCtx?.activeVariant.name ?? currentName;
  const activeLabel = pdpCtx?.activeVariant.variantLabel ?? currentVariantLabel;

  const detected = extractRobux120hTargetFromProduct({
    slug: activeSlug,
    name: activeName,
    variantLabel: activeLabel,
  });

  const [username, setUsername] = useState("");
  const [verifiedProfile, setVerifiedProfile] =
    useState<RobloxVerifiedProfile | null>(null);
  const [gpLink, setGpLink] = useState("");
  const [showScanner, setShowScanner] = useState(false);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const copyTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (copyTimerRef.current) window.clearTimeout(copyTimerRef.current);
    };
  }, []);

  if (!detected) return null;

  const gpPrice = detected.gamepassPrice;
  const netAfterTax = calcNetRobuxFromGamepassPrice(gpPrice);
  const taxFee = Math.max(0, gpPrice - netAfterTax);

  const handleCopy = async (key: string, value: string) => {
    if (copyTimerRef.current) window.clearTimeout(copyTimerRef.current);
    try {
      await navigator.clipboard.writeText(value);
      setCopiedKey(key);
      copyTimerRef.current = window.setTimeout(() => setCopiedKey(null), 2000);
    } catch {
      setCopiedKey(null);
    }
  };

  const handleSelectSpecSlug = (targetSlug: string) => {
    if (!pdpCtx) return;
    const match = pdpCtx.variants.find((v) => v.slug === targetSlug);
    if (match) {
      pdpCtx.selectVariant(match.id);
    }
  };

  const matchedUserId =
    verifiedProfile &&
    verifiedProfile.username.toLowerCase() ===
      username.trim().replace(/^@+/, "").toLowerCase()
      ? verifiedProfile.id
      : null;

  return (
    <section
      data-testid="robux-120h-visual-calculator"
      aria-label="Bộ tính thuế 30% & Auto-Scan GamePass Robux 120h"
      className="space-y-3 rounded-2xl border border-blue-200/90 bg-gradient-to-br from-blue-50/80 via-white to-sky-50/70 p-3.5 dark:border-blue-500/30 dark:from-[#0F182D] dark:via-[#121C31] dark:to-[#0C1425] sm:p-4"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-[var(--accent-solid)] text-white shadow-2xs">
            <Calculator className="h-4 w-4" aria-hidden="true" />
          </span>
          <div>
            <h3 className="text-xs font-bold text-slate-900 dark:text-white sm:text-sm">
              Bộ Tính Robux 120h Chưa Qua Thuế &amp; Auto-Scan GamePass
            </h3>
            <p className="text-[11px] text-slate-600 dark:text-slate-300">
              Rate 22K → 20K / 100R$ chưa thuế · Tạo GP đúng số Robux mua (Roblox trừ 30%)
            </p>
          </div>
        </div>

        <span className="inline-flex items-center gap-1 rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 text-[10.5px] font-semibold text-emerald-700 dark:border-emerald-500/35 dark:bg-emerald-500/15 dark:text-emerald-300">
          <ShieldCheck className="h-3 w-3" aria-hidden="true" />
          <span>Không tắt 2FA</span>
        </span>
      </div>

      {/* Interactive 7-tier Robux 120h Quick Bar */}
      {pdpCtx && pdpCtx.variants.length > 1 && (
        <div className="grid grid-cols-3 gap-1.5 sm:grid-cols-4 lg:grid-cols-7">
          {ROBUX_120H_PACKAGE_SPECS.map((spec) => {
            const isSelected = activeSlug === spec.slug;
            const hasVariant = pdpCtx.variants.some((v) => v.slug === spec.slug);
            if (!hasVariant) return null;
            return (
              <button
                key={spec.slug}
                type="button"
                aria-pressed={isSelected}
                onClick={() => handleSelectSpecSlug(spec.slug)}
                className={`relative flex flex-col items-start rounded-xl border px-2 py-1.5 text-left transition active:scale-[0.98] ${
                  isSelected
                    ? "border-[var(--accent-primary)] bg-blue-50 ring-1 ring-[#1447E6]/35 dark:bg-blue-500/20"
                    : "border-slate-200/90 bg-white hover:border-[#1447E6]/45 dark:border-[#272D3D] dark:bg-[#0D1321]"
                }`}
              >
                {spec.badge && (
                  <span className="mb-0.5 inline-flex items-center gap-0.5 rounded bg-emerald-600 px-1 py-0.2 text-[8.5px] font-bold text-white">
                    <Sparkles className="h-2 w-2" aria-hidden="true" />
                    {spec.badge}
                  </span>
                )}
                <span className="font-mono text-[11px] font-bold text-slate-900 tabular-nums dark:text-white">
                  {spec.robuxGross.toLocaleString("vi-VN")} R$
                </span>
                <span className="font-mono text-[10px] font-semibold text-[var(--accent-primary)] tabular-nums dark:text-sky-300">
                  {(spec.priceVnd / 1_000).toLocaleString("vi-VN")}K
                </span>
              </button>
            );
          })}
        </div>
      )}

      {/* Visual 3-column Tax Breakdown (Chưa qua thuế: GP = gói mua, Roblox trừ 30%, khách nhận 70%) */}
      <div className="grid grid-cols-3 gap-2 rounded-xl border border-blue-200/80 bg-white p-2.5 text-center dark:border-blue-500/25 dark:bg-[#0D1321] sm:p-3">
        <div className="min-w-0">
          <p className="text-[10px] font-medium text-slate-500 dark:text-slate-400">
            Giá GamePass cần tạo
          </p>
          <p className="mt-0.5 font-mono text-sm font-bold text-[#1447E6] tabular-nums dark:text-sky-300 sm:text-base">
            {gpPrice.toLocaleString("vi-VN")} R$
          </p>
        </div>

        <div className="min-w-0 border-x border-slate-200/80 px-1 dark:border-[#272D3D]">
          <p className="text-[10px] font-medium text-slate-500 dark:text-slate-400">
            Thuế Roblox (-30%)
          </p>
          <p className="mt-0.5 font-mono text-sm font-bold text-rose-600 tabular-nums dark:text-rose-300 sm:text-base">
            -{taxFee.toLocaleString("vi-VN")} R$
          </p>
        </div>

        <div className="min-w-0">
          <p className="text-[10px] font-medium text-slate-500 dark:text-slate-400">
            Thực nhận (sau 120h)
          </p>
          <p className="mt-0.5 font-mono text-sm font-bold text-emerald-700 tabular-nums dark:text-emerald-300 sm:text-base">
            {netAfterTax.toLocaleString("vi-VN")} R$
          </p>
        </div>
      </div>

      {/* Action row: Copy GP Price + Open Creator Dashboard + Toggle Live Auto-Scanner */}
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => void handleCopy("gp-price", String(gpPrice))}
          className="inline-flex min-h-9 items-center gap-1.5 rounded-xl border border-blue-200 bg-white px-3 py-1.5 text-xs font-semibold text-[#1447E6] transition hover:bg-blue-50 active:scale-[0.98] dark:border-blue-500/35 dark:bg-[#0D1321] dark:text-sky-300"
        >
          {copiedKey === "gp-price" ? (
            <Check className="h-3.5 w-3.5 text-emerald-600" aria-hidden="true" />
          ) : (
            <Copy className="h-3.5 w-3.5" aria-hidden="true" />
          )}
          <span>
            {copiedKey === "gp-price"
              ? `Đã sao chép ${gpPrice}`
              : `Sao chép giá ${gpPrice.toLocaleString("vi-VN")} R$`}
          </span>
        </button>

        <a
          href="https://create.roblox.com/dashboard/creations"
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex min-h-9 items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 transition hover:border-slate-300 hover:text-slate-900 dark:border-[#272D3D] dark:bg-[#0D1321] dark:text-slate-200"
        >
          <span>Mở trang tạo GamePass</span>
          <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
        </a>

        <button
          type="button"
          data-testid="pdp-toggle-gp-scanner-btn"
          aria-expanded={showScanner}
          onClick={() => setShowScanner((prev) => !prev)}
          className="inline-flex min-h-9 items-center gap-1.5 rounded-xl bg-[var(--accent-solid)] px-3 py-1.5 text-xs font-semibold text-white shadow-2xs transition hover:brightness-110 active:scale-[0.98]"
        >
          <Radar className="h-3.5 w-3.5" aria-hidden="true" />
          <span>
            {showScanner ? "Ẩn công cụ quét GP" : "Quét kiểm tra GamePass ngay"}
          </span>
        </button>
      </div>

      {showScanner && (
        <div className="space-y-2 rounded-xl border border-slate-200/90 bg-white p-3 dark:border-[#272D3D] dark:bg-[#0D1321]">
          <div className="grid gap-2 sm:grid-cols-2">
            <div>
              <label
                htmlFor="pdp-gp-scan-user"
                className="mb-1 block text-[11px] font-semibold text-slate-700 dark:text-slate-200"
              >
                Bước 1 · Nhập Username Roblox
              </label>
              <input
                id="pdp-gp-scan-user"
                type="text"
                autoComplete="off"
                autoCapitalize="none"
                spellCheck={false}
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder="VD: asimo3089"
                className="h-9 w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 text-xs text-slate-900 placeholder:text-slate-400 focus:border-[var(--accent-primary)] focus:bg-white dark:border-[#272D3D] dark:bg-[#161B26] dark:text-white"
              />
              <RobloxUsernameVerifyCard
                username={username}
                onProfileVerified={setVerifiedProfile}
                onApplyCanonicalUsername={setUsername}
              />
            </div>

            <div>
              <label
                htmlFor="pdp-gp-scan-link"
                className="mb-1 block text-[11px] font-semibold text-slate-700 dark:text-slate-200"
              >
                Bước 2 · Link GamePass (tự điền khi chọn)
              </label>
              <div className="flex items-center gap-1.5">
                <input
                  id="pdp-gp-scan-link"
                  type="text"
                  autoComplete="off"
                  spellCheck={false}
                  value={gpLink}
                  onChange={(e) => setGpLink(e.target.value)}
                  placeholder="https://www.roblox.com/game-pass/..."
                  className="h-9 min-w-0 flex-1 rounded-lg border border-slate-200 bg-slate-50 px-2.5 text-xs text-slate-900 placeholder:text-slate-400 focus:border-[var(--accent-primary)] focus:bg-white dark:border-[#272D3D] dark:bg-[#161B26] dark:text-white"
                />
                {gpLink.trim() && (
                  <button
                    type="button"
                    onClick={() => void handleCopy("gp-link", gpLink.trim())}
                    className="inline-flex h-9 shrink-0 items-center gap-1 rounded-lg border border-emerald-300 bg-emerald-50 px-2.5 text-[11px] font-semibold text-emerald-700 hover:bg-emerald-100 dark:border-emerald-500/40 dark:bg-emerald-500/15 dark:text-emerald-300"
                  >
                    {copiedKey === "gp-link" ? (
                      <Check className="h-3.5 w-3.5" aria-hidden="true" />
                    ) : (
                      <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                    )}
                    <span>{copiedKey === "gp-link" ? "Đã chép" : "Chép"}</span>
                  </button>
                )}
              </div>
              <p className="mt-1 text-[10.5px] text-slate-500 dark:text-slate-400">
                Khi mở Mua ngay, chỉ cần dán link đã kiểm tra khớp giá là xong.
              </p>
            </div>
          </div>

          <RobloxGamepassScanner
            robloxUsername={username}
            robloxUserId={matchedUserId}
            expectedRobuxNet={detected.robuxNet}
            expectedGamepassPrice={gpPrice}
            currentLinkValue={gpLink}
            onSelectGamePassUrl={(url) => setGpLink(url)}
          />
        </div>
      )}
    </section>
  );
}
