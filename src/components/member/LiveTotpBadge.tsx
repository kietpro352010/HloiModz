"use client";

import { Check, Copy, ShieldCheck } from "lucide-react";
import { memo, useEffect, useState } from "react";
import { generateTotpCode, type TotpCodeSnapshot } from "@/lib/utils/totp";

export interface LiveTotpBadgeProps {
  secret: string;
}

export const LiveTotpBadge = memo(function LiveTotpBadge({
  secret,
}: LiveTotpBadgeProps) {
  const [snapshot, setSnapshot] = useState<TotpCodeSnapshot | null>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    let active = true;

    const refresh = async () => {
      if (typeof document !== "undefined" && document.hidden) return;
      const res = await generateTotpCode(secret, Date.now());
      if (active) {
        setSnapshot(res);
      }
    };

    void refresh();
    const timer = window.setInterval(() => {
      void refresh();
    }, 1000);
    const onVis = () => {
      if (typeof document !== "undefined" && !document.hidden) {
        void refresh();
      }
    };
    document.addEventListener("visibilitychange", onVis);

    return () => {
      active = false;
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", onVis);
    };
  }, [secret]);

  if (!snapshot) return null;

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
    <div className="mt-1.5 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-cyan-500/30 bg-cyan-500/10 px-2.5 py-1.5 text-xs">
      <div className="flex items-center gap-2">
        <ShieldCheck className="h-3.5 w-3.5 shrink-0 text-cyan-300" aria-hidden="true" />
        <span className="text-[11px] text-cyan-100">Mã 2FA hiện tại:</span>
        <span className="font-mono text-sm font-bold tracking-wider text-white tabular-nums">
          {formattedCode}
        </span>
        <span
          className={`rounded px-1.5 py-0.5 font-mono text-[10px] font-semibold tabular-nums ${
            isExpiringSoon
              ? "bg-amber-500/25 text-amber-200"
              : "bg-black/30 text-cyan-200"
          }`}
        >
          {snapshot.remainingSec}s
        </span>
      </div>

      <button
        type="button"
        onClick={() => void handleCopyOtp()}
        className="inline-flex min-h-8 items-center gap-1 rounded-md border border-cyan-400/40 bg-[var(--bg-primary)] px-2.5 py-1 text-[11px] font-semibold text-cyan-100 transition hover:bg-cyan-500/20"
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
