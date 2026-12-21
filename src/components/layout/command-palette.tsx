"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  AppWindow,
  CalendarDays,
  Command,
  CornerDownLeft,
  LayoutList,
  Link2,
  Moon,
  Music,
  Palette,
  Search,
  Smartphone,
  Sparkles,
  Sun,
} from "lucide-react";
import { Portal } from "@/components/ui/portal";
import { useLearnOS } from "@/components/providers/learnos-provider";
import {
  AMBIENT_NOISE_LABELS,
  AMBIENT_NOISE_ORDER,
  notifyClockAudioPrefsChanged,
  unlockClockAudio,
  type AmbientNoiseMode,
} from "@/lib/clock-audio";
import { LEARNOS_PALETTES } from "@/lib/theme-palettes";
import { cn } from "@/lib/utils";

interface CommandAction {
  id: string;
  group: "页面导航" | "桌面主题" | "伴学与音效" | "今日任务";
  title: string;
  subtitle?: string;
  keywords: string;
  icon: React.ReactNode;
  active?: boolean;
  run: () => void;
}

const CLOCK_PREFS_KEY = "learnos_pomo_clock_v2";

function setSharedBgm(mode: AmbientNoiseMode) {
  try {
    const raw = window.localStorage.getItem(CLOCK_PREFS_KEY);
    const prev = raw ? (JSON.parse(raw) as Record<string, unknown>) : {};
    const tickEnabled = typeof prev.tickEnabled === "boolean" ? prev.tickEnabled : true;
    window.localStorage.setItem(
      CLOCK_PREFS_KEY,
      JSON.stringify({ ...prev, tickEnabled, ambientMode: mode })
    );
    notifyClockAudioPrefsChanged({ tickEnabled, ambientMode: mode });
  } catch {
    // ignore
  }
}

export function CommandPalette({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  const router = useRouter();
  const {
    palette,
    setPalette,
    theme,
    toggleTheme,
    fxEnabled,
    toggleFx,
    tasks,
    notify,
  } = useLearnOS();

  const [query, setQuery] = useState("");
  const [activeIndex, setActiveIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!open) {
      setQuery("");
      setActiveIndex(0);
      return;
    }
    const t = window.setTimeout(() => inputRef.current?.focus(), 20);
    return () => window.clearTimeout(t);
  }, [open]);

  const actions = useMemo<CommandAction[]>(() => {
    const list: CommandAction[] = [
      {
        id: "nav-home",
        group: "页面导航",
        title: "今日总览",
        subtitle: "智能避课排期、番茄钟与时间分布",
        keywords: "home overview today 首页 总览 今天",
        icon: <LayoutList className="h-4 w-4 text-primary" />,
        run: () => router.push("/"),
      },
      {
        id: "nav-goals",
        group: "页面导航",
        title: "规划日历",
        subtitle: "年度、月度与每周目标排期",
        keywords: "goals calendar 规划 日历 目标",
        icon: <CalendarDays className="h-4 w-4 text-primary" />,
        run: () => router.push("/goals"),
      },
      {
        id: "nav-mobile",
        group: "页面导航",
        title: "手机执行端",
        subtitle: "单手番茄钟与极简打卡界面",
        keywords: "mobile phone 手机 专注",
        icon: <Smartphone className="h-4 w-4 text-primary" />,
        run: () => router.push("/mobile"),
      },
      {
        id: "nav-profile",
        group: "页面导航",
        title: "连接与档案",
        subtitle: "Agent 桥接、课表与学习预算设置",
        keywords: "profile settings agent 连接 档案 设置",
        icon: <Link2 className="h-4 w-4 text-primary" />,
        run: () => router.push("/profile"),
      },
      {
        id: "open-mini",
        group: "伴学与音效",
        title: "弹出独立伴学小窗（关页不关）",
        subtitle: "仿 QQ 音乐迷你桌面小窗，关闭主页面仍持续伴学",
        keywords: "mini popup pip 悬浮 迷你 小窗 qq",
        icon: <AppWindow className="h-4 w-4 text-primary" />,
        run: () => {
          const width = 372;
          const height = 256;
          const left = Math.max(24, (window.screen?.availWidth ?? 1280) - width - 32);
          const top = Math.max(24, (window.screen?.availHeight ?? 800) - height - 64);
          const popup = window.open(
            "/mini",
            "learnos_mini_companion",
            `popup=yes,width=${width},height=${height},left=${left},top=${top},menubar=no,toolbar=no,location=no,status=no,resizable=yes`
          );
          if (popup) {
            popup.focus();
            notify("已弹出独立伴学小窗 ✨");
          }
        },
      },
      {
        id: "toggle-theme",
        group: "桌面主题",
        title: theme === "dark" ? "切换为明亮浅色模式" : "切换为反重力黑曜暗夜模式",
        subtitle: "带圆形光波扩散动画",
        keywords: "dark light theme 深色 浅色 黑曜 暗夜",
        icon:
          theme === "dark" ? (
            <Sun className="h-4 w-4 text-amber-400" />
          ) : (
            <Moon className="h-4 w-4 text-primary" />
          ),
        run: () => toggleTheme({ x: window.innerWidth / 2, y: window.innerHeight * 0.25 }),
      },
      {
        id: "toggle-fx",
        group: "桌面主题",
        title: fxEnabled ? "关闭流光与光粒子特效" : "开启流光与光粒子特效",
        subtitle: "控制漂浮光粒、棱镜流光边框与磁吸高光",
        keywords: "fx particles glow 特效 光粒子 流光",
        icon: <Sparkles className="h-4 w-4 text-primary" />,
        run: () => {
          toggleFx();
          notify(fxEnabled ? "已关闭流光粒子特效" : "已开启流光与光粒子特效 ✨");
        },
      },
    ];

    for (const p of LEARNOS_PALETTES) {
      list.push({
        id: `palette-${p.id}`,
        group: "桌面主题",
        title: `切换主题：${p.name}`,
        subtitle: p.desc,
        keywords: `theme palette 主题 配色 颜色 ${p.name} ${p.shortName} ${p.id}`,
        active: palette === p.id,
        icon: (
          <span
            className="inline-block h-4 w-4 rounded-full shadow-sm ring-1 ring-black/15 dark:ring-white/20"
            style={{ background: p.ringColor }}
          />
        ),
        run: () => {
          setPalette(p.id, { x: window.innerWidth / 2, y: window.innerHeight * 0.28 });
          notify(`已切换桌面主题：${p.name}`);
        },
      });
    }

    for (const bgm of AMBIENT_NOISE_ORDER) {
      list.push({
        id: `bgm-${bgm}`,
        group: "伴学与音效",
        title: `学习背景乐：${AMBIENT_NOISE_LABELS[bgm]}`,
        subtitle: bgm === "off" ? "仅保留机械钟表滴答声" : "轻柔柔琴伴奏，音量柔和不盖过滴答",
        keywords: `bgm music audio 音乐 背景乐 卡农 萨蒂 月光 ${AMBIENT_NOISE_LABELS[bgm]}`,
        icon: <Music className="h-4 w-4 text-primary" />,
        run: () => {
          unlockClockAudio();
          setSharedBgm(bgm);
          notify(`已切换背景音乐：${AMBIENT_NOISE_LABELS[bgm]}`);
        },
      });
    }

    const recentTasks = tasks
      .filter((t) => t.status !== "dropped" && t.status !== "verified")
      .slice(0, 6);
    for (const t of recentTasks) {
      list.push({
        id: `task-${t.id}`,
        group: "今日任务",
        title: t.title,
        subtitle: `${t.plannedDate} · 预估 ${t.estimatedMinutes} 分钟`,
        keywords: `task 任务 ${t.title} ${t.plannedDate}`,
        icon: <Palette className="h-3.5 w-3.5 text-primary opacity-75" />,
        run: () => router.push(`/?date=${t.plannedDate}&task=${t.id}`),
      });
    }

    return list;
  }, [router, theme, toggleTheme, fxEnabled, toggleFx, palette, setPalette, tasks, notify]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return actions.slice(0, 12);
    return actions
      .filter(
        (a) =>
          a.title.toLowerCase().includes(q) ||
          (a.subtitle?.toLowerCase().includes(q) ?? false) ||
          a.keywords.toLowerCase().includes(q)
      )
      .slice(0, 12);
  }, [actions, query]);

  useEffect(() => {
    setActiveIndex(0);
  }, [query]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        onClose();
      } else if (e.key === "ArrowDown") {
        e.preventDefault();
        setActiveIndex((i) => (filtered.length ? (i + 1) % filtered.length : 0));
      } else if (e.key === "ArrowUp") {
        e.preventDefault();
        setActiveIndex((i) =>
          filtered.length ? (i - 1 + filtered.length) % filtered.length : 0
        );
      } else if (e.key === "Enter" && filtered[activeIndex]) {
        e.preventDefault();
        filtered[activeIndex].run();
        onClose();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, filtered, activeIndex, onClose]);

  if (!open) return null;

  return (
    <Portal>
      <div
        role="dialog"
        aria-modal="true"
        aria-label="LearnOS 快捷指令面板"
        onClick={onClose}
        className="apple-backdrop-enter fixed inset-0 z-[100] flex items-start justify-center bg-black/35 px-4 pt-[12vh] backdrop-blur-md dark:bg-black/60"
      >
        <div
          onClick={(e) => e.stopPropagation()}
          className="apple-popover-enter learnos-shimmer-card w-full max-w-lg overflow-hidden rounded-[24px] border border-border/90 bg-card/95 shadow-[0_32px_80px_-20px_rgba(0,0,0,0.45)] backdrop-blur-2xl"
        >
          {/* Search Input Row */}
          <div className="flex items-center gap-2.5 border-b border-border/75 px-4 py-3.5">
            <Search className="h-4 w-4 shrink-0 text-primary" />
            <input
              ref={inputRef}
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="搜索页面、8 款旗舰主题、卡农/萨蒂/月光背景乐、伴学小窗..."
              className="w-full bg-transparent text-sm text-foreground placeholder:text-muted-foreground focus:outline-none"
            />
            <kbd className="hidden shrink-0 rounded-lg border border-border/80 bg-secondary/80 px-1.5 py-0.5 font-mono text-[10px] text-muted-foreground sm:inline-block">
              ESC
            </kbd>
          </div>

          {/* Results */}
          <div className="max-h-[340px] overflow-y-auto p-2">
            {filtered.length === 0 ? (
              <div className="py-10 text-center text-xs text-muted-foreground">
                没有匹配「{query}」的指令，试试输入：极光 / 樱花 / 卡农 / 小窗
              </div>
            ) : (
              <div className="space-y-0.5">
                {filtered.map((item, idx) => {
                  const selected = idx === activeIndex;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onMouseEnter={() => setActiveIndex(idx)}
                      onClick={() => {
                        item.run();
                        onClose();
                      }}
                      className={cn(
                        "flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left transition-all duration-150",
                        selected
                          ? "bg-primary/15 text-foreground shadow-[inset_0_1px_0_rgba(255,255,255,0.2)]"
                          : "text-foreground/85 hover:bg-secondary/65"
                      )}
                    >
                      <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-xl bg-secondary/85">
                        {item.icon}
                      </span>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2 truncate text-[13px] font-medium">
                          <span className="truncate">{item.title}</span>
                          {item.active && (
                            <span className="rounded-full bg-primary/15 px-1.5 py-0.2 text-[10px] font-semibold text-primary">
                              当前
                            </span>
                          )}
                        </div>
                        {item.subtitle && (
                          <div className="truncate text-[11px] text-muted-foreground">
                            {item.subtitle}
                          </div>
                        )}
                      </div>
                      <span className="shrink-0 rounded-md bg-secondary/80 px-1.5 py-0.5 text-[10px] text-muted-foreground">
                        {item.group}
                      </span>
                      {selected && (
                        <CornerDownLeft className="h-3.5 w-3.5 shrink-0 text-primary" />
                      )}
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* Subtle Raycast Footer Bar */}
          <div className="flex items-center justify-between border-t border-border/70 bg-secondary/35 px-4 py-2 text-[10px] text-muted-foreground">
            <span className="inline-flex items-center gap-1">
              <Command className="h-3 w-3 text-primary" />
              <span>LearnOS 快捷指令 · 支持方向键与回车</span>
            </span>
            <span className="font-mono">Ctrl / ⌘ + K</span>
          </div>
        </div>
      </div>
    </Portal>
  );
}
