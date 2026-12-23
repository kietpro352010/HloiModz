"use client";

import { Check } from "lucide-react";

export interface TransferProgressStepperProps {
  currentStep: 1 | 2 | 3;
  mode?: "checkout" | "deposit";
}

export function TransferProgressStepper({
  currentStep,
  mode = "deposit",
}: TransferProgressStepperProps) {
  const steps =
    mode === "checkout"
      ? [
          { step: 1 as const, label: "Khóa mã HLM" },
          { step: 2 as const, label: "Quét QR / CK" },
          { step: 3 as const, label: "Tự mở khóa đơn" },
        ]
      : [
          { step: 1 as const, label: "Khóa mã HLM" },
          { step: 2 as const, label: "Quét QR / CK" },
          { step: 3 as const, label: "Tự động cộng Ví" },
        ];

  return (
    <ol
      aria-label="Tiến trình chuyển khoản tự động"
      className="grid grid-cols-1 gap-1 rounded-xl border border-slate-200 bg-[var(--surface-inset,rgba(9,9,11,0.72))] p-1.5 text-[10.5px] min-[420px]:grid-cols-3 sm:gap-1.5 sm:p-2 sm:text-[11px]"
    >
      {steps.map(({ step, label }) => {
        const isDone = step < currentStep;
        const isActive = step === currentStep;
        return (
          <li
            key={step}
            aria-current={isActive ? "step" : undefined}
            className={`flex min-w-0 items-center gap-1 rounded-lg px-1.5 py-1 font-medium transition-colors sm:gap-1.5 sm:px-2 sm:py-1.5 ${
              isActive
                ? "border border-[var(--accent-primary)]/40 bg-[var(--accent-primary)]/14 text-[var(--accent-primary)] font-semibold"
                : isDone
                  ? "text-emerald-700 dark:text-emerald-300"
                  : "text-zinc-400"
            }`}
          >
            <span
              className={`inline-flex h-4 w-4 shrink-0 items-center justify-center rounded-full font-mono text-[10px] font-bold ${
                isDone
                  ? "bg-emerald-500/20 text-emerald-700 dark:text-emerald-300"
                  : isActive
                    ? "bg-[var(--accent-solid,#193CB8)] text-white"
                    : "bg-slate-50 text-slate-500"
              }`}
            >
              {isDone ? (
                <Check className="h-2.5 w-2.5" aria-hidden="true" />
              ) : (
                step
              )}
            </span>
            <span className="truncate">{label}</span>
          </li>
        );
      })}
    </ol>
  );
}
