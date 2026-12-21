import { afterEach, expect, it, vi } from "vitest";
import { trackFocusWakeLock } from "@/lib/focus-wake-lock";
import {
  createInitialPomodoroState, getLiveRemainingSeconds, pausePomodoro, startPomodoro, writePomodoroState,
} from "@/lib/focus-timer";

function sentinel() {
  const lock = Object.assign(new EventTarget(), { released: false, release: vi.fn(async () => {
    lock.released = true;
    lock.dispatchEvent(new Event("release"));
  }) });
  return lock;
}
function browser(request: () => Promise<ReturnType<typeof sentinel>>) {
  vi.useFakeTimers();
  const store = new Map<string, string>();
  const win = Object.assign(new EventTarget(), {
    localStorage: { setItem: (k: string, v: string) => store.set(k, v), getItem: (k: string) => store.get(k) },
    setTimeout, clearTimeout,
  });
  const doc = Object.assign(new EventTarget(), { visibilityState: "visible" });
  vi.stubGlobal("window", win);
  vi.stubGlobal("document", doc);
  vi.stubGlobal("navigator", { wakeLock: { request } });
  vi.stubGlobal("BroadcastChannel", undefined);
  const visible = async (show: boolean) => {
    doc.visibilityState = show ? "visible" : "hidden";
    doc.dispatchEvent(new Event("visibilitychange"));
    await Promise.resolve();
  };
  return { win, visible };
}
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

it("holds one visible screen lock, releases when hidden or paused, reacquires and expires by absolute time", async () => {
  const locks = [sentinel(), sentinel(), sentinel()];
  let i = 0;
  const request = vi.fn(async () => locks[i++]);
  const { win, visible } = browser(request);
  const cleanup = trackFocusWakeLock();
  const running = startPomodoro(createInitialPomodoroState(25));
  writePomodoroState(running);
  writePomodoroState(running);
  await Promise.resolve();
  expect(request).toHaveBeenCalledExactlyOnceWith("screen");
  await visible(false);
  expect(locks[0].release).toHaveBeenCalledTimes(1);
  await vi.advanceTimersByTimeAsync(103_000);
  expect(getLiveRemainingSeconds(running)).toBe(1397);
  await visible(true);
  win.dispatchEvent(new Event("focus"));
  expect(request).toHaveBeenCalledTimes(2);
  const paused = pausePomodoro(running);
  writePomodoroState(paused);
  expect(locks[1].release).toHaveBeenCalledTimes(1);
  await vi.advanceTimersByTimeAsync(120_000);
  const resumed = startPomodoro(paused);
  writePomodoroState(resumed);
  await vi.advanceTimersByTimeAsync(1397_001);
  expect(locks[2].release).toHaveBeenCalledTimes(1);
  expect(getLiveRemainingSeconds(resumed)).toBe(0);
  cleanup();
  expect(vi.getTimerCount()).toBe(0);
});

it("releases late acquisitions and tolerates loss of permission, unsupported hardware and short breaks", async () => {
  const late = sentinel();
  let finish!: (value: ReturnType<typeof sentinel>) => void;
  const request = vi.fn(() => new Promise<typeof late>((resolve) => { finish = resolve; }));
  const { win } = browser(request);
  writePomodoroState(startPomodoro(createInitialPomodoroState(), Date.now(), { phase: "short_break" }));
  const cleanup = trackFocusWakeLock();
  expect(request).not.toHaveBeenCalled();
  writePomodoroState(startPomodoro(createInitialPomodoroState()));
  cleanup();
  finish(late);
  await Promise.resolve();
  expect(late.release).toHaveBeenCalledTimes(1);
  request.mockRejectedValueOnce(new Error("NotAllowedError"));
  const stop = trackFocusWakeLock();
  await Promise.resolve();
  win.dispatchEvent(new Event("pagehide"));
  stop();
  vi.stubGlobal("navigator", {});
  expect(() => trackFocusWakeLock()()).not.toThrow();
});
