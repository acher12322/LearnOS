import { readPomodoroState, subscribePomodoroState, type PomodoroState } from "./focus-timer";

// One owner per document, including the standalone mini window. Persisted
// deadlines remain authoritative when the OS denies or revokes a screen lock.
export function trackFocusWakeLock() {
  if (typeof window === "undefined" || !navigator.wakeLock?.request) return () => {};
  let sentinel: WakeLockSentinel | undefined;
  let deadline = 0;
  let disposed = false;
  let suspended = false;
  let acquiring = false;
  let timeout: number | undefined;
  const active = () => !disposed && !suspended && document.visibilityState === "visible" && deadline > Date.now();
  const drop = () => {
    const lock = sentinel;
    sentinel = undefined;
    if (lock && !lock.released) void lock.release().catch(() => {});
  };
  async function sync() {
    window.clearTimeout(timeout);
    if (!active()) { drop(); return; }
    timeout = window.setTimeout(sync, Math.min(deadline - Date.now() + 1, 2_147_483_646));
    if (acquiring || (sentinel && !sentinel.released)) return;
    acquiring = true;
    try {
      const lock = await navigator.wakeLock.request("screen");
      if (!active()) { await lock.release(); return; }
      sentinel = lock;
      lock.addEventListener("release", () => {
        if (sentinel === lock) sentinel = undefined;
      }, { once: true });
    } catch {
      // Low battery, policy restrictions, or a hidden tab. Try again on resume.
    } finally {
      acquiring = false;
    }
  }
  const update = (state: PomodoroState) => {
    deadline = state.phase === "focus" && state.status === "running" ? state.targetEndAt ?? 0 : 0;
    void sync();
  };
  const hide = () => { suspended = true; void sync(); };
  const show = () => { suspended = false; update(readPomodoroState()); };
  const unsubscribe = subscribePomodoroState(update);
  document.addEventListener("visibilitychange", sync);
  window.addEventListener("pagehide", hide);
  window.addEventListener("pageshow", show);
  window.addEventListener("focus", sync);
  update(readPomodoroState());
  return () => {
    disposed = true;
    window.clearTimeout(timeout);
    unsubscribe();
    document.removeEventListener("visibilitychange", sync);
    window.removeEventListener("pagehide", hide);
    window.removeEventListener("pageshow", show);
    window.removeEventListener("focus", sync);
    drop();
  };
}
