"use client";

import { Check, Copy } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { TactileCopyIcon } from "@/components/motion/MotionPrimitives";
import { dispatchToast } from "@/components/shared/ToastProvider";

export interface SupportBankCopyButtonProps {
  accountNumber: string;
}

export function SupportBankCopyButton({
  accountNumber,
}: SupportBankCopyButtonProps) {
  const [copied, setCopied] = useState(false);
  const timerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
      }
    };
  }, []);

  const cleanNumber = accountNumber.replace(/\s+/g, "");
  if (!cleanNumber) return null;

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(cleanNumber);
      setCopied(true);
      dispatchToast({
        title: "Đã sao chép số tài khoản ngân hàng",
        description: cleanNumber,
        tone: "success",
      });
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
      }
      timerRef.current = window.setTimeout(() => {
        setCopied(false);
      }, 1600);
    } catch {
      // Ignore clipboard permission errors
    }
  };

  return (
    <button
      type="button"
      onClick={() => void handleCopy()}
      aria-label={`Sao chép số tài khoản ${cleanNumber}`}
      className="mt-1.5 inline-flex min-h-11 items-center gap-1.5 rounded-lg border border-slate-200 bg-[var(--bg-secondary)] px-2.5 py-1 font-mono text-[11px] font-semibold text-[var(--accent-text)] transition hover:border-[var(--accent-primary)]/50 hover:text-slate-900 active:scale-[0.97] sm:min-h-8"
    >
      <TactileCopyIcon
        copied={copied}
        idleIcon={<Copy className="h-3 w-3" aria-hidden="true" />}
        copiedIcon={
          <Check className="h-3 w-3 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
        }
      />
      <span>{copied ? "Đã chép STK" : "Sao chép STK"}</span>
    </button>
  );
}
