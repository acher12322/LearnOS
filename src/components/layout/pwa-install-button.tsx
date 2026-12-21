"use client";

import React, { useEffect, useState } from "react";
import { Check, Copy, Download, Monitor, Smartphone, X } from "lucide-react";
import { isAndroidNativeApp } from "@/lib/android-bridge";
import {
  ANDROID_LATEST_FALLBACK,
  fetchLatestAndroidRelease,
  resolveAndroidDownloadUrl,
  type AndroidReleaseInfo,
} from "@/lib/android-release";
import { Portal } from "@/components/ui/portal";
import { cn } from "@/lib/utils";

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed"; platform: string }>;
}

let cachedDeferredPrompt: BeforeInstallPromptEvent | null = null;
let pwaBootInitialized = false;
const promptListeners = new Set<(e: BeforeInstallPromptEvent | null) => void>();
const installedListeners = new Set<() => void>();

function notifyPromptChange(next: BeforeInstallPromptEvent | null) {
  cachedDeferredPrompt = next;
  promptListeners.forEach((fn) => fn(next));
}

/**
 * Registers the PWA Service Worker and captures `beforeinstallprompt` as early as possible
 * across ALL routes (including /login), so browsers never miss the installability signal.
 */
export function PwaBootRegistrar() {
  useEffect(() => {
    if (typeof window === "undefined" || pwaBootInitialized) return;
    pwaBootInitialized = true;

    if ("serviceWorker" in navigator) {
      navigator.serviceWorker.register("/sw.js", { scope: "/" }).catch(() => {
        // Non-fatal in private browsing or restricted WebViews
      });
    }

    const onBeforeInstall = (e: Event) => {
      e.preventDefault();
      notifyPromptChange(e as BeforeInstallPromptEvent);
    };
    const onInstalled = () => {
      notifyPromptChange(null);
      installedListeners.forEach((fn) => fn());
    };

    window.addEventListener("beforeinstallprompt", onBeforeInstall);
    window.addEventListener("appinstalled", onInstalled);
  }, []);

  return null;
}

export function PwaInstallButton({
  compact = false,
  className,
}: {
  compact?: boolean;
  className?: string;
}) {
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(
    cachedDeferredPrompt
  );
  const [installed, setInstalled] = useState(false);
  const [showGuide, setShowGuide] = useState(false);
  const [envHint, setEnvHint] = useState<"ios" | "android" | "wechat" | "desktop">("desktop");
  const [release, setRelease] = useState<AndroidReleaseInfo>(ANDROID_LATEST_FALLBACK);
  const [copiedLink, setCopiedLink] = useState(false);

  useEffect(() => {
    if (typeof window === "undefined") return;

    const standalone =
      isAndroidNativeApp() ||
      window.matchMedia("(display-mode: standalone)").matches ||
      Boolean((window.navigator as Navigator & { standalone?: boolean }).standalone);
    if (standalone) {
      setInstalled(true);
      return;
    }

    const ua = window.navigator.userAgent;
    if (/MicroMessenger|QQ\//i.test(ua)) {
      setEnvHint("wechat");
    } else if (/iPhone|iPad|iPod/i.test(ua)) {
      setEnvHint("ios");
    } else if (/Android/i.test(ua)) {
      setEnvHint("android");
    } else {
      setEnvHint("desktop");
    }

    setDeferredPrompt(cachedDeferredPrompt);
    const onPrompt = (next: BeforeInstallPromptEvent | null) => setDeferredPrompt(next);
    const onInstalled = () => {
      setDeferredPrompt(null);
      setInstalled(true);
      setShowGuide(false);
    };
    promptListeners.add(onPrompt);
    installedListeners.add(onInstalled);

    return () => {
      promptListeners.delete(onPrompt);
      installedListeners.delete(onInstalled);
    };
  }, []);

  useEffect(() => {
    if (!showGuide) return;
    let alive = true;
    void fetchLatestAndroidRelease().then((info) => {
      if (alive) setRelease(info);
    });
    return () => {
      alive = false;
    };
  }, [showGuide]);

  if (installed) return null;

  const handleOpenSheet = () => {
    setShowGuide(true);
  };

  const handleTriggerPwaInstall = async () => {
    if (!deferredPrompt) return;
    try {
      await deferredPrompt.prompt();
      const choice = await deferredPrompt.userChoice;
      if (choice.outcome === "accepted") {
        notifyPromptChange(null);
        setInstalled(true);
        setShowGuide(false);
      }
    } catch {
      // ignore
    }
  };

  const handleCopyApkLink = async () => {
    const fullUrl = resolveAndroidDownloadUrl(release.apkUrl);
    try {
      await navigator.clipboard.writeText(fullUrl);
      setCopiedLink(true);
      window.setTimeout(() => setCopiedLink(false), 2000);
    } catch {
      // ignore
    }
  };

  return (
    <>
      <button
        type="button"
        onClick={handleOpenSheet}
        title="下载 LearnOS 安卓 App 或安装到桌面"
        aria-label="下载 LearnOS 客户端"
        className={cn(
          compact
            ? "inline-flex items-center justify-center rounded-xl p-1.5 text-primary hover:bg-accent"
            : "inline-flex items-center justify-center gap-1.5 rounded-xl border border-primary/25 bg-accent/70 px-3 py-2 text-xs font-medium text-primary transition hover:bg-accent",
          className
        )}
      >
        <Download className="h-4 w-4 shrink-0" />
        {!compact && <span>下载安卓 App / 安装</span>}
      </button>

      {showGuide && (
        <Portal lockScroll>
          <div
            className="apple-backdrop-enter fixed inset-0 z-[100] flex items-end justify-center bg-black/45 p-0 backdrop-blur-sm sm:items-center sm:p-4"
            onClick={() => setShowGuide(false)}
          >
            <div
              role="dialog"
              aria-modal="true"
              aria-label="下载 LearnOS 客户端"
              className="apple-modal-enter w-full max-w-sm space-y-4 rounded-t-[28px] border border-border bg-card p-5 pb-[calc(1.75rem+env(safe-area-inset-bottom))] text-left shadow-2xl sm:rounded-3xl sm:pb-5"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="mx-auto h-1 w-10 rounded-full bg-border sm:hidden" />
              <div className="flex items-center justify-between">
                <div>
                  <h3 className="text-sm font-semibold text-foreground">下载 LearnOS 客户端</h3>
                  <p className="mt-0.5 text-[11px] text-muted-foreground">
                    官网直连最新安装包 · 跨端实时同步
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setShowGuide(false)}
                  aria-label="关闭下载窗口"
                  className="rounded-xl p-1.5 text-muted-foreground hover:bg-secondary hover:text-foreground"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              {/* Primary Official Android Native APK Download Card */}
              {envHint !== "ios" && (
                <div className="space-y-3 rounded-2xl border border-primary/25 bg-accent/45 p-3.5">
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-2.5">
                      <span className="learnos-hero-pill flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-primary-foreground">
                        <Smartphone className="h-4 w-4" />
                      </span>
                      <div>
                        <div className="text-[13px] font-semibold text-foreground">
                          LearnOS 安卓原生 App
                        </div>
                        <div className="text-[11px] tabular-nums text-muted-foreground">
                          最新 v{release.versionName} · {release.sizeLabel} · 支持 App 内自动更新
                        </div>
                      </div>
                    </div>
                  </div>

                  <p className="text-[11px] leading-relaxed text-muted-foreground">
                    含后台悬浮番茄小窗、锁屏实时倒计时、8 套主题状态栏联动；以后网页端更新自动同步，新原生版本打开 App 可一键升级。
                  </p>

                  {envHint === "wechat" ? (
                    <div className="space-y-2">
                      <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-2.5 text-[11px] leading-relaxed text-amber-800 dark:text-amber-200">
                        微信 / QQ 内置浏览器会拦截或改名 APK，请点右上角 <strong>···</strong> →{" "}
                        <strong>在默认浏览器中打开</strong> 后再点下方下载。
                      </div>
                      <button
                        type="button"
                        onClick={() => void handleCopyApkLink()}
                        className="learnos-hero-pill inline-flex h-10 w-full items-center justify-center gap-1.5 rounded-xl text-xs font-semibold text-primary-foreground"
                      >
                        {copiedLink ? (
                          <>
                            <Check className="h-3.5 w-3.5" />
                            <span>已复制下载链接，去浏览器粘贴即可</span>
                          </>
                        ) : (
                          <>
                            <Copy className="h-3.5 w-3.5" />
                            <span>复制最新安卓 APK 下载链接</span>
                          </>
                        )}
                      </button>
                    </div>
                  ) : (
                    <a
                      href={release.apkUrl}
                      download={`LearnOS-v${release.versionName}.apk`}
                      className="learnos-hero-pill inline-flex h-10 w-full items-center justify-center gap-1.5 rounded-xl text-xs font-semibold text-primary-foreground active:scale-[0.985]"
                    >
                      <Download className="h-3.5 w-3.5" />
                      <span>立即下载最新安卓 App (v{release.versionName})</span>
                    </a>
                  )}
                </div>
              )}

              {/* Secondary: iOS Safari or Desktop PWA Install */}
              {envHint === "ios" ? (
                <div className="space-y-2 rounded-2xl border border-border bg-secondary/45 p-3.5 text-xs leading-relaxed text-muted-foreground">
                  <p className="font-semibold text-foreground">iPhone / iPad（Safari 原生全屏安装）</p>
                  <p>1. 确保在系统 <strong>Safari 浏览器</strong> 中打开本页</p>
                  <p>2. 点击底部中间的 <strong>分享图标 ↑</strong> → <strong>添加到主屏幕</strong></p>
                  <p>3. 点右上角 <strong>添加</strong>，即可获得无地址栏全屏体验。</p>
                </div>
              ) : (
                <div className="space-y-2 rounded-2xl border border-border/80 bg-secondary/40 p-3 text-[11.5px] leading-relaxed text-muted-foreground">
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 font-medium text-foreground">
                      <Monitor className="h-3.5 w-3.5 text-primary" />
                      <span>{envHint === "desktop" ? "电脑端桌面应用（PWA）" : "或用浏览器添加到桌面"}</span>
                    </span>
                    {deferredPrompt && (
                      <button
                        type="button"
                        onClick={() => void handleTriggerPwaInstall()}
                        className="rounded-lg bg-primary/12 px-2.5 py-1 text-[11px] font-semibold text-primary hover:bg-primary/20"
                      >
                        一键安装
                      </button>
                    )}
                  </div>
                  {envHint === "desktop" ? (
                    <p>
                      电脑 Edge / Chrome 可点地址栏右侧安装图标，把 LearnOS 固定为独立桌面窗口；上方安卓安装包也可直接下载后传给手机。
                    </p>
                  ) : (
                    <p>
                      如暂不装 APK，也可点浏览器菜单「添加到主屏幕」作为网页全屏快捷方式使用。
                    </p>
                  )}
                </div>
              )}
            </div>
          </div>
        </Portal>
      )}
    </>
  );
}
