"use client";

import React, { useEffect, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { Coffee, Pause, Play } from "lucide-react";
import {
  formatCountdown,
  getLiveRemainingSeconds,
  pausePomodoro,
  POMODORO_PHASE_LABELS,
  readPomodoroState,
  startPomodoro,
  subscribePomodoroState,
  writePomodoroState,
  type PomodoroState,
} from "@/lib/focus-timer";
import { unlockClockAudio } from "@/lib/clock-audio";
import { cn } from "@/lib/utils";

/**
 * Plan D-inspired Global Dynamic Focus Island:
 * Floats cleanly across routes (Today / Calendar / Profile) whenever a Pomodoro session is
 * running or paused, letting the learner glance at the countdown, pause/resume in 1 tap,
 * or jump straight back to the Focus terrarium without breaking flow.
 */
export function DynamicFocusIsland() {
  const pathname = usePathname();
  const router = useRouter();
  const [state, setState] = useState<PomodoroState | null>(null);
  const [nowMs, setNowMs] = useState<number>(0);

  useEffect(() => {
    const syncInitial = () => {
      setState(readPomodoroState());
      setNowMs(Date.now());
    };
    syncInitial();
    return subscribePomodoroState((next) => {
      setState(next);
      setNowMs(Date.now());
    });
  }, []);

  useEffect(() => {
    if (!state || state.status !== "running") return;
    const tick = () => setNowMs(Date.now());
    tick();
    const id = window.setInterval(tick, 500);
    document.addEventListener("visibilitychange", tick);
    return () => {
      window.clearInterval(id);
      document.removeEventListener("visibilitychange", tick);
    };
  }, [state?.status]);

  // Hide on Home (which has the inline expandable Pomodoro bar), dedicated focus, mini popup, or login views
  if (
    !state ||
    (state.status !== "running" && state.status !== "paused") ||
    pathname === "/" ||
    pathname === "/mobile" ||
    pathname === "/mini" ||
    pathname === "/login"
  ) {
    return null;
  }

  const remaining = getLiveRemainingSeconds(state, nowMs || Date.now());
  const progressPct =
    state.durationSeconds > 0
      ? Math.min(100, Math.max(0, ((state.durationSeconds - remaining) / state.durationSeconds) * 100))
      : 0;
  const isRunning = state.status === "running";
  const isBreak = state.phase !== "focus";

  const handleTogglePause = (e: React.MouseEvent) => {
    e.stopPropagation();
    const now = Date.now();
    unlockClockAudio();
    const next = isRunning ? pausePomodoro(state, now) : startPomodoro(state, now);
    setState(next);
    setNowMs(now);
    writePomodoroState(next);
  };

  return (
    <div
      role="status"
      aria-live="off"
      aria-label="当前进行中的专注倒计时胶囊"
      className="dynamic-focus-island-wrap sticky top-[calc(52px+env(safe-area-inset-top))] z-30 flex justify-center px-3 pt-2 md:pointer-events-none md:fixed md:inset-x-0 md:left-60 md:top-3 md:z-40 md:pt-0"
    >
      <div
        role="button"
        tabIndex={0}
        onClick={() => router.push("/?focus=open")}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            router.push("/?focus=open");
          }
        }}
        data-running={isRunning}
        data-break={isBreak}
        className="dynamic-focus-island pointer-events-auto relative flex max-w-[min(340px,calc(100vw-24px))] cursor-pointer items-center gap-2.5 overflow-hidden rounded-full px-3 py-1.5 text-slate-100 shadow-2xl transition active:scale-[0.97]"
      >
        {/* Tiny Pixel Crab / Break Avatar Emblem */}
        <span
          aria-hidden="true"
          className={cn(
            "relative flex h-6 w-6 shrink-0 items-center justify-center rounded-full",
            isBreak ? "bg-emerald-500/20 text-emerald-300" : "bg-[#e07a5f]/20"
          )}
        >
          {isBreak ? (
            <Coffee className="h-3.5 w-3.5" />
          ) : (
            <span className="dynamic-crab-badge" />
          )}
          {isRunning && (
            <span
              className={cn(
                "absolute -right-0.5 -top-0.5 h-2 w-2 rounded-full ring-2 ring-[#0a101f]",
                isBreak ? "bg-emerald-400" : "bg-cyan-300 animate-pulse"
              )}
            />
          )}
        </span>

        {/* Live Countdown + Task Label */}
        <div className="flex min-w-0 items-center gap-2">
          <span className="text-[14px] font-semibold tracking-tight tabular-nums text-white">
            {formatCountdown(remaining)}
          </span>
          <span className="max-w-[132px] truncate text-[11px] font-medium text-slate-300 sm:max-w-[190px]">
            {state.taskTitle || (isRunning ? POMODORO_PHASE_LABELS[state.phase] : "已暂停 · 点击返回")}
          </span>
        </div>

        {/* One-Tap Pause / Resume Circle */}
        <button
          type="button"
          onClick={handleTogglePause}
          aria-label={isRunning ? "暂停番茄钟" : "继续番茄钟"}
          title={isRunning ? "暂停专注" : "继续专注"}
          className="ml-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-white/12 text-white transition hover:bg-white/22 active:scale-90"
        >
          {isRunning ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5 translate-x-[0.5px]" />}
        </button>

        {/* Flowing Hairline Progress Beam at Bottom Edge */}
        <span
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-3 bottom-0 h-[2px] overflow-hidden rounded-full bg-white/10"
        >
          <span
            className={cn(
              "block h-full rounded-full transition-[width] duration-500",
              isBreak
                ? "bg-gradient-to-r from-emerald-400 to-cyan-300"
                : "dynamic-island-bar"
            )}
            style={{ width: `${progressPct}%` }}
          />
        </span>
      </div>
    </div>
  );
}
