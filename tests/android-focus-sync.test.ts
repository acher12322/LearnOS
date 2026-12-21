import { afterEach, describe, expect, it, vi } from "vitest";
import { connectAndroidFocus } from "../src/lib/android-focus-sync";
import { isAndroidStrictFocusReleased } from "../src/lib/android-bridge";
import {
  createInitialPomodoroState, pausePomodoro, readPomodoroState,
  startPomodoro, writePomodoroState, completePomodoroSession,
} from "../src/lib/focus-timer";

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

function mountBridge() {
  vi.useFakeTimers({ toFake: ["Date"] });
  const storage = new Map<string, string>();
  const syncFocusState = vi.fn();
  const setKeepScreenOn = vi.fn();
  const bridge = { syncFocusState, setKeepScreenOn };
  vi.stubGlobal("BroadcastChannel", undefined);
  vi.stubGlobal("getComputedStyle", () => ({ getPropertyValue: () => "" }));
  vi.stubGlobal("document", { documentElement: { classList: { contains: () => false } } });
  vi.stubGlobal("window", Object.assign(new EventTarget(), {
    localStorage: {
      getItem: (key: string) => storage.get(key) ?? null,
      setItem: (key: string, val: string) => storage.set(key, val),
    },
    LearnOSAndroid: bridge,
  }));
  const started = startPomodoro(createInitialPomodoroState(45), Date.now(), { taskId: "one" });
  writePomodoroState(started);
  const disconnect = connectAndroidFocus((id) => id === "one" ? "画图" : undefined);
  const latest = () => JSON.parse(syncFocusState.mock.lastCall![0]);
  return { disconnect, started, latest, syncFocusState, setKeepScreenOn };
}

describe("Android timer outside the home route", () => {
  it("forwards a calendar pause synchronously, filters repeated events and resumes the same round", () => {
    const { started, syncFocusState, latest, setKeepScreenOn, disconnect } = mountBridge();
    expect(latest()).toMatchObject({ status: "running", taskTitle: "画图", startedAt: started.startedAt });
    vi.setSystemTime(Date.now() + 70_000);
    const paused = pausePomodoro(started);
    writePomodoroState(paused);
    writePomodoroState(paused);
    expect(syncFocusState).toHaveBeenCalledTimes(2);
    expect(latest()).toMatchObject({ status: "paused", targetEndAt: null, remainingSeconds: 2630 });
    expect(setKeepScreenOn).toHaveBeenLastCalledWith(false);
    window.__learnosAndroidCommand!("toggle");
    expect(latest()).toMatchObject({ status: "running", startedAt: started.startedAt, remainingSeconds: 2630 });
    expect(setKeepScreenOn).toHaveBeenLastCalledWith(true);
    disconnect();
    window.__learnosAndroidCommand!("toggle");
    writePomodoroState(paused);
    expect(syncFocusState).toHaveBeenCalledTimes(3);
  });

  it("accepts exact native snapshots and ignores duplicates, stale rounds and late resumes", () => {
    const { started, latest, syncFocusState, disconnect } = mountBridge();
    window.__learnosAndroidSync!("paused", 200, 0, started.startedAt! - 1000);
    expect(readPomodoroState().status).toBe("running");
    window.__learnosAndroidSync!("paused", 167, 0, started.startedAt);
    window.__learnosAndroidSync!("paused", 167, 0, started.startedAt);
    expect(syncFocusState).toHaveBeenCalledTimes(2);
    expect(readPomodoroState()).toMatchObject({ status: "paused", taskId: "one", remainingSeconds: 167 });
    const end = Date.now() + 167000;
    window.__learnosAndroidSync!("running", 167, end, started.startedAt);
    expect(latest()).toMatchObject({ status: "running", targetEndAt: end });
    writePomodoroState(completePomodoroSession(started));
    window.__learnosAndroidSync!("running", 167, end);
    expect(readPomodoroState().status).toBe("completed");
    disconnect();
  });

  it("honors only the released session, with a fallback for older Android clients", () => {
    const { started, disconnect } = mountBridge();
    const id = started.startedAt!;
    expect(isAndroidStrictFocusReleased(id)).toBe(false);
    window.LearnOSAndroid!.isStrictFocusReleased = (round) => round === id;
    expect(isAndroidStrictFocusReleased(startPomodoro(pausePomodoro(started)).startedAt)).toBe(true);
    expect(isAndroidStrictFocusReleased(id + 10000)).toBe(false);
    disconnect();
  });
});
