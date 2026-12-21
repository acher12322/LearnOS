"use client";

import React, { useEffect, useRef, useState } from "react";
import { Check, Moon, Palette, Sparkles, Sun, X } from "lucide-react";
import { useLearnOS } from "@/components/providers/learnos-provider";
import { Portal } from "@/components/ui/portal";
import { LEARNOS_PALETTES } from "@/lib/theme-palettes";
import { cn } from "@/lib/utils";

interface ThemePickerProps {
  placement?: "up" | "down";
}

export function ThemePicker({ placement = "up" }: ThemePickerProps) {
  const { palette, setPalette, theme, toggleTheme, fxEnabled, toggleFx, notify } = useLearnOS();
  const [open, setOpen] = useState(false);
  const [isMobile, setIsMobile] = useState(false);
  const rootRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const mq = window.matchMedia("(max-width: 767px)");
    const sync = () => setIsMobile(mq.matches);
    sync();
    mq.addEventListener("change", sync);
    return () => mq.removeEventListener("change", sync);
  }, []);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (!isMobile && rootRef.current && !rootRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", onDown);
    window.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      window.removeEventListener("keydown", onKey);
    };
  }, [open, isMobile]);

  const current = LEARNOS_PALETTES.find((p) => p.id === palette) ?? LEARNOS_PALETTES[0];

  const panelBody = (
    <>
      <div className="flex items-center justify-between gap-2">
        <div className="min-w-0">
          <div className="text-sm font-semibold text-foreground md:text-xs">桌面主题与配色</div>
          <div className="text-[11px] text-muted-foreground">8 款主题 · 浅色 / 黑曜双模式</div>
        </div>
        <div className="flex shrink-0 items-center gap-1.5">
          <button
            type="button"
            onClick={(e) => toggleTheme(e)}
            className="learnos-capsule inline-flex min-h-[36px] items-center gap-1 rounded-xl border border-border bg-secondary/75 px-3 py-1.5 text-xs font-medium text-foreground hover:border-primary/40 md:min-h-0 md:px-2.5 md:py-1 md:text-[11px]"
          >
            {theme === "dark" ? (
              <>
                <Sun className="h-3.5 w-3.5 text-amber-400 md:h-3 md:w-3" />
                <span>切浅色</span>
              </>
            ) : (
              <>
                <Moon className="h-3.5 w-3.5 text-primary md:h-3 md:w-3" />
                <span>切黑曜</span>
              </>
            )}
          </button>
          {isMobile && (
            <button
              type="button"
              onClick={() => setOpen(false)}
              aria-label="关闭主题面板"
              className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-border/80 bg-secondary/60 text-muted-foreground hover:text-foreground"
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </div>
      </div>

      <div className="grid grid-cols-2 gap-2 md:gap-1.5">
        {LEARNOS_PALETTES.map((opt) => {
          const active = palette === opt.id;
          const swatchBg = theme === "dark" ? opt.previewBgDark : opt.previewBgLight;
          const swatchInk = theme === "dark" ? opt.swatchDark : opt.swatchLight;
          return (
            <button
              key={opt.id}
              type="button"
              onClick={(e) => {
                setPalette(opt.id, e);
                notify(`已切换桌面主题：${opt.name}`);
              }}
              className={cn(
                "learnos-capsule group flex min-h-[54px] items-center gap-2.5 rounded-2xl border px-2.5 py-2 text-left transition md:min-h-[48px] md:gap-2 md:rounded-xl",
                active
                  ? "border-primary/70 bg-accent/85 text-foreground shadow-[0_8px_20px_-10px_hsl(var(--primary)/0.5)]"
                  : "border-border/80 bg-card/80 text-muted-foreground hover:border-primary/40 hover:text-foreground"
              )}
            >
              {/* Architectural Mini Theme Swatch (Canvas + Floating Card + Jewel Accent) */}
              <span
                aria-hidden="true"
                className="relative flex h-9 w-9 shrink-0 flex-col justify-between overflow-hidden rounded-xl border p-1 shadow-inner transition-transform duration-300 group-hover:scale-105 md:h-8 md:w-8 md:rounded-lg"
                style={{
                  backgroundColor: swatchBg,
                  borderColor: active ? swatchInk : "hsl(var(--border) / 0.9)",
                }}
              >
                <span
                  className="block h-2 w-full rounded-[4px]"
                  style={{ background: opt.ringColor }}
                />
                <span className="flex items-center gap-0.5">
                  <span
                    className="block h-3 flex-1 rounded-[3px] shadow-sm"
                    style={{
                      backgroundColor: theme === "dark" ? "rgba(255,255,255,0.1)" : "#ffffff",
                    }}
                  />
                  <span
                    className="flex h-3 w-3 items-center justify-center rounded-full"
                    style={{ backgroundColor: swatchInk }}
                  >
                    {active && <Check className="h-2 w-2 text-white stroke-[3]" />}
                  </span>
                </span>
              </span>
              <div className="min-w-0 flex-1">
                <div className="truncate text-[13px] font-semibold leading-tight text-foreground md:text-xs">
                  {opt.name}
                </div>
                <div className="mt-0.5 truncate text-[10px] text-muted-foreground">
                  {opt.desc.split(" × ")[1] ?? opt.shortName}
                </div>
              </div>
            </button>
          );
        })}
      </div>

      <div className="flex items-center justify-between gap-2 border-t border-border/70 pt-3 md:pt-2.5">
        <div className="flex items-center gap-2">
          <Sparkles className="h-4 w-4 text-primary md:h-3.5 md:w-3.5" />
          <div>
            <div className="text-xs font-medium leading-tight text-foreground">流光与光粒子</div>
            <div className="text-[10px] text-muted-foreground">星尘漂浮与棱镜流光</div>
          </div>
        </div>
        <button
          type="button"
          role="switch"
          aria-checked={fxEnabled}
          aria-label="切换流光与光粒子特效"
          onClick={() => {
            toggleFx();
            notify(fxEnabled ? "已关闭流光粒子特效" : "已开启流光与光粒子特效");
          }}
          className={cn(
            "relative inline-flex h-6 w-11 shrink-0 items-center rounded-full border transition-colors md:h-5 md:w-9",
            fxEnabled
              ? "border-primary/50 bg-primary"
              : "border-border bg-secondary"
          )}
        >
          <span
            className={cn(
              "inline-block h-4 w-4 rounded-full bg-white shadow-sm transition-transform md:h-3.5 md:w-3.5",
              fxEnabled ? "translate-x-5 md:translate-x-4" : "translate-x-0.5"
            )}
          />
        </button>
      </div>
    </>
  );

  return (
    <div ref={rootRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-label="切换桌面主题色"
        aria-expanded={open}
        title={`桌面主题：${current.name}`}
        className={cn(
          "relative flex items-center justify-center rounded-lg p-1.5 text-muted-foreground transition hover:bg-secondary hover:text-foreground",
          open && "bg-secondary text-primary"
        )}
      >
        <Palette className="h-4 w-4 md:h-3.5 md:w-3.5" />
        <span
          className="absolute right-1 top-1 h-1.5 w-1.5 rounded-full ring-1 ring-card"
          style={{
            background: theme === "dark" ? current.swatchDark : current.swatchLight,
          }}
        />
      </button>

      {open && isMobile && (
        <Portal lockScroll>
          <div
            className="apple-backdrop-enter fixed inset-0 z-[110] flex items-end justify-center bg-black/45 backdrop-blur-sm"
            onClick={() => setOpen(false)}
          >
            <div
              role="dialog"
              aria-modal="true"
              aria-label="选择桌面主题配色"
              onClick={(e) => e.stopPropagation()}
              className="apple-modal-enter w-full max-w-md space-y-3.5 rounded-t-[28px] border-t border-border bg-card p-5 pb-[max(1.5rem,env(safe-area-inset-bottom))] text-xs shadow-2xl"
            >
              <div className="mx-auto h-1 w-10 rounded-full bg-border" />
              {panelBody}
            </div>
          </div>
        </Portal>
      )}

      {open && !isMobile && (
        <div
          role="dialog"
          aria-label="选择桌面主题配色"
          className={cn(
            "apple-popover-enter absolute z-[95] w-72 space-y-3 rounded-2xl border border-border/85 bg-card/95 p-3.5 text-xs shadow-2xl backdrop-blur-2xl",
            placement === "up"
              ? "bottom-11 left-0 origin-bottom-left"
              : "right-0 top-10 origin-top-right"
          )}
        >
          {panelBody}
        </div>
      )}
    </div>
  );
}
