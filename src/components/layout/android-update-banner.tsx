"use client";

import React, { useCallback, useEffect, useState } from "react";
import { CheckCircle2, Download, RefreshCw, Sparkles, X } from "lucide-react";
import { Portal } from "@/components/ui/portal";
import {
  getAndroidAppVersion,
  isAndroidNativeApp,
  openAndroidExternalUrl,
  startNativeAndroidUpdate,
  subscribeAndroidUpdateProgress,
  supportsNativeAndroidInAppUpdate,
  type AndroidUpdateProgressEvent,
} from "@/lib/android-bridge";
import {
  fetchLatestAndroidRelease,
  isNewerAndroidVersion,
  resolveAndroidDownloadUrl,
  type AndroidReleaseInfo,
} from "@/lib/android-release";
import { cn } from "@/lib/utils";

const MANUAL_CHECK_EVENT = "learnos:check-android-update";
const DISMISS_SESSION_KEY = "learnos_android_update_dismissed_v1";

/**
 * Trigger a manual update check from anywhere (e.g. /profile "检查更新" button).
 */
export function triggerAndroidUpdateCheck() {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new CustomEvent(MANUAL_CHECK_EVENT));
}

/**
 * Mounted once inside AppShell:
 * - Only activates when running inside the LearnOS native Android APK.
 * - On launch, silently checks /downloads/android-latest.json; if a newer APK exists,
 *   offers a clean Apple/Linear update modal with live native download progress and
 *   one-tap system PackageInstaller launch.
 */
export function AndroidUpdateModal() {
  const [open, setOpen] = useState(false);
  const [manualMode, setManualMode] = useState(false);
  const [checking, setChecking] = useState(false);
  const [installedVersion, setInstalledVersion] = useState<string | null>(null);
  const [latest, setLatest] = useState<AndroidReleaseInfo | null>(null);
  const [hasUpdate, setHasUpdate] = useState(false);
  const [progress, setProgress] = useState<AndroidUpdateProgressEvent | null>(null);

  const runCheck = useCallback(async (isManual: boolean) => {
    if (!isAndroidNativeApp()) return;
    const curVer = getAndroidAppVersion();
    setInstalledVersion(curVer);
    setChecking(true);
    setProgress(null);
    try {
      const release = await fetchLatestAndroidRelease();
      setLatest(release);
      const newer = isNewerAndroidVersion(curVer, release.versionName);
      setHasUpdate(newer);
      if (isManual) {
        setManualMode(true);
        setOpen(true);
      } else if (newer) {
        const dismissed = window.sessionStorage.getItem(DISMISS_SESSION_KEY);
        if (dismissed !== release.versionName) {
          setManualMode(false);
          setOpen(true);
        }
      }
    } finally {
      setChecking(false);
    }
  }, []);

  useEffect(() => {
    if (!isAndroidNativeApp()) return;
    const timer = window.setTimeout(() => {
      void runCheck(false);
    }, 1200);
    const onManual = () => void runCheck(true);
    window.addEventListener(MANUAL_CHECK_EVENT, onManual);
    const unsubProgress = subscribeAndroidUpdateProgress((ev) => {
      setProgress(ev);
    });
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener(MANUAL_CHECK_EVENT, onManual);
      unsubProgress();
    };
  }, [runCheck]);

  if (!open || !latest) return null;

  const fullApkUrl = resolveAndroidDownloadUrl(latest.apkUrl);
  const isDownloading = progress?.stage === "downloading";
  const isInstalling = progress?.stage === "installing";

  const handleDismiss = () => {
    if (latest && !manualMode) {
      try {
        window.sessionStorage.setItem(DISMISS_SESSION_KEY, latest.versionName);
      } catch {
        // ignore
      }
    }
    setOpen(false);
  };

  const handleStartUpdate = () => {
    if (supportsNativeAndroidInAppUpdate()) {
      setProgress({ stage: "downloading", percent: 5, message: "正在连接云端下载..." });
      const started = startNativeAndroidUpdate(fullApkUrl, latest.versionName);
      if (started) return;
    }
    // Fallback for v1.0.0 / v1.0.1 APKs without native self-installer: download via WebView/browser
    if (!openAndroidExternalUrl(fullApkUrl)) {
      window.location.href = fullApkUrl;
    }
    setProgress({
      stage: "installing",
      percent: 100,
      message: "已开始下载新版安装包，下载完成后请在手机通知栏点击安装",
    });
  };

  return (
    <Portal lockScroll>
      <div
        className="apple-backdrop-enter fixed inset-0 z-[120] flex items-end justify-center bg-black/50 p-0 backdrop-blur-sm sm:items-center sm:p-4"
        onClick={isDownloading ? undefined : handleDismiss}
      >
        <div
          role="dialog"
          aria-modal="true"
          aria-label="LearnOS 客户端版本更新"
          onClick={(e) => e.stopPropagation()}
          className="apple-modal-enter w-full max-w-sm space-y-4 rounded-t-[28px] border border-border bg-card p-5 pb-[max(1.5rem,env(safe-area-inset-bottom))] text-left shadow-2xl sm:rounded-3xl sm:pb-5"
        >
          <div className="mx-auto h-1 w-10 rounded-full bg-border sm:hidden" />

          <div className="flex items-start justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <span className="learnos-hero-pill flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl text-primary-foreground">
                {hasUpdate ? (
                  <Sparkles className="h-5 w-5" />
                ) : (
                  <CheckCircle2 className="h-5 w-5" />
                )}
              </span>
              <div>
                <h3 className="text-[15px] font-semibold leading-tight text-foreground">
                  {hasUpdate ? `发现新版本 v${latest.versionName}` : "当前已是最新版本"}
                </h3>
                <p className="mt-0.5 text-[11px] tabular-nums text-muted-foreground">
                  {installedVersion
                    ? hasUpdate
                      ? `当前 v${installedVersion} → 最新 v${latest.versionName} · ${latest.sizeLabel}`
                      : `已安装 LearnOS 安卓端 v${installedVersion}`
                    : `最新 v${latest.versionName} · ${latest.sizeLabel}`}
                </p>
              </div>
            </div>
            {!isDownloading && (
              <button
                type="button"
                onClick={handleDismiss}
                aria-label="关闭更新弹窗"
                className="rounded-xl p-1.5 text-muted-foreground hover:bg-secondary hover:text-foreground"
              >
                <X className="h-4 w-4" />
              </button>
            )}
          </div>

          {latest.notes.length > 0 && (
            <div className="space-y-1.5 rounded-2xl border border-border/75 bg-secondary/45 p-3.5 text-xs leading-relaxed text-foreground">
              <div className="text-[11px] font-semibold text-muted-foreground">
                {hasUpdate ? "本次更新内容" : `v${latest.versionName} 版本特性`}
              </div>
              <ul className="space-y-1">
                {latest.notes.map((line, i) => (
                  <li key={i} className="flex items-start gap-1.5">
                    <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-primary" />
                    <span>{line}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {progress && (
            <div className="space-y-1.5">
              {progress.stage === "downloading" && (
                <div className="h-2 w-full overflow-hidden rounded-full bg-secondary">
                  <div
                    className="learnos-bar-grad h-full rounded-full transition-[width] duration-200"
                    style={{ width: `${Math.max(6, progress.percent)}%` }}
                  />
                </div>
              )}
              <p
                className={cn(
                  "text-xs",
                  progress.stage === "error"
                    ? "text-destructive"
                    : progress.stage === "permission_required"
                      ? "text-amber-600 dark:text-amber-300"
                      : "text-muted-foreground"
                )}
              >
                {progress.message ||
                  (progress.stage === "downloading"
                    ? `正在下载安装包 ${progress.percent}%...`
                    : progress.stage === "installing"
                      ? "下载完成，正在拉起系统安装器..."
                      : "")}
              </p>
            </div>
          )}

          <div className="flex items-center gap-2 pt-1">
            {hasUpdate ? (
              <>
                <button
                  type="button"
                  disabled={isDownloading}
                  onClick={handleDismiss}
                  className="h-11 flex-1 rounded-2xl border border-border bg-secondary/60 text-xs font-semibold text-muted-foreground transition hover:text-foreground disabled:opacity-50"
                >
                  稍后再说
                </button>
                <button
                  type="button"
                  disabled={isDownloading}
                  onClick={handleStartUpdate}
                  className="learnos-hero-pill inline-flex h-11 flex-[1.6] items-center justify-center gap-1.5 rounded-2xl text-xs font-semibold text-primary-foreground active:scale-[0.98] disabled:opacity-70"
                >
                  {isDownloading ? (
                    <>
                      <RefreshCw className="h-3.5 w-3.5 animate-spin" />
                      <span>下载中 {progress?.percent ?? 0}%</span>
                    </>
                  ) : (
                    <>
                      <Download className="h-3.5 w-3.5" />
                      <span>{isInstalling ? "重新拉起安装" : "立即更新"}</span>
                    </>
                  )}
                </button>
              </>
            ) : (
              <>
                <button
                  type="button"
                  disabled={checking}
                  onClick={() => void runCheck(true)}
                  className="inline-flex h-11 flex-1 items-center justify-center gap-1.5 rounded-2xl border border-border bg-secondary/60 text-xs font-semibold text-foreground hover:border-primary/40"
                >
                  <RefreshCw className={cn("h-3.5 w-3.5", checking && "animate-spin")} />
                  <span>{checking ? "检查中..." : "重新检查"}</span>
                </button>
                <button
                  type="button"
                  onClick={handleDismiss}
                  className="learnos-hero-pill h-11 flex-1 rounded-2xl text-xs font-semibold text-primary-foreground"
                >
                  知道了
                </button>
              </>
            )}
          </div>
        </div>
      </div>
    </Portal>
  );
}
