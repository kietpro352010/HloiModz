"use client";

import {
  AlertCircle,
  Check,
  CheckCircle2,
  Copy,
  ExternalLink,
  Link2,
  Loader2,
  Radar,
  Sparkles,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";
import type { RobloxScannedGamePass } from "@/lib/roblox/gamepass";
import { extractRobloxGamePassId } from "@/lib/roblox/gamepass";

export interface RobloxGamepassScannerProps {
  robloxUsername: string;
  robloxUserId?: number | null;
  expectedRobuxNet?: number | null;
  expectedGamepassPrice?: number | null;
  currentLinkValue: string;
  disabled?: boolean;
  onSelectGamePassUrl: (url: string, gp: RobloxScannedGamePass) => void;
}

type ScanState =
  | { status: "idle" }
  | { status: "scanning" }
  | {
      status: "ready";
      gamesCount: number;
      passes: RobloxScannedGamePass[];
    }
  | { status: "error"; message: string; transient: boolean };

type VerifyState =
  | { status: "idle" }
  | { status: "checking" }
  | { status: "verified"; pass: RobloxScannedGamePass; matches: boolean | null }
  | { status: "error"; message: string };

export function RobloxGamepassScanner({
  robloxUsername,
  robloxUserId = null,
  expectedRobuxNet = null,
  expectedGamepassPrice = null,
  currentLinkValue,
  disabled = false,
  onSelectGamePassUrl,
}: RobloxGamepassScannerProps) {
  const cleanUser = robloxUsername
    .split(/\r?\n/, 1)[0]
    ?.trim()
    .replace(/^@+/, "") ?? "";
  const [scanState, setScanState] = useState<ScanState>({ status: "idle" });
  const [scannedTargetKey, setScannedTargetKey] = useState("");
  const [verifyState, setVerifyState] = useState<VerifyState>({
    status: "idle",
  });
  const [verifiedLinkKey, setVerifiedLinkKey] = useState("");
  const [copyFeedback, setCopyFeedback] = useState<"" | "copied" | "failed">(
    ""
  );
  const copyTimerRef = useRef<number | null>(null);
  const scanAbortRef = useRef<AbortController | null>(null);
  const verifyAbortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    return () => {
      scanAbortRef.current?.abort();
      verifyAbortRef.current?.abort();
      if (copyTimerRef.current) window.clearTimeout(copyTimerRef.current);
    };
  }, []);

  const currentTargetKey = `${robloxUserId ?? ""}|${cleanUser.toLowerCase()}`;
  const isScanStale = scannedTargetKey !== currentTargetKey;
  const effectiveScanState: ScanState = isScanStale
    ? { status: "idle" }
    : scanState;

  const isVerifyStale = verifiedLinkKey !== currentLinkValue.trim();
  const effectiveVerifyState: VerifyState = isVerifyStale
    ? { status: "idle" }
    : verifyState;

  const parsedCurrentId = extractRobloxGamePassId(currentLinkValue);

  const handleCopyExpectedPrice = async () => {
    if (!expectedGamepassPrice) return;
    if (copyTimerRef.current) window.clearTimeout(copyTimerRef.current);
    try {
      await navigator.clipboard.writeText(String(expectedGamepassPrice));
      setCopyFeedback("copied");
    } catch {
      setCopyFeedback("failed");
    }
    copyTimerRef.current = window.setTimeout(() => {
      setCopyFeedback("");
    }, 2000);
  };

  const handleAutoScan = async () => {
    if (disabled || effectiveScanState.status === "scanning") return;
    if (!robloxUserId && cleanUser.length < 3) {
      setScannedTargetKey(currentTargetKey);
      setScanState({
        status: "error",
        transient: false,
        message:
          "Nhập Username Roblox (tối thiểu 3 ký tự) rồi bấm Quét GamePass.",
      });
      return;
    }

    scanAbortRef.current?.abort();
    const controller = new AbortController();
    scanAbortRef.current = controller;

    setScannedTargetKey(currentTargetKey);
    setScanState({ status: "scanning" });

    try {
      const res = await fetch("/api/roblox/gamepasses", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mode: "scan",
          userId: robloxUserId ?? undefined,
          username: cleanUser || undefined,
          expectedPrice: expectedGamepassPrice ?? undefined,
        }),
        signal: controller.signal,
      });
      const json = (await res.json()) as {
        ok?: boolean;
        transient?: boolean;
        error?: string;
        gamesCount?: number;
        gamePasses?: RobloxScannedGamePass[];
      };

      if (controller.signal.aborted) return;

      if (json.ok && Array.isArray(json.gamePasses)) {
        setScanState({
          status: "ready",
          gamesCount: Number(json.gamesCount ?? 0),
          passes: json.gamePasses,
        });
        return;
      }

      setScanState({
        status: "error",
        transient: Boolean(json.transient || res.status >= 500),
        message:
          json.error ||
          "Không quét được GamePass công khai. Bạn có thể dán link GamePass để kiểm tra trực tiếp.",
      });
    } catch (err) {
      if (err instanceof DOMException && err.name === "AbortError") return;
      setScanState({
        status: "error",
        transient: true,
        message:
          "Kết nối Roblox chậm — hãy dán link GamePass của bạn và bấm Kiểm tra GP.",
      });
    }
  };

  const handleVerifyLink = async () => {
    const trimmed = currentLinkValue.trim();
    if (disabled || effectiveVerifyState.status === "checking" || !trimmed) {
      return;
    }

    verifyAbortRef.current?.abort();
    const controller = new AbortController();
    verifyAbortRef.current = controller;

    setVerifiedLinkKey(trimmed);
    setVerifyState({ status: "checking" });

    try {
      const res = await fetch("/api/roblox/gamepasses", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mode: "verify",
          gamePassUrl: trimmed,
          expectedPrice: expectedGamepassPrice ?? undefined,
        }),
        signal: controller.signal,
      });
      const json = (await res.json()) as {
        ok?: boolean;
        found?: boolean;
        error?: string;
        gamePass?: RobloxScannedGamePass;
        matchesExpectedPrice?: boolean | null;
      };

      if (controller.signal.aborted) return;

      if (json.ok && json.gamePass) {
        setVerifyState({
          status: "verified",
          pass: json.gamePass,
          matches:
            typeof json.matchesExpectedPrice === "boolean"
              ? json.matchesExpectedPrice
              : null,
        });
        return;
      }

      setVerifyState({
        status: "error",
        message:
          json.error ||
          "Không tìm thấy GamePass này. Kiểm tra lại đường dẫn GamePass.",
      });
    } catch (err) {
      if (err instanceof DOMException && err.name === "AbortError") return;
      setVerifyState({
        status: "error",
        message: "Không thể xác minh GamePass lúc này — bạn vẫn có thể đặt đơn.",
      });
    }
  };

  const canScan =
    !disabled &&
    effectiveScanState.status !== "scanning" &&
    (Boolean(robloxUserId) || cleanUser.length >= 3);

  return (
    <div
      data-testid="roblox-gamepass-scanner"
      className="mt-2 space-y-2 rounded-xl border border-blue-200/90 bg-blue-50/55 p-2.5 text-xs dark:border-blue-500/30 dark:bg-blue-500/10"
    >
      {expectedGamepassPrice !== null && expectedGamepassPrice > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-blue-200/80 bg-white px-2.5 py-2 dark:border-blue-500/30 dark:bg-[#0D1321]">
          <div className="min-w-0">
            <p className="text-[10.5px] font-medium text-slate-500 dark:text-slate-400">
              Giá GamePass cần tạo (chưa qua thuế 30%):
            </p>
            <p className="mt-0.5 flex flex-wrap items-baseline gap-1.5 font-mono text-xs font-bold text-[#1447E6] tabular-nums dark:text-sky-300">
              <span>{expectedGamepassPrice.toLocaleString("vi-VN")} Robux</span>
              {expectedRobuxNet ? (
                <span className="font-sans text-[10.5px] font-medium text-emerald-700 dark:text-emerald-300">
                  → Thực nhận {expectedRobuxNet.toLocaleString("vi-VN")} R$ (70%)
                </span>
              ) : null}
            </p>
          </div>
          <div className="flex shrink-0 items-center gap-1.5">
            <button
              type="button"
              data-testid="copy-expected-gp-price-btn"
              onClick={() => void handleCopyExpectedPrice()}
              aria-label={`Sao chép giá GamePass ${expectedGamepassPrice} Robux`}
              className="inline-flex min-h-8 items-center gap-1 rounded-lg border border-blue-200 bg-blue-50 px-2.5 py-1 text-[11px] font-semibold text-[#1447E6] transition hover:bg-blue-100 active:scale-[0.97] dark:border-blue-500/35 dark:bg-blue-500/20 dark:text-blue-200"
            >
              {copyFeedback === "copied" ? (
                <Check className="h-3.5 w-3.5 text-emerald-600" aria-hidden="true" />
              ) : (
                <Copy className="h-3.5 w-3.5" aria-hidden="true" />
              )}
              <span>{copyFeedback === "copied" ? "Đã chép" : "Chép giá"}</span>
            </button>
            <span role="status" className="visually-hidden">
              {copyFeedback === "copied"
                ? `Đã sao chép ${expectedGamepassPrice}`
                : copyFeedback === "failed"
                  ? "Không thể sao chép"
                  : ""}
            </span>
            <a
              href="https://create.roblox.com/dashboard/creations"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex min-h-8 items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-2 py-1 text-[10.5px] font-semibold text-slate-700 transition hover:border-slate-300 hover:text-slate-900 dark:border-[#272D3D] dark:bg-[#161B26] dark:text-slate-200"
            >
              <span>Tạo GP</span>
              <ExternalLink className="h-3 w-3" aria-hidden="true" />
            </a>
          </div>
        </div>
      )}

      <div className="flex flex-wrap items-center gap-1.5">
        <button
          type="button"
          data-testid="roblox-auto-scan-gp-btn"
          disabled={!canScan}
          onClick={() => void handleAutoScan()}
          className="inline-flex min-h-8.5 items-center gap-1.5 rounded-lg bg-[var(--accent-solid)] px-3 py-1 text-[11px] font-semibold text-white shadow-2xs transition hover:brightness-110 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-50"
        >
          {effectiveScanState.status === "scanning" ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
          ) : (
            <Radar className="h-3.5 w-3.5" aria-hidden="true" />
          )}
          <span>
            {effectiveScanState.status === "scanning"
              ? "Đang quét GamePass..."
              : "Auto-Scan GamePass"}
          </span>
        </button>

        {parsedCurrentId !== null && (
          <button
            type="button"
            data-testid="roblox-verify-gp-link-btn"
            disabled={disabled || effectiveVerifyState.status === "checking"}
            onClick={() => void handleVerifyLink()}
            className="inline-flex min-h-8.5 items-center gap-1.5 rounded-lg border border-emerald-300 bg-white px-2.5 py-1 text-[11px] font-semibold text-emerald-700 transition hover:bg-emerald-50 active:scale-[0.98] disabled:opacity-50 dark:border-emerald-500/40 dark:bg-[#0D1321] dark:text-emerald-300"
          >
            {effectiveVerifyState.status === "checking" ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
            ) : (
              <Link2 className="h-3.5 w-3.5" aria-hidden="true" />
            )}
            <span>Kiểm tra link GP</span>
          </button>
        )}

        <span className="text-[10.5px] text-slate-600 dark:text-slate-300">
          Tự quét GP công khai hoặc dán link GP (hỗ trợ cả game Private)
        </span>
      </div>

      {effectiveVerifyState.status === "verified" && (
        <div
          role="status"
          data-testid="roblox-verify-gp-result"
          className={`flex flex-wrap items-center justify-between gap-2 rounded-lg border px-2.5 py-2 text-[11px] ${
            effectiveVerifyState.matches === false ||
            !effectiveVerifyState.pass.isForSale
              ? "border-amber-300 bg-amber-50 text-amber-900 dark:border-amber-500/40 dark:bg-amber-500/15 dark:text-amber-200"
              : "border-emerald-300 bg-emerald-50 text-emerald-900 dark:border-emerald-500/40 dark:bg-emerald-500/15 dark:text-emerald-200"
          }`}
        >
          <div className="min-w-0">
            <p className="flex items-center gap-1.5 font-bold">
              {effectiveVerifyState.matches !== false &&
              effectiveVerifyState.pass.isForSale ? (
                <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-600" aria-hidden="true" />
              ) : (
                <AlertCircle className="h-3.5 w-3.5 shrink-0 text-amber-600" aria-hidden="true" />
              )}
              <span className="truncate">{effectiveVerifyState.pass.name}</span>
              <span className="font-mono text-[10px] opacity-80">
                #{effectiveVerifyState.pass.id}
              </span>
            </p>
            <p className="mt-0.5 text-[10.5px] tabular-nums">
              {!effectiveVerifyState.pass.isForSale
                ? "GamePass chưa bật bán (Item for Sale = OFF) — hãy bật lại trên Roblox."
                : effectiveVerifyState.matches === true
                  ? `Khớp chính xác ${effectiveVerifyState.pass.price?.toLocaleString("vi-VN")} R$ · Chủ GP: ${effectiveVerifyState.pass.creatorName ?? "Roblox"}`
                  : effectiveVerifyState.matches === false &&
                      expectedGamepassPrice
                    ? `Đang đặt ${effectiveVerifyState.pass.price?.toLocaleString("vi-VN")} R$ — cần chỉnh đúng ${expectedGamepassPrice.toLocaleString("vi-VN")} R$.`
                    : `Giá hiện tại: ${effectiveVerifyState.pass.price?.toLocaleString("vi-VN")} R$ · Chủ GP: ${effectiveVerifyState.pass.creatorName ?? "Roblox"}`}
            </p>
          </div>
        </div>
      )}

      {effectiveVerifyState.status === "error" && (
        <p
          role="alert"
          className="flex items-start gap-1.5 rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1.5 text-[11px] text-rose-800 dark:border-rose-500/35 dark:bg-rose-500/15 dark:text-rose-200"
        >
          <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span>{effectiveVerifyState.message}</span>
        </p>
      )}

      {effectiveScanState.status === "error" && (
        <p
          role="status"
          className="flex items-start gap-1.5 rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-1.5 text-[11px] text-amber-900 dark:border-amber-500/35 dark:bg-amber-500/15 dark:text-amber-200"
        >
          <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span>{effectiveScanState.message}</span>
        </p>
      )}

      {effectiveScanState.status === "ready" && (
        <div
          data-testid="roblox-scanned-gp-list"
          className="space-y-1.5 pt-0.5"
        >
          {effectiveScanState.passes.length === 0 ? (
            <div className="rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-[11px] text-slate-600 dark:border-[#272D3D] dark:bg-[#0D1321] dark:text-slate-300">
              {effectiveScanState.gamesCount === 0
                ? "Chưa tìm thấy Experience công khai nào trên nick này. Nếu game đang để Private, hãy dán thẳng link GamePass vào ô trên rồi bấm Kiểm tra link GP."
                : `Đã quét ${effectiveScanState.gamesCount} Experience nhưng chưa thấy GamePass nào. Hãy bấm nút "Tạo GP" để tạo mới với giá ${expectedGamepassPrice ? `${expectedGamepassPrice.toLocaleString("vi-VN")} R$` : "yêu cầu"}.`}
            </div>
          ) : (
            <>
              <p className="text-[10.5px] font-semibold text-slate-600 dark:text-slate-300">
                Tìm thấy {effectiveScanState.passes.length} GamePass từ{" "}
                {effectiveScanState.gamesCount} Experience — bấm chọn để tự điền link:
              </p>
              <div className="max-h-44 space-y-1.5 overflow-y-auto pr-0.5">
                {effectiveScanState.passes.slice(0, 12).map((gp) => {
                  const isExactMatch =
                    expectedGamepassPrice !== null &&
                    gp.isForSale &&
                    gp.price === expectedGamepassPrice;
                  const isSelected = parsedCurrentId === gp.id;
                  return (
                    <button
                      key={gp.id}
                      type="button"
                      data-testid={`scanned-gp-item-${gp.id}`}
                      onClick={() => onSelectGamePassUrl(gp.url, gp)}
                      className={`flex w-full items-center justify-between gap-2 rounded-lg border px-2.5 py-2 text-left transition active:scale-[0.99] ${
                        isSelected
                          ? "border-[#1447E6] bg-blue-50 ring-1 ring-[#1447E6]/40 dark:border-blue-400 dark:bg-blue-500/20"
                          : isExactMatch
                            ? "border-emerald-300 bg-emerald-50/85 hover:border-emerald-500 dark:border-emerald-500/40 dark:bg-emerald-500/15"
                            : "border-slate-200 bg-white hover:border-[#1447E6]/50 dark:border-[#272D3D] dark:bg-[#0D1321]"
                      }`}
                    >
                      <div className="min-w-0 flex-1">
                        <p className="flex items-center gap-1.5 truncate font-semibold text-slate-900 dark:text-white">
                          <span className="truncate">{gp.name}</span>
                          {isExactMatch && (
                            <span className="inline-flex shrink-0 items-center gap-0.5 rounded bg-emerald-600 px-1.5 py-0.5 text-[9.5px] font-bold text-white">
                              <Sparkles className="h-2.5 w-2.5" aria-hidden="true" />
                              Khớp giá
                            </span>
                          )}
                        </p>
                        <p className="truncate text-[10px] text-slate-500 dark:text-slate-400">
                          {gp.gameName ?? "Roblox Experience"} · ID #{gp.id}
                        </p>
                      </div>
                      <div className="flex shrink-0 flex-col items-end gap-0.5">
                        <span
                          className={`font-mono text-[11px] font-bold tabular-nums ${
                            !gp.isForSale
                              ? "text-rose-600 dark:text-rose-400"
                              : isExactMatch
                                ? "text-emerald-700 dark:text-emerald-300"
                                : "text-slate-800 dark:text-slate-200"
                          }`}
                        >
                          {gp.isForSale && gp.price !== null
                            ? `${gp.price.toLocaleString("vi-VN")} R$`
                            : "Chưa bật bán"}
                        </span>
                        <span className="text-[10px] font-semibold text-[#1447E6] dark:text-sky-300">
                          {isSelected ? "Đã chọn ✓" : "Chọn GP"}
                        </span>
                      </div>
                    </button>
                  );
                })}
              </div>
            </>
          )}
        </div>
      )}
    </div>
  );
}
