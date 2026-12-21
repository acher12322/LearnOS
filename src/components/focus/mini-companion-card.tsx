"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ExternalLink,
  Flame,
  Moon,
  Music,
  Pause,
  Play,
  RotateCcw,
  Sun,
  Volume2,
  VolumeX,
} from "lucide-react";
import { LearnOSLogo } from "@/components/ui/learnos-logo";
import { useFocusLog } from "./use-focus-log";
import {
  AMBIENT_NOISE_LABELS,
  AMBIENT_NOISE_ORDER,
  AMBIENT_NOISE_SHORT,
  isMainClockAudioHostActive,
  notifyClockAudioPrefsChanged,
  playClockTickTock,
  stopClockAmbientSound,
  subscribeClockAudioPrefs,
  syncClockAmbientSound,
  unlockClockAudio,
  type AmbientNoiseMode,
} from "@/lib/clock-audio";
import {
  completePomodoroSession,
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
  type PomodoroState,
} from "@/lib/focus-timer";
import {
  buildClockFurnitureLayers,
  buildMiniPetFrameLayers,
  drawPixelLayers,
  getSpeciesPalette,
  SPECIES_ORDER,
  type PetMood,
  type PetSpecies,
} from "@/lib/pet-sprites";
import { cn } from "@/lib/utils";

const CLOCK_PREFS_KEY = "learnos_pomo_clock_v2";
const SIDEBAR_PET_PREFS_KEY = "learnos_clawd_pet_v1";

interface MiniCompanionCardProps {
  mode: "pip" | "standalone";
  theme?: "light" | "dark";
  onToggleTheme?: () => void;
  onFocusMain?: () => void;
}

interface MiniPetWalker {
  species: PetSpecies;
  x: number;
  y: number;
  z: number;
  vz: number;
  vx: number;
  facing: 1 | -1;
  mood: PetMood;
  nextActAt: number;
}

interface MiniHeart {
  x: number;
  y: number;
  bornAt: number;
}

function readPreferredPrimarySpecies(): PetSpecies {
  if (typeof window === "undefined") return "clawd";
  try {
    const raw = window.localStorage.getItem(SIDEBAR_PET_PREFS_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as { species?: PetSpecies };
      if (parsed.species && SPECIES_ORDER.includes(parsed.species)) {
        return parsed.species;
      }
    }
  } catch {
    // ignore
  }
  return "clawd";
}

function readAudioPrefs(): { tickEnabled: boolean; ambientMode: AmbientNoiseMode } {
  if (typeof window === "undefined") return { tickEnabled: true, ambientMode: "off" };
  try {
    const raw = window.localStorage.getItem(CLOCK_PREFS_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<{
        tickEnabled: boolean;
        tickSound: boolean;
        ambientMode: AmbientNoiseMode;
      }>;
      const tickEnabled =
        typeof parsed.tickEnabled === "boolean"
          ? parsed.tickEnabled
          : typeof parsed.tickSound === "boolean"
            ? parsed.tickSound
            : true;
      const ambientMode =
        parsed.ambientMode && AMBIENT_NOISE_ORDER.includes(parsed.ambientMode)
          ? parsed.ambientMode
          : "off";
      return { tickEnabled, ambientMode };
    }
  } catch {
    // ignore
  }
  return { tickEnabled: true, ambientMode: "off" };
}

function saveAudioPrefs(tickEnabled: boolean, ambientMode: AmbientNoiseMode) {
  if (typeof window === "undefined") return;
  try {
    const raw = window.localStorage.getItem(CLOCK_PREFS_KEY);
    const existing = raw ? (JSON.parse(raw) as Record<string, unknown>) : {};
    window.localStorage.setItem(
      CLOCK_PREFS_KEY,
      JSON.stringify({ ...existing, tickEnabled, ambientMode })
    );
  } catch {
    // ignore
  }
  notifyClockAudioPrefsChanged({ tickEnabled, ambientMode });
}

export function MiniCompanionCard({
  mode,
  theme = "light",
  onToggleTheme,
  onFocusMain,
}: MiniCompanionCardProps) {
  const [state, setState] = useState<PomodoroState>(() => createInitialPomodoroState(25));
  const [nowMs, setNowMs] = useState<number>(0);
  const [hydrated, setHydrated] = useState(false);
  const [tickEnabled, setTickEnabled] = useState(true);
  const [ambientMode, setAmbientMode] = useState<AmbientNoiseMode>("off");

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const statusRef = useRef(state.status);
  statusRef.current = state.status;
  const phaseRef = useRef(state.phase);
  phaseRef.current = state.phase;
  const tickEnabledRef = useRef(tickEnabled);
  tickEnabledRef.current = tickEnabled;
  const heartsRef = useRef<MiniHeart[]>([]);
  const petsRef = useRef<MiniPetWalker[]>([]);
  const lastSecRef = useRef<number>(-1);
  const handledCompleteRef = useRef<number | null>(null);
  const logFocus = useFocusLog();

  // Hydrate Pomodoro + audio preferences
  useEffect(() => {
    setState(readPomodoroState(25));
    setNowMs(Date.now());
    const prefs = readAudioPrefs();
    setTickEnabled(prefs.tickEnabled);
    setAmbientMode(prefs.ambientMode);
    setHydrated(true);
  }, []);

  // Live cross-window Pomodoro synchronization
  useEffect(() => {
    if (!hydrated) return;
    return subscribePomodoroState((next) => {
      setState((prev) => {
        if (JSON.stringify(prev) === JSON.stringify(next)) return prev;
        return next;
      });
      setNowMs(Date.now());
    }, 25);
  }, [hydrated]);

  // Live audio prefs synchronization
  useEffect(() => {
    if (!hydrated) return;
    const unsub = subscribeClockAudioPrefs((prefs) => {
      setTickEnabled(prefs.tickEnabled);
      setAmbientMode(prefs.ambientMode);
    });
    const onStorage = (ev: StorageEvent) => {
      if (ev.key !== CLOCK_PREFS_KEY) return;
      const prefs = readAudioPrefs();
      setTickEnabled(prefs.tickEnabled);
      setAmbientMode(prefs.ambientMode);
    };
    window.addEventListener("storage", onStorage);
    return () => {
      unsub();
      window.removeEventListener("storage", onStorage);
    };
  }, [hydrated]);

  // Wall-clock tick & audio host fallback (plays ticks + calm white noise when standalone OR main clock is absent)
  useEffect(() => {
    if (!hydrated || state.status !== "running") return;
    const tick = () => {
      const now = Date.now();
      setNowMs(now);
      const sec = Math.floor(now / 1000);
      if (sec !== lastSecRef.current) {
        lastSecRef.current = sec;
        const shouldOwnAudio = mode === "standalone" || !isMainClockAudioHostActive();
        if (shouldOwnAudio && tickEnabledRef.current) {
          playClockTickTock(sec % 2 === 0);
        }
      }
    };
    tick();
    const timer = window.setInterval(tick, 250);
    document.addEventListener("visibilitychange", tick);
    window.addEventListener("pageshow", tick);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", tick);
      window.removeEventListener("pageshow", tick);
    };
  }, [hydrated, state.status, mode]);

  // Keep calm white noise synced when this mini window owns audio
  useEffect(() => {
    if (!hydrated) return;
    const shouldOwnAudio = mode === "standalone" || !isMainClockAudioHostActive();
    if (!shouldOwnAudio) return;
    syncClockAmbientSound(ambientMode, state.status === "running");
    return () => {
      if (mode === "standalone" || !isMainClockAudioHostActive()) {
        stopClockAmbientSound();
      }
    };
  }, [hydrated, ambientMode, state.status, mode]);

  const remainingSeconds = useMemo(
    () => getLiveRemainingSeconds(state, nowMs),
    [state, nowMs]
  );

  // Detect natural completion in standalone mode
  useEffect(() => {
    if (!hydrated || state.status !== "running" || !state.targetEndAt) return;
    if (remainingSeconds === 0 && handledCompleteRef.current !== state.targetEndAt) {
      handledCompleteRef.current = state.targetEndAt;
      if (mode === "standalone" || !isMainClockAudioHostActive()) {
        playFocusChime();
      }
      void logFocus(state, Math.max(1, Math.round(state.durationSeconds / 60)));
      const completed = completePomodoroSession(state);
      setState(completed);
      writePomodoroState(completed);
    }
  }, [hydrated, state, remainingSeconds, mode, logFocus]);

  // Sync popup window title so taskbar / Alt+Tab always shows live countdown
  useEffect(() => {
    if (mode !== "standalone" || typeof document === "undefined") return;
    const formatted = formatCountdown(remainingSeconds);
    const label =
      state.status === "running"
        ? POMODORO_PHASE_LABELS[state.phase]
        : state.status === "paused"
          ? "已暂停"
          : "伴学小窗";
    document.title = `${formatted} · ${label} | LearnOS`;
  }, [mode, remainingSeconds, state.status, state.phase]);

  const progressPct = useMemo(() => {
    if (state.durationSeconds <= 0) return 0;
    return Math.min(
      100,
      Math.max(
        0,
        Math.round(((state.durationSeconds - remainingSeconds) / state.durationSeconds) * 100)
      )
    );
  }, [state.durationSeconds, remainingSeconds]);

  const updateSharedState = useCallback((updater: (prev: PomodoroState) => PomodoroState) => {
    setState((prev) => {
      const next = updater(prev);
      writePomodoroState(next);
      return next;
    });
  }, []);

  const handleToggleRun = () => {
    const now = Date.now();
    setNowMs(now);
    if (state.status === "running") {
      updateSharedState((prev) => pausePomodoro(prev, now));
    } else {
      unlockClockAudio();
      updateSharedState((prev) => startPomodoro(prev, now));
    }
  };

  const handleExtend = () => {
    const now = Date.now();
    setNowMs(now);
    updateSharedState((prev) => extendPomodoro(prev, 5, now));
  };

  const handleReset = () => {
    updateSharedState((prev) => ({
      ...prev,
      status: "idle",
      remainingSeconds: prev.durationSeconds,
      targetEndAt: null,
    }));
  };

  const handleToggleTick = () => {
    unlockClockAudio();
    const next = !tickEnabled;
    setTickEnabled(next);
    saveAudioPrefs(next, ambientMode);
    if (next) playClockTickTock(true);
  };

  const handleCycleAmbient = () => {
    unlockClockAudio();
    const idx = AMBIENT_NOISE_ORDER.indexOf(ambientMode);
    const next = AMBIENT_NOISE_ORDER[(idx + 1) % AMBIENT_NOISE_ORDER.length];
    setAmbientMode(next);
    saveAudioPrefs(tickEnabled, next);
  };

  const handleOpenMain = () => {
    if (onFocusMain) {
      onFocusMain();
      return;
    }
    try {
      if (window.opener && !window.opener.closed) {
        window.opener.focus();
        return;
      }
    } catch {
      // ignore cross-origin restrictions
    }
    window.open("/", "learnos_main_tab");
  };

  // Live miniature pixel pet runway canvas (126x64 HiDPI)
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const W = 128;
    const H = 64;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = W * dpr;
    canvas.height = H * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.imageSmoothingEnabled = false;

    const primary = readPreferredPrimarySpecies();
    const others = SPECIES_ORDER.filter((s) => s !== primary);
    const buddy = others[0] ?? "gpt";
    const buddy2 = others[1] ?? "gemini";

    petsRef.current = [
      {
        species: primary,
        x: 36,
        y: 52,
        z: 0,
        vz: 0,
        vx: 0,
        facing: -1,
        mood: "work",
        nextActAt: performance.now() + 2600,
      },
      {
        species: buddy,
        x: 64,
        y: 52,
        z: 0,
        vz: 0,
        vx: 10,
        facing: 1,
        mood: "walk",
        nextActAt: performance.now() + 2200,
      },
      {
        species: buddy2,
        x: 88,
        y: 52,
        z: 0,
        vz: 0,
        vx: 0,
        facing: -1,
        mood: "idle",
        nextActAt: performance.now() + 3400,
      },
    ];

    let rafId = 0;
    let lastTs = performance.now();
    let tickAcc = 0;
    let pixelTick = 0;

    const frame = (ts: number) => {
      const dt = Math.min(0.05, Math.max(0.001, (ts - lastTs) / 1000));
      lastTs = ts;
      tickAcc += dt;
      if (tickAcc >= 0.17) {
        tickAcc = 0;
        pixelTick = (pixelTick + 1) % 240;
      }

      ctx.clearRect(0, 0, W, H);
      const docEl = canvas.ownerDocument?.documentElement ?? document.documentElement;
      const isDark = docEl.classList.contains("dark");

      // Cozy miniature study floor line
      ctx.fillStyle = isDark ? "rgba(148,163,184,0.16)" : "rgba(15,23,42,0.08)";
      ctx.fillRect(6, 54, W - 12, 1.5);

      // Tiny pixel laptop desk on the left + steaming coffee tea table on the right
      const deskFurn = buildClockFurnitureLayers(
        "desk",
        pixelTick,
        statusRef.current === "running"
      );
      ctx.save();
      ctx.translate(8, 36);
      drawPixelLayers(ctx, deskFurn.layers, deskFurn.palette, 0, 0, 1.9);
      ctx.restore();

      const teaFurn = buildClockFurnitureLayers("tea_table", pixelTick, true);
      ctx.save();
      ctx.translate(103, 39);
      drawPixelLayers(ctx, teaFurn.layers, teaFurn.palette, 0, 0, 1.85);
      ctx.restore();

      const running = statusRef.current === "running";
      const paused = statusRef.current === "paused";
      const onBreak = phaseRef.current !== "focus";

      for (let i = 0; i < petsRef.current.length; i++) {
        const p = petsRef.current[i];

        // Vertical hop physics
        if (p.z > 0 || p.vz !== 0) {
          p.z += p.vz * dt;
          p.vz -= 260 * dt;
          if (p.z <= 0) {
            p.z = 0;
            p.vz = 0;
          }
        }

        if (paused) {
          p.vx = 0;
          p.mood = "sleep";
        } else {
          if (ts >= p.nextActAt) {
            const r = Math.random();
            if (i === 0 && running && !onBreak && r < 0.52) {
              // Sit beside the tiny laptop desk working diligently!
              p.vx = Math.abs(p.x - 34) > 2 ? (34 - p.x > 0 ? 18 : -18) : 0;
              p.facing = -1;
              p.mood = Math.abs(p.x - 34) > 2 ? "walk" : "work";
              p.nextActAt = ts + 3200 + Math.random() * 2400;
            } else if (r < 0.24) {
              p.vz = 72;
              p.vx = (Math.random() - 0.5) * 20;
              p.facing = p.vx >= 0 ? 1 : -1;
              p.mood = "hop";
              p.nextActAt = ts + 1400 + Math.random() * 1400;
            } else if (r < 0.42 && onBreak) {
              p.vx = 0;
              p.mood = "coffee";
              p.nextActAt = ts + 2800 + Math.random() * 2000;
            } else if (r < 0.78) {
              p.vx = (Math.random() < 0.5 ? -1 : 1) * (12 + Math.random() * 11);
              p.facing = p.vx >= 0 ? 1 : -1;
              p.mood = "walk";
              p.nextActAt = ts + 1800 + Math.random() * 2000;
            } else {
              p.vx = 0;
              p.mood = running ? "happy" : "idle";
              p.nextActAt = ts + 1800 + Math.random() * 1800;
            }
          }

          if (p.mood === "walk" || p.z > 0) {
            p.x += p.vx * dt;
            const minX = i === 0 ? 34 : 52;
            const maxX = i === 0 ? 64 : 94;
            if (p.x < minX) {
              p.x = minX;
              p.vx = Math.abs(p.vx);
              p.facing = 1;
            } else if (p.x > maxX) {
              p.x = maxX;
              p.vx = -Math.abs(p.vx);
              p.facing = -1;
            }
            if (i === 0 && running && !onBreak && Math.abs(p.x - 36) < 3 && p.mood === "walk") {
              p.vx = 0;
              p.facing = -1;
              p.mood = "work";
            }
          }
          // Gentle horizontal spacing so mini pets stay readable & never stack on top of each other
          for (let j = i + 1; j < petsRef.current.length; j++) {
            const other = petsRef.current[j];
            const dx = other.x - p.x;
            if (Math.abs(dx) < 20) {
              const push = (20 - Math.abs(dx)) * 0.5 * dt * 4;
              if (dx >= 0) {
                p.x = Math.max(34, p.x - push);
                other.x = Math.min(94, other.x + push);
              } else {
                p.x = Math.min(94, p.x + push);
                other.x = Math.max(34, other.x - push);
              }
            }
          }
        }

        const scale = 2.15;
        const layers = buildMiniPetFrameLayers({
          species: p.species,
          mood: p.mood,
          tick: pixelTick + i * 3,
          airborne: p.z > 2,
        });
        const palette = getSpeciesPalette(p.species);

        // Soft ground shadow
        ctx.fillStyle = isDark ? "rgba(0,0,0,0.36)" : "rgba(15,23,42,0.14)";
        ctx.beginPath();
        ctx.ellipse(p.x, p.y + 1, Math.max(4, 7.5 - p.z * 0.14), 2, 0, 0, Math.PI * 2);
        ctx.fill();

        ctx.save();
        ctx.translate(p.x, p.y - p.z);
        if (p.facing < 0) ctx.scale(-1, 1);
        drawPixelLayers(ctx, layers, palette, -4, -7, scale);
        ctx.restore();
      }

      // Floating pixel hearts on click
      const aliveHearts: MiniHeart[] = [];
      for (const h of heartsRef.current) {
        const age = (ts - h.bornAt) / 950;
        if (age >= 1) continue;
        aliveHearts.push(h);
        const alpha = 1 - age;
        ctx.fillStyle = `rgba(244, 114, 182, ${alpha.toFixed(2)})`;
        const hx = h.x;
        const hy = h.y - age * 18;
        ctx.fillRect(hx - 2, hy - 2, 2, 2);
        ctx.fillRect(hx + 1, hy - 2, 2, 2);
        ctx.fillRect(hx - 2, hy, 5, 2);
        ctx.fillRect(hx - 1, hy + 2, 3, 2);
      }
      heartsRef.current = aliveHearts;

      rafId = window.requestAnimationFrame(frame);
    };

    rafId = window.requestAnimationFrame(frame);
    return () => window.cancelAnimationFrame(rafId);
  }, []);

  const handlePetStageClick = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const cx = ((e.clientX - rect.left) / Math.max(1, rect.width)) * 128;
    const cy = ((e.clientY - rect.top) / Math.max(1, rect.height)) * 64;
    heartsRef.current.push({ x: cx, y: Math.max(16, cy - 4), bornAt: performance.now() });
    for (const p of petsRef.current) {
      p.vz = 76 + Math.random() * 24;
      p.mood = "celebrate";
      p.nextActAt = performance.now() + 1400;
    }
  };

  const isRunning = state.status === "running";
  const isPaused = state.status === "paused";

  return (
    <div
      className={cn(
        "relative flex h-full w-full flex-col justify-between overflow-hidden px-3.5 py-2.5 text-foreground select-none",
        state.phase === "focus" ? "learnos-pomodoro-shell" : "learnos-pomodoro-break",
        isRunning && "learnos-prism-active"
      )}
    >
      {/* Top QQ-Music-inspired Slim Bar */}
      <div className="flex items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-1.5">
          <LearnOSLogo size={18} className="shrink-0 rounded-md" />
          <span className="text-[11px] font-semibold tracking-tight">LearnOS</span>
          <span
            className={cn(
              "inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-medium",
              isRunning
                ? "bg-primary/15 text-primary"
                : isPaused
                  ? "bg-amber-500/15 text-amber-600 dark:text-amber-300"
                  : "bg-secondary text-muted-foreground"
            )}
          >
            {isRunning && <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-primary" />}
            {isRunning
              ? POMODORO_PHASE_LABELS[state.phase]
              : isPaused
                ? "已暂停"
                : "伴学就绪"}
          </span>
          {state.completedSessionsToday > 0 && (
            <span className="inline-flex items-center gap-0.5 rounded-full bg-accent/80 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-accent-foreground">
              <Flame className="h-2.5 w-2.5 text-primary" />
              {state.completedSessionsToday}
            </span>
          )}
        </div>

        <div className="flex items-center gap-0.5">
          {onToggleTheme && (
            <button
              type="button"
              onClick={onToggleTheme}
              title={theme === "dark" ? "切浅色" : "切黑曜"}
              className="rounded-lg p-1 text-muted-foreground hover:bg-secondary hover:text-foreground"
            >
              {theme === "dark" ? <Sun className="h-3.5 w-3.5" /> : <Moon className="h-3.5 w-3.5" />}
            </button>
          )}
          <button
            type="button"
            onClick={handleOpenMain}
            title="回到 LearnOS 主界面"
            className="inline-flex items-center gap-0.5 rounded-lg px-1.5 py-1 text-[10px] font-medium text-muted-foreground hover:bg-secondary hover:text-foreground"
          >
            <ExternalLink className="h-3 w-3" />
            <span>主界面</span>
          </button>
        </div>
      </div>

      {/* Middle Core: Countdown + Live Miniature Pixel Desk Pet Runway */}
      <div className="my-1 flex items-center justify-between gap-2.5">
        <div className="min-w-0 flex-1 space-y-1.5">
          <div className="font-mono text-[32px] font-bold leading-none tracking-tight tabular-nums text-foreground">
            {formatCountdown(remainingSeconds)}
          </div>
          <div className="truncate text-[11px] font-medium text-muted-foreground">
            {state.taskTitle
              ? state.taskTitle
              : isRunning
                ? "安静伴学中 · 保持心流节奏"
                : "点击播放开始一轮专注"}
          </div>
          <div className="h-1.5 w-full overflow-hidden rounded-full bg-secondary/90">
            <div
              className="learnos-bar-grad h-full rounded-full transition-all duration-300"
              style={{ width: `${progressPct}%` }}
            />
          </div>
        </div>

        <div className="shrink-0 overflow-hidden rounded-xl border border-border/65 bg-background/55 shadow-inner">
          <canvas
            ref={canvasRef}
            onClick={handlePetStageClick}
            title="点一下逗逗桌宠 ✨"
            className="block h-[64px] w-[128px] cursor-pointer"
          />
        </div>
      </div>

      {/* Bottom QQ-Music-Style Floating Transport & Calm Audio Bar */}
      <div className="flex items-center justify-between gap-1.5 pt-0.5">
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={handleToggleRun}
            aria-label={isRunning ? "暂停专注" : "开始专注"}
            className="learnos-hero-pill inline-flex h-8 w-8 items-center justify-center rounded-full text-primary-foreground shadow-md hover:opacity-95"
          >
            {isRunning ? (
              <Pause className="h-3.5 w-3.5" />
            ) : (
              <Play className="ml-0.5 h-3.5 w-3.5" />
            )}
          </button>

          <button
            type="button"
            onClick={handleExtend}
            title="延长 5 分钟"
            className="rounded-lg border border-border/85 bg-card/85 px-2 py-1 font-mono text-[10px] font-medium text-muted-foreground hover:border-primary/40 hover:text-foreground"
          >
            +5m
          </button>

          {(isRunning || isPaused) && (
            <button
              type="button"
              onClick={handleReset}
              title="重置本轮"
              className="rounded-lg border border-border/85 bg-card/85 p-1 text-muted-foreground hover:border-primary/40 hover:text-foreground"
            >
              <RotateCcw className="h-3 w-3" />
            </button>
          )}
        </div>

        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={handleToggleTick}
            title={tickEnabled ? "机械轻滴答：开启" : "机械轻滴答：关闭"}
            className={cn(
              "inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-medium transition",
              tickEnabled
                ? "border-primary/40 bg-primary/15 text-primary"
                : "border-border/80 bg-card/80 text-muted-foreground hover:text-foreground"
            )}
          >
            {tickEnabled ? (
              <Volume2 className="h-2.5 w-2.5" />
            ) : (
              <VolumeX className="h-2.5 w-2.5" />
            )}
            <span>{tickEnabled ? "滴答" : "静音"}</span>
          </button>

          <button
            type="button"
            onClick={handleCycleAmbient}
            title={`经典背景音乐：${AMBIENT_NOISE_LABELS[ambientMode]}（轻声柔琴不盖过滴答；点击切换）`}
            className={cn(
              "inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-medium transition",
              ambientMode !== "off"
                ? "border-primary/40 bg-primary/15 text-primary"
                : "border-border/80 bg-card/80 text-muted-foreground hover:text-foreground"
            )}
          >
            <Music className={cn("h-2.5 w-2.5", ambientMode === "off" && "opacity-60")} />
            <span>{AMBIENT_NOISE_SHORT[ambientMode]}</span>
          </button>
        </div>
      </div>
    </div>
  );
}
