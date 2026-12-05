"use client";

import { CountingNumber } from "@animate-ui/react/primitives/texts/counting-number";
import { AnimateUIProvider } from "@animate-ui/react/provider";
import {
  motionTokens,
  useShouldReduceMotion,
} from "@animate-ui/react/utils/motion";
import { AnimatePresence, motion } from "motion/react";
import type {
  ComponentPropsWithoutRef,
  PointerEvent,
  ReactNode,
} from "react";

export const MOTION_SPRINGS = motionTokens.spring;
export const MOTION_TRANSITIONS = motionTokens.transition;

/**
 * Root motion provider configured with user reduced-motion preference.
 */
export function AppMotionProvider({ children }: { children: ReactNode }) {
  return <AnimateUIProvider reducedMotion="user">{children}</AnimateUIProvider>;
}

export interface AnimatedMetricValueProps {
  value: number;
  suffix?: string;
  className?: string;
  delayMs?: number;
}

/**
 * Renders numeric KPI metrics with Animate UI counting interpolation on interactive views
 * while keeping SSR output & screen-reader text complete and immediate under reduced motion.
 */
export function AnimatedMetricValue({
  value,
  suffix = "",
  className = "",
  delayMs = 40,
}: AnimatedMetricValueProps) {
  const safeValue = Number.isFinite(value) ? Math.trunc(value) : 0;
  const startFrom =
    Math.abs(safeValue) >= 100
      ? Math.trunc(safeValue * 0.72)
      : safeValue > 0
        ? Math.max(0, safeValue - Math.min(safeValue, 6))
        : 0;

  return (
    <span className={`inline-flex items-baseline tabular-nums ${className}`}>
      <CountingNumber
        number={safeValue}
        fromNumber={startFrom}
        thousandSeparator="."
        delay={delayMs}
        inView
        inViewOnce
        transition={motionTokens.spring.number}
      />
      {suffix ? <span>{suffix}</span> : null}
    </span>
  );
}

/**
 * Shared layoutId spring indicator for tab rails and compact navigation pills.
 * Drops out immediately without exit fade so active highlights never double.
 */
export function GlidingPillIndicator({
  layoutId,
  className = "absolute inset-0 rounded-lg border border-[var(--accent-primary)]/45 bg-[var(--accent-primary)]/16",
}: {
  layoutId: string;
  className?: string;
}) {
  return (
    <motion.span
      layoutId={layoutId}
      aria-hidden="true"
      transition={motionTokens.spring.selection}
      className={className}
    />
  );
}

/**
 * Tactile blur-scaled icon swap inside interactive copy buttons without remounting the button element.
 */
export function TactileCopyIcon({
  copied,
  idleIcon,
  copiedIcon,
}: {
  copied: boolean;
  idleIcon: ReactNode;
  copiedIcon: ReactNode;
}) {
  const reduce = useShouldReduceMotion();

  return (
    <AnimatePresence mode="popLayout" initial={false}>
      <motion.span
        key={copied ? "copied" : "idle"}
        initial={
          reduce
            ? { opacity: 0 }
            : {
                opacity: 0,
                filter: motionTokens.blur.icon,
                transform: `scale(${motionTokens.scale.icon})`,
              }
        }
        animate={{
          opacity: 1,
          filter: "blur(0px)",
          transform: "scale(1)",
        }}
        exit={
          reduce
            ? { opacity: 0 }
            : {
                opacity: 0,
                filter: motionTokens.blur.icon,
                transform: `scale(${motionTokens.scale.icon})`,
              }
        }
        transition={motionTokens.transition.swap}
        className="inline-flex items-center justify-center"
      >
        {copied ? copiedIcon : idleIcon}
      </motion.span>
    </AnimatePresence>
  );
}

export interface SpotlightSurfaceProps extends ComponentPropsWithoutRef<"div"> {
  children: ReactNode;
}

/**
 * Specular cursor-tracking surface that updates CSS custom properties (--spot-x, --spot-y)
 * directly on the element for mouse pointers with zero React state re-renders.
 */
export function SpotlightSurface({
  children,
  onPointerMove,
  ...props
}: SpotlightSurfaceProps) {
  const handlePointerMove = (event: PointerEvent<HTMLDivElement>) => {
    if (event.pointerType === "mouse") {
      const rect = event.currentTarget.getBoundingClientRect();
      event.currentTarget.style.setProperty(
        "--spot-x",
        `${Math.round(event.clientX - rect.left)}px`
      );
      event.currentTarget.style.setProperty(
        "--spot-y",
        `${Math.round(event.clientY - rect.top)}px`
      );
    }
    onPointerMove?.(event);
  };

  return (
    <div data-spotlight="true" onPointerMove={handlePointerMove} {...props}>
      {children}
    </div>
  );
}
