"use client";

import dynamic from "next/dynamic";
import { useCallback, useEffect, useRef, useState } from "react";

export type ToastTone = "success" | "error" | "info";

export interface ToastInput {
  title: string;
  description?: string;
  tone?: ToastTone;
  actionLabel?: string;
  actionHref?: string;
  durationMs?: number;
}

export interface ToastItem extends ToastInput {
  id: string;
  createdAt: number;
}

export const HLOI_TOAST_EVENT = "hloi:toast";

const LazyToastStackAnimated = dynamic(() => import("./ToastStackAnimated"), {
  ssr: false,
});

export function dispatchToast(input: ToastInput): void {
  if (typeof window === "undefined") return;
  window.dispatchEvent(
    new CustomEvent<ToastInput>(HLOI_TOAST_EVENT, { detail: input })
  );
}

/**
 * Zero-overhead global Toast listener: loads `motion/react` stack chunk ONLY after
 * the first toast is dispatched in the current session.
 */
export function ToastProvider() {
  const [items, setItems] = useState<ToastItem[]>([]);
  const [paused, setPaused] = useState(false);
  const seqRef = useRef(0);

  const dismiss = useCallback((id: string) => {
    setItems((prev) => prev.filter((t) => t.id !== id));
  }, []);

  useEffect(() => {
    const handleEvent = (e: Event) => {
      const custom = e as CustomEvent<ToastInput>;
      if (!custom.detail?.title) return;
      seqRef.current += 1;
      const next: ToastItem = {
        ...custom.detail,
        tone: custom.detail.tone ?? "success",
        durationMs: custom.detail.durationMs ?? 3800,
        id: `toast-${Date.now()}-${seqRef.current}`,
        createdAt: Date.now(),
      };
      setItems((prev) => [...prev.slice(-3), next]);
    };

    window.addEventListener(HLOI_TOAST_EVENT, handleEvent);
    return () => window.removeEventListener(HLOI_TOAST_EVENT, handleEvent);
  }, []);

  useEffect(() => {
    if (paused || items.length === 0) return;
    const timer = window.setTimeout(() => {
      const now = Date.now();
      setItems((prev) =>
        prev.filter((item) => now - item.createdAt < (item.durationMs ?? 3800))
      );
    }, 600);
    return () => window.clearTimeout(timer);
  }, [items, paused]);

  if (items.length === 0) return null;

  return (
    <LazyToastStackAnimated
      items={items}
      onDismiss={dismiss}
      onPause={setPaused}
    />
  );
}
