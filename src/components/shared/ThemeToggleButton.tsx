"use client";

import { Moon, Sun } from "lucide-react";
import { useEffect, useState } from "react";
import { cn } from "@/lib/utils/cn";

export const COLOR_SCHEME_STORAGE_KEY = "color-scheme";
const THEME_CHANGE_EVENT = "ketstore:theme-change";

export type ResolvedTheme = "light" | "dark";

function getSystemScheme(): ResolvedTheme {
  if (
    typeof window === "undefined" ||
    typeof window.matchMedia !== "function"
  ) {
    return "light";
  }
  return window.matchMedia("(prefers-color-scheme: dark)").matches
    ? "dark"
    : "light";
}

function readStoredScheme(): ResolvedTheme | null {
  if (typeof window === "undefined") return null;
  try {
    const val = window.localStorage.getItem(COLOR_SCHEME_STORAGE_KEY);
    if (val === "light" || val === "dark") return val;
  } catch {
    // Ignore storage access errors in private browsing
  }
  return null;
}

export function applyColorSchemeToDocument(stored: ResolvedTheme | null): ResolvedTheme {
  const resolved: ResolvedTheme = stored ?? getSystemScheme();
  if (typeof document !== "undefined") {
    const metaContent = stored ?? "light dark";
    let meta = document.querySelector<HTMLMetaElement>('meta[name="color-scheme"]');
    if (!meta) {
      meta = document.createElement("meta");
      meta.name = "color-scheme";
      document.head.appendChild(meta);
    }
    meta.content = metaContent;
    document.documentElement.classList.toggle("dark", resolved === "dark");
    document.documentElement.dataset.theme = resolved;
  }
  return resolved;
}

interface ThemeToggleButtonProps {
  className?: string;
  showLabel?: boolean;
}

export function ThemeToggleButton({
  className,
  showLabel = false,
}: ThemeToggleButtonProps) {
  const [resolved, setResolved] = useState<ResolvedTheme>("light");

  useEffect(() => {
    const sync = () => {
      const next = applyColorSchemeToDocument(readStoredScheme());
      setResolved(next);
    };

    sync();

    const handleStorage = (e: StorageEvent) => {
      if (e.key === null || e.key === COLOR_SCHEME_STORAGE_KEY) {
        sync();
      }
    };

    const mq =
      typeof window.matchMedia === "function"
        ? window.matchMedia("(prefers-color-scheme: dark)")
        : null;

    const handleSystemChange = () => {
      // Never clear an explicit stored user preference; only re-sync DOM if following system
      const next = applyColorSchemeToDocument(readStoredScheme());
      setResolved(next);
    };

    window.addEventListener("storage", handleStorage);
    window.addEventListener(THEME_CHANGE_EVENT, sync);
    mq?.addEventListener("change", handleSystemChange);

    return () => {
      window.removeEventListener("storage", handleStorage);
      window.removeEventListener(THEME_CHANGE_EVENT, sync);
      mq?.removeEventListener("change", handleSystemChange);
    };
  }, []);

  function handleToggle() {
    const current = readStoredScheme() ?? getSystemScheme();
    const target: ResolvedTheme = current === "dark" ? "light" : "dark";
    const system = getSystemScheme();

    try {
      if (target === system) {
        window.localStorage.removeItem(COLOR_SCHEME_STORAGE_KEY);
      } else {
        window.localStorage.setItem(COLOR_SCHEME_STORAGE_KEY, target);
      }
    } catch {
      // Still apply theme to document even if localStorage is blocked
    }

    const next = applyColorSchemeToDocument(target === system ? null : target);
    setResolved(next);
    window.dispatchEvent(new Event(THEME_CHANGE_EVENT));
  }

  const isDark = resolved === "dark";

  return (
    <button
      type="button"
      onClick={handleToggle}
      data-testid="theme-toggle-button"
      aria-label={
        isDark ? "Chuyển sang giao diện sáng" : "Chuyển sang giao diện tối"
      }
      title={isDark ? "Chuyển sang giao diện sáng" : "Chuyển sang giao diện tối"}
      className={cn(
        "inline-flex h-10 shrink-0 items-center justify-center gap-1.5 rounded-full border border-slate-900/25 bg-white text-slate-800 transition-colors hover:border-[#1447E6] hover:bg-blue-50/60 hover:text-[#1447E6] dark:border-[#272D3D] dark:bg-[#161B26] dark:!text-amber-300 dark:hover:border-[#3B82F6] dark:hover:bg-[#1E2636]",
        showLabel ? "px-3 text-xs font-semibold" : "w-10",
        className
      )}
    >
      {isDark ? (
        <Sun key="sun" className="ket-icon-pop h-4 w-4 shrink-0" aria-hidden="true" />
      ) : (
        <Moon key="moon" className="ket-icon-pop h-4 w-4 shrink-0" aria-hidden="true" />
      )}
      {showLabel ? (
        <span>{isDark ? "Giao diện sáng" : "Giao diện tối"}</span>
      ) : (
        <span className="visually-hidden">
          {isDark ? "Chuyển sang giao diện sáng" : "Chuyển sang giao diện tối"}
        </span>
      )}
    </button>
  );
}
