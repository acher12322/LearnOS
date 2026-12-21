"use client";

import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { cn } from "@/lib/utils";

export interface LiquidOption<T extends string | number> {
  value: T;
  label: React.ReactNode;
  title?: string;
  ariaLabel?: string;
}

interface IndicatorRect {
  left: number;
  top: number;
  width: number;
  height: number;
  ready: boolean;
}

/**
 * Reusable Apple / Linear-grade liquid-spring sliding capsule control.
 * Measures the active option via ResizeObserver and glides a frosted/luminous
 * indicator pill across items with silky spring overshoot physics.
 */
export function LiquidSegmentedControl<T extends string | number>({
  options,
  value,
  onChange,
  className,
  indicatorClassName,
  itemClassName,
  activeItemClassName,
  inactiveItemClassName,
  ariaLabel,
  fullWidth = false,
}: {
  options: readonly LiquidOption<T>[];
  value: T;
  onChange: (next: T, event: React.MouseEvent<HTMLButtonElement>) => void;
  className?: string;
  indicatorClassName?: string;
  itemClassName?: string;
  activeItemClassName?: string;
  inactiveItemClassName?: string;
  ariaLabel?: string;
  fullWidth?: boolean;
}) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const itemRefs = useRef<Map<string, HTMLButtonElement>>(new Map());
  const [rect, setRect] = useState<IndicatorRect>({
    left: 0,
    top: 0,
    width: 0,
    height: 0,
    ready: false,
  });
  const [hasMoved, setHasMoved] = useState(false);

  const measure = useCallback(() => {
    const container = containerRef.current;
    const activeEl = itemRefs.current.get(String(value));
    if (!container || !activeEl) return;
    const nextLeft = activeEl.offsetLeft;
    const nextTop = activeEl.offsetTop;
    const nextWidth = activeEl.offsetWidth;
    const nextHeight = activeEl.offsetHeight;
    setRect((prev) => {
      if (
        prev.ready &&
        prev.left === nextLeft &&
        prev.top === nextTop &&
        prev.width === nextWidth &&
        prev.height === nextHeight
      ) {
        return prev;
      }
      if (prev.ready) setHasMoved(true);
      return {
        left: nextLeft,
        top: nextTop,
        width: nextWidth,
        height: nextHeight,
        ready: nextWidth > 0 && nextHeight > 0,
      };
    });
  }, [value]);

  useLayoutEffect(() => {
    measure();
  }, [measure, options.length]);

  useEffect(() => {
    const container = containerRef.current;
    if (!container || typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(() => measure());
    ro.observe(container);
    return () => ro.disconnect();
  }, [measure]);

  return (
    <div
      ref={containerRef}
      role="tablist"
      aria-label={ariaLabel}
      className={cn(
        "liquid-track relative isolate items-center rounded-full bg-secondary/80 p-0.5 backdrop-blur-md",
        fullWidth ? "grid" : "inline-flex",
        className
      )}
      style={
        fullWidth
          ? { gridTemplateColumns: `repeat(${options.length}, minmax(0, 1fr))` }
          : undefined
      }
    >
      {/* Spring-gliding luminous capsule indicator */}
      <span
        aria-hidden="true"
        className={cn(
          "liquid-indicator pointer-events-none absolute left-0 top-0 z-0 rounded-full bg-card shadow-[0_2px_10px_-2px_rgba(15,23,42,0.16),inset_0_1px_0_rgba(255,255,255,0.85)] dark:shadow-[0_4px_14px_-2px_rgba(0,0,0,0.65),inset_0_1px_0_rgba(255,255,255,0.12)]",
          hasMoved ? "liquid-indicator-spring" : "transition-none",
          !rect.ready && "opacity-0",
          indicatorClassName
        )}
        style={{
          width: `${rect.width}px`,
          height: `${rect.height}px`,
          transform: `translate3d(${rect.left}px, ${rect.top}px, 0)`,
        }}
      />

      {options.map((opt) => {
        const key = String(opt.value);
        const active = opt.value === value;
        return (
          <button
            key={key}
            ref={(el) => {
              if (el) itemRefs.current.set(key, el);
              else itemRefs.current.delete(key);
            }}
            type="button"
            role="tab"
            aria-selected={active}
            aria-label={opt.ariaLabel}
            title={opt.title}
            onClick={(e) => onChange(opt.value, e)}
            className={cn(
              "relative z-10 inline-flex items-center justify-center rounded-full font-medium transition-colors duration-200 select-none",
              itemClassName,
              active
                ? cn("text-primary", activeItemClassName)
                : cn("text-muted-foreground hover:text-foreground", inactiveItemClassName)
            )}
          >
            {opt.label}
          </button>
        );
      })}
    </div>
  );
}

/**
 * Delegated zero-rerender cursor spotlight tracker for Linear / Raycast specular glass surfaces.
 * Updates CSS custom properties (--mx, --my) directly on hovered `.apple-surface` and `.learnos-bento-tile`
 * nodes at 60-120fps via rAF with zero React state updates.
 */
export function SpecularSpotlightTracker() {
  useEffect(() => {
    if (typeof window === "undefined") return;
    if (window.matchMedia?.("(pointer: coarse)")?.matches) return;
    if (window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches) return;

    let rafId = 0;
    let lastEl: HTMLElement | null = null;
    let pendingEvent: PointerEvent | null = null;

    const flush = () => {
      rafId = 0;
      const ev = pendingEvent;
      pendingEvent = null;
      if (!ev) return;
      if (document.documentElement.getAttribute("data-fx") === "off") return;

      const target = ev.target as HTMLElement | null;
      const card = target?.closest?.(".apple-surface, .learnos-bento-tile") as HTMLElement | null;

      if (lastEl && lastEl !== card) {
        lastEl.removeAttribute("data-specular-hover");
      }
      lastEl = card;

      if (card) {
        const rect = card.getBoundingClientRect();
        const mx = ev.clientX - rect.left;
        const my = ev.clientY - rect.top;
        card.style.setProperty("--mx", `${mx.toFixed(1)}px`);
        card.style.setProperty("--my", `${my.toFixed(1)}px`);
        card.setAttribute("data-specular-hover", "1");
      }
    };

    const onMove = (ev: PointerEvent) => {
      pendingEvent = ev;
      if (!rafId) rafId = window.requestAnimationFrame(flush);
    };

    const onLeave = () => {
      if (lastEl) {
        lastEl.removeAttribute("data-specular-hover");
        lastEl = null;
      }
    };

    window.addEventListener("pointermove", onMove, { passive: true });
    document.addEventListener("pointerleave", onLeave, { passive: true });
    return () => {
      if (rafId) window.cancelAnimationFrame(rafId);
      window.removeEventListener("pointermove", onMove);
      document.removeEventListener("pointerleave", onLeave);
    };
  }, []);

  return null;
}
