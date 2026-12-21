import { getTodayIso } from "@/lib/calendar";

export type PomodoroPhase = "focus" | "short_break" | "long_break";
export type PomodoroStatus = "idle" | "running" | "paused" | "completed";

export interface PomodoroState {
  phase: PomodoroPhase;
  status: PomodoroStatus;
  durationSeconds: number;
  remainingSeconds: number;
  targetEndAt: number | null;
  /** Stable across windows, pause/resume and extensions, even when the deadline changes. */
  startedAt?: number;
  taskId: string | null;
  taskTitle: string | null;
  completedSessionsToday: number;
  completedDate: string;
}

export const POMODORO_STORAGE_KEY = "learnos_pomodoro_v1";
export const POMODORO_CHANNEL_NAME = "learnos-pomo-sync";
const POMODORO_LOCAL_EVENT = "learnos:pomo-state";

let sharedPomoChannel: BroadcastChannel | null = null;
function getPomoChannel(): BroadcastChannel | null {
  if (typeof window === "undefined" || typeof BroadcastChannel === "undefined") return null;
  if (!sharedPomoChannel) {
    try {
      sharedPomoChannel = new BroadcastChannel(POMODORO_CHANNEL_NAME);
    } catch {
      return null;
    }
  }
  return sharedPomoChannel;
}

export const POMODORO_PHASE_LABELS: Record<PomodoroPhase, string> = {
  focus: "专注中",
  short_break: "短休息",
  long_break: "长休息",
};

export function createInitialPomodoroState(
  defaultFocusMinutes = 25,
  todayIso = getTodayIso()
): PomodoroState {
  const safeMin = Math.min(180, Math.max(5, Math.round(defaultFocusMinutes || 25)));
  const durationSeconds = safeMin * 60;
  return {
    phase: "focus",
    status: "idle",
    durationSeconds,
    remainingSeconds: durationSeconds,
    targetEndAt: null,
    taskId: null,
    taskTitle: null,
    completedSessionsToday: 0,
    completedDate: todayIso,
  };
}

export function getLiveRemainingSeconds(state: PomodoroState, nowMs = Date.now()): number {
  if (state.status !== "running" || !state.targetEndAt) {
    return Math.max(0, state.remainingSeconds);
  }
  return Math.max(0, Math.ceil((state.targetEndAt - nowMs) / 1000));
}

export function startPomodoro(
  state: PomodoroState,
  nowMs = Date.now(),
  override?: {
    phase?: PomodoroPhase;
    minutes?: number;
    taskId?: string | null;
    taskTitle?: string | null;
    todayIso?: string;
  }
): PomodoroState {
  const phase = override?.phase ?? state.phase;
  const durationSeconds =
    override?.minutes !== undefined
      ? Math.max(60, Math.round(override.minutes) * 60)
      : state.durationSeconds;
  const remainingSeconds =
    override?.minutes !== undefined || state.status === "completed" || state.remainingSeconds <= 0
      ? durationSeconds
      : state.remainingSeconds;
  const todayIso = override?.todayIso ?? getTodayIso();
  const completedSessionsToday =
    state.completedDate === todayIso ? state.completedSessionsToday : 0;

  return {
    phase,
    status: "running",
    durationSeconds,
    remainingSeconds,
    targetEndAt: nowMs + remainingSeconds * 1000,
    startedAt: state.status === "paused" && override?.minutes === undefined
      ? state.startedAt ?? nowMs : nowMs,
    taskId: override?.taskId !== undefined ? override.taskId : state.taskId,
    taskTitle: override?.taskTitle !== undefined ? override.taskTitle : state.taskTitle,
    completedSessionsToday,
    completedDate: todayIso,
  };
}

export function pausePomodoro(state: PomodoroState, nowMs = Date.now()): PomodoroState {
  if (state.status !== "running") return state;
  const remainingSeconds = getLiveRemainingSeconds(state, nowMs);
  return {
    ...state,
    status: remainingSeconds <= 0 ? "completed" : "paused",
    remainingSeconds,
    targetEndAt: null,
  };
}

export function extendPomodoro(
  state: PomodoroState,
  extraMinutes = 5,
  nowMs = Date.now()
): PomodoroState {
  const extraSec = extraMinutes * 60;
  const liveRemaining = getLiveRemainingSeconds(state, nowMs);
  const nextRemaining = liveRemaining + extraSec;
  const nextDuration = state.durationSeconds + extraSec;
  return {
    ...state,
    durationSeconds: nextDuration,
    remainingSeconds: nextRemaining,
    targetEndAt: state.status === "running" ? nowMs + nextRemaining * 1000 : null,
  };
}

export function computeElapsedFocusMinutes(
  state: PomodoroState,
  nowMs = Date.now()
): number {
  if (state.phase !== "focus") return 0;
  const liveRemaining = getLiveRemainingSeconds(state, nowMs);
  const elapsedSeconds = Math.max(0, state.durationSeconds - liveRemaining);
  if (elapsedSeconds < 30) return 0;
  return Math.max(1, Math.round(elapsedSeconds / 60));
}

export function completePomodoroSession(
  state: PomodoroState,
  todayIso = getTodayIso()
): PomodoroState {
  const prevCount = state.completedDate === todayIso ? state.completedSessionsToday : 0;
  return {
    ...state,
    status: "completed",
    remainingSeconds: 0,
    targetEndAt: null,
    completedSessionsToday: state.phase === "focus" ? prevCount + 1 : prevCount,
    completedDate: todayIso,
  };
}

export function formatCountdown(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

export function readPomodoroState(defaultFocusMinutes = 25): PomodoroState {
  const fallback = createInitialPomodoroState(defaultFocusMinutes);
  if (typeof window === "undefined") return fallback;
  try {
    const raw = window.localStorage.getItem(POMODORO_STORAGE_KEY);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw) as Partial<PomodoroState>;
    if (!parsed || typeof parsed.durationSeconds !== "number") return fallback;
    const todayIso = getTodayIso();
    return {
      ...fallback,
      ...parsed,
      completedSessionsToday:
        parsed.completedDate === todayIso ? parsed.completedSessionsToday ?? 0 : 0,
      completedDate: todayIso,
    };
  } catch {
    return fallback;
  }
}

export function writePomodoroState(state: PomodoroState, broadcast = true): void {
  if (typeof window === "undefined") return;
  try {
    const serialized = JSON.stringify(state);
    if (window.localStorage.getItem(POMODORO_STORAGE_KEY) !== serialized) {
      window.localStorage.setItem(POMODORO_STORAGE_KEY, serialized);
    }
    if (broadcast) {
      window.dispatchEvent(new CustomEvent<PomodoroState>(POMODORO_LOCAL_EVENT, { detail: state }));
      try {
        getPomoChannel()?.postMessage({ type: "state", state });
      } catch {
        // ignore closed channel
      }
    }
  } catch {
    // ignore quota errors
  }
}

export function subscribePomodoroState(
  onUpdate: (next: PomodoroState) => void,
  defaultFocusMinutes = 25
): () => void {
  if (typeof window === "undefined") return () => {};

  const onStorage = (ev: StorageEvent) => {
    if (ev.key !== POMODORO_STORAGE_KEY) return;
    onUpdate(readPomodoroState(defaultFocusMinutes));
  };

  const onLocal = (ev: Event) => {
    const detail = (ev as CustomEvent<PomodoroState>).detail;
    if (detail && typeof detail.durationSeconds === "number") {
      onUpdate(detail);
    }
  };

  let bc: BroadcastChannel | null = null;
  if (typeof BroadcastChannel !== "undefined") {
    try {
      bc = new BroadcastChannel(POMODORO_CHANNEL_NAME);
      bc.onmessage = (ev) => {
        if (ev.data?.type === "state" && ev.data?.state) {
          onUpdate(ev.data.state as PomodoroState);
        }
      };
    } catch {
      bc = null;
    }
  }

  window.addEventListener("storage", onStorage);
  window.addEventListener(POMODORO_LOCAL_EVENT, onLocal);
  return () => {
    window.removeEventListener("storage", onStorage);
    window.removeEventListener(POMODORO_LOCAL_EVENT, onLocal);
    if (bc) {
      try {
        bc.close();
      } catch {
        // ignore
      }
    }
  };
}

export function clearPomodoroState(): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.removeItem(POMODORO_STORAGE_KEY);
  } catch {
    // ignore
  }
}

export function playFocusChime(): void {
  if (typeof window === "undefined") return;
  try {
    if (typeof navigator !== "undefined" && typeof navigator.vibrate === "function") {
      navigator.vibrate([180, 90, 180]);
    }
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const notes = [523.25, 659.25, 783.99]; // C5 - E5 - G5 gentle chime
    notes.forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "sine";
      osc.frequency.value = freq;
      const start = ctx.currentTime + i * 0.14;
      gain.gain.setValueAtTime(0.001, start);
      gain.gain.exponentialRampToValueAtTime(0.12, start + 0.03);
      gain.gain.exponentialRampToValueAtTime(0.001, start + 0.45);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(start);
      osc.stop(start + 0.46);
    });
    setTimeout(() => {
      void ctx.close().catch(() => {});
    }, 1200);
  } catch {
    // ignore audio restrictions
  }
}
