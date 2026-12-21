"use client";

import React, { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  CalendarDays,
  LayoutList,
  Link2,
  LogOut,
  Moon,
  RefreshCw,
  Search,
  Sun,
  Timer,
  UserRound,
} from "lucide-react";
import { useLearnOS } from "@/components/providers/learnos-provider";
import { AmbientParticles } from "@/components/layout/ambient-particles";
import { CommandPalette } from "@/components/layout/command-palette";
import { AndroidUpdateModal } from "@/components/layout/android-update-banner";
import { PwaBootRegistrar, PwaInstallButton } from "@/components/layout/pwa-install-button";
import { ThemePicker } from "@/components/layout/theme-picker";
import { MiniWindowLauncher } from "@/components/focus/mini-window-launcher";
import { DynamicFocusIsland } from "@/components/focus/dynamic-focus-island";
import { ClawdDeskPet } from "@/components/pet/clawd-desk-pet";
import { LearnOSLogo } from "@/components/ui/learnos-logo";
import { SpecularSpotlightTracker } from "@/components/ui/liquid-pill";
import { getTodayIso } from "@/lib/calendar";
import { trackFocusWakeLock } from "@/lib/focus-wake-lock";
import { connectAndroidFocus } from "@/lib/android-focus-sync";
import { useFocusRecovery } from "@/components/focus/use-focus-log";
import { cn } from "@/lib/utils";

const NAV_ITEMS = [
  { href: "/", label: "今日总览", mobileLabel: "今日", icon: LayoutList, mobileIcon: LayoutList },
  { href: "/mobile", label: "番茄专注", mobileLabel: "专注", icon: Timer, mobileIcon: Timer },
  { href: "/goals", label: "规划日历", mobileLabel: "日历", icon: CalendarDays, mobileIcon: CalendarDays },
  { href: "/profile", label: "连接与档案", mobileLabel: "我的", icon: Link2, mobileIcon: UserRound },
];

const DESKTOP_NAV_ITEMS = [
  NAV_ITEMS[0],
  NAV_ITEMS[2],
  NAV_ITEMS[1],
  NAV_ITEMS[3],
];

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const {
    error,
    auth,
    tasks,
    backendMode,
    theme,
    toggleTheme,
    signOut,
    refreshAll,
    loading,
    toasts,
  } = useLearnOS();

  const [todayIso, setTodayIso] = useState<string>("");
  const [cmdOpen, setCmdOpen] = useState(false);

  const onLoginPage = pathname === "/login";
  const tasksRef = React.useRef(tasks);
  useEffect(() => { tasksRef.current = tasks; }, [tasks]);
  useEffect(() => {
    if (!onLoginPage) {
      return connectAndroidFocus((id) => tasksRef.current.find((task) => task.id === id)?.title);
    }
  }, [onLoginPage]);
  useFocusRecovery(!onLoginPage);
  useEffect(() => {
    if (!onLoginPage) return trackFocusWakeLock();
  }, [onLoginPage]);

  useEffect(() => {
    setTodayIso(getTodayIso());
  }, []);

  // Global Cmd+K / Ctrl+K Raycast-style quick command palette shortcut
  useEffect(() => {
    if (pathname === "/mini") return;
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setCmdOpen((v) => !v);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [pathname]);

  const activeDesktopNavIndex = useMemo(() => {
    const idx = DESKTOP_NAV_ITEMS.findIndex(
      (item) => pathname === item.href || (item.href === "/goals" && pathname === "/domains")
    );
    return idx >= 0 ? idx : 0;
  }, [pathname]);

  const activeMobileNavIndex = useMemo(() => {
    const idx = NAV_ITEMS.findIndex(
      (item) => pathname === item.href || (item.href === "/goals" && pathname === "/domains")
    );
    return idx >= 0 ? idx : 0;
  }, [pathname]);

  const todaySummary = useMemo(() => {
    if (!todayIso) return { total: 0, done: 0, pct: 0 };
    const list = tasks.filter((t) => t.plannedDate === todayIso && t.status !== "dropped");
    const done = list.filter((t) => t.status === "verified").length;
    const pct = list.length > 0 ? Math.round((done / list.length) * 100) : 0;
    return { total: list.length, done, pct };
  }, [tasks, todayIso]);

  if (pathname === "/mini") {
    return (
      <>
        <PwaBootRegistrar />
        {children}
      </>
    );
  }

  if (pathname === "/login") {
    return (
      <div className="relative min-h-screen">
        <PwaBootRegistrar />
        <AndroidUpdateModal />
        <div className="learnos-aurora-veil" aria-hidden="true" />
        <AmbientParticles />
        <div className="relative">{children}</div>
        <div className="pointer-events-none fixed bottom-5 right-4 z-50 flex flex-col gap-2">
          {toasts.map((t) => (
            <div
              key={t.id}
              className={cn(
                "apple-toast-enter pointer-events-auto rounded-xl border px-3.5 py-2 text-xs font-medium shadow-lg backdrop-blur-md",
                t.tone === "error"
                  ? "border-destructive/40 bg-card/95 text-destructive"
                  : "border-border bg-card/95 text-foreground"
              )}
            >
              {t.message}
            </div>
          ))}
        </div>
      </div>
    );
  }

  const ringRadius = 15;
  const ringCircumference = 2 * Math.PI * ringRadius;
  const ringOffset = ringCircumference * (1 - todaySummary.pct / 100);

  return (
    <div className="relative min-h-screen text-foreground">
      <PwaBootRegistrar />
      <AndroidUpdateModal />
      <div className="learnos-aurora-veil" aria-hidden="true" />
      <AmbientParticles />
      <SpecularSpotlightTracker />
      <CommandPalette open={cmdOpen} onClose={() => setCmdOpen(false)} />
      {/* Flagship Frosted-Glass Desktop Sidebar (Things 3 × Linear × Arc inspired) */}
      <aside className="study-sidebar fixed inset-y-0 left-0 z-40 hidden w-60 flex-col border-r border-border/75 bg-card/85 backdrop-blur-2xl md:flex">
        <div className="flex h-[66px] items-center gap-3 px-5">
          <LearnOSLogo size={36} className="rounded-2xl transition-transform duration-300 hover:scale-105" />
          <div className="min-w-0">
            <div className="text-[15px] font-semibold leading-tight tracking-tight">LearnOS</div>
            <div className="text-[11px] font-medium text-muted-foreground">Personal Study OS</div>
          </div>
          <span
            title={
              error
                ? "同步失败"
                : loading
                  ? "同步中"
                  : backendMode === "live"
                    ? "云端模式"
                    : "预览模式"
            }
            className={cn(
              "ml-auto h-2 w-2 rounded-full ring-4",
              error
                ? "bg-red-500 ring-red-500/20"
                : backendMode === "live"
                  ? "bg-emerald-500 ring-emerald-500/20"
                  : "bg-amber-500 ring-amber-500/20"
            )}
          />
        </div>

        {/* Raycast / Linear Quick Command Trigger Capsule */}
        <div className="px-3 pb-2">
          <button
            type="button"
            onClick={() => setCmdOpen(true)}
            aria-label="打开快捷指令面板"
            className="learnos-capsule flex w-full items-center justify-between gap-2 rounded-2xl border border-border/75 bg-secondary/55 px-3 py-1.5 text-[11px] text-muted-foreground hover:border-primary/40 hover:bg-secondary/85 hover:text-foreground"
          >
            <span className="inline-flex items-center gap-1.5">
              <Search className="h-3.5 w-3.5 text-primary/80" />
              <span>快捷指令 / 切主题</span>
            </span>
            <kbd className="rounded-md border border-border/80 bg-card/85 px-1.5 py-0.5 font-mono text-[10px] text-muted-foreground">
              ⌘K
            </kbd>
          </button>
        </div>

        <nav className="relative flex-1 px-3 py-1">
          <div className="relative isolate flex flex-col gap-1">
            {/* Spring-gliding luminous vertical liquid capsule */}
            <span
              aria-hidden="true"
              className="liquid-indicator-spring pointer-events-none absolute left-0 right-0 top-0 z-0 h-10 rounded-2xl border border-primary/20 bg-primary/10 shadow-[inset_0_1px_0_rgba(255,255,255,0.65),0_8px_20px_-12px_hsl(var(--primary)/0.55)] dark:bg-primary/15 dark:shadow-[inset_0_1px_0_rgba(255,255,255,0.12)]"
              style={{
                transform: `translate3d(0, ${activeDesktopNavIndex * 44}px, 0)`,
              }}
            >
              <span className="absolute left-1 top-1/2 h-4 w-1 -translate-y-1/2 rounded-full bg-primary shadow-[0_0_8px_hsl(var(--primary))]" />
            </span>

            {DESKTOP_NAV_ITEMS.map((item) => {
              const active =
                pathname === item.href || (item.href === "/goals" && pathname === "/domains");
              const Icon = item.icon;
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  aria-current={active ? "page" : undefined}
                  className={cn(
                    "group relative z-10 flex h-10 items-center gap-3 rounded-2xl px-3.5 text-[13px] font-medium transition-colors duration-200",
                    active
                      ? "text-primary"
                      : "text-muted-foreground hover:bg-secondary/55 hover:text-foreground"
                  )}
                >
                  <Icon
                    className={cn(
                      "h-4 w-4 shrink-0 transition-transform duration-200 group-hover:scale-110",
                      active ? "text-primary stroke-[2.2]" : "text-muted-foreground/85"
                    )}
                  />
                  <span>{item.label}</span>
                </Link>
              );
            })}
          </div>
        </nav>

        {/* Cozy Pixel Mini-Crab Habitat Stage (Desktop Sidebar) */}
        <div className="px-3 pb-2.5">
          <ClawdDeskPet mode="sidebar" />
        </div>

        {/* Subtle Daily Completion Ring Widget */}
        {todayIso && (
          <div className="px-3 pb-3">
            <Link
              href="/"
              className="learnos-bento-tile learnos-shimmer-card flex items-center gap-3 rounded-2xl px-3.5 py-2.5 transition hover:border-primary/40"
            >
              <div className="relative flex h-10 w-10 shrink-0 items-center justify-center">
                <svg className="h-full w-full -rotate-90" viewBox="0 0 38 38" aria-hidden="true">
                  <circle
                    cx="19"
                    cy="19"
                    r={ringRadius}
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="3.2"
                    className="text-secondary"
                  />
                  <circle
                    cx="19"
                    cy="19"
                    r={ringRadius}
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="3.2"
                    strokeLinecap="round"
                    strokeDasharray={ringCircumference}
                    strokeDashoffset={ringOffset}
                    className="text-primary transition-all duration-500"
                  />
                </svg>
                <span className="absolute text-[10px] font-semibold tabular-nums text-foreground">
                  {todaySummary.pct}%
                </span>
              </div>
              <div className="min-w-0 flex-1">
                <div className="text-xs font-semibold text-foreground">今日进度</div>
                <div className="mt-0.5 text-[11px] tabular-nums text-muted-foreground">
                  {todaySummary.total > 0
                    ? `已完成 ${todaySummary.done}/${todaySummary.total} 项`
                    : "今日待排任务"}
                </div>
              </div>
            </Link>
          </div>
        )}

        <div className="px-3 pb-2.5">
          <PwaInstallButton className="w-full" />
        </div>

        <div className="relative z-40 flex items-center justify-between border-t border-border/75 px-4 py-3 text-xs text-muted-foreground">
          <span className="flex items-center gap-1.5">
            <span
              className={cn(
                "h-1.5 w-1.5 rounded-full",
                error
                  ? "bg-red-500"
                  : backendMode === "live"
                    ? "bg-emerald-500"
                    : "bg-amber-500"
              )}
            />
            <span>
              {error
                ? "同步失败"
                : loading
                  ? "同步中"
                  : backendMode === "live"
                    ? "云端模式"
                    : "预览模式"}
            </span>
          </span>
          <div className="flex items-center gap-0.5">
            <MiniWindowLauncher compact placement="up" />
            <ThemePicker placement="up" />
            <button
              onClick={() => void refreshAll()}
              title="刷新"
              className="rounded-lg p-1.5 hover:bg-secondary hover:text-foreground"
            >
              <RefreshCw className={cn("h-3.5 w-3.5", loading && "animate-spin")} />
            </button>
            <button
              onClick={(e) => toggleTheme(e)}
              title={theme === "dark" ? "浅色模式" : "深色模式"}
              className="rounded-lg p-1.5 hover:bg-secondary hover:text-foreground"
            >
              {theme === "dark" ? <Sun className="h-3.5 w-3.5" /> : <Moon className="h-3.5 w-3.5" />}
            </button>
            {auth?.authMode === "supabase" && (
              <button
                onClick={() => void signOut()}
                title="退出登录"
                className="rounded-lg p-1.5 hover:bg-secondary hover:text-destructive"
              >
                <LogOut className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
        </div>
      </aside>

      {/* Native Mobile Slim Top Bar (Safe-Area Aware, No Heavy Top Tabs) */}
      <header className="mobile-bar sticky top-0 z-30 border-b border-border/65 bg-card/85 pt-[env(safe-area-inset-top)] backdrop-blur-2xl md:hidden">
        <div className="flex h-[52px] items-center gap-1 pl-3 pr-1.5">
          <Link href="/" aria-label="LearnOS 今日" className="flex min-h-11 items-center gap-2">
            <LearnOSLogo size={26} className="rounded-xl" />
            <span className="text-[15px] font-semibold tracking-tight max-[354px]:hidden">LearnOS</span>
            <span
              title={
                error
                  ? "同步失败"
                  : loading
                    ? "同步中"
                    : backendMode === "live"
                      ? "云端已同步"
                      : "预览模式"
              }
              className={cn(
                "h-1.5 w-1.5 rounded-full",
                error
                  ? "bg-red-500"
                  : backendMode === "live"
                    ? "bg-emerald-500"
                    : "bg-amber-500"
              )}
            />
          </Link>

          <div id="mobile-pet-dock" />
          <div className="ml-auto flex items-center gap-0.5">
            <PwaInstallButton compact />
            <ThemePicker placement="down" />
            <button
              onClick={() => void refreshAll()}
              aria-label="刷新"
              className="rounded-xl p-1.5 text-muted-foreground hover:bg-secondary active:scale-95"
            >
              <RefreshCw className={cn("h-4 w-4", loading && "animate-spin")} />
            </button>
            <button
              onClick={(e) => toggleTheme(e)}
              aria-label="切换主题"
              className="rounded-xl p-1.5 text-muted-foreground hover:bg-secondary active:scale-95"
            >
              {theme === "dark" ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </button>
          </div>
        </div>
      </header>

      {/* Global Dynamic Focus Island (shows live countdown pill when Pomodoro is running on other tabs) */}
      <DynamicFocusIsland />

      {/* Main Content with smooth Apple route transition & native bottom-tab clearance */}
      <div className="learnos-pages relative md:pl-60">
        <main
          key={pathname}
          className="apple-view-enter mx-auto max-w-[1200px] px-3.5 pb-[calc(6.5rem+env(safe-area-inset-bottom))] pt-4 sm:px-6 md:pb-24 md:pt-6 xl:px-10"
        >
          {error && (
            <p
              role="alert"
              className="mb-3 rounded-2xl border border-amber-500/35 bg-amber-500/10 p-3 text-xs text-amber-800 dark:text-amber-200 sm:text-sm"
            >
              同步失败，当前内容可能已过期。请联网后刷新再编辑。
              <button className="ml-2 font-medium underline" onClick={() => void refreshAll()}>
                刷新
              </button>
            </p>
          )}
          {children}
        </main>
      </div>

      {/* Native iOS/Android Frosted-Glass Bottom Tab Bar */}
      <nav
        aria-label="底部主导航"
        className="study-dock fixed inset-x-0 bottom-0 z-40 border-t border-border/75 bg-card/90 px-2 pb-[env(safe-area-inset-bottom)] pt-1.5 shadow-[0_-8px_28px_-14px_rgba(15,23,42,0.22)] backdrop-blur-2xl md:hidden"
      >
        <div className="relative isolate mx-auto grid h-[54px] max-w-md grid-cols-4 items-center gap-1">
          {/* Spring-gliding luminous active tab pill */}
          <span
            aria-hidden="true"
            className="liquid-indicator-spring pointer-events-none absolute bottom-0.5 left-0 top-0.5 z-0 rounded-2xl border border-primary/20 bg-primary/10 dark:bg-primary/15"
            style={{
              width: "calc((100% - 12px) / 4)",
              transform: `translate3d(calc(${activeMobileNavIndex} * (100% + 4px)), 0, 0)`,
            }}
          />
          {NAV_ITEMS.map((item) => {
            const active =
              pathname === item.href || (item.href === "/goals" && pathname === "/domains");
            const MobileIcon = item.mobileIcon;
            return (
              <Link
                key={item.href}
                href={item.href}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "relative z-10 flex h-full flex-col items-center justify-center gap-0.5 rounded-2xl transition-all duration-200 active:scale-95",
                  active
                    ? "text-primary"
                    : "text-muted-foreground hover:text-foreground"
                )}
              >
                <MobileIcon
                  className={cn(
                    "h-[19px] w-[19px] transition-transform duration-200",
                    active && "scale-105 stroke-[2.3]"
                  )}
                />
                <span className={cn("text-[10px] leading-none", active ? "font-semibold" : "font-medium")}>
                  {item.mobileLabel}
                </span>
              </Link>
            );
          })}
        </div>
      </nav>

      {/* Interactive Pixel Desk Pet (Hidden on /mobile where pets already play inside the Pomodoro clock) */}
      {pathname !== "/mobile" && <ClawdDeskPet mode="floating" />}

      {/* Toast Stack */}
      <div className="pointer-events-none fixed right-3 top-[calc(3.5rem+env(safe-area-inset-top))] z-50 flex flex-col gap-2 md:bottom-16 md:right-4 md:top-auto">
        {toasts.map((t) => (
          <div
            key={t.id}
            className={cn(
              "apple-toast-enter pointer-events-auto rounded-2xl border px-4 py-2.5 text-xs font-medium shadow-xl backdrop-blur-xl",
              t.tone === "error"
                ? "border-destructive/40 bg-card/95 text-destructive"
                : "border-border/85 bg-card/95 text-foreground"
            )}
          >
            {t.message}
          </div>
        ))}
      </div>
    </div>
  );
}
