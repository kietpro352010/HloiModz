"use client";

import {
  motionTokens,
  useShouldReduceMotion,
} from "@animate-ui/react/utils/motion";
import { AlertCircle, CheckCircle2, Info, X } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import Link from "next/link";
import type { ToastItem } from "./ToastProvider";

export interface ToastStackAnimatedProps {
  items: ToastItem[];
  onDismiss: (id: string) => void;
  onPause: (paused: boolean) => void;
}

export default function ToastStackAnimated({
  items,
  onDismiss,
  onPause,
}: ToastStackAnimatedProps) {
  const reduce = useShouldReduceMotion();

  return (
    <div
      onMouseEnter={() => onPause(true)}
      onMouseLeave={() => onPause(false)}
      onFocusCapture={() => onPause(true)}
      onBlurCapture={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget as Node | null)) {
          onPause(false);
        }
      }}
      className="pointer-events-none fixed right-4 bottom-20 z-[85] flex w-[min(22rem,calc(100vw-2rem))] flex-col gap-2 sm:bottom-6"
    >
      <ol aria-live="polite" aria-atomic="false" className="flex flex-col gap-2">
        <AnimatePresence initial={false} mode="popLayout">
          {items.map((item) => {
            const toneStyles =
              item.tone === "error"
                ? "border-red-500/35 bg-zinc-950/95 text-red-100"
                : item.tone === "info"
                  ? "border-sky-500/35 bg-zinc-950/95 text-zinc-100"
                  : "border-emerald-500/35 bg-zinc-950/95 text-zinc-100";

            return (
              <motion.li
                key={item.id}
                role={item.tone === "error" ? "alert" : "status"}
                layout={reduce ? false : "position"}
                initial={
                  reduce
                    ? { opacity: 0 }
                    : {
                        opacity: 0,
                        y: 24,
                        scale: motionTokens.scale.toast,
                        filter: motionTokens.blur.surface,
                      }
                }
                animate={
                  reduce
                    ? { opacity: 1 }
                    : {
                        opacity: 1,
                        y: 0,
                        scale: 1,
                        filter: "blur(0px)",
                        transitionEnd: { filter: "none" },
                      }
                }
                exit={
                  reduce
                    ? { opacity: 0, transition: motionTokens.transition.dismiss }
                    : {
                        opacity: 0,
                        y: 16,
                        scale: motionTokens.scale.toast,
                        filter: motionTokens.blur.surface,
                        transition: motionTokens.transition.dismiss,
                      }
                }
                transition={
                  reduce
                    ? motionTokens.transition.fade
                    : motionTokens.spring.toast
                }
                className={`pointer-events-auto flex items-start gap-2.5 rounded-xl border p-3 shadow-[0_16px_38px_-14px_rgba(0,0,0,0.85)] backdrop-blur-md ${toneStyles}`}
              >
                <span className="mt-0.5 shrink-0">
                  {item.tone === "error" ? (
                    <AlertCircle className="h-4 w-4 text-red-400" aria-hidden="true" />
                  ) : item.tone === "info" ? (
                    <Info className="h-4 w-4 text-sky-400" aria-hidden="true" />
                  ) : (
                    <CheckCircle2 className="h-4 w-4 text-emerald-400" aria-hidden="true" />
                  )}
                </span>
                <div className="min-w-0 flex-1 space-y-1 text-xs">
                  <p className="font-medium leading-snug text-white">
                    {item.title}
                  </p>
                  {item.description ? (
                    <p className="leading-relaxed text-zinc-300">
                      {item.description}
                    </p>
                  ) : null}
                  {item.actionHref && item.actionLabel ? (
                    <Link
                      href={item.actionHref}
                      onClick={() => onDismiss(item.id)}
                      className="inline-flex items-center gap-1 pt-0.5 font-semibold text-[var(--accent-text,#c4b5fd)] underline-offset-4 hover:underline"
                    >
                      {item.actionLabel}
                    </Link>
                  ) : null}
                </div>
                <button
                  type="button"
                  onClick={() => onDismiss(item.id)}
                  aria-label="Đóng thông báo"
                  className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-zinc-400 transition-colors hover:bg-white/[0.08] hover:text-white sm:h-7 sm:w-7"
                >
                  <X className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              </motion.li>
            );
          })}
        </AnimatePresence>
      </ol>
    </div>
  );
}
