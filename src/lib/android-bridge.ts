export interface AndroidFocusSyncPayload {
  status: "idle" | "running" | "paused" | "completed";
  phase: "focus" | "short_break" | "long_break";
  remainingSeconds: number;
  durationSeconds: number;
  targetEndAt: number | null;
  startedAt?: number;
  taskTitle: string;
  accentHex: string;
  isDark: boolean;
}

export interface LearnOSAndroidNativeBridge {
  getAppVersion?: () => string;
  setSystemBars?: (bgHex: string, isDark: boolean) => void;
  syncFocusState?: (payloadJson: string) => void;
  hasOverlayPermission?: () => boolean;
  requestOverlayPermission?: () => void;
  hasNotificationPermission?: () => boolean;
  requestNotificationPermission?: () => void;
  setKeepScreenOn?: (enabled: boolean) => void;
  downloadAndInstallUpdate?: (apkUrl: string, versionName: string) => boolean;
  canInstallPackages?: () => boolean;
  openExternalUrl?: (url: string) => void;
  hasUsageStatsPermission?: () => boolean;
  requestUsageStatsPermission?: () => void;
  isStrictModeEnabled?: () => boolean;
  isStrictFocusReleased?: (startedAt: number) => boolean;
  setStrictModeEnabled?: (enabled: boolean) => void;
  getStrictWhitelistJson?: () => string;
  setStrictWhitelistJson?: (jsonArray: string) => void;
  getInstalledAppsJson?: () => string;
}

export interface AndroidInstalledApp {
  packageName: string;
  label: string;
  isSystem: boolean;
}

export interface AndroidNativeSyncState {
  status: "running" | "paused";
  remainingSeconds: number;
  targetEndAt: number | null;
  startedAt?: number;
}

export interface AndroidUpdateProgressEvent {
  stage: "downloading" | "installing" | "permission_required" | "error";
  percent: number;
  message: string;
}

type AndroidCommand = "toggle" | "open_focus" | "strict_changed";

declare global {
  interface Window {
    LearnOSAndroid?: LearnOSAndroidNativeBridge;
    __learnosAndroidCommand?: (cmd: string) => void;
    __learnosAndroidSync?: (status: string, remainingSeconds: number, targetEndAt: number, startedAt?: number) => void;
    __learnosAndroidUpdateProgress?: (stage: string, percent: number, message: string) => void;
  }
}

const COMMAND_EVENT = "learnos:android-command";
const SYNC_EVENT = "learnos:android-sync";
const UPDATE_PROGRESS_EVENT = "learnos:android-update-progress";

function ensureCommandDispatcher() {
  if (typeof window === "undefined") return;
  if (!window.__learnosAndroidCommand) {
    window.__learnosAndroidCommand = (cmd: string) => {
      window.dispatchEvent(new CustomEvent(COMMAND_EVENT, { detail: cmd }));
    };
  }
  if (!window.__learnosAndroidSync) {
    window.__learnosAndroidSync = (status: string, remainingSeconds: number, targetEndAt: number, startedAt?: number) => {
      if (status !== "running" && status !== "paused") return;
      if (!Number.isFinite(remainingSeconds) || (status === "running" && !(Number.isFinite(targetEndAt) && targetEndAt > 0))) return;
      window.dispatchEvent(
        new CustomEvent<AndroidNativeSyncState>(SYNC_EVENT, {
          detail: {
            status,
            remainingSeconds: Math.max(0, Math.round(remainingSeconds)),
            targetEndAt: targetEndAt > 0 ? targetEndAt : null,
            ...(startedAt && startedAt > 0 ? { startedAt } : {}),
          },
        })
      );
    };
  }
  if (!window.__learnosAndroidUpdateProgress) {
    window.__learnosAndroidUpdateProgress = (stage: string, percent: number, message: string) => {
      if (
        stage !== "downloading" &&
        stage !== "installing" &&
        stage !== "permission_required" &&
        stage !== "error"
      ) {
        return;
      }
      window.dispatchEvent(
        new CustomEvent<AndroidUpdateProgressEvent>(UPDATE_PROGRESS_EVENT, {
          detail: {
            stage,
            percent: Math.min(100, Math.max(0, Math.round(percent))),
            message: message || "",
          },
        })
      );
    };
  }
}

export function isAndroidNativeApp(): boolean {
  return typeof window !== "undefined" && Boolean(window.LearnOSAndroid);
}

export function getAndroidAppVersion(): string | null {
  if (!isAndroidNativeApp()) return null;
  try {
    return window.LearnOSAndroid?.getAppVersion?.() ?? null;
  } catch {
    return null;
  }
}

export function syncAndroidSystemBars(bgHex: string, isDark: boolean): void {
  if (!isAndroidNativeApp()) return;
  try {
    window.LearnOSAndroid?.setSystemBars?.(bgHex, isDark);
  } catch {
    // ignore bridge errors
  }
}

export function syncAndroidFocusState(payload: AndroidFocusSyncPayload): void {
  if (!isAndroidNativeApp()) return;
  try {
    window.LearnOSAndroid?.syncFocusState?.(JSON.stringify(payload));
  } catch {
    // ignore bridge errors
  }
}

export function syncAndroidKeepScreenOn(enabled: boolean): void {
  if (!isAndroidNativeApp()) return;
  try {
    window.LearnOSAndroid?.setKeepScreenOn?.(enabled);
  } catch {
    // ignore bridge errors
  }
}

export function hasAndroidOverlayPermission(): boolean {
  if (!isAndroidNativeApp()) return false;
  try {
    return Boolean(window.LearnOSAndroid?.hasOverlayPermission?.());
  } catch {
    return false;
  }
}

export function requestAndroidOverlayPermission(): void {
  if (!isAndroidNativeApp()) return;
  try {
    window.LearnOSAndroid?.requestOverlayPermission?.();
  } catch {
    // ignore
  }
}

export function hasAndroidNotificationPermission(): boolean {
  if (!isAndroidNativeApp()) return false;
  try {
    return Boolean(window.LearnOSAndroid?.hasNotificationPermission?.());
  } catch {
    return false;
  }
}

export function requestAndroidNotificationPermission(): void {
  if (!isAndroidNativeApp()) return;
  try {
    window.LearnOSAndroid?.requestNotificationPermission?.();
  } catch {
    // ignore
  }
}

export function subscribeAndroidCommands(
  handler: (cmd: AndroidCommand) => void
): () => void {
  if (typeof window === "undefined") return () => {};
  ensureCommandDispatcher();
  const listener = (ev: Event) => {
    const detail = (ev as CustomEvent<string>).detail;
    if (detail === "toggle" || detail === "open_focus" || detail === "strict_changed") {
      handler(detail);
    }
  };
  window.addEventListener(COMMAND_EVENT, listener);
  return () => window.removeEventListener(COMMAND_EVENT, listener);
}

export function subscribeAndroidStateSync(
  handler: (sync: AndroidNativeSyncState) => void
): () => void {
  if (typeof window === "undefined") return () => {};
  ensureCommandDispatcher();
  const listener = (ev: Event) => {
    const detail = (ev as CustomEvent<AndroidNativeSyncState>).detail;
    if (detail) handler(detail);
  };
  window.addEventListener(SYNC_EVENT, listener);
  return () => window.removeEventListener(SYNC_EVENT, listener);
}

export function supportsNativeAndroidInAppUpdate(): boolean {
  return (
    isAndroidNativeApp() &&
    typeof window.LearnOSAndroid?.downloadAndInstallUpdate === "function"
  );
}

export function startNativeAndroidUpdate(apkUrl: string, versionName: string): boolean {
  if (!supportsNativeAndroidInAppUpdate()) return false;
  try {
    return Boolean(window.LearnOSAndroid?.downloadAndInstallUpdate?.(apkUrl, versionName));
  } catch {
    return false;
  }
}

export function openAndroidExternalUrl(url: string): boolean {
  if (!isAndroidNativeApp() || typeof window.LearnOSAndroid?.openExternalUrl !== "function") {
    return false;
  }
  try {
    window.LearnOSAndroid.openExternalUrl(url);
    return true;
  } catch {
    return false;
  }
}

export function subscribeAndroidUpdateProgress(
  handler: (ev: AndroidUpdateProgressEvent) => void
): () => void {
  if (typeof window === "undefined") return () => {};
  ensureCommandDispatcher();
  const listener = (ev: Event) => {
    const detail = (ev as CustomEvent<AndroidUpdateProgressEvent>).detail;
    if (detail) handler(detail);
  };
  window.addEventListener(UPDATE_PROGRESS_EVENT, listener);
  return () => window.removeEventListener(UPDATE_PROGRESS_EVENT, listener);
}

// ==================== Strict Focus Mode & App Whitelist Helpers ====================

export function supportsAndroidStrictFocus(): boolean {
  return (
    isAndroidNativeApp() &&
    typeof window.LearnOSAndroid?.isStrictModeEnabled === "function" &&
    typeof window.LearnOSAndroid?.getInstalledAppsJson === "function"
  );
}

export function hasAndroidUsageStatsPermission(): boolean {
  if (!supportsAndroidStrictFocus()) return false;
  try {
    return Boolean(window.LearnOSAndroid?.hasUsageStatsPermission?.());
  } catch {
    return false;
  }
}

export function requestAndroidUsageStatsPermission(): void {
  if (!supportsAndroidStrictFocus()) return;
  try {
    window.LearnOSAndroid?.requestUsageStatsPermission?.();
  } catch {
    // ignore
  }
}

export function isAndroidStrictModeEnabled(): boolean {
  if (!supportsAndroidStrictFocus()) return false;
  try {
    return Boolean(window.LearnOSAndroid?.isStrictModeEnabled?.());
  } catch {
    return false;
  }
}

export function isAndroidStrictFocusReleased(startedAt?: number): boolean {
  if (!startedAt || !isAndroidNativeApp()) return false;
  try {
    return Boolean(window.LearnOSAndroid?.isStrictFocusReleased?.(startedAt));
  } catch {
    return false;
  }
}

export function setAndroidStrictModeEnabled(enabled: boolean): void {
  if (!supportsAndroidStrictFocus()) return;
  try {
    window.LearnOSAndroid?.setStrictModeEnabled?.(enabled);
  } catch {
    // ignore
  }
}

export function getAndroidStrictWhitelist(): string[] {
  if (!supportsAndroidStrictFocus()) return [];
  try {
    const raw = window.LearnOSAndroid?.getStrictWhitelistJson?.() ?? "[]";
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === "string") : [];
  } catch {
    return [];
  }
}

export function setAndroidStrictWhitelist(packages: string[]): void {
  if (!supportsAndroidStrictFocus()) return;
  try {
    const unique = Array.from(
      new Set(
        packages
          .filter((p): p is string => typeof p === "string")
          .map((p) => p.trim())
          .filter((p) => p.length > 0)
      )
    );
    window.LearnOSAndroid?.setStrictWhitelistJson?.(JSON.stringify(unique));
  } catch {
    // ignore
  }
}

export function getAndroidInstalledApps(): AndroidInstalledApp[] {
  if (!supportsAndroidStrictFocus()) return [];
  try {
    const raw = window.LearnOSAndroid?.getInstalledAppsJson?.() ?? "[]";
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item): item is AndroidInstalledApp =>
        item &&
        typeof item.packageName === "string" &&
        typeof item.label === "string"
    );
  } catch {
    return [];
  }
}
