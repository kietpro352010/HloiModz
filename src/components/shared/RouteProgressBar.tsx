"use client";

import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";

const SAFETY_HIDE_MS = 6000;

export function RouteProgressBar() {
  const pathname = usePathname();
  const currentUrlKey = pathname ?? "";

  const [visible, setVisible] = useState(false);
  const [progress, setProgress] = useState(0);
  const prevUrlKeyRef = useRef(currentUrlKey);
  const trickleTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const hideTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const safetyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const clearTimers = () => {
    if (trickleTimerRef.current) {
      clearInterval(trickleTimerRef.current);
      trickleTimerRef.current = null;
    }
    if (hideTimerRef.current) {
      clearTimeout(hideTimerRef.current);
      hideTimerRef.current = null;
    }
    if (safetyTimerRef.current) {
      clearTimeout(safetyTimerRef.current);
      safetyTimerRef.current = null;
    }
  };

  // Finish the progress bar whenever the route changes.
  useEffect(() => {
    if (prevUrlKeyRef.current === currentUrlKey) return;
    prevUrlKeyRef.current = currentUrlKey;

    clearTimers();
    const finishFrame = window.requestAnimationFrame(() => {
      setProgress(100);
      hideTimerRef.current = setTimeout(() => {
        setVisible(false);
        setProgress(0);
      }, 180);
    });

    return () => {
      window.cancelAnimationFrame(finishFrame);
    };
  }, [currentUrlKey]);

  // Listen for internal same-origin navigation link clicks.
  useEffect(() => {
    const startNavigation = () => {
      clearTimers();
      setVisible(true);
      setProgress(22);

      trickleTimerRef.current = setInterval(() => {
        setProgress((prev) => {
          if (prev >= 86) return prev;
          return Math.min(86, prev + Math.max(2, (86 - prev) * 0.22));
        });
      }, 180);

      safetyTimerRef.current = setTimeout(() => {
        clearTimers();
        setVisible(false);
        setProgress(0);
      }, SAFETY_HIDE_MS);
    };

    const handleDocumentClick = (event: MouseEvent) => {
      if (
        event.defaultPrevented ||
        event.button !== 0 ||
        event.metaKey ||
        event.ctrlKey ||
        event.shiftKey ||
        event.altKey
      ) {
        return;
      }

      const target = event.target;
      if (!(target instanceof Element)) return;
      const anchor = target.closest("a[href]");
      if (!(anchor instanceof HTMLAnchorElement)) return;
      if (anchor.hasAttribute("download")) return;
      if (anchor.target && anchor.target !== "_self") return;

      const rawHref = anchor.getAttribute("href");
      if (!rawHref || rawHref.startsWith("#")) return;

      try {
        const nextUrl = new URL(anchor.href, window.location.href);
        if (nextUrl.origin !== window.location.origin) return;
        const currentFull = `${window.location.pathname}${window.location.search}`;
        const nextFull = `${nextUrl.pathname}${nextUrl.search}`;
        if (currentFull === nextFull) return;
        startNavigation();
      } catch {
        // Ignore malformed links
      }
    };

    const handlePopState = () => {
      clearTimers();
      setVisible(false);
      setProgress(0);
    };

    document.addEventListener("click", handleDocumentClick, true);
    window.addEventListener("popstate", handlePopState);
    return () => {
      document.removeEventListener("click", handleDocumentClick, true);
      window.removeEventListener("popstate", handlePopState);
      clearTimers();
    };
  }, []);

  if (!visible && progress === 0) return null;

  return (
    <div
      aria-hidden="true"
      data-testid="route-progress-bar"
      className="pointer-events-none fixed inset-x-0 top-0 z-[100] h-[2.5px] bg-transparent print:hidden"
    >
      <div
        className="h-full bg-gradient-to-r from-[var(--accent-solid)] via-[var(--accent-primary)] to-[var(--accent-secondary)] shadow-[0_0_8px_var(--accent-primary)] transition-[width,opacity] duration-150 ease-out"
        style={{
          width: `${progress}%`,
          opacity: visible ? 1 : 0,
        }}
      />
    </div>
  );
}
