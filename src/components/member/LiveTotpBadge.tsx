"use client";

import { Check, Copy, ShieldCheck } from "lucide-react";
import { memo, useEffect, useRef, useState } from "react";
import {
  extractBase32TotpSecret,
  generateTotpCode,
  type TotpCodeSnapshot,
} from "@/lib/utils/totp";

export interface LiveTotpBadgeProps {
  secret: string;
  serverNowMs?: number;
}

export const LiveTotpBadge = memo(function LiveTotpBadge({
  secret,
  serverNowMs,
}: LiveTotpBadgeProps) {
  const [snapshot, setSnapshot] = useState<TotpCodeSnapshot | null>(null);
  const [copied, setCopied] = useState(false);
  const clockOffsetRef = useRef(0);

  useEffect(() => {
    const normalizedSecret = extractBase32TotpSecret(secret);
    if (!normalizedSecret) {
      return;
    }

    clockOffsetRef.current =
      typeof serverNowMs === "number" && Number.isFinite(serverNowMs)
        ? serverNowMs - Date.now()
        : 0;

    let active = true;
    let timer: number | null = null;

    const stopPolling = () => {
      if (timer !== null) {
        window.clearInterval(timer);
        timer = null;
      }
    };

    const refresh = async (): Promise<boolean> => {
      if (typeof document !== "undefined" && document.hidden) return true;
      const syncedNowMs = Date.now() + clockOffsetRef.current;
      const res = await generateTotpCode(normalizedSecret, syncedNowMs);
      if (!active) return false;
      setSnapshot(res);
      if (!res) {
        stopPolling();
        return false;
      }
      return true;
    };

    const onVis = () => {
      if (typeof document !== "undefined" && !document.hidden) {
        void refresh();
      }
    };

    void refresh().then((ok) => {
      if (!active || !ok) return;
      timer = window.setInterval(() => {
        void refresh();
      }, 1000);
      document.addEventListener("visibilitychange", onVis);
    });

    return () => {
      active = false;
      stopPolling();
      document.removeEventListener("visibilitychange", onVis);
    };
  }, [secret, serverNowMs]);

  if (!extractBase32TotpSecret(secret) || !snapshot) return null;

  const formattedCode = `${snapshot.code.slice(0, 3)} ${snapshot.code.slice(3)}`;
  const isExpiringSoon = snapshot.remainingSec <= 5;

  async function handleCopyOtp() {
    if (!snapshot) return;
    try {
      await navigator.clipboard.writeText(snapshot.code);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // Ignore clipboard failure
    }
  }

  return (
    <div className="mt-1.5 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-sky-200 bg-cyan-500/10 px-2.5 py-1.5 text-xs">
      <div className="flex items-center gap-2">
        <ShieldCheck className="h-3.5 w-3.5 shrink-0 text-sky-700" aria-hidden="true" />
        <span className="text-[11px] text-sky-700">Mã 2FA hiện tại:</span>
        <span className="font-mono text-sm font-bold tracking-wider text-slate-900 tabular-nums">
          {formattedCode}
        </span>
        <span
          className={`rounded px-1.5 py-0.5 font-mono text-[10px] font-semibold tabular-nums ${
            isExpiringSoon
              ? "bg-amber-500/25 text-amber-800 dark:text-amber-300"
              : "bg-sky-500/15 text-sky-800 dark:bg-sky-500/20 dark:text-sky-300"
          }`}
        >
          {snapshot.remainingSec}s
        </span>
      </div>

      <button
        type="button"
        onClick={() => void handleCopyOtp()}
        className="inline-flex min-h-8 items-center gap-1 rounded-md border border-sky-200 bg-[var(--bg-primary)] px-2.5 py-1 text-[11px] font-semibold text-sky-700 transition hover:bg-cyan-500/20"
      >
        {copied ? (
          <>
            <Check className="h-3 w-3 text-emerald-400" aria-hidden="true" />
            <span>Đã chép 6 số</span>
          </>
        ) : (
          <>
            <Copy className="h-3 w-3" aria-hidden="true" />
            <span>Copy 2FA</span>
          </>
        )}
      </button>
    </div>
  );
});
