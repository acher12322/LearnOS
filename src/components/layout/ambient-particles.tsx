"use client";

import React, { useEffect, useRef } from "react";
import { useLearnOS } from "@/components/providers/learnos-provider";
import type { LearnOSPalette } from "@/lib/theme-palettes";

interface LightParticle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  alpha: number;
  phase: number;
  twinkleSpeed: number;
  colorIdx: number;
  kind: "orb" | "star" | "petal";
  rot: number;
  vRot: number;
}

const PALETTE_PARTICLE_COLORS: Record<
  LearnOSPalette,
  { light: string[]; dark: string[] }
> = {
  obsidian: {
    light: ["37, 99, 235", "124, 58, 237", "56, 189, 248", "236, 72, 153"],
    dark: ["96, 213, 255", "129, 140, 248", "192, 132, 252", "244, 114, 182"],
  },
  claude: {
    light: ["217, 119, 87", "245, 158, 11", "232, 155, 108"],
    dark: ["240, 163, 126", "246, 189, 96", "253, 186, 116"],
  },
  sakura: {
    light: ["236, 72, 153", "244, 114, 182", "251, 113, 133", "192, 132, 252"],
    dark: ["244, 114, 182", "249, 168, 212", "251, 113, 133", "216, 180, 254"],
  },
  iris: {
    light: ["124, 58, 237", "168, 85, 247", "99, 102, 241", "232, 121, 249"],
    dark: ["167, 139, 250", "192, 132, 252", "129, 140, 248", "240, 171, 252"],
  },
  aurora: {
    light: ["2, 132, 199", "6, 182, 212", "16, 185, 129", "56, 189, 248"],
    dark: ["56, 189, 248", "34, 211, 238", "52, 211, 153", "125, 211, 252"],
  },
  rose: {
    light: ["190, 24, 93", "244, 63, 94", "245, 158, 11", "232, 121, 249"],
    dark: ["251, 113, 133", "244, 114, 182", "253, 186, 116", "240, 171, 252"],
  },
  jade: {
    light: ["13, 148, 136", "52, 211, 153", "56, 189, 248"],
    dark: ["45, 212, 191", "110, 231, 183", "56, 189, 248"],
  },
  amber: {
    light: ["217, 119, 6", "245, 158, 11", "251, 146, 60"],
    dark: ["242, 184, 75", "253, 230, 138", "251, 146, 60"],
  },
};

/**
 * Refined Obsidian Prism ambient floating light particles, stardust twinkles & soft Sakura motes.
 * Lightweight, pauses when backgrounded, respects prefers-reduced-motion & user fxEnabled toggle.
 */
export function AmbientParticles() {
  const { palette, theme, fxEnabled } = useLearnOS();
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const paletteRef = useRef(palette);
  paletteRef.current = palette;
  const themeRef = useRef(theme);
  themeRef.current = theme;

  useEffect(() => {
    if (!fxEnabled) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const reducedMotion =
      typeof window !== "undefined" &&
      window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches;
    if (reducedMotion) return;

    let width = window.innerWidth;
    let height = window.innerHeight;
    const dpr = Math.min(2, window.devicePixelRatio || 1);

    const resize = () => {
      width = window.innerWidth;
      height = window.innerHeight;
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();

    const isMobile = width < 768;
    const count = isMobile ? 18 : 34;

    const makeParticle = (initRandomY: boolean): LightParticle => {
      const roll = Math.random();
      const kind: LightParticle["kind"] =
        roll < 0.24 ? "star" : roll < 0.36 ? "petal" : "orb";
      return {
        x: Math.random() * width,
        y: initRandomY ? Math.random() * height : height + 16,
        vx: (Math.random() - 0.5) * 10,
        vy: -(5 + Math.random() * 11),
        radius: kind === "star" ? 2.2 + Math.random() * 2.2 : 1.6 + Math.random() * 3.2,
        alpha: 0.22 + Math.random() * 0.42,
        phase: Math.random() * Math.PI * 2,
        twinkleSpeed: 1.1 + Math.random() * 1.8,
        colorIdx: Math.floor(Math.random() * 4),
        kind,
        rot: Math.random() * Math.PI * 2,
        vRot: (Math.random() - 0.5) * 0.7,
      };
    };

    const particles: LightParticle[] = Array.from({ length: count }, () => makeParticle(true));
    const mouse = { x: 0, y: 0, tx: 0, ty: 0 };

    const onMove = (e: MouseEvent) => {
      mouse.tx = (e.clientX / Math.max(1, width) - 0.5) * 16;
      mouse.ty = (e.clientY / Math.max(1, height) - 0.5) * 12;
    };
    window.addEventListener("resize", resize, { passive: true });
    window.addEventListener("mousemove", onMove, { passive: true });

    let rafId = 0;
    let lastTs = performance.now();

    const drawFourPointStar = (
      x: number,
      y: number,
      r: number,
      rgb: string,
      alpha: number
    ) => {
      ctx.save();
      ctx.translate(x, y);
      ctx.fillStyle = `rgba(${rgb}, ${alpha.toFixed(3)})`;
      ctx.beginPath();
      const inner = r * 0.24;
      ctx.moveTo(0, -r);
      ctx.quadraticCurveTo(inner, -inner, r, 0);
      ctx.quadraticCurveTo(inner, inner, 0, r);
      ctx.quadraticCurveTo(-inner, inner, -r, 0);
      ctx.quadraticCurveTo(-inner, -inner, 0, -r);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    };

    const frame = (ts: number) => {
      if (document.hidden) {
        lastTs = ts;
        rafId = window.requestAnimationFrame(frame);
        return;
      }

      const dt = Math.min(0.05, Math.max(0.001, (ts - lastTs) / 1000));
      lastTs = ts;

      mouse.x += (mouse.tx - mouse.x) * Math.min(1, dt * 3);
      mouse.y += (mouse.ty - mouse.y) * Math.min(1, dt * 3);

      ctx.clearRect(0, 0, width, height);

      const isDark = themeRef.current === "dark";
      const pal = paletteRef.current;
      const colors = PALETTE_PARTICLE_COLORS[pal][isDark ? "dark" : "light"];
      const globalAlphaScale = isDark ? 0.75 : 0.48;

      for (const p of particles) {
        p.phase += p.twinkleSpeed * dt;
        const sway = Math.sin(p.phase * 0.7) * 6;
        p.x += (p.vx + sway) * dt;
        // Sakura petals drift gently downward; stardust motes float upward!
        if (pal === "sakura" && p.kind === "petal") {
          p.y += Math.abs(p.vy) * 1.05 * dt;
          p.rot += p.vRot * dt;
          if (p.y > height + 18) {
            p.y = -14;
            p.x = Math.random() * width;
          }
        } else {
          p.y += p.vy * dt;
          if (p.y < -18) {
            p.y = height + 14;
            p.x = Math.random() * width;
          }
        }
        if (p.x < -20) p.x = width + 18;
        if (p.x > width + 20) p.x = -18;

        const twinkle = 0.55 + 0.45 * Math.sin(p.phase);
        const alpha = p.alpha * twinkle * globalAlphaScale;
        const rgb = colors[p.colorIdx % colors.length];
        const px = p.x + mouse.x * (p.radius / 3.5);
        const py = p.y + mouse.y * (p.radius / 3.5);

        if (p.kind === "star") {
          drawFourPointStar(px, py, p.radius * 1.45, rgb, alpha * 1.15);
        } else if (pal === "sakura" && p.kind === "petal") {
          ctx.save();
          ctx.translate(px, py);
          ctx.rotate(p.rot);
          ctx.fillStyle = `rgba(${rgb}, ${(alpha * 0.95).toFixed(3)})`;
          ctx.beginPath();
          ctx.ellipse(0, 0, p.radius * 1.5, p.radius * 0.78, 0, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        } else {
          const glowR = p.radius * 3.1;
          const grad = ctx.createRadialGradient(px, py, 0, px, py, glowR);
          grad.addColorStop(0, `rgba(${rgb}, ${(alpha * 0.95).toFixed(3)})`);
          grad.addColorStop(0.45, `rgba(${rgb}, ${(alpha * 0.32).toFixed(3)})`);
          grad.addColorStop(1, `rgba(${rgb}, 0)`);
          ctx.fillStyle = grad;
          ctx.beginPath();
          ctx.arc(px, py, glowR, 0, Math.PI * 2);
          ctx.fill();
        }
      }

      rafId = window.requestAnimationFrame(frame);
    };

    rafId = window.requestAnimationFrame(frame);
    return () => {
      window.cancelAnimationFrame(rafId);
      window.removeEventListener("resize", resize);
      window.removeEventListener("mousemove", onMove);
    };
  }, [fxEnabled]);

  if (!fxEnabled) return null;

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 z-0 h-full w-full"
    />
  );
}
