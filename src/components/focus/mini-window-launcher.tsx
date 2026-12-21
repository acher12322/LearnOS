"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { AppWindow, PictureInPicture2, Sparkles, X } from "lucide-react";
import { MiniCompanionCard } from "@/components/focus/mini-companion-card";
import { useLearnOS } from "@/components/providers/learnos-provider";
import { cn } from "@/lib/utils";

interface DocumentPiP {
  requestWindow: (options?: { width?: number; height?: number }) => Promise<Window>;
  window?: Window | null;
}

declare global {
  interface Window {
    documentPictureInPicture?: DocumentPiP;
  }
}

interface MiniWindowLauncherProps {
  compact?: boolean;
  placement?: "up" | "down";
  className?: string;
}

function copyStylesIntoWindow(targetDoc: Document) {
  for (const sheet of Array.from(document.styleSheets)) {
    try {
      const cssRules = Array.from(sheet.cssRules)
        .map((rule) => rule.cssText)
        .join("\n");
      const style = targetDoc.createElement("style");
      style.textContent = cssRules;
      targetDoc.head.appendChild(style);
    } catch {
      if (sheet.href) {
        const link = targetDoc.createElement("link");
        link.rel = "stylesheet";
        link.href = sheet.href;
        targetDoc.head.appendChild(link);
      }
    }
  }
}

function syncRootAttributes(targetDoc: Document) {
  const src = document.documentElement;
  const dst = targetDoc.documentElement;
  dst.className = src.className;
  const palette = src.getAttribute("data-palette");
  if (palette) dst.setAttribute("data-palette", palette);
  const fx = src.getAttribute("data-fx");
  if (fx) dst.setAttribute("data-fx", fx);
}

/**
 * QQ-Music-style Mini Companion Window launcher:
 * 1) Always-on-top Document Picture-in-Picture window (floats over every app while studying/working)
 * 2) Standalone `/mini` desktop popup window (stays alive even AFTER closing the main LearnOS page!)
 */
export function MiniWindowLauncher({
  compact = false,
  placement = "down",
  className,
}: MiniWindowLauncherProps) {
  const { theme, toggleTheme, notify } = useLearnOS();
  const [open, setOpen] = useState(false);
  const [pipWindow, setPipWindow] = useState<Window | null>(null);
  const [pipMount, setPipMount] = useState<HTMLElement | null>(null);
  const [supportsPip, setSupportsPip] = useState(false);
  const rootRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    setSupportsPip(
      typeof window !== "undefined" && Boolean(window.documentPictureInPicture?.requestWindow)
    );
  }, []);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) {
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
  }, [open]);

  // Keep PiP document theme/palette synchronized whenever the user changes appearance in main window
  useEffect(() => {
    if (!pipWindow || pipWindow.closed) return;
    syncRootAttributes(pipWindow.document);
    const observer = new MutationObserver(() => {
      if (!pipWindow.closed) syncRootAttributes(pipWindow.document);
    });
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ["class", "data-palette", "data-fx"],
    });
    return () => observer.disconnect();
  }, [pipWindow]);

  const openStandaloneMini = useCallback(() => {
    setOpen(false);
    const width = 372;
    const height = 256;
    const left = Math.max(24, (window.screen?.availWidth ?? 1280) - width - 32);
    const top = Math.max(24, (window.screen?.availHeight ?? 800) - height - 64);
    const popup = window.open(
      "/mini",
      "learnos_mini_companion",
      `popup=yes,width=${width},height=${height},left=${left},top=${top},menubar=no,toolbar=no,location=no,status=no,resizable=yes`
    );
    if (popup) {
      popup.focus();
      notify("已弹出独立伴学小窗：关闭主页面后也会继续陪伴 ✨");
    } else {
      notify("浏览器拦截了弹窗，请允许 LearnOS 弹出小窗后重试", "info");
    }
  }, [notify]);

  const openAlwaysOnTopPiP = useCallback(async () => {
    setOpen(false);
    if (pipWindow && !pipWindow.closed) {
      pipWindow.focus();
      return;
    }
    if (!window.documentPictureInPicture?.requestWindow) {
      openStandaloneMini();
      return;
    }
    try {
      const win = await window.documentPictureInPicture.requestWindow({
        width: 356,
        height: 192,
      });
      win.document.title = "LearnOS 置顶伴学小窗";
      copyStylesIntoWindow(win.document);
      syncRootAttributes(win.document);

      win.document.body.style.margin = "0";
      win.document.body.style.padding = "0";
      win.document.body.style.height = "100vh";
      win.document.body.style.overflow = "hidden";

      const mount = win.document.createElement("div");
      mount.style.width = "100%";
      mount.style.height = "100%";
      win.document.body.appendChild(mount);

      const handleClose = () => {
        setPipWindow(null);
        setPipMount(null);
      };
      win.addEventListener("pagehide", handleClose);

      setPipWindow(win);
      setPipMount(mount);
      notify("置顶伴学小窗已开启，切换其他软件也会浮在最前 ✨");
    } catch {
      openStandaloneMini();
    }
  }, [pipWindow, openStandaloneMini, notify]);

  const closePiP = useCallback(() => {
    if (pipWindow && !pipWindow.closed) {
      pipWindow.close();
    }
    setPipWindow(null);
    setPipMount(null);
    setOpen(false);
  }, [pipWindow]);

  const isPipActive = Boolean(pipWindow && !pipWindow.closed);

  return (
    <div ref={rootRef} className={cn("relative", className)}>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-label="打开伴学迷你小窗"
        title="伴学迷你小窗（仿 QQ 音乐悬浮窗）"
        className={cn(
          compact
            ? "relative flex items-center justify-center rounded-lg p-1.5 text-muted-foreground transition hover:bg-secondary hover:text-foreground"
            : "learnos-capsule inline-flex items-center gap-1 rounded-xl border border-border/85 bg-card/85 px-2.5 py-1.5 text-[11px] font-medium text-muted-foreground hover:border-primary/40 hover:text-primary",
          (open || isPipActive) && "border-primary/45 bg-primary/10 text-primary"
        )}
      >
        <PictureInPicture2 className="h-3.5 w-3.5" />
        {!compact && <span>迷你小窗</span>}
        {isPipActive && (
          <span className="absolute right-1 top-1 h-1.5 w-1.5 rounded-full bg-emerald-500 ring-1 ring-card" />
        )}
      </button>

      {open && (
        <div
          role="dialog"
          aria-label="选择伴学小窗模式"
          className={cn(
            "apple-popover-enter absolute z-[95] space-y-2.5 rounded-2xl border border-border/85 bg-card/95 p-3 text-xs shadow-2xl backdrop-blur-2xl",
            placement === "up"
              ? "bottom-11 left-0 origin-bottom-left"
              : "right-0 top-10 origin-top-right"
          )}
          style={{ width: "17.5rem" }}
        >
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5">
              <Sparkles className="h-3.5 w-3.5 text-primary" />
              <span className="font-semibold text-foreground">伴学迷你小窗</span>
            </div>
            {isPipActive && (
              <button
                type="button"
                onClick={closePiP}
                className="inline-flex items-center gap-0.5 rounded-lg bg-secondary px-1.5 py-0.5 text-[10px] text-muted-foreground hover:text-foreground"
              >
                <X className="h-3 w-3" />
                关闭浮窗
              </button>
            )}
          </div>

          <div className="space-y-1.5">
            {supportsPip && (
              <button
                type="button"
                onClick={() => void openAlwaysOnTopPiP()}
                className="learnos-capsule flex w-full items-start gap-2.5 rounded-xl border border-primary/35 bg-primary/10 px-2.5 py-2 text-left hover:border-primary/65 hover:bg-primary/15"
              >
                <PictureInPicture2 className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5 font-semibold text-foreground">
                    <span>置顶浮窗</span>
                    <span className="rounded-full bg-primary/15 px-1.5 py-0.2 text-[9px] font-semibold text-primary">
                      始终最前
                    </span>
                  </div>
                  <div className="mt-0.5 text-[10px] leading-snug text-muted-foreground">
                    类似 QQ 音乐悬浮窗，切到笔记/代码/PDF 时也浮在屏幕最上层
                  </div>
                </div>
              </button>
            )}

            <button
              type="button"
              onClick={openStandaloneMini}
              className="learnos-capsule flex w-full items-start gap-2.5 rounded-xl border border-border/85 bg-secondary/45 px-2.5 py-2 text-left hover:border-primary/45 hover:bg-secondary/80"
            >
              <AppWindow className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-1.5 font-semibold text-foreground">
                  <span>独立伴学小窗</span>
                  <span className="rounded-full bg-emerald-500/15 px-1.5 py-0.2 text-[9px] font-semibold text-emerald-600 dark:text-emerald-300">
                    关页不关
                  </span>
                </div>
                <div className="mt-0.5 text-[10px] leading-snug text-muted-foreground">
                  弹出独立迷你窗口，直接关闭 LearnOS 主页面后仍继续计时与伴学
                </div>
              </div>
            </button>
          </div>

          <p className="rounded-xl bg-secondary/55 px-2.5 py-1.5 text-[10px] leading-relaxed text-muted-foreground">
            受浏览器安全策略限制，关闭标签页时无法静默弹窗；提前点一次「独立伴学小窗」，关掉主页面即可安心陪伴学习工作。
          </p>
        </div>
      )}

      {pipMount &&
        pipWindow &&
        !pipWindow.closed &&
        createPortal(
          <MiniCompanionCard
            mode="pip"
            theme={theme}
            onToggleTheme={toggleTheme}
            onFocusMain={() => window.focus()}
          />,
          pipMount
        )}
    </div>
  );
}
