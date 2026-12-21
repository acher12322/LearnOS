"use client";

import React, { useEffect, useRef, useState } from "react";
import {
  Minimize2,
  Pause,
  Play,
  Plus,
  RotateCcw,
  SquareCheck,
  Timer,
  Coffee,
} from "lucide-react";
import { Portal } from "@/components/ui/portal";
import {
  formatCountdown,
  POMODORO_PHASE_LABELS,
  type PomodoroPhase,
  type PomodoroStatus,
} from "@/lib/focus-timer";
import { cn } from "@/lib/utils";

interface FocusStandByOverlayProps {
  open: boolean;
  status: PomodoroStatus;
  phase: PomodoroPhase;
  remainingSeconds: number;
  progressPct: number;
  taskTitle: string | null;
  completedSessionsToday: number;
  logging: boolean;
  onToggleRun: () => void;
  onExtend: () => void;
  onReset: () => void;
  onFinish: () => void;
  onClose: () => void;
  /** Single-instance interactive clock playground passed from PomodoroTimer so audio & canvas never duplicate */
  clockNode: React.ReactNode;
}

/**
 * Apple StandBy-inspired full-screen focus desk clock.
 * - Portrait & Landscape responsive layout
 * - Auto-dims chrome after 5s of inactivity, instantly wakes on tap/move
 * - Uses native Fullscreen API when supported, gracefully falls back to full-viewport overlay on iOS Safari
 */
export function FocusStandByOverlay({
  open,
  status,
  phase,
  remainingSeconds,
  progressPct,
  taskTitle,
  completedSessionsToday,
  logging,
  onToggleRun,
  onExtend,
  onReset,
  onFinish,
  onClose,
  clockNode,
}: FocusStandByOverlayProps) {
  const [chromeDimmed, setChromeDimmed] = useState(false);
  const idleTimerRef = useRef<number | null>(null);

  // Wake controls on any interaction, gently dim after 5s while running
  useEffect(() => {
    if (!open) {
      setChromeDimmed(false);
      return;
    }

    const resetIdle = () => {
      setChromeDimmed(false);
      if (idleTimerRef.current) window.clearTimeout(idleTimerRef.current);
      if (status === "running") {
        idleTimerRef.current = window.setTimeout(() => setChromeDimmed(true), 5000);
      }
    };

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        onClose();
        return;
      }
      if (e.key === " " && !(e.target instanceof HTMLButtonElement)) {
        e.preventDefault();
        onToggleRun();
      }
      resetIdle();
    };

    resetIdle();
    window.addEventListener("pointermove", resetIdle, { passive: true });
    window.addEventListener("pointerdown", resetIdle, { passive: true });
    window.addEventListener("keydown", onKeyDown);

    return () => {
      if (idleTimerRef.current) window.clearTimeout(idleTimerRef.current);
      window.removeEventListener("pointermove", resetIdle);
      window.removeEventListener("pointerdown", resetIdle);
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [open, status, onClose, onToggleRun]);

  // Best-effort browser fullscreen entry/exit (iOS Safari gracefully stays full-viewport overlay)
  useEffect(() => {
    if (!open || typeof document === "undefined") return;
    const docEl = document.documentElement as HTMLElement & {
      webkitRequestFullscreen?: () => Promise<void> | void;
    };
    const enter = async () => {
      try {
        if (!document.fullscreenElement) {
          if (typeof docEl.requestFullscreen === "function") {
            await docEl.requestFullscreen();
          } else if (typeof docEl.webkitRequestFullscreen === "function") {
            await docEl.webkitRequestFullscreen();
          }
        }
      } catch {
        // Non-fatal: iOS Safari or blocked fullscreen falls back to fixed full-viewport Portal
      }
    };
    void enter();

    return () => {
      try {
        if (document.fullscreenElement && typeof document.exitFullscreen === "function") {
          void document.exitFullscreen().catch(() => {});
        }
      } catch {
        // ignore
      }
    };
  }, [open]);

  if (!open) return null;

  const isRunning = status === "running";
  const isBreak = phase !== "focus";
  const clampedPct = Math.max(0, Math.min(100, progressPct));

  return (
    <Portal lockScroll>
      <div
        role="dialog"
        aria-modal="true"
        aria-label="StandBy 全屏专注摆件模式"
        data-standby-running={isRunning}
        data-standby-break={isBreak}
        data-chrome-dimmed={chromeDimmed}
        className="standby-stage fixed inset-0 z-[120] flex flex-col justify-between overflow-y-auto px-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] pt-[max(1rem,env(safe-area-inset-top))] text-slate-100"
      >
        {/* Flowing celestial aurora & night horizon */}
        <div className="standby-aurora" aria-hidden="true" />
        <div className="standby-horizon" aria-hidden="true" />

        {/* Top Bar: Minimal Phase Pill & Exit Fullscreen */}
        <header
          className={cn(
            "standby-chrome relative z-10 mx-auto flex w-full max-w-5xl items-center justify-between gap-3 transition-opacity duration-500",
            chromeDimmed && "opacity-30 hover:opacity-100"
          )}
        >
          <div className="inline-flex items-center gap-2 rounded-full border border-white/10 bg-white/[0.06] px-3 py-1.5 text-xs font-medium text-slate-200 backdrop-blur-xl">
            <span
              className={cn(
                "flex h-5 w-5 items-center justify-center rounded-full",
                isBreak ? "bg-emerald-400/20 text-emerald-300" : "bg-sky-400/20 text-sky-300"
              )}
            >
              {isBreak ? <Coffee className="h-3 w-3" /> : <Timer className="h-3 w-3" />}
            </span>
            <span className="inline-flex items-center gap-1.5">
              {isRunning && (
                <span
                  className={cn(
                    "h-1.5 w-1.5 animate-pulse rounded-full",
                    isBreak ? "bg-emerald-400" : "bg-cyan-300"
                  )}
                />
              )}
              <span>
                {isRunning
                  ? POMODORO_PHASE_LABELS[phase]
                  : status === "paused"
                    ? "已暂停"
                    : "StandBy 摆件模式"}
              </span>
            </span>
            <span className="text-white/30">·</span>
            <span className="tabular-nums text-slate-300">今日 {completedSessionsToday} 轮</span>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="退出全屏沉浸模式"
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-full border border-white/12 bg-white/[0.07] px-3.5 py-1.5 text-xs font-medium text-slate-200 backdrop-blur-xl transition hover:border-white/25 hover:bg-white/[0.14] active:scale-95"
          >
            <Minimize2 className="h-3.5 w-3.5" />
            <span>退出全屏</span>
          </button>
        </header>

        {/* Center StandBy Desk-Clock Stage (Auto Portrait Stack / Landscape Split) */}
        <div className="standby-body relative z-10 mx-auto my-auto flex w-full max-w-5xl flex-col items-center justify-center gap-5 py-4">
          {/* Oversized Glasshouse Terrarium & Live Pixel Pets */}
          <div className="standby-clock-wrap flex flex-col items-center justify-center">
            {clockNode}
          </div>

          {/* Luminous Readout + Micro-Tick Telemetry + Controls */}
          <div className="standby-readout-col flex w-full max-w-sm flex-col items-center gap-4 text-center">
            <div className="space-y-1.5">
              <div className="standby-digits font-semibold leading-none tracking-[-0.045em] tabular-nums text-white">
                {formatCountdown(remainingSeconds)}
              </div>
              <p className="mx-auto max-w-[300px] truncate rounded-full border border-white/10 bg-white/[0.05] px-3.5 py-1 text-xs font-medium text-slate-300">
                {taskTitle || (isBreak ? "放松呼吸，让眼睛休息一会儿" : "自由专注 · 像素伙伴正在表盘伴学")}
              </p>
            </div>

            {/* Precision Linear-Style Segmented Micro-Tick Progress Bar */}
            <div className="w-full max-w-[300px] space-y-1.5">
              <div
                className="standby-ticks"
                role="progressbar"
                aria-label="当前专注进度"
                aria-valuenow={Math.round(clampedPct)}
                aria-valuemin={0}
                aria-valuemax={100}
              >
                <div
                  className="standby-ticks-fill"
                  style={{ width: `${clampedPct}%` }}
                />
              </div>
              <div className="flex items-center justify-between text-[11px] tabular-nums text-slate-400">
                <span>进度 {Math.round(clampedPct)}%</span>
                <span>{isRunning ? "息屏防休眠运行中" : status === "paused" ? "随时可继续" : "点击下方开始"}</span>
              </div>
            </div>

            {/* Tactile StandBy Controls */}
            <div
              className={cn(
                "standby-chrome flex w-full max-w-[300px] items-center gap-2 transition-opacity duration-500",
                chromeDimmed && "opacity-30 hover:opacity-100"
              )}
            >
              <button
                type="button"
                onClick={onToggleRun}
                className="standby-primary-btn inline-flex h-11 flex-1 items-center justify-center gap-2 rounded-2xl text-sm font-semibold transition active:scale-[0.97]"
              >
                {isRunning ? (
                  <>
                    <Pause className="h-4 w-4" />
                    <span>暂停</span>
                  </>
                ) : (
                  <>
                    <Play className="h-4 w-4" />
                    <span>{status === "paused" ? "继续专注" : "开始专注"}</span>
                  </>
                )}
              </button>

              <button
                type="button"
                onClick={onExtend}
                title="延长 5 分钟"
                className="inline-flex h-11 shrink-0 items-center gap-0.5 rounded-2xl border border-white/12 bg-white/[0.07] px-3.5 text-xs font-semibold tabular-nums text-slate-200 backdrop-blur-md transition hover:bg-white/[0.14] active:scale-95"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>5m</span>
              </button>

              <button
                type="button"
                onClick={onReset}
                aria-label="重置番茄钟"
                className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl border border-white/12 bg-white/[0.07] text-slate-300 backdrop-blur-md transition hover:bg-white/[0.14] hover:text-white active:scale-95"
              >
                <RotateCcw className="h-4 w-4" />
              </button>
            </div>

            {(status === "running" || status === "paused") && phase === "focus" && (
              <button
                type="button"
                disabled={logging}
                onClick={onFinish}
                className={cn(
                  "standby-chrome inline-flex items-center gap-1.5 rounded-full border border-white/10 bg-white/[0.05] px-4 py-1.5 text-xs font-medium text-slate-300 transition hover:border-white/25 hover:text-white",
                  chromeDimmed && "opacity-25 hover:opacity-100"
                )}
              >
                <SquareCheck className="h-3.5 w-3.5 text-cyan-300" />
                <span>{logging ? "正在记录时长..." : "提前结束并计入任务时长"}</span>
              </button>
            )}
          </div>
        </div>

        {/* Subtle Bottom Hint */}
        <footer
          className={cn(
            "standby-chrome relative z-10 text-center text-[11px] text-slate-500 transition-opacity duration-500",
            chromeDimmed && "opacity-0"
          )}
        >
          横放手机可切换双栏桌面摆件 · 按 Esc 或右上角退出全屏
        </footer>
      </div>
    </Portal>
  );
}
