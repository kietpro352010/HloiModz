"use client";

import { useShouldReduceMotion } from "@animate-ui/react/utils/motion";
import { useEffect, useRef } from "react";

interface ConfettiPiece {
  x: number;
  y: number;
  vx: number;
  vy: number;
  w: number;
  h: number;
  rotation: number;
  vr: number;
  color: string;
  alpha: number;
}

const PALETTE = ["#8B5CF6", "#10B981", "#F59E0B", "#EC4899", "#FAFAFA"] as const;

export interface ConfettiBurstProps {
  trigger: number;
}

/**
 * Lightweight GPU-composited Canvas 2D celebration burst rendered after successful
 * wallet checkout or free key claim. Auto-cleans up and skips under reduced motion.
 */
export function ConfettiBurst({ trigger }: ConfettiBurstProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const reduce = useShouldReduceMotion();

  useEffect(() => {
    if (!trigger || reduce || typeof window === "undefined") return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d", { alpha: true, desynchronized: true });
    if (!ctx) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const width = window.innerWidth;
    const height = window.innerHeight;
    canvas.width = Math.floor(width * dpr);
    canvas.height = Math.floor(height * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const originX = width * 0.5;
    const originY = Math.min(height * 0.34, 300);
    const pieces: ConfettiPiece[] = Array.from({ length: 48 }, (_, idx) => {
      const angle = ((idx / 48) * Math.PI * 1.4) - Math.PI * 1.2;
      const speed = 5 + (idx % 7) * 1.6;
      return {
        x: originX + ((idx % 5) - 2) * 8,
        y: originY,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - 3.5,
        w: 6 + (idx % 4) * 2,
        h: 4 + (idx % 3) * 2,
        rotation: idx * 0.4,
        vr: ((idx % 2 === 0 ? 1 : -1) * (0.08 + (idx % 5) * 0.03)),
        color: PALETTE[idx % PALETTE.length]!,
        alpha: 1,
      };
    });

    let rafId: number | null = null;
    const tick = () => {
      ctx.clearRect(0, 0, width, height);
      let alive = 0;

      for (const p of pieces) {
        p.vx *= 0.985;
        p.vy = p.vy * 0.985 + 0.25;
        p.x += p.vx;
        p.y += p.vy;
        p.rotation += p.vr;
        if (p.vy > 0) {
          p.alpha -= 0.015;
        }
        if (p.alpha <= 0 || p.y > height + 24) continue;

        alive += 1;
        ctx.save();
        ctx.globalAlpha = Math.max(0, p.alpha);
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rotation);
        ctx.fillStyle = p.color;
        ctx.fillRect(-p.w / 2, -p.h / 2, p.w, p.h);
        ctx.restore();
      }

      if (alive > 0) {
        rafId = requestAnimationFrame(tick);
      } else {
        ctx.clearRect(0, 0, width, height);
        rafId = null;
      }
    };

    rafId = requestAnimationFrame(tick);
    return () => {
      if (rafId !== null) {
        cancelAnimationFrame(rafId);
      }
      ctx.clearRect(0, 0, width, height);
    };
  }, [trigger, reduce]);

  if (!trigger || reduce) {
    return null;
  }

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      data-testid="confetti-burst-canvas"
      className="pointer-events-none fixed inset-0 z-50 h-full w-full"
    />
  );
}
