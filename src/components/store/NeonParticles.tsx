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
  radius: number;
  alpha: number;
  useSecondary: boolean;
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

    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    let rafId: number | null = null;
    let isVisible = true;
    let isDocumentHidden = typeof document !== "undefined" ? document.hidden : false;
    let particles: Particle[] = [];
    let width = 0;
    let height = 0;
    let lastFrameTime = 0;
    const FRAME_INTERVAL_MS = 1000 / 30;
    let cachedThemeColors = { primary: "#A855F7", secondary: "#3B82F6" };

    const readThemeColors = () => {
      const styles = getComputedStyle(container);
      const primary =
        styles.getPropertyValue("--accent-primary").trim() || "#A855F7";
      const secondary =
        styles.getPropertyValue("--accent-secondary").trim() || "#3B82F6";
      return { primary, secondary };
    };

    const initParticles = () => {
      const rect = container.getBoundingClientRect();
      width = Math.max(1, Math.floor(rect.width));
      height = Math.max(1, Math.floor(rect.height));
      const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
      canvas.width = Math.floor(width * dpr);
      canvas.height = Math.floor(height * dpr);
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      cachedThemeColors = readThemeColors();

      const count = getParticleCountForWidth(window.innerWidth, false);
      particles = Array.from({ length: count }, (_, idx) => ({
        x: Math.random() * width,
        y: Math.random() * height,
        vx: (Math.random() - 0.5) * 0.35,
        vy: (Math.random() - 0.5) * 0.35,
        radius: 1.2 + (idx % 3) * 0.7,
        alpha: 0.25 + (idx % 4) * 0.12,
        useSecondary: idx % 3 === 0,
      }));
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

      const { primary, secondary } = cachedThemeColors;
      ctx.clearRect(0, 0, width, height);

      for (const p of particles) {
        p.x += p.vx;
        p.y += p.vy;

        if (p.x < 0) p.x = width;
        if (p.x > width) p.x = 0;
        if (p.y < 0) p.y = height;
        if (p.y > height) p.y = 0;

        ctx.beginPath();
        ctx.arc(p.x, p.y, p.radius, 0, Math.PI * 2);
        ctx.fillStyle = p.useSecondary ? secondary : primary;
        ctx.globalAlpha = p.alpha;
        ctx.fill();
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
      initParticles();
    };

    initParticles();
    startLoop();

    document.addEventListener("visibilitychange", handleVisibilityChange);
    window.addEventListener("resize", handleResize, { passive: true });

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
        { threshold: 0.05 }
      );
      observer.observe(container);
    }

    return () => {
      stopLoop();
      document.removeEventListener("visibilitychange", handleVisibilityChange);
      window.removeEventListener("resize", handleResize);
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
