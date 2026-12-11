"use client";

import { useEffect, useRef, useSyncExternalStore } from "react";

export const MOBILE_PARTICLE_CAP = 30;
export const DESKTOP_PARTICLE_CAP = 56;
export const MOBILE_BREAKPOINT_PX = 768;

export function getParticleCountForWidth(
  width: number,
  reducedMotion: boolean
): number {
  if (reducedMotion || !Number.isFinite(width) || width <= 0) {
    return 0;
  }
  if (width < MOBILE_BREAKPOINT_PX) {
    return Math.min(MOBILE_PARTICLE_CAP, Math.max(12, Math.floor(width / 18)));
  }
  return Math.min(DESKTOP_PARTICLE_CAP, Math.max(24, Math.floor(width / 24)));
}

function subscribeReducedMotion(onStoreChange: () => void): () => void {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
    return () => {};
  }
  const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
  mq.addEventListener("change", onStoreChange);
  return () => mq.removeEventListener("change", onStoreChange);
}

function getReducedMotionSnapshot(): boolean {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
    return false;
  }
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

function getReducedMotionServerSnapshot(): boolean {
  return false;
}

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  z: number;
  swayPhase: number;
  size: number;
  alpha: number;
  useSecondary: boolean;
}

function parseColorRgb(colorStr: string): string | null {
  const clean = colorStr.trim();
  const hex6 = /^#([0-9a-f]{6})$/i.exec(clean);
  if (hex6 && hex6[1]) {
    const hex = hex6[1];
    const r = Number.parseInt(hex.slice(0, 2), 16);
    const g = Number.parseInt(hex.slice(2, 4), 16);
    const b = Number.parseInt(hex.slice(4, 6), 16);
    return `${r}, ${g}, ${b}`;
  }
  const hex3 = /^#([0-9a-f]{3})$/i.exec(clean);
  if (hex3 && hex3[1]) {
    const h = hex3[1];
    const r = Number.parseInt(`${h[0]}${h[0]}`, 16);
    const g = Number.parseInt(`${h[1]}${h[1]}`, 16);
    const b = Number.parseInt(`${h[2]}${h[2]}`, 16);
    return `${r}, ${g}, ${b}`;
  }
  const rgbMatch = /^rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/i.exec(clean);
  if (rgbMatch) {
    return `${rgbMatch[1]}, ${rgbMatch[2]}, ${rgbMatch[3]}`;
  }
  return null;
}

/**
 * Pre-renders a soft optical-halo particle sprite onto an offscreen canvas once
 * so the RAF loop uses GPU-friendly `drawImage` without per-frame gradient/shadow cost.
 */
function createGlowSprite(colorStr: string): HTMLCanvasElement | null {
  if (typeof document === "undefined") return null;
  const size = 48;
  const center = size / 2;
  const sprite = document.createElement("canvas");
  sprite.width = size;
  sprite.height = size;
  const sCtx = sprite.getContext("2d");
  if (!sCtx) return null;

  const rgb = parseColorRgb(colorStr) ?? "139, 92, 246";
  const grad = sCtx.createRadialGradient(center, center, 0.5, center, center, center);
  grad.addColorStop(0, "rgba(255, 255, 255, 0.96)");
  grad.addColorStop(0.16, `rgba(${rgb}, 0.9)`);
  grad.addColorStop(0.42, `rgba(${rgb}, 0.42)`);
  grad.addColorStop(0.72, `rgba(${rgb}, 0.12)`);
  grad.addColorStop(1, `rgba(${rgb}, 0)`);
  sCtx.fillStyle = grad;
  sCtx.fillRect(0, 0, size, size);
  return sprite;
}

export function NeonParticles() {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const reducedMotion = useSyncExternalStore(
    subscribeReducedMotion,
    getReducedMotionSnapshot,
    getReducedMotionServerSnapshot
  );

  useEffect(() => {
    if (reducedMotion) return;
    const canvas = canvasRef.current;
    const container = containerRef.current;
    if (!canvas || !container) return;

    const ctx = canvas.getContext("2d", { alpha: true, desynchronized: true });
    if (!ctx) return;

    let rafId: number | null = null;
    let isVisible = true;
    let isDocumentHidden =
      typeof document !== "undefined" ? document.hidden : false;
    let particles: Particle[] = [];
    let width = 0;
    let height = 0;
    let lastFrameTime = 0;
    const FRAME_INTERVAL_MS = 1000 / 45;
    let primarySprite: HTMLCanvasElement | null = null;
    let secondarySprite: HTMLCanvasElement | null = null;
    const pointer = { x: -9999, y: -9999, active: false };

    const canTrackPointer =
      typeof window.matchMedia === "function" &&
      window.matchMedia("(hover: hover) and (pointer: fine)").matches;

    const readThemeColors = () => {
      const styles = getComputedStyle(container);
      const primary =
        styles.getPropertyValue("--accent-primary").trim() || "#1447E6";
      const secondary =
        styles.getPropertyValue("--accent-secondary").trim() || "#0284C7";
      return { primary, secondary };
    };

    const initParticles = () => {
      const rect = container.getBoundingClientRect();
      width = Math.max(1, Math.floor(rect.width));
      height = Math.max(1, Math.floor(rect.height));
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.floor(width * dpr);
      canvas.height = Math.floor(height * dpr);
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      const { primary, secondary } = readThemeColors();
      primarySprite = createGlowSprite(primary);
      secondarySprite = createGlowSprite(secondary);

      const count = getParticleCountForWidth(window.innerWidth, false);
      particles = Array.from({ length: count }, (_, idx) => {
        const z = 0.35 + ((idx * 17) % 65) / 100;
        const angleSeed = ((idx * 137.5) % 360) * (Math.PI / 180);
        return {
          x: ((idx * 97 + 41) % 1000) * (width / 1000),
          y: ((idx * 157 + 73) % 1000) * (height / 1000),
          vx: Math.cos(angleSeed) * 0.16 * z,
          vy: -(0.12 + (idx % 4) * 0.05) * z,
          z,
          swayPhase: idx * 0.7,
          size: 5 + z * 8,
          alpha: 0.18 + z * 0.35,
          useSecondary: idx % 3 === 0,
        };
      });
    };

    const stopLoop = () => {
      if (rafId !== null) {
        cancelAnimationFrame(rafId);
        rafId = null;
      }
      lastFrameTime = 0;
    };

    const drawFrame = (now: number) => {
      if (!isVisible || isDocumentHidden || reducedMotion) {
        rafId = null;
        return;
      }

      if (lastFrameTime !== 0 && now - lastFrameTime < FRAME_INTERVAL_MS) {
        rafId = requestAnimationFrame(drawFrame);
        return;
      }
      lastFrameTime = now;

      ctx.clearRect(0, 0, width, height);

      for (const p of particles) {
        p.swayPhase += 0.025;
        p.x += p.vx + Math.sin(p.swayPhase) * 0.14 * p.z;
        p.y += p.vy;

        if (pointer.active) {
          const dx = p.x - pointer.x;
          const dy = p.y - pointer.y;
          const distSq = dx * dx + dy * dy;
          const maxRadiusSq = 120 * 120;
          if (distSq > 1 && distSq < maxRadiusSq) {
            const dist = Math.sqrt(distSq);
            const force = ((120 - dist) / 120) * 1.15 * p.z;
            p.x += (dx / dist) * force;
            p.y += (dy / dist) * force;
          }
        }

        if (p.x < -16) p.x = width + 16;
        if (p.x > width + 16) p.x = -16;
        if (p.y < -16) p.y = height + 16;
        if (p.y > height + 16) p.y = -16;

        const sprite = p.useSecondary ? secondarySprite : primarySprite;
        const shimmer = 0.84 + 0.16 * Math.sin(p.swayPhase * 1.3);
        ctx.globalAlpha = p.alpha * shimmer;
        if (sprite) {
          const half = p.size / 2;
          ctx.drawImage(sprite, p.x - half, p.y - half, p.size, p.size);
        } else {
          ctx.beginPath();
          ctx.arc(p.x, p.y, Math.max(1.2, p.size * 0.2), 0, Math.PI * 2);
          ctx.fillStyle = "#1447E6";
          ctx.fill();
        }
      }
      ctx.globalAlpha = 1;

      rafId = requestAnimationFrame(drawFrame);
    };

    const startLoop = () => {
      if (rafId === null && isVisible && !isDocumentHidden && !reducedMotion) {
        rafId = requestAnimationFrame(drawFrame);
      }
    };

    const handleVisibilityChange = () => {
      isDocumentHidden = document.hidden;
      if (isDocumentHidden) {
        stopLoop();
      } else {
        startLoop();
      }
    };

    const handleResize = () => {
      const rect = container.getBoundingClientRect();
      const nextWidth = Math.max(1, Math.floor(rect.width));
      const nextHeight = Math.max(1, Math.floor(rect.height));
      if (Math.abs(nextWidth - width) <= 2) {
        if (Math.abs(nextHeight - height) > 2) {
          height = nextHeight;
          const dpr = Math.min(window.devicePixelRatio || 1, 2);
          canvas.height = Math.floor(height * dpr);
          canvas.style.height = `${height}px`;
          ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        }
        return;
      }
      initParticles();
    };

    const handlePointerMove = (event: MouseEvent) => {
      const rect = container.getBoundingClientRect();
      const localX = event.clientX - rect.left;
      const localY = event.clientY - rect.top;
      if (localX >= 0 && localX <= rect.width && localY >= 0 && localY <= rect.height) {
        pointer.x = localX;
        pointer.y = localY;
        pointer.active = true;
      } else {
        pointer.active = false;
      }
    };

    const handlePointerLeave = () => {
      pointer.active = false;
    };

    initParticles();
    const initialRect = container.getBoundingClientRect();
    isVisible =
      initialRect.bottom > 0 && initialRect.top < window.innerHeight;
    if (isVisible) {
      startLoop();
    }

    document.addEventListener("visibilitychange", handleVisibilityChange);
    window.addEventListener("resize", handleResize, { passive: true });
    if (canTrackPointer) {
      window.addEventListener("mousemove", handlePointerMove, { passive: true });
      window.addEventListener("blur", handlePointerLeave, { passive: true });
    }

    let observer: IntersectionObserver | null = null;
    if (typeof IntersectionObserver !== "undefined") {
      observer = new IntersectionObserver(
        (entries) => {
          const entry = entries[0];
          isVisible = entry ? entry.isIntersecting : true;
          if (isVisible) {
            startLoop();
          } else {
            stopLoop();
          }
        },
        { threshold: 0.01 }
      );
      observer.observe(container);
    }

    return () => {
      stopLoop();
      document.removeEventListener("visibilitychange", handleVisibilityChange);
      window.removeEventListener("resize", handleResize);
      if (canTrackPointer) {
        window.removeEventListener("mousemove", handlePointerMove);
        window.removeEventListener("blur", handlePointerLeave);
      }
      observer?.disconnect();
    };
  }, [reducedMotion]);

  return (
    <div
      ref={containerRef}
      aria-hidden="true"
      data-testid="neon-particles"
      data-reduced-motion={reducedMotion ? "true" : "false"}
      className="pointer-events-none absolute inset-0 overflow-hidden"
    >
      <div
        className="absolute inset-0 opacity-70"
        style={{
          backgroundImage:
            "radial-gradient(circle at 18% 22%, color-mix(in srgb, var(--accent-primary) 22%, transparent), transparent 48%), radial-gradient(circle at 82% 28%, color-mix(in srgb, var(--accent-secondary) 18%, transparent), transparent 46%)",
        }}
      />
      {!reducedMotion && (
        <canvas ref={canvasRef} className="absolute inset-0 h-full w-full" />
      )}
    </div>
  );
}
