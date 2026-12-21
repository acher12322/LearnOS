import {
  isAndroidNativeApp, subscribeAndroidCommands, subscribeAndroidStateSync,
  syncAndroidFocusState, syncAndroidKeepScreenOn,
} from "./android-bridge";
import {
  getLiveRemainingSeconds, pausePomodoro, readPomodoroState, startPomodoro,
  subscribePomodoroState, writePomodoroState, type PomodoroState,
} from "./focus-timer";

// One connection for the app shell. The clock, calendar capsule and mini window
// all write to the same timer even when the home page is unmounted.
export function connectAndroidFocus(getTitle: (id: string) => string | undefined) {
  if (!isAndroidNativeApp()) return () => {};
  let lastState = "";
  function push(state: PomodoroState) {
    // Local events, storage and BroadcastChannel may describe the same change.
    const key = JSON.stringify(state);
    if (key === lastState) return;
    lastState = key;
    const root = document.documentElement;
    syncAndroidFocusState({
      status: state.status,
      phase: state.phase,
      startedAt: state.startedAt,
      remainingSeconds: getLiveRemainingSeconds(state),
      durationSeconds: state.durationSeconds,
      targetEndAt: state.targetEndAt,
      taskTitle: (state.taskId && getTitle(state.taskId)) || state.taskTitle || "",
      accentHex: getComputedStyle(root).getPropertyValue("--pomo-start").trim() || "#2563eb",
      isDark: root.classList.contains("dark"),
    });
    syncAndroidKeepScreenOn(state.status === "running");
  }

  // Re-read after queued broadcasts so a delayed 'running' message cannot
  // overwrite a newer pause. State is persisted before the event is sent.
  const watch = () => push(readPomodoroState());
  const unsubscribe = subscribePomodoroState(watch);
  const commands = subscribeAndroidCommands((command) => {
    // Older APKs only send a toggle while in the foreground.
    if (command !== "toggle") return;
    const state = readPomodoroState();
    if (state.status === "running") writePomodoroState(pausePomodoro(state));
    if (state.status === "paused") writePomodoroState(startPomodoro(state));
  });
  const snapshots = subscribeAndroidStateSync((sync) => {
    const state = readPomodoroState();
    if (state.status !== "running" && state.status !== "paused") return;
    if (sync.startedAt && state.startedAt && sync.startedAt !== state.startedAt) return;
    const targetEndAt = sync.status === "running" ? sync.targetEndAt : null;
    if (state.status === sync.status && state.targetEndAt === targetEndAt &&
        (sync.status === "running" || state.remainingSeconds === sync.remainingSeconds)) return;
    writePomodoroState({ ...state, status: sync.status, targetEndAt, remainingSeconds: sync.remainingSeconds });
  });
  watch();
  return () => {
    unsubscribe();
    commands();
    snapshots();
    syncAndroidKeepScreenOn(false);
  };
}
