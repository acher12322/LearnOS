"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  Check,
  Download,
  RefreshCw,
  Search,
  Shield,
  ShieldAlert,
  ShieldCheck,
  X,
} from "lucide-react";
import { Portal } from "@/components/ui/portal";
import { triggerAndroidUpdateCheck } from "@/components/layout/android-update-banner";
import {
  getAndroidInstalledApps,
  getAndroidStrictWhitelist,
  hasAndroidOverlayPermission,
  hasAndroidUsageStatsPermission,
  isAndroidNativeApp,
  isAndroidStrictModeEnabled,
  requestAndroidOverlayPermission,
  requestAndroidUsageStatsPermission,
  setAndroidStrictModeEnabled,
  setAndroidStrictWhitelist,
  supportsAndroidStrictFocus,
  type AndroidInstalledApp,
} from "@/lib/android-bridge";
import { ANDROID_LATEST_FALLBACK } from "@/lib/android-release";
import { cn } from "@/lib/utils";

interface StrictFocusModalProps {
  released?: boolean;
  open: boolean;
  onClose: () => void;
  onStateChange?: (state: {
    enabled: boolean;
    whitelistCount: number;
    ready: boolean;
  }) => void;
}

export function StrictFocusModal({
  released = false,
  open,
  onClose,
  onStateChange,
}: StrictFocusModalProps) {
  const [inAndroid, setInAndroid] = useState(false);
  const [supported, setSupported] = useState(false);
  const [enabled, setEnabled] = useState(false);
  const [usageGranted, setUsageGranted] = useState(false);
  const [overlayGranted, setOverlayGranted] = useState(false);
  const [whitelist, setWhitelist] = useState<string[]>([]);
  const [apps, setApps] = useState<AndroidInstalledApp[]>([]);
  const [search, setSearch] = useState("");
  const [showSystemApps, setShowSystemApps] = useState(false);

  const syncFromNative = useCallback(() => {
    const isNative = isAndroidNativeApp();
    const hasStrict = supportsAndroidStrictFocus();
    setInAndroid(isNative);
    setSupported(hasStrict);
    if (!hasStrict) return;

    const nextEnabled = isAndroidStrictModeEnabled();
    const nextUsage = hasAndroidUsageStatsPermission();
    const nextOverlay = hasAndroidOverlayPermission();
    const nextWl = getAndroidStrictWhitelist();

    setEnabled(nextEnabled);
    setUsageGranted(nextUsage);
    setOverlayGranted(nextOverlay);
    setWhitelist(nextWl);
    onStateChange?.({
      enabled: nextEnabled,
      whitelistCount: nextWl.length,
      ready: nextUsage && nextOverlay,
    });
  }, [onStateChange]);

  useEffect(() => {
    if (!open) return;
    syncFromNative();
    if (supportsAndroidStrictFocus()) {
      setApps(getAndroidInstalledApps());
    }
    const onFocus = () => syncFromNative();
    window.addEventListener("focus", onFocus);
    document.addEventListener("visibilitychange", onFocus);
    return () => {
      window.removeEventListener("focus", onFocus);
      document.removeEventListener("visibilitychange", onFocus);
    };
  }, [open, syncFromNative]);

  const whitelistSet = useMemo(() => new Set(whitelist), [whitelist]);

  const filteredApps = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = apps.filter((app) => {
      const selected = whitelistSet.has(app.packageName);
      if (!selected && !showSystemApps && !q && app.isSystem) return false;
      if (!q) return true;
      return (
        app.label.toLowerCase().includes(q) ||
        app.packageName.toLowerCase().includes(q)
      );
    });
    return list.sort((a, b) => {
      const selA = whitelistSet.has(a.packageName) ? 0 : 1;
      const selB = whitelistSet.has(b.packageName) ? 0 : 1;
      if (selA !== selB) return selA - selB;
      if (a.isSystem !== b.isSystem) return a.isSystem ? 1 : -1;
      return a.label.localeCompare(b.label, "zh-CN");
    });
  }, [apps, search, showSystemApps, whitelistSet]);

  if (!open) return null;

  const toggleStrict = () => {
    const next = !enabled;
    setEnabled(next);
    setAndroidStrictModeEnabled(next);
    onStateChange?.({
      enabled: next,
      whitelistCount: whitelist.length,
      ready: usageGranted && overlayGranted,
    });
  };

  const toggleAppInWhitelist = (packageName: string) => {
    const next = whitelistSet.has(packageName)
      ? whitelist.filter((p) => p !== packageName)
      : [...whitelist, packageName];
    setWhitelist(next);
    setAndroidStrictWhitelist(next);
    onStateChange?.({
      enabled,
      whitelistCount: next.length,
      ready: usageGranted && overlayGranted,
    });
  };

  const ready = usageGranted && overlayGranted;

  return (
    <Portal lockScroll>
      <div
        className="apple-backdrop-enter fixed inset-0 z-[115] flex items-end justify-center bg-black/50 p-0 backdrop-blur-sm sm:items-center sm:p-4"
        onClick={onClose}
      >
        <div
          role="dialog"
          aria-modal="true"
          aria-label="强力专注模式与白名单设置"
          onClick={(e) => e.stopPropagation()}
          className="apple-modal-enter flex max-h-[88dvh] w-full max-w-md flex-col overflow-hidden rounded-t-[28px] border border-border bg-card text-left shadow-2xl sm:rounded-3xl"
        >
          {/* Header */}
          <div className="shrink-0 px-5 pb-3 pt-3.5">
            <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-border sm:hidden" />
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <span
                  className={cn(
                    "flex h-9 w-9 shrink-0 items-center justify-center rounded-2xl",
                    enabled && ready && !released
                      ? "learnos-hero-pill text-primary-foreground"
                      : "bg-primary/12 text-primary"
                  )}
                >
                  {enabled && ready && !released ? (
                    <ShieldCheck className="h-4.5 w-4.5" />
                  ) : (
                    <Shield className="h-4.5 w-4.5" />
                  )}
                </span>
                <div>
                  <h3 className="text-[15px] font-semibold leading-tight text-foreground">
                    强力专注模式
                  </h3>
                  <p className="mt-0.5 text-[11px] text-muted-foreground">
                    专注计时期间，打开白名单外 App 自动全屏拦截
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label="关闭强力模式设置"
                className="rounded-xl p-1.5 text-muted-foreground hover:bg-secondary hover:text-foreground"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          </div>

          {/* Body */}
          <div className="flex-1 space-y-3.5 overflow-y-auto px-5 pb-[max(1.25rem,env(safe-area-inset-bottom))]">
            {!inAndroid ? (
              <div className="space-y-3 rounded-2xl border border-primary/25 bg-accent/45 p-4 text-xs leading-relaxed">
                <p className="font-semibold text-foreground">
                  拦截其他 App 需要安装 LearnOS 安卓原生客户端
                </p>
                <p className="text-muted-foreground">
                  在安卓客户端（{ANDROID_LATEST_FALLBACK.sizeLabel}）开启强力专注后，可勾选词典、PDF 阅读器等学习应用。网页端不支持拦截其他应用。
                </p>
                <a
                  href={ANDROID_LATEST_FALLBACK.latestUrl}
                  download="LearnOS.apk"
                  className="learnos-hero-pill inline-flex h-10 w-full items-center justify-center gap-1.5 rounded-xl font-semibold text-primary-foreground"
                >
                  <Download className="h-3.5 w-3.5" />
                  <span>下载最新安卓客户端（含强力模式）</span>
                </a>
              </div>
            ) : !supported ? (
              <div className="space-y-3 rounded-2xl border border-amber-500/30 bg-amber-500/10 p-4 text-xs leading-relaxed">
                <p className="font-semibold text-foreground">
                  当前安卓客户端版本较旧，请更新到 v{ANDROID_LATEST_FALLBACK.versionName}
                </p>
                <p className="text-muted-foreground">
                  强力专注模式与应用白名单需要新版原生能力支持，点下方按钮即可一键更新。
                </p>
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    triggerAndroidUpdateCheck();
                  }}
                  className="learnos-hero-pill inline-flex h-10 w-full items-center justify-center gap-1.5 rounded-xl font-semibold text-primary-foreground"
                >
                  <RefreshCw className="h-3.5 w-3.5" />
                  <span>立即检查并更新客户端</span>
                </button>
              </div>
            ) : (
              <>
                {/* 1. Master Toggle Card */}
                <div className="flex items-center justify-between gap-3 rounded-2xl border border-border/80 bg-secondary/45 px-3.5 py-3">
                  <div className="min-w-0">
                    <div className="text-xs font-semibold text-foreground">
                      开启番茄钟强力模式
                    </div>
                    <div className="mt-0.5 text-[11px] text-muted-foreground">
                      {enabled && released ? "本轮已紧急解除，下轮专注自动恢复" : enabled
                        ? ready
                          ? "已启用 · 专注运行中自动锁定白名单外应用"
                          : "已开启开关 · 请先完成下方 2 项权限授权"
                        : "关闭状态 · 仅在切出 App 时显示轻巧悬浮小窗"}
                    </div>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={enabled}
                    aria-label="切换强力专注模式"
                    onClick={toggleStrict}
                    className={cn(
                      "relative inline-flex h-6 w-11 shrink-0 items-center rounded-full border transition-colors",
                      enabled ? "border-primary/50 bg-primary" : "border-border bg-card"
                    )}
                  >
                    <span
                      className={cn(
                        "inline-block h-4 w-4 rounded-full bg-white shadow-sm transition-transform",
                        enabled ? "translate-x-5" : "translate-x-0.5"
                      )}
                    />
                  </button>
                </div>

                {/* 2. Two Required System Permissions */}
                <div className="space-y-1.5">
                  <div className="text-[11px] font-semibold text-muted-foreground">
                    系统权限（仅首次开启需授权 2 项）
                  </div>
                  <div className="grid grid-cols-1 gap-1.5">
                    <button
                      type="button"
                      onClick={() => requestAndroidUsageStatsPermission()}
                      className={cn(
                        "flex items-center justify-between gap-2 rounded-2xl border px-3.5 py-2.5 text-left text-xs transition",
                        usageGranted
                          ? "border-emerald-500/25 bg-emerald-500/8 text-emerald-700 dark:text-emerald-300"
                          : "border-amber-500/35 bg-amber-500/10 text-foreground"
                      )}
                    >
                      <div className="min-w-0">
                        <div className="font-semibold">1. 使用情况访问权限</div>
                        <div className="text-[10.5px] opacity-80">
                          用于识别当前打开的 App 是否在白名单内
                        </div>
                      </div>
                      <span className="shrink-0 rounded-full bg-card/90 px-2.5 py-1 text-[10.5px] font-semibold">
                        {usageGranted ? "已授权 ✓" : "去开启"}
                      </span>
                    </button>

                    <button
                      type="button"
                      onClick={() => requestAndroidOverlayPermission()}
                      className={cn(
                        "flex items-center justify-between gap-2 rounded-2xl border px-3.5 py-2.5 text-left text-xs transition",
                        overlayGranted
                          ? "border-emerald-500/25 bg-emerald-500/8 text-emerald-700 dark:text-emerald-300"
                          : "border-amber-500/35 bg-amber-500/10 text-foreground"
                      )}
                    >
                      <div className="min-w-0">
                        <div className="font-semibold">2. 悬浮窗显示权限</div>
                        <div className="text-[10.5px] opacity-80">
                          用于在非白名单 App 上弹出全屏专注护盾
                        </div>
                      </div>
                      <span className="shrink-0 rounded-full bg-card/90 px-2.5 py-1 text-[10.5px] font-semibold">
                        {overlayGranted ? "已授权 ✓" : "去开启"}
                      </span>
                    </button>
                  </div>
                </div>

                {/* 3. Installed-App Study Whitelist Picker */}
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-semibold text-muted-foreground">
                      学习应用白名单（已选 {whitelist.length} 个）
                    </span>
                    <button
                      type="button"
                      onClick={() => setShowSystemApps((v) => !v)}
                      className="text-[11px] font-medium text-primary hover:underline"
                    >
                      {showSystemApps ? "隐藏系统应用" : "显示系统应用"}
                    </button>
                  </div>

                  <div className="relative flex items-center">
                    <Search className="pointer-events-none absolute left-3 h-3.5 w-3.5 text-muted-foreground" />
                    <input
                      type="text"
                      value={search}
                      onChange={(e) => setSearch(e.target.value)}
                      placeholder="搜索手机应用（如 词典、PDF、微信、计算器...）"
                      className="h-9 w-full rounded-xl border border-border bg-secondary/45 pl-8 pr-3 text-xs text-foreground placeholder:text-muted-foreground focus:border-primary focus:outline-none"
                    />
                  </div>

                  <div className="max-h-56 divide-y divide-border/50 overflow-y-auto rounded-2xl border border-border/80 bg-card">
                    {filteredApps.length === 0 ? (
                      <div className="px-4 py-6 text-center text-xs text-muted-foreground">
                        {apps.length === 0
                          ? "未读取到应用列表，请检查系统「获取应用列表」权限"
                          : "没有匹配的应用"}
                      </div>
                    ) : (
                      filteredApps.map((app) => {
                        const checked = whitelistSet.has(app.packageName);
                        return (
                          <button
                            key={app.packageName}
                            type="button"
                            onClick={() => toggleAppInWhitelist(app.packageName)}
                            className={cn(
                              "flex w-full items-center justify-between gap-2.5 px-3.5 py-2.5 text-left transition",
                              checked ? "bg-primary/8" : "hover:bg-secondary/45"
                            )}
                          >
                            <div className="min-w-0 flex-1">
                              <div className="truncate text-xs font-medium text-foreground">
                                {app.label}
                              </div>
                              <div className="truncate font-mono text-[10px] text-muted-foreground">
                                {app.packageName}
                              </div>
                            </div>
                            <span
                              className={cn(
                                "flex h-5 w-5 shrink-0 items-center justify-center rounded-md border transition",
                                checked
                                  ? "border-primary bg-primary text-primary-foreground"
                                  : "border-border bg-background"
                              )}
                            >
                              {checked && <Check className="h-3.5 w-3.5 stroke-[2.5]" />}
                            </span>
                          </button>
                        );
                      })
                    )}
                  </div>

                  <div className="flex items-start gap-1.5 rounded-xl bg-secondary/45 px-3 py-2 text-[10.5px] leading-relaxed text-muted-foreground">
                    <ShieldAlert className="mt-0.5 h-3.5 w-3.5 shrink-0 text-primary/75" />
                    <span>
                      安全保障：电话、紧急呼叫、输入法与系统桌面始终自动放行；进入短休/长休、暂停或结束番茄后自动解锁。
                    </span>
                  </div>
                </div>
              </>
            )}
          </div>
        </div>
      </div>
    </Portal>
  );
}
