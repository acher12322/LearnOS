"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  BookOpen,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Coffee,
  Flame,
  Maximize2,
  Pause,
  PictureInPicture2,
  Play,
  Plus,
  RotateCcw,
  Shield,
  ShieldCheck,
  SquareCheck,
  Timer,
} from "lucide-react";
import type { TaskRecord } from "@shared/index";
import { PomodoroClockPlayground } from "@/components/focus/pomodoro-clock-playground";
import { FocusStandByOverlay } from "@/components/focus/focus-standby-overlay";
import { MiniWindowLauncher } from "@/components/focus/mini-window-launcher";
import { StrictFocusModal } from "@/components/focus/strict-focus-modal";
import { LiquidSegmentedControl } from "@/components/ui/liquid-pill";
import { unlockClockAudio } from "@/lib/clock-audio";
import {
  completePomodoroSession,
  computeElapsedFocusMinutes,
  createInitialPomodoroState,
  extendPomodoro,
  formatCountdown,
  getLiveRemainingSeconds,
  pausePomodoro,
  playFocusChime,
  POMODORO_PHASE_LABELS,
  readPomodoroState,
  startPomodoro,
  subscribePomodoroState,
  writePomodoroState,
  type PomodoroPhase,
  type PomodoroState,
} from "@/lib/focus-timer";
import { emitPetEvent } from "@/lib/pet-events";
import {
  getAndroidStrictWhitelist,
  hasAndroidNotificationPermission,
  hasAndroidOverlayPermission,
  hasAndroidUsageStatsPermission,
  isAndroidNativeApp,
  isAndroidStrictFocusReleased,
  isAndroidStrictModeEnabled,
  requestAndroidNotificationPermission,
  requestAndroidOverlayPermission,
  subscribeAndroidCommands,
  supportsAndroidStrictFocus,
} from "@/lib/android-bridge";
import { cn } from "@/lib/utils";
import { useFocusLog } from "./use-focus-log";

export interface FocusStartRequest {
  taskId: string;
  taskTitle: string;
  minutes: number;
  nonce: number;
}

interface PomodoroTimerProps {
  onStandbyChange?: (open: boolean) => void;
  tasks: TaskRecord[];
  defaultFocusMinutes?: number;
  variant?: "mobile" | "compact" | "expandable";
  defaultExpanded?: boolean;
  startRequest?: FocusStartRequest | null;
  onMarkTaskDone?: (task: TaskRecord) => void;
}

export function PomodoroTimer({
  onStandbyChange,
  tasks,
  defaultFocusMinutes = 25,
  variant = "mobile",
  defaultExpanded = false,
  startRequest,
  onMarkTaskDone,
}: PomodoroTimerProps) {
  const isExpandableVariant = variant === "compact" || variant === "expandable";
  const [state, setState] = useState<PomodoroState>(() =>
    createInitialPomodoroState(defaultFocusMinutes)
  );
  const [nowMs, setNowMs] = useState<number>(0);
  const [hydrated, setHydrated] = useState(false);
  const [logging, setLogging] = useState(false);
  const logFocus = useFocusLog();
  const [standbyOpen, setStandbyOpen] = useState(false);
  useEffect(() => {
    if (!standbyOpen || !onStandbyChange) return;
    onStandbyChange(true);
    return () => onStandbyChange(false);
  }, [standbyOpen, onStandbyChange]);
  const [expanded, setExpanded] = useState<boolean>(defaultExpanded);
  const [inAndroidApp, setInAndroidApp] = useState(false);
  const [androidOverlayGranted, setAndroidOverlayGranted] = useState(false);
  const [strictModalOpen, setStrictModalOpen] = useState(false);
  const [strictState, setStrictState] = useState({
    enabled: false,
    whitelistCount: 0,
    ready: false,
  });
  const [justLoggedBanner, setJustLoggedBanner] = useState<{
    minutes: number;
    taskId: string | null;
    taskTitle: string | null;
  } | null>(null);

  const handledCompletionRef = useRef<number | null>(null);
  const lastNonceRef = useRef<number>(0);
  const lastSyncedJsonRef = useRef<string>("");

  // Hydrate persisted wall-clock timer state & Android native bridge status on mount
  useEffect(() => {
    const saved = readPomodoroState(defaultFocusMinutes);
    lastSyncedJsonRef.current = JSON.stringify(saved);
    setState(saved);
    setNowMs(Date.now());
    setHydrated(true);

    if (isAndroidNativeApp()) {
      setInAndroidApp(true);
      const refreshPerms = () => {
        const ov = hasAndroidOverlayPermission();
        setAndroidOverlayGranted(ov);
        if (supportsAndroidStrictFocus()) {
          setStrictState({
            enabled: isAndroidStrictModeEnabled(),
            whitelistCount: getAndroidStrictWhitelist().length,
            ready: ov && hasAndroidUsageStatsPermission(),
          });
        }
      };
      refreshPerms();
      window.addEventListener("focus", refreshPerms);
      document.addEventListener("visibilitychange", refreshPerms);
      return () => {
        window.removeEventListener("focus", refreshPerms);
        document.removeEventListener("visibilitychange", refreshPerms);
      };
    }
  }, [defaultFocusMinutes]);

  // Persist & broadcast changes to floating Mini Companion Windows
  useEffect(() => {
    if (!hydrated) return;
    const serialized = JSON.stringify(state);
    if (serialized === lastSyncedJsonRef.current) return;
    lastSyncedJsonRef.current = serialized;
    writePomodoroState(state);
  }, [state, hydrated]);

  // Receive instant updates made from Document PiP or standalone /mini popup window
  useEffect(() => {
    if (!hydrated) return;
    return subscribePomodoroState((next) => {
      const serialized = JSON.stringify(next);
      if (serialized === lastSyncedJsonRef.current) return;
      lastSyncedJsonRef.current = serialized;
      setState(next);
      setNowMs(Date.now());
    }, defaultFocusMinutes);
  }, [hydrated, defaultFocusMinutes]);

  // Sync external defaultExpanded trigger (e.g. returning via ?focus=open from DynamicFocusIsland)
  useEffect(() => {
    if (defaultExpanded) setExpanded(true);
  }, [defaultExpanded]);

  // Handle external "start focus on task" requests (auto-expands the Home Pomodoro in-place!)
  useEffect(() => {
    if (!hydrated || !startRequest || startRequest.nonce === lastNonceRef.current) return;
    lastNonceRef.current = startRequest.nonce;
    const now = Date.now();
    const clampedMinutes = Math.min(90, Math.max(15, startRequest.minutes || defaultFocusMinutes));
    setJustLoggedBanner(null);
    if (isExpandableVariant) setExpanded(true);
    setNowMs(now);
    setState((prev) =>
      startPomodoro(prev, now, {
        phase: "focus",
        minutes: clampedMinutes,
        taskId: startRequest.taskId,
        taskTitle: startRequest.taskTitle,
      })
    );
    emitPetEvent("focus_start", startRequest.taskTitle);
  }, [hydrated, startRequest, defaultFocusMinutes, isExpandableVariant]);

  // Wall-clock tick while running (resilient to mobile sleep/wake)
  useEffect(() => {
    if (state.status !== "running") return;
    const tick = () => setNowMs(Date.now());
    tick();
    const timer = window.setInterval(tick, 500);
    document.addEventListener("visibilitychange", tick);
    window.addEventListener("pageshow", tick);
    window.addEventListener("focus", tick);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", tick);
      window.removeEventListener("pageshow", tick);
      window.removeEventListener("focus", tick);
    };
  }, [state.status]);

  const remainingSeconds = useMemo(
    () => getLiveRemainingSeconds(state, nowMs),
    [state, nowMs]
  );

  const activeTask = useMemo(
    () => (state.taskId ? tasks.find((t) => t.id === state.taskId) ?? null : null),
    [tasks, state.taskId]
  );

  const unfinishedTasks = useMemo(
    () => tasks.filter((t) => t.status !== "verified" && t.status !== "dropped"),
    [tasks]
  );

  const finishAndRecord = useCallback(
    async (naturalFinish: boolean) => {
      const now = Date.now();
      const minutes = naturalFinish
        ? Math.max(1, Math.round(state.durationSeconds / 60))
        : computeElapsedFocusMinutes(state, now);
      const linkedTask = state.taskId ? tasks.find((t) => t.id === state.taskId) ?? null : null;

      setState((prev) => completePomodoroSession(prev));

      if (state.phase === "focus") {
        if (naturalFinish) playFocusChime();
        let recorded = false;
        if (state.taskId && minutes > 0) {
          setLogging(true);
          try {
            recorded = await logFocus(state, minutes);
          } finally {
            setLogging(false);
          }
        }
        setJustLoggedBanner({
          minutes,
          taskId: linkedTask?.id ?? null,
          taskTitle: recorded ? linkedTask?.title ?? state.taskTitle : null,
        });
        emitPetEvent("pomodoro_done", minutes > 0 ? `${minutes} 分钟` : undefined);
      } else if (naturalFinish) {
        playFocusChime();
      }
    },
    [state, tasks, logFocus]
  );

  // Detect natural countdown completion
  useEffect(() => {
    if (state.status !== "running" || !state.targetEndAt) return;
    if (remainingSeconds === 0 && handledCompletionRef.current !== state.targetEndAt) {
      handledCompletionRef.current = state.targetEndAt;
      void finishAndRecord(true);
    }
  }, [state.status, state.targetEndAt, remainingSeconds, finishAndRecord]);

  const progressPct = useMemo(() => {
    if (state.durationSeconds <= 0) return 0;
    return Math.min(
      100,
      Math.max(0, Math.round(((state.durationSeconds - remainingSeconds) / state.durationSeconds) * 100))
    );
  }, [state.durationSeconds, remainingSeconds]);

  const applyPreset = (phase: PomodoroPhase, minutes: number) => {
    setJustLoggedBanner(null);
    const sec = minutes * 60;
    setState((prev) => ({
      ...prev,
      phase,
      status: "idle",
      durationSeconds: sec,
      remainingSeconds: sec,
      targetEndAt: null,
    }));
  };

  const handleToggleRun = useCallback(() => {
    const now = Date.now();
    setNowMs(now);
    setJustLoggedBanner(null);
    setState((prev) => {
      if (prev.status === "running") {
        return pausePomodoro(prev, now);
      }
      unlockClockAudio();
      if (prev.phase === "focus") emitPetEvent("focus_start", prev.taskTitle ?? undefined);
      return startPomodoro(prev, now);
    });
  }, []);

  // Timer state is synchronized by AppShell, even on routes without a clock.
  useEffect(() => {
    if (!inAndroidApp) return;
    return subscribeAndroidCommands((cmd) => {
      if (cmd === "open_focus" && isExpandableVariant) setExpanded(true);
      if (cmd === "strict_changed" && supportsAndroidStrictFocus()) {
        setStrictState({
          enabled: isAndroidStrictModeEnabled(),
          whitelistCount: getAndroidStrictWhitelist().length,
          ready: hasAndroidOverlayPermission() && hasAndroidUsageStatsPermission(),
        });
      }
    });
  }, [inAndroidApp, isExpandableVariant]);

  const strictReleased = useMemo(() =>
    strictState.enabled && state.phase === "focus" &&
    (state.status === "running" || state.status === "paused") &&
    isAndroidStrictFocusReleased(state.startedAt),
  [strictState, state.status, state.phase, state.startedAt]);
  const strictReady = strictState.enabled && strictState.ready && !strictReleased;

  const handleReset = () => {
    setJustLoggedBanner(null);
    setState((prev) => ({
      ...prev,
      status: "idle",
      remainingSeconds: prev.durationSeconds,
      targetEndAt: null,
    }));
  };

  const handleSelectTask = (taskId: string) => {
    const picked = tasks.find((t) => t.id === taskId) ?? null;
    setState((prev) => ({
      ...prev,
      taskId: picked?.id ?? null,
      taskTitle: picked?.title ?? null,
    }));
  };

  const presets: Array<{ label: string; phase: PomodoroPhase; minutes: number }> = [
    { label: "25m 番茄", phase: "focus", minutes: 25 },
    {
      label: `${defaultFocusMinutes === 25 ? 45 : defaultFocusMinutes}m 深度`,
      phase: "focus",
      minutes: defaultFocusMinutes === 25 ? 45 : defaultFocusMinutes,
    },
    { label: "5m 短休", phase: "short_break", minutes: 5 },
    { label: "15m 长休", phase: "long_break", minutes: 15 },
  ];

  const isClockActive = state.status === "running" || state.status === "paused";
  const boundTaskTitle = activeTask?.title ?? state.taskTitle ?? null;
  const formattedCountdown = formatCountdown(remainingSeconds);

  const renderStandbyOverlay = () => {
    const clockNode = (
      <PomodoroClockPlayground
        status={state.status}
        phase={state.phase}
        progressPct={progressPct}
        size={256}
        darkCanvasOverride
        compactControls
      />
    );

    return (
      <FocusStandByOverlay
        open={standbyOpen}
        status={state.status}
        phase={state.phase}
        remainingSeconds={remainingSeconds}
        progressPct={progressPct}
        taskTitle={boundTaskTitle}
        completedSessionsToday={state.completedSessionsToday}
        logging={logging}
        onToggleRun={handleToggleRun}
        onExtend={() => setState((prev) => extendPomodoro(prev, 5, Date.now()))}
        onReset={handleReset}
        onFinish={() => void finishAndRecord(false)}
        onClose={() => setStandbyOpen(false)}
        clockNode={clockNode}
      />
    );
  };

  const renderLoggedBanner = () =>
    justLoggedBanner ? (
      <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-primary/25 bg-accent/65 px-3.5 py-2.5 text-xs">
        <span className="font-semibold text-foreground">
          {justLoggedBanner.minutes > 0
            ? `本次专注 ${justLoggedBanner.minutes} 分钟${justLoggedBanner.taskTitle ? `已计入「${justLoggedBanner.taskTitle}」` : ""}`
            : "本轮番茄已结束，记得放松休息！"}
        </span>
        <div className="flex flex-wrap items-center gap-1.5">
          {justLoggedBanner.taskId &&
            onMarkTaskDone &&
            tasks.find((t) => t.id === justLoggedBanner.taskId && t.status !== "verified") && (
              <button
                type="button"
                onClick={() => {
                  const target = tasks.find((t) => t.id === justLoggedBanner.taskId);
                  if (target) onMarkTaskDone(target);
                  setJustLoggedBanner(null);
                }}
                className="inline-flex items-center gap-1 rounded-xl bg-primary px-3 py-1.5 font-medium text-primary-foreground shadow-sm"
              >
                <CheckCircle2 className="h-3.5 w-3.5" />
                <span>直接验收完成</span>
              </button>
            )}
          <button
            type="button"
            onClick={() => {
              const now = Date.now();
              setNowMs(now);
              setJustLoggedBanner(null);
              setState((prev) => startPomodoro(prev, now, { phase: "short_break", minutes: 5 }));
            }}
            className="rounded-xl border border-border bg-card px-3 py-1.5 font-medium text-foreground hover:border-primary/40"
          >
            休息 5 分钟
          </button>
        </div>
      </div>
    ) : null;

  // ==================== COLLAPSED HOME CAPSULE BAR ====================
  if (isExpandableVariant && !expanded) {
    const miniR = 14;
    const miniC = 2 * Math.PI * miniR;
    const miniOff = miniC * (1 - progressPct / 100);
    const isBreak = state.phase !== "focus";

    return (
      <section
        aria-label="主页可展开番茄专注栏"
        data-break={isBreak}
        className={cn(
          "focus-home-bar apple-surface relative overflow-hidden rounded-[22px] px-3.5 py-2.5 text-xs transition-all",
          isBreak && "learnos-pomodoro-break",
          state.status === "running" && "learnos-prism-active"
        )}
      >
        <div className="flex items-center justify-between gap-2">
          {/* Tapping the dial/readout area smoothly unfolds the luxury clock in-place */}
          <button
            type="button"
            onClick={() => {
              unlockClockAudio();
              setExpanded(true);
            }}
            aria-expanded={false}
            aria-label="展开番茄钟表盘"
            className="group flex min-w-0 flex-1 items-center gap-2.5 text-left"
          >
            <div className="relative flex h-10 w-10 shrink-0 items-center justify-center">
              <svg className="h-full w-full -rotate-90" viewBox="0 0 36 36" aria-hidden="true">
                <circle
                  cx="18"
                  cy="18"
                  r={miniR}
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2.8"
                  className="text-secondary"
                />
                <circle
                  cx="18"
                  cy="18"
                  r={miniR}
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2.8"
                  strokeLinecap="round"
                  strokeDasharray={miniC}
                  strokeDashoffset={miniOff}
                  className={cn(
                    "transition-all duration-300",
                    isBreak ? "text-emerald-500" : "text-primary"
                  )}
                />
              </svg>
              <span
                className={cn(
                  "absolute flex items-center justify-center transition-transform duration-200 group-hover:scale-110",
                  isBreak ? "text-emerald-600 dark:text-emerald-400" : "text-primary"
                )}
              >
                {isBreak ? <Coffee className="h-3.5 w-3.5" /> : <Timer className="h-3.5 w-3.5" />}
              </span>
            </div>

            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-1.5">
                <span className="text-[17px] font-semibold leading-none tracking-tight tabular-nums text-foreground">
                  {formattedCountdown}
                </span>
                <span
                  className={cn(
                    "inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10.5px] font-medium",
                    state.status === "running"
                      ? "bg-primary/14 text-primary"
                      : "bg-secondary/85 text-muted-foreground"
                  )}
                >
                  {state.status === "running" && (
                    <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-primary" />
                  )}
                  {state.status === "running"
                    ? POMODORO_PHASE_LABELS[state.phase]
                    : state.status === "paused"
                      ? "已暂停"
                      : "番茄专注"}
                </span>
                {state.completedSessionsToday > 0 && (
                  <span className="hidden items-center gap-0.5 rounded-full bg-accent px-1.5 py-0.5 text-[10.5px] font-semibold tabular-nums text-accent-foreground sm:inline-flex">
                    <Flame className="h-2.5 w-2.5 text-primary" />
                    {state.completedSessionsToday}
                  </span>
                )}
              </div>
              <p className="mt-1 truncate text-[11px] text-muted-foreground">
                {boundTaskTitle || "点击展开精致玻璃表盘与像素桌宠"}
              </p>
            </div>
          </button>

          {/* Compact Right Actions */}
          <div className="flex shrink-0 items-center gap-1.5">
            {!isClockActive && (
              <LiquidSegmentedControl
                ariaLabel="快速切换番茄时长"
                value={`${state.phase}:${Math.round(state.durationSeconds / 60)}`}
                onChange={(val) => {
                  const [ph, mins] = String(val).split(":");
                  applyPreset(ph as PomodoroPhase, Number(mins));
                }}
                options={presets.slice(0, 3).map((p) => ({
                  value: `${p.phase}:${p.minutes}`,
                  label: p.label.split(" ")[0],
                }))}
                className="hidden rounded-xl p-0.5 md:inline-flex"
                indicatorClassName="rounded-lg"
                itemClassName="rounded-lg px-2 py-1 text-[11px]"
              />
            )}

            <button
              type="button"
              onClick={() => {
                if (state.status === "idle") {
                  setExpanded(true);
                }
                handleToggleRun();
              }}
              className="learnos-hero-pill inline-flex min-h-[38px] items-center gap-1 rounded-full px-3.5 text-xs font-semibold text-primary-foreground active:scale-95"
            >
              {state.status === "running" ? (
                <>
                  <Pause className="h-3.5 w-3.5" />
                  <span>暂停</span>
                </>
              ) : (
                <>
                  <Play className="h-3.5 w-3.5" />
                  <span>{state.status === "paused" ? "继续" : "开始"}</span>
                </>
              )}
            </button>

            <button
              type="button"
              onClick={() => {
                unlockClockAudio();
                setExpanded(true);
              }}
              aria-expanded={false}
              aria-label="展开番茄钟"
              title="展开表盘时钟"
              className="inline-flex h-[38px] items-center gap-0.5 rounded-full border border-border/80 bg-card/85 px-2.5 text-[11px] font-medium text-muted-foreground transition hover:border-primary/40 hover:text-foreground active:scale-95"
            >
              <span className="hidden sm:inline">展开</span>
              <ChevronDown className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Hairline live progress strip while collapsed & active */}
        {isClockActive && (
          <div className="mt-2.5 h-1 w-full overflow-hidden rounded-full bg-secondary/90">
            <div
              className="atelier-ticks-fill h-full rounded-full"
              style={{ width: `${progressPct}%` }}
            />
          </div>
        )}

        {renderLoggedBanner()}
        {renderStandbyOverlay()}
      </section>
    );
  }

  // ==================== EXPANDED / DEDICATED LUXURY HOROLOGY FOCUS CARD ====================
  const isBreak = state.phase !== "focus";

  return (
    <section
      aria-label="番茄钟专注计时器"
      data-running-session={isClockActive}
      data-break={isBreak}
      className={cn(
        "apple-surface focus-atelier-card relative overflow-hidden rounded-[26px] p-4 transition-all sm:p-5",
        isExpandableVariant && "focus-expand-reveal",
        isBreak ? "learnos-pomodoro-break" : "learnos-pomodoro-shell",
        state.status === "running" && "learnos-prism-active"
      )}
    >
      {/* Clean Minimal Header */}
      <div className="clock-heading flex items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-2.5">
          <span
            className={cn(
              "flex h-8 w-8 shrink-0 items-center justify-center rounded-2xl shadow-sm",
              isBreak
                ? "bg-emerald-500 text-white"
                : "learnos-hero-pill text-primary-foreground"
            )}
          >
            {isBreak ? <Coffee className="h-4 w-4" /> : <Timer className="h-4 w-4" />}
          </span>
          <div className="min-w-0">
            <h2 className="text-[15px] font-semibold leading-tight tracking-tight text-foreground">
              {state.status === "running"
                ? POMODORO_PHASE_LABELS[state.phase]
                : state.status === "paused"
                  ? "已暂停"
                  : "番茄专注"}
            </h2>
            <p className="truncate text-[11px] text-muted-foreground">
              {boundTaskTitle || "自由专注 · 关联任务可自动计入时长"}
            </p>
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-1.5">
          <span className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-full border border-border/80 bg-secondary/65 px-2.5 py-1 text-[11px] font-semibold tabular-nums text-foreground">
            <Flame className="h-3 w-3 text-primary" />
            <span>今日 {state.completedSessionsToday} 轮</span>
          </span>

          {isExpandableVariant && (
            <MiniWindowLauncher placement="down" className="hidden md:block" />
          )}

          <button
            type="button"
            onClick={() => {
              unlockClockAudio();
              setStandbyOpen(true);
            }}
            aria-label="进入 StandBy 全屏摆件模式"
            title="StandBy 全屏摆件模式"
            className="standby-trigger-btn inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-border/80 bg-card/85 text-muted-foreground transition hover:border-primary/45 hover:text-primary active:scale-95"
          >
            <Maximize2 className="h-3.5 w-3.5" />
          </button>

          {isExpandableVariant && (
            <button
              type="button"
              onClick={() => setExpanded(false)}
              aria-expanded={true}
              aria-label="收起番茄钟"
              title="收起为精简胶囊栏"
              className="inline-flex h-8 items-center gap-0.5 rounded-full border border-border/80 bg-card/85 px-2.5 text-[11px] font-medium text-muted-foreground transition hover:border-primary/45 hover:text-foreground active:scale-95"
            >
              <span>收起</span>
              <ChevronUp className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      </div>

      {/* Main Content: Centered vertical on Mobile, Architectural 2-Column Studio Deck on Desktop Home */}
      <div
        className={cn(
          "mt-3.5 flex flex-col gap-3.5",
          isExpandableVariant && "md:mt-4 md:grid md:grid-cols-[auto_minmax(0,1fr)] md:items-center md:gap-7"
        )}
      >
        {/* Left / Top: ONE Unified Precision Horology Glass Chronometer + Mini Terrarium */}
        <div
          className={cn(
            "timer-dial flex flex-col items-center",
            isExpandableVariant && "home-focus-dial"
          )}
        >
          {standbyOpen ? (
            <button
              type="button"
              onClick={() => setStandbyOpen(false)}
              className="flex h-[212px] w-[212px] flex-col items-center justify-center gap-2 rounded-full border border-primary/35 bg-primary/10 text-xs font-medium text-primary"
            >
              <Maximize2 className="h-5 w-5" />
              <span>StandBy 沉浸运行中</span>
            </button>
          ) : (
            <PomodoroClockPlayground
              status={state.status}
              phase={state.phase}
              progressPct={progressPct}
              countdownText={formattedCountdown}
              size={224}
              compactControls
            />
          )}
        </div>

        {/* Right / Bottom: Calm Minimalist Presets, Micro-Tick Bar, Task Pill & Action Row */}
        <div className="flex min-w-0 flex-1 flex-col gap-3">
          {/* Duration Presets (Only shown when idle) */}
          {!isClockActive && (
            <LiquidSegmentedControl
              ariaLabel="选择番茄钟时长预设"
              fullWidth
              value={`${state.phase}:${Math.round(state.durationSeconds / 60)}`}
              onChange={(val) => {
                const [ph, mins] = String(val).split(":");
                applyPreset(ph as PomodoroPhase, Number(mins));
              }}
              options={presets.map((p) => ({
                value: `${p.phase}:${p.minutes}`,
                label: p.label,
              }))}
              className="rounded-2xl p-1"
              indicatorClassName="rounded-xl"
              itemClassName="rounded-xl py-1.5 text-[11px] font-semibold"
            />
          )}

          {/* Precision Segmented Micro-Tick Telemetry Bar */}
          <div className="space-y-1.5 px-0.5">
            <div
              className="atelier-ticks"
              role="progressbar"
              aria-label="本轮专注进度"
              aria-valuenow={Math.round(progressPct)}
              aria-valuemin={0}
              aria-valuemax={100}
            >
              <div
                className="atelier-ticks-fill"
                style={{ width: `${Math.max(0, Math.min(100, progressPct))}%` }}
              />
            </div>
            <div className="flex items-center justify-between text-[11px] tabular-nums text-muted-foreground">
              <span>
                {state.status === "running"
                  ? `专注进度 · ${Math.round(progressPct)}%`
                  : state.status === "paused"
                    ? `已暂停 · ${Math.round(progressPct)}%`
                    : `本轮时长 ${Math.round(state.durationSeconds / 60)} 分钟`}
              </span>
              <span>息屏防休眠</span>
            </div>
          </div>

          {/* Native Android Strict Focus Mode + Whitelist + Floating Bubble Controls */}
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => setStrictModalOpen(true)}
              className={cn(
                "flex min-w-0 flex-1 items-center justify-between gap-2 rounded-2xl border px-3 py-2 text-[11.5px] font-medium transition active:scale-[0.99]",
                strictReady
                  ? "border-primary/40 bg-primary/12 text-primary"
                  : strictState.enabled
                    ? "border-amber-500/35 bg-amber-500/10 text-amber-700 dark:text-amber-300"
                    : "border-border/80 bg-secondary/45 text-muted-foreground hover:border-primary/35 hover:text-foreground"
              )}
            >
              <span className="inline-flex min-w-0 items-center gap-1.5">
                {strictReady ? (
                  <ShieldCheck className="h-3.5 w-3.5 shrink-0 text-primary" />
                ) : (
                  <Shield className="h-3.5 w-3.5 shrink-0" />
                )}
                <span className="truncate">
                  {strictReleased ? "本轮已解除 · 下轮自动恢复" : strictState.enabled
                    ? strictState.ready
                      ? `强力模式已开 · 白名单 ${strictState.whitelistCount} 个`
                      : "强力模式待授权"
                    : "强力模式（禁开白名单外 App）"}
                </span>
              </span>
              <span className="shrink-0 rounded-full bg-card/90 px-2 py-0.5 text-[10px] font-semibold">
                {strictState.enabled ? "管理" : "设置"}
              </span>
            </button>

            {inAndroidApp && !androidOverlayGranted && (
              <button
                type="button"
                onClick={() => {
                  requestAndroidOverlayPermission();
                  if (!hasAndroidNotificationPermission()) {
                    requestAndroidNotificationPermission();
                  }
                }}
                title="开启后台悬浮小窗权限"
                className="inline-flex shrink-0 items-center gap-1 rounded-2xl border border-primary/25 bg-primary/8 px-2.5 py-2 text-[11px] font-medium text-primary"
              >
                <PictureInPicture2 className="h-3.5 w-3.5" />
                <span>悬浮窗</span>
              </button>
            )}
          </div>

          {/* Sleek Single-Line Inline Task Selector Pill */}
          <div className="task-picker relative flex items-center">
            <BookOpen
              aria-hidden="true"
              className="pointer-events-none absolute left-3.5 h-3.5 w-3.5 text-primary/75"
            />
            <select
              aria-label="选择专注任务"
              value={state.taskId ?? ""}
              onChange={(e) => handleSelectTask(e.target.value)}
              className="h-10 w-full appearance-none rounded-2xl border border-border/80 bg-secondary/50 pl-9 pr-8 text-xs font-medium text-foreground transition hover:border-primary/40 focus:border-primary/60 focus:outline-none"
            >
              <option value="">自由专注（不绑定具体任务）</option>
              {unfinishedTasks.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.title} · 已记 {t.actualMinutes}/{t.estimatedMinutes}m
                </option>
              ))}
              {activeTask && activeTask.status === "verified" && (
                <option value={activeTask.id}>{activeTask.title}（已完成）</option>
              )}
            </select>
            <ChevronDown
              aria-hidden="true"
              className="pointer-events-none absolute right-3 h-3.5 w-3.5 text-muted-foreground"
            />
          </div>

          {/* Clean Thumb-Friendly Action Row */}
          <div className="timer-actions flex items-center gap-2">
            <button
              type="button"
              onClick={handleToggleRun}
              className="learnos-hero-pill inline-flex h-11 flex-1 items-center justify-center gap-2 rounded-2xl text-sm font-semibold text-primary-foreground active:scale-[0.985]"
            >
              {state.status === "running" ? (
                <>
                  <Pause className="h-4 w-4" />
                  <span>暂停专注</span>
                </>
              ) : (
                <>
                  <Play className="h-4 w-4" />
                  <span>{state.status === "paused" ? "继续专注" : "开始专注"}</span>
                </>
              )}
            </button>

            <button
              type="button"
              onClick={() => setState((prev) => extendPomodoro(prev, 5, Date.now()))}
              title="延长 5 分钟"
              className="inline-flex h-11 shrink-0 items-center gap-0.5 rounded-2xl border border-border/85 bg-card/85 px-3.5 text-xs font-semibold tabular-nums text-foreground transition hover:border-primary/40 hover:bg-secondary/60"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>5m</span>
            </button>

            <button
              type="button"
              onClick={handleReset}
              aria-label="重置番茄钟"
              className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl border border-border/85 bg-card/85 text-muted-foreground transition hover:border-primary/40 hover:text-foreground"
            >
              <RotateCcw className="h-4 w-4" />
            </button>
          </div>

          {(state.status === "running" || state.status === "paused") && state.phase === "focus" && (
            <button
              type="button"
              disabled={logging}
              onClick={() => void finishAndRecord(false)}
              className="finish-session flex w-full items-center justify-center gap-1.5 rounded-2xl border border-primary/30 bg-primary/10 py-2.5 text-xs font-semibold text-primary transition hover:bg-primary/15"
            >
              <SquareCheck className="h-3.5 w-3.5" />
              <span>{logging ? "正在记录时长..." : "提前结束并记录专注时长"}</span>
            </button>
          )}
        </div>
      </div>

      {renderLoggedBanner()}
      {renderStandbyOverlay()}
      <StrictFocusModal
        released={strictReleased}
        open={strictModalOpen}
        onClose={() => setStrictModalOpen(false)}
        onStateChange={setStrictState}
      />
    </section>
  );
}
