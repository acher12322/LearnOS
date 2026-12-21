import { afterEach, describe, expect, it, vi } from "vitest";
import {
  getAndroidAppVersion,
  getAndroidInstalledApps,
  getAndroidStrictWhitelist,
  hasAndroidOverlayPermission,
  hasAndroidUsageStatsPermission,
  isAndroidNativeApp,
  isAndroidStrictModeEnabled,
  requestAndroidUsageStatsPermission,
  setAndroidStrictModeEnabled,
  setAndroidStrictWhitelist,
  startNativeAndroidUpdate,
  subscribeAndroidCommands,
  subscribeAndroidStateSync,
  subscribeAndroidUpdateProgress,
  supportsAndroidStrictFocus,
  supportsNativeAndroidInAppUpdate,
  syncAndroidFocusState,
  syncAndroidSystemBars,
} from "../src/lib/android-bridge";
import { isNewerAndroidVersion } from "../src/lib/android-release";

describe("android-bridge web/native interop", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("is a safe no-op in regular browsers without window.LearnOSAndroid", () => {
    expect(isAndroidNativeApp()).toBe(false);
    expect(getAndroidAppVersion()).toBeNull();
    expect(hasAndroidOverlayPermission()).toBe(false);
    expect(() => syncAndroidSystemBars("#eef1f6", false)).not.toThrow();
  });

  it("forwards theme bars, focus state, and receives native overlay commands when running in Android APK", () => {
    const setSystemBars = vi.fn();
    const syncFocusState = vi.fn();
    const events = new EventTarget();
    const fakeWindow = Object.assign(events, {
      LearnOSAndroid: {
        getAppVersion: () => "1.0.0",
        hasOverlayPermission: () => true,
        setSystemBars,
        syncFocusState,
      },
    });
    vi.stubGlobal("window", fakeWindow);

    expect(isAndroidNativeApp()).toBe(true);
    expect(getAndroidAppVersion()).toBe("1.0.0");
    expect(hasAndroidOverlayPermission()).toBe(true);

    syncAndroidSystemBars("#0b0d13", true);
    expect(setSystemBars).toHaveBeenCalledWith("#0b0d13", true);

    syncAndroidFocusState({
      status: "running",
      phase: "focus",
      remainingSeconds: 1200,
      durationSeconds: 1500,
      targetEndAt: 1797755000000,
      taskTitle: "医学统计学",
      accentHex: "#2563eb",
      isDark: false,
    });
    expect(syncFocusState).toHaveBeenCalledTimes(1);
    expect(JSON.parse(syncFocusState.mock.calls[0][0])).toMatchObject({
      status: "running",
      taskTitle: "医学统计学",
      remainingSeconds: 1200,
    });

    const receivedCmds: string[] = [];
    const receivedSyncs: Array<{ status: string; remainingSeconds: number; targetEndAt: number | null }> = [];
    const unsub1 = subscribeAndroidCommands((c) => receivedCmds.push(c));
    const unsub2 = subscribeAndroidStateSync((s) => receivedSyncs.push(s));

    (fakeWindow as unknown as { __learnosAndroidCommand?: (c: string) => void }).__learnosAndroidCommand?.("open_focus");
    (fakeWindow as unknown as { __learnosAndroidSync?: (s: string, r: number, t: number) => void }).__learnosAndroidSync?.("paused", 942, 0);

    expect(receivedCmds).toEqual(["open_focus"]);
    expect(receivedSyncs).toEqual([{ status: "paused", remainingSeconds: 942, targetEndAt: null }]);

    unsub1();
    unsub2();
  });

  it("accurately compares semantic Android versions and dispatches native update progress", () => {
    expect(isNewerAndroidVersion("1.0.0", "1.0.1")).toBe(true);
    expect(isNewerAndroidVersion("1.0.1", "1.1.0")).toBe(true);
    expect(isNewerAndroidVersion("1.1.0", "1.10.0")).toBe(true);
    expect(isNewerAndroidVersion("1.1.0", "1.1.0")).toBe(false);
    expect(isNewerAndroidVersion("1.2.0", "1.1.0")).toBe(false);
    expect(isNewerAndroidVersion(null, "1.1.0")).toBe(false);

    const downloadAndInstallUpdate = vi.fn(() => true);
    const events = new EventTarget();
    const fakeWindow = Object.assign(events, {
      LearnOSAndroid: { downloadAndInstallUpdate },
    });
    vi.stubGlobal("window", fakeWindow);

    expect(supportsNativeAndroidInAppUpdate()).toBe(true);
    expect(startNativeAndroidUpdate("https://learnz.cc.cd/downloads/LearnOS-v1.1.0.apk", "1.1.0")).toBe(true);
    expect(downloadAndInstallUpdate).toHaveBeenCalledWith(
      "https://learnz.cc.cd/downloads/LearnOS-v1.1.0.apk",
      "1.1.0"
    );

    const progressList: Array<{ stage: string; percent: number; message: string }> = [];
    const unsub = subscribeAndroidUpdateProgress((ev) => progressList.push(ev));
    (
      fakeWindow as unknown as {
        __learnosAndroidUpdateProgress?: (s: string, p: number, m: string) => void;
      }
    ).__learnosAndroidUpdateProgress?.("downloading", 64, "下载中 64%");
    expect(progressList).toEqual([{ stage: "downloading", percent: 64, message: "下载中 64%" }]);
    unsub();
  });

  it("supports strict focus mode permissions, deduplicated whitelist, installed apps, and strict_changed events", () => {
    expect(supportsAndroidStrictFocus()).toBe(false);
    expect(hasAndroidUsageStatsPermission()).toBe(false);
    expect(isAndroidStrictModeEnabled()).toBe(false);
    expect(getAndroidStrictWhitelist()).toEqual([]);
    expect(getAndroidInstalledApps()).toEqual([]);

    let enabled = false;
    let storedWhitelist = "[]";
    const requestUsageStatsPermission = vi.fn();
    const setStrictModeEnabled = vi.fn((next: boolean) => {
      enabled = next;
    });
    const setStrictWhitelistJson = vi.fn((json: string) => {
      storedWhitelist = json;
    });

    const events = new EventTarget();
    const fakeWindow = Object.assign(events, {
      LearnOSAndroid: {
        hasUsageStatsPermission: () => true,
        requestUsageStatsPermission,
        isStrictModeEnabled: () => enabled,
        setStrictModeEnabled,
        getStrictWhitelistJson: () => storedWhitelist,
        setStrictWhitelistJson,
        getInstalledAppsJson: () =>
          JSON.stringify([
            { packageName: "com.anki.droid", label: "AnkiDroid", isSystem: false },
            { packageName: "com.android.calculator2", label: "计算器", isSystem: true },
          ]),
      },
    });
    vi.stubGlobal("window", fakeWindow);

    expect(supportsAndroidStrictFocus()).toBe(true);
    expect(hasAndroidUsageStatsPermission()).toBe(true);
    requestAndroidUsageStatsPermission();
    expect(requestUsageStatsPermission).toHaveBeenCalledTimes(1);

    setAndroidStrictModeEnabled(true);
    expect(isAndroidStrictModeEnabled()).toBe(true);

    setAndroidStrictWhitelist(["com.anki.droid", " com.anki.droid ", "", "com.youdao.dict"]);
    expect(getAndroidStrictWhitelist()).toEqual(["com.anki.droid", "com.youdao.dict"]);

    expect(getAndroidInstalledApps()).toEqual([
      { packageName: "com.anki.droid", label: "AnkiDroid", isSystem: false },
      { packageName: "com.android.calculator2", label: "计算器", isSystem: true },
    ]);

    const cmds: string[] = [];
    const unsub = subscribeAndroidCommands((c) => cmds.push(c));
    (fakeWindow as unknown as { __learnosAndroidCommand?: (c: string) => void }).__learnosAndroidCommand?.(
      "strict_changed"
    );
    expect(cmds).toEqual(["strict_changed"]);
    unsub();
  });
});
