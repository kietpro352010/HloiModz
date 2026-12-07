"use client";

import { AnimateUIProvider } from "@animate-ui/react/provider";
import type { ReactNode } from "react";

/**
 * Lightweight root motion provider without importing `motion/react` (~180 KB raw),
 * keeping Auth & static routes lean until an interactive motion leaf mounts.
 */
export function AppMotionProvider({ children }: { children: ReactNode }) {
  return <AnimateUIProvider reducedMotion="user">{children}</AnimateUIProvider>;
}
