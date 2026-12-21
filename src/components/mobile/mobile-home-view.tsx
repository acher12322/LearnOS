"use client";

import React, { useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import {
  AlertTriangle,
  ArrowDown,
  ArrowRight,
  ArrowUp,
  BookOpen,
  CalendarClock,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Copy,
  Download,
  Monitor,
  Plus,
  Sparkles,
  Timer,
  Trash2,
  X,
} from "lucide-react";
import {
  SCHEDULE_BLOCK_KIND_LABELS,
  type TaskRecord,
} from "@shared/index";
import { PlanSummary } from "@/components/overview/plan-summary";
import { DAILY_TASK_CATEGORIES } from "@/lib/task-category";
import {
  formatMinutesHHMM,
  getNowBlockProgressPct,
  timelineSlot,
} from "@/components/overview/timeline-slot";
import { buildDailySchedule } from "@server/engines/scheduler.engine";
import { useLearnOS } from "@/components/providers/learnos-provider";
import { CompleteEvidenceModal } from "@/components/focus/complete-evidence-modal";
import {
  PomodoroTimer,
  type FocusStartRequest,
} from "@/components/focus/pomodoro-timer";
import { unlockClockAudio } from "@/lib/clock-audio";
import { LiquidSegmentedControl } from "@/components/ui/liquid-pill";
import { Portal } from "@/components/ui/portal";
import { v02Api } from "@/lib/v02-api";
import { cn, DOMAIN_COLOR_STYLES, formatMinutesToHours } from "@/lib/utils";
import { slotTime } from "@/lib/plan-capacity";
import {
  formatChineseDate,
  getCurrentWeekDays,
  getTodayIso,
  shiftIsoDate,
} from "@/lib/calendar";
import {
  computeWeeklyExecutionStats,
  getAttentionTasks,
} from "@/lib/task-stats";
import { emitPetEvent } from "@/lib/pet-events";

type MobileSubTab = "tasks" | "timeline" | "insights";

const DURATION_PRESETS = [25, 30, 45, 60, 90] as const;

export function MobileHomeView({ onStandbyChange }: { onStandbyChange?: (open: boolean) => void }) {
  const query = useSearchParams();
  const {
    notify,
    profile,
    domains,
    goalsFlat,
    courses: allCourses,
    tasks: allTasks,
    setTasks,
  } = useLearnOS();

  const todayIso = useMemo(() => getTodayIso(), []);
  const requested = query.get("date") ?? "";
  const focusOpenParam = query.get("focus") === "open";
  const initialDate =
    /^\d{4}-\d{2}-\d{2}$/.test(requested) && shiftIsoDate(requested, 0) === requested
      ? requested
      : todayIso;

  const pomodoroRef = useRef<HTMLDivElement | null>(null);
  const [focusRequest, setFocusRequest] = useState<FocusStartRequest | null>(null);
  const [selectedDate, setSelectedDate] = useState<string>(initialDate);
  const [subTab, setSubTab] = useState<MobileSubTab>("tasks");
  const [taskFilter, setTaskFilter] = useState<"todo" | "all" | "done" | "parallel">("all");
  const [sheetOpen, setSheetOpen] = useState(false);
  const [evidenceTask, setEvidenceTask] = useState<TaskRecord | null>(null);
  const [expandedTaskId, setExpandedTaskId] = useState<string | null>(null);

  // Quick-add bottom sheet state
  const [title, setTitle] = useState("");
  const [duration, setDuration] = useState(45);
  const [category, setCategory] = useState("");
  const [isParallel, setIsParallel] = useState(false);
  const [domainId, setDomainId] = useState("");
  const [criterion, setCriterion] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [copied, setCopied] = useState(false);
  const [nowMinutes, setNowMinutes] = useState<number | undefined>(undefined);

  React.useEffect(() => {
    const syncNow = () => {
      const d = new Date();
      setNowMinutes(d.getHours() * 60 + d.getMinutes());
    };
    syncNow();
    const timer = window.setInterval(syncNow, 30000);
    return () => window.clearInterval(timer);
  }, []);

  const dayLabel =
    selectedDate === todayIso ? "今天" : formatChineseDate(selectedDate).split(" · ")[0];
  const tomorrowIso = useMemo(() => shiftIsoDate(todayIso, 1), [todayIso]);

  const domainMap = useMemo(() => new Map(domains.map((d) => [d.id, d])), [domains]);
  const goalDomainMap = useMemo(() => new Map(goalsFlat.map((g) => [g.id, g.domainId])), [goalsFlat]);

  const schedule = useMemo(
    () => buildDailySchedule(selectedDate, allTasks, allCourses),
    [selectedDate, allTasks, allCourses]
  );

  const scheduledTasks = schedule.scheduledTasks;
  const doneCount = scheduledTasks.filter((s) => s.task.status === "verified").length;
  const todoCount = scheduledTasks.length - doneCount;
  React.useEffect(() => {
    setTaskFilter("all");
    setExpandedTaskId(null);
  }, [selectedDate]);

  const filteredTasks = useMemo(() => {
    if (taskFilter === "parallel") return scheduledTasks.filter((s) => s.task.isParallel);
    if (taskFilter === "todo") return scheduledTasks.filter((s) => s.task.status !== "verified");
    if (taskFilter === "done") return scheduledTasks.filter((s) => s.task.status === "verified");
    return scheduledTasks;
  }, [scheduledTasks, taskFilter]);

  const weekDays = useMemo(() => getCurrentWeekDays(selectedDate), [selectedDate]);
  const weeklyStats = useMemo(
    () => computeWeeklyExecutionStats(allTasks, weekDays, todayIso),
    [allTasks, weekDays, todayIso]
  );
  const attention = useMemo(() => getAttentionTasks(allTasks, todayIso), [allTasks, todayIso]);

  const handleQuickCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;
    setSubmitting(true);
    try {
      const created = await v02Api.createTask({
        title: title.trim(),
        isParallel,
        tags: category ? [category] : [],
        plannedDate: selectedDate,
        estimatedMinutes: duration,
        acceptanceCriteria: criterion.trim() ? [criterion.trim()] : [],
        taskType: "input",
        priority: 2,
        domainId: domainId || null,
        goalId: null,
        pinnedStartTime: null,
        deadlineAt: null,
        status: "draft",
        source: "user",
      });
      setTitle("");
      setTaskFilter("all");
      setIsParallel(false);
      setCategory("");
      setCriterion("");
      setSheetOpen(false);
      setTasks((prev) => [...prev, created]);
      setSubTab("tasks");
      notify(`已排入${dayLabel}空档`);
    } catch (err) {
      notify(err instanceof Error ? err.message : "添加失败", "error");
    } finally {
      setSubmitting(false);
    }
  };

  const commitTaskCompletion = async (
    task: TaskRecord,
    nextStatus: "verified" | "draft",
    extra?: { actualMinutes?: number; evidenceNote?: string }
  ) => {
    const prevTask = task;
    const optimistic: TaskRecord = {
      ...task,
      status: nextStatus,
      ...(extra?.actualMinutes !== undefined ? { actualMinutes: extra.actualMinutes } : {}),
      ...(extra?.evidenceNote !== undefined ? { evidenceNote: extra.evidenceNote } : {}),
    };
    setTasks((prev) => prev.map((t) => (t.id === task.id ? optimistic : t)));
    try {
      const updated = await v02Api.updateTask(task.id, {
        status: nextStatus,
        ...(extra?.actualMinutes !== undefined ? { actualMinutes: extra.actualMinutes } : {}),
        ...(extra?.evidenceNote !== undefined ? { evidenceNote: extra.evidenceNote } : {}),
      });
      setTasks((prev) => prev.map((t) => (t.id === task.id ? updated : t)));
      if (nextStatus === "verified") emitPetEvent("celebrate", task.title);
    } catch (err) {
      setTasks((prev) => prev.map((t) => (t.id === task.id ? prevTask : t)));
      notify(err instanceof Error ? err.message : "更新失败", "error");
    }
  };

  const startFocusForTask = (task: TaskRecord) => {
    unlockClockAudio();
    setFocusRequest({
      taskId: task.id,
      taskTitle: task.title,
      minutes: Math.min(60, Math.max(15, profile?.focusDefaultMinutes ?? 25)),
      nonce: Date.now(),
    });
    pomodoroRef.current?.scrollIntoView({
      behavior: "smooth",
      block: "nearest",
    });
  };

  const handleToggleDone = (task: TaskRecord) => {
    if (task.status === "verified") {
      void commitTaskCompletion(task, "draft");
      return;
    }
    if (profile?.supervisionConfig?.requireEvidenceForCompletion) {
      setEvidenceTask(task);
      return;
    }
    void commitTaskCompletion(task, "verified");
  };

  const handleMoveToDate = async (task: TaskRecord, targetDate: string, label: string) => {
    const prevTasks = allTasks;
    setTasks((prev) =>
      prev.map((t) =>
        t.id === task.id ? { ...t, plannedDate: targetDate, pinnedStartTime: null } : t
      )
    );
    try {
      const updated = await v02Api.updateTask(task.id, {
        plannedDate: targetDate,
        pinnedStartTime: null,
      });
      setTasks((prev) => prev.map((t) => (t.id === task.id ? updated : t)));
      notify(`已调整至${label}`);
    } catch (err) {
      setTasks(prevTasks);
      notify(err instanceof Error ? err.message : "改期失败", "error");
    }
  };

  const handleMoveTask = async (index: number, direction: -1 | 1) => {
    const list = [...scheduledTasks];
    const targetIdx = index + direction;
    if (targetIdx < 0 || targetIdx >= list.length) return;
    const [moved] = list.splice(index, 1);
    list.splice(targetIdx, 0, moved);
    const orderedIds = list.map((s) => s.task.id);
    const orderMap = new Map(orderedIds.map((id, i) => [id, i]));
    const prevTasks = allTasks;
    setTasks((prev) =>
      prev.map((t) => (orderMap.has(t.id) ? { ...t, sortOrder: orderMap.get(t.id)! } : t))
    );
    try {
      await v02Api.reorderTasks(selectedDate, orderedIds);
      notify("已调整顺序");
    } catch (err) {
      setTasks(prevTasks);
      notify(err instanceof Error ? err.message : "排序失败", "error");
    }
  };

  const handleDeleteTask = async (task: TaskRecord) => {
    const prevTasks = allTasks;
    setTasks((prev) => prev.filter((t) => t.id !== task.id));
    try {
      await v02Api.deleteTask(task.id);
      notify("已删除任务");
    } catch (err) {
      setTasks(prevTasks);
      notify(err instanceof Error ? err.message : "删除失败", "error");
    }
  };

  const copyForAgent = async () => {
    const lines = [
      `【LearnOS ${selectedDate} ${dayLabel}排期】`,
      ...(scheduledTasks.length
        ? scheduledTasks.map(
            (s) =>
              `${s.order}. ${slotTime(s)} ${s.task.isParallel ? "[并行] " : ""}${s.task.title}` +
              (s.task.status === "verified" ? " [已完成]" : "")
          )
        : [`${dayLabel}暂无排入任务`]),
    ].join("\n");
    try {
      await navigator.clipboard.writeText(lines);
      setCopied(true);
      notify(`已复制${dayLabel}排期`);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      notify("复制失败", "error");
    }
  };

  return (
    <div className="mobile-plan mx-auto max-w-lg space-y-3">
      <div className="plan-heading flex items-center justify-between gap-2">
        <div className="min-w-0">
          <h1 className="text-[22px] font-semibold leading-tight tracking-tight">
            {selectedDate === todayIso ? "今日排期" : selectedDate === tomorrowIso ? "明日排期" : "当日排期"}
          </h1>
          <p className="mt-1 text-xs text-muted-foreground">{formatChineseDate(selectedDate)}</p>
        </div>
        <div className="flex items-center gap-2">
          <div className="apple-surface flex items-center rounded-full">
            <button type="button" onClick={() => setSelectedDate((d) => shiftIsoDate(d, -1))}
              aria-label="前一天" className="grid h-11 w-11 place-items-center text-muted-foreground">
              <ChevronLeft className="h-4 w-4" />
            </button>
            <button type="button" onClick={() => setSelectedDate(selectedDate === todayIso ? tomorrowIso : todayIso)}
              className="h-11 min-w-11 text-[13px] font-semibold text-primary">
              {selectedDate === todayIso ? "明天" : "今天"}
            </button>
            <button type="button" onClick={() => setSelectedDate((d) => shiftIsoDate(d, 1))}
              aria-label="后一天" className="grid h-11 w-11 place-items-center text-muted-foreground">
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>
          <button type="button" onClick={() => setSheetOpen(true)} aria-label="新建任务"
            className="grid h-11 w-11 place-items-center rounded-full bg-primary text-primary-foreground shadow-md">
            <Plus className="h-5 w-5" />
          </button>
        </div>
      </div>

      <PlanSummary schedule={schedule} profile={profile} parallelOnly={subTab === "tasks" && taskFilter === "parallel"}
        onParallel={() => {
          setTaskFilter(subTab === "tasks" && taskFilter === "parallel" ? "all" : "parallel");
          setSubTab("tasks");
        }} />

      {/* Expandable Luxury Pomodoro Clock Right on Home Page */}
      <div ref={pomodoroRef} className="scroll-mt-16">
        <PomodoroTimer
          onStandbyChange={onStandbyChange}
          variant="expandable"
          defaultExpanded={focusOpenParam}
          tasks={allTasks.filter((t) => t.status !== "dropped")}
          defaultFocusMinutes={profile?.focusDefaultMinutes ?? 25}
          startRequest={focusRequest}
          onMarkTaskDone={handleToggleDone}
        />
      </div>

      {/* Single-Screen Sub-View Switcher (Eliminates Endless Vertical Scrolling!) */}
      <LiquidSegmentedControl<MobileSubTab>
        fullWidth
        ariaLabel="排期视图"
        itemClassName="min-h-11 text-sm"
        value={subTab}
        onChange={setSubTab}
        options={[
          {
            value: "tasks",
            label: `任务${todoCount > 0 ? ` (${todoCount})` : ""}`,
          },
          {
            value: "timeline",
            label: `日程${schedule.courses.length > 0 ? ` · ${schedule.courses.length}项` : ""}`,
          },
          {
            value: "insights",
            label: `回顾${attention.combined.length > 0 ? ` · ${attention.combined.length}` : ""}`,
          },
        ]}
      />

      {/* ==================== TAB 1: TASKS ==================== */}
      {subTab === "tasks" && (
        <div className="space-y-2.5">
          {scheduledTasks.length > 0 && (
            <div className="flex flex-wrap items-center justify-between gap-1 text-xs">
              <div className="flex items-center gap-1">
                {(
                  [
                    { key: "all", label: `全部 ${scheduledTasks.length}` },
                    { key: "todo", label: `待办 ${todoCount}` },
                    { key: "done", label: `已完成 ${doneCount}` },
                  ] as const
                ).map((item) => (
                  <button
                    key={item.key}
                    type="button"
                    onClick={() => setTaskFilter(item.key)}
                    aria-pressed={item.key === taskFilter}
                    className={cn(
                      "min-h-11 rounded-2xl px-2.5 font-medium transition",
                      taskFilter === item.key
                        ? "bg-primary/15 text-primary"
                        : "text-muted-foreground hover:text-foreground"
                    )}
                  >
                    {item.label}
                  </button>
                ))}
              </div>
              <span className="tabular-nums text-muted-foreground">
                {taskFilter === "parallel" ? "仅显示并行" : `主线 ${scheduledTasks.filter((s) => !s.task.isParallel).length} 项`}
              </span>
            </div>
          )}

          {filteredTasks.length === 0 ? (
            <div className="empty-tasks apple-surface rounded-[22px] px-5 py-9 text-center">
              <Sparkles className="mx-auto h-6 w-6 text-primary/70" />
              <p className="mt-2.5 text-sm font-medium text-foreground">
                {scheduledTasks.length === 0
                  ? `${dayLabel}还没有排入任务`
                  : taskFilter === "parallel" ? "当天没有并行任务" : taskFilter === "todo"
                    ? `${dayLabel}所有任务都已完成啦`
                    : `${dayLabel}还没有已验收任务`}
              </p>
              <p className="mt-1 text-xs text-muted-foreground">
                {scheduledTasks.length === 0
                  ? "点右上角 ＋ 添加任务"
                  : "切到「全部」可查看当天完整清单"}
              </p>
              {scheduledTasks.length === 0 && (
                <button
                  type="button"
                  onClick={() => setSheetOpen(true)}
                  className="learnos-hero-pill mt-4 inline-flex items-center gap-1.5 rounded-full px-4 py-2 text-xs font-semibold text-primary-foreground"
                >
                  <Plus className="h-3.5 w-3.5" />
                  <span>给{dayLabel}添一项任务</span>
                </button>
              )}
            </div>
          ) : (
            <div className="task-stack space-y-2.5">
              {filteredTasks.map((s) => {
                const isDone = s.task.status === "verified";
                const idx = scheduledTasks.findIndex((item) => item.task.id === s.task.id);
                const firstUndoneId = scheduledTasks.find((item) => item.task.status !== "verified")?.task.id;
                const isNextUp = !isDone && s.task.id === firstUndoneId;
                const resolvedDomainId =
                  s.task.domainId ?? (s.task.goalId ? goalDomainMap.get(s.task.goalId) ?? null : null);
                const domain = resolvedDomainId ? domainMap.get(resolvedDomainId) : null;
                const domainStyle = domain
                  ? DOMAIN_COLOR_STYLES[domain.colorToken] ?? DOMAIN_COLOR_STYLES.blue
                  : null;
                const isExpanded = expandedTaskId === s.task.id;

                return (
                  <article
                    key={s.task.id} data-parallel={s.task.isParallel} data-next={isNextUp} id={"task-" + s.task.id}
                    className={cn(
                      "apple-surface relative rounded-[18px] py-3 pl-3 pr-3.5 transition-colors",
                      isDone
                        ? "border-emerald-500/15"
                        : isNextUp
                          ? "ring-1 ring-primary/25"
                          : s.task.isParallel
                            ? "border-primary/20"
                            : ""
                    )}
                  >
                    <div className="flex items-start gap-2.5">
                      <button
                        type="button"
                        onClick={() => handleToggleDone(s.task)}
                        aria-label={(isDone ? "取消完成 " : "完成任务 ") + s.task.title}
                        aria-pressed={isDone}
                        className={cn(
                          "relative mt-0.5 flex h-[22px] w-[22px] shrink-0 after:absolute after:-inset-3 items-center justify-center rounded-full border-2 transition active:scale-90",
                          isDone
                            ? "border-emerald-500 bg-emerald-500 text-white"
                            : "border-primary/45 bg-background hover:border-primary"
                        )}
                      >
                        {isDone && <Check className="h-3 w-3 stroke-[3]" />}
                      </button>

                      <div
                        className="min-w-0 flex-1 cursor-pointer pl-0.5"
                        role="button" tabIndex={0} aria-expanded={isExpanded}
                        onKeyDown={(e) => {
                          if (e.key === "Enter" || e.key === " ") { e.preventDefault(); setExpandedTaskId(isExpanded ? null : s.task.id); }
                        }}
                        onClick={() => setExpandedTaskId(isExpanded ? null : s.task.id)}
                      >
                        <div className="flex flex-wrap items-center justify-between gap-1.5 text-xs">
                          <span className="inline-flex items-center gap-1 font-medium tabular-nums text-primary">
                            <Clock className="h-3 w-3 opacity-80" />
                            <span>
                              {slotTime(s)}
                            </span>
                            <span className="text-muted-foreground">· {s.task.estimatedMinutes}m</span>
                          </span>
                          {s.task.isParallel && (
                            <span className="rounded-full bg-primary/10 px-2 py-0.5 text-[11px] font-semibold text-primary">并行</span>
                          )}
                          {domain && domainStyle && (
                            <span
                              className={cn(
                                "truncate rounded-full px-2 py-0.5 text-[10px] font-medium",
                                domainStyle.badge
                              )}
                            >
                              {domain.name}
                            </span>
                          )}
                        </div>

                        <h2
                          className={cn(
                            "mt-1 text-[15px] font-semibold leading-snug tracking-[-0.01em] [overflow-wrap:anywhere]",
                            isDone && "text-muted-foreground line-through"
                          )}
                        >
                          {s.task.title}
                        </h2>

                        {s.task.isParallel && s.task.parallelWith && (
                          <p className="mt-1 break-words text-xs text-muted-foreground">与「{s.task.parallelWith}」同时进行</p>
                        )}
                        {s.task.acceptanceCriteria.length > 0 && (
                          <p className="mt-1 flex items-start gap-1 text-[11.5px] leading-relaxed text-muted-foreground">
                            <CheckCircle2 className="mt-0.5 h-3 w-3 shrink-0 text-primary/70" />
                            <span className="line-clamp-2">{s.task.acceptanceCriteria[0]}</span>
                          </p>
                        )}
                      </div>
                    </div>

                    {/* Calm Commercial Action Row: Only the #1 Next-Up Task Uses Primary Solid Emphasis */}
                    {!isDone && (isNextUp || isExpanded) && (
                      <div className="task-start mt-2.5 flex items-center gap-2 pl-8">
                        <button
                          type="button"
                          onClick={() => startFocusForTask(s.task)}
                          className={cn(
                            "inline-flex min-h-11 items-center gap-1.5 rounded-2xl px-4 text-sm font-semibold transition active:scale-95",
                            isNextUp
                              ? "bg-primary text-primary-foreground shadow-[0_6px_16px_-6px_hsl(var(--primary)/0.55)]"
                              : "bg-primary/10 text-primary hover:bg-primary/15"
                          )}
                        >
                          <Timer className="h-3.5 w-3.5" />
                          <span>{isNextUp ? "开始专注" : "专注"}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            void handleMoveToDate(
                              s.task,
                              shiftIsoDate(selectedDate, 1),
                              shiftIsoDate(selectedDate, 1)
                            )
                          }
                          disabled={s.task.isPlanLocked}
                          className="ml-auto inline-flex min-h-11 items-center gap-0.5 rounded-xl px-2 py-1 text-xs font-medium disabled:opacity-60 text-muted-foreground hover:bg-secondary/70 hover:text-foreground active:scale-95"
                        >
                          <span>{s.task.isPlanLocked ? "已锁定" : selectedDate === todayIso ? "顺延明天" : "顺延一天"}</span>
                          <ArrowRight className="h-3 w-3" />
                        </button>
                      </div>
                    )}

                    {/* Expanded Secondary Controls (Reorder & Delete, hidden by default for clean density) */}
                    {isExpanded && (
                      <div className="mt-2.5 flex flex-wrap items-center justify-between border-t border-border/60 pt-2 pl-7 text-[11px] text-muted-foreground">
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            disabled={s.task.isPlanLocked || idx <= 0}
                            onClick={() => void handleMoveTask(idx, -1)}
                            className="inline-flex items-center gap-0.5 rounded-lg bg-secondary/70 px-2 py-1 disabled:opacity-35"
                          >
                            <ArrowUp className="h-3 w-3" />
                            <span>上移</span>
                          </button>
                          <button
                            type="button"
                            disabled={s.task.isPlanLocked || idx < 0 || idx >= scheduledTasks.length - 1}
                            onClick={() => void handleMoveTask(idx, 1)}
                            className="inline-flex items-center gap-0.5 rounded-lg bg-secondary/70 px-2 py-1 disabled:opacity-35"
                          >
                            <ArrowDown className="h-3 w-3" />
                            <span>下移</span>
                          </button>
                        </div>
                        <button
                          type="button"
                          disabled={s.task.isPlanLocked}
                          onClick={() => void handleDeleteTask(s.task)}
                          className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-destructive hover:bg-destructive/10"
                        >
                          <Trash2 className="h-3 w-3" />
                          <span>删除</span>
                        </button>
                      </div>
                    )}
                  </article>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* ==================== TAB 2: TIMELINE (Schedule + Courses + Free Slots) ==================== */}
      {subTab === "timeline" && (
        <div className="space-y-2">
          <div className="flex items-center justify-between px-1 text-[11px] text-muted-foreground">
            <span>
              固定课表/安排 <strong className="font-semibold tabular-nums text-foreground">{schedule.courses.length}</strong> 项
            </span>
            <span>
              日历空档 <strong className="font-semibold tabular-nums text-primary">{formatMinutesToHours(schedule.summary.remainingFreeMinutes)}</strong>
            </span>
          </div>

          {schedule.timelineBlocks.length === 0 ? (
            <div className="apple-surface rounded-[22px] px-5 py-8 text-center text-xs text-muted-foreground">
              {dayLabel}暂无固定课表或排期时段
            </div>
          ) : (
            <div className="space-y-2">
              {schedule.timelineBlocks.map((block) => {
                const liveNow = selectedDate === todayIso ? nowMinutes : undefined;
                const slot = timelineSlot(block, liveNow);
                const nowPct = getNowBlockProgressPct(block, liveNow);
                const nowBeam =
                  nowPct !== null && liveNow !== undefined ? (
                    <div
                      aria-label={`当前时间 ${formatMinutesHHMM(liveNow)}`}
                      className="now-laser-line pointer-events-none absolute inset-x-1.5 z-20 flex items-center"
                      style={{ top: `${nowPct}%` }}
                    >
                      <span className="now-laser-badge">NOW {formatMinutesHHMM(liveNow)}</span>
                      <span className="now-laser-dot" />
                      <span className="now-laser-beam" />
                    </div>
                  ) : null;

                if (block.kind === "course") {
                  const kindLabel =
                    SCHEDULE_BLOCK_KIND_LABELS[block.slotKind ?? "course"] ?? "固定安排";
                  return (
                    <div
                      key={block.id} {...slot}
                      className="apple-surface relative flex items-center gap-3 rounded-2xl border-l-[3px] border-l-slate-400/80 px-3.5 py-2.5"
                    >
                      {nowBeam}
                      <div className="w-[68px] shrink-0 text-[11px] font-medium tabular-nums text-muted-foreground">
                        <div>{block.startTime}</div>
                        <div className="opacity-75">{block.endTime}</div>
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5">
                          <BookOpen className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
                          <span className="truncate text-xs font-semibold text-foreground">
                            {block.courseName}
                          </span>
                        </div>
                        <div className="mt-0.5 text-[11px] text-muted-foreground">
                          {kindLabel}
                          {block.location ? ` · ${block.location}` : ""}
                        </div>
                      </div>
                    </div>
                  );
                }

                if (block.kind === "task") {
                  const t = block.scheduled.task;
                  const isDone = t.status === "verified";
                  return (
                    <div
                      key={block.id} {...slot}
                      className={cn(
                        "apple-surface relative flex items-center gap-3 rounded-2xl border-l-[3px] px-3.5 py-2.5",
                        isDone ? "border-l-emerald-500/75 opacity-80" : "border-l-primary"
                      )}
                    >
                      {nowBeam}
                      <div className="w-[68px] shrink-0 text-[11px] font-semibold tabular-nums text-primary">
                        {block.scheduled.matchQuality === "overflow" ? "待重排" : <>
                          <div>{block.startTime}</div>
                          <div className="opacity-75">{block.endTime}</div>
                        </>}
                      </div>
                      <div className="min-w-0 flex-1">
                        <div
                          className={cn(
                            "truncate text-xs font-semibold",
                            isDone && "text-muted-foreground line-through"
                          )}
                        >
                          {t.title}
                        </div>
                        <div className="mt-0.5 text-[11px] text-muted-foreground">
                          预计 {t.estimatedMinutes} 分钟{isDone ? " · 已完成" : ""}
                        </div>
                      </div>
                      {!isDone && (
                        <button
                          type="button"
                          onClick={() => startFocusForTask(t)}
                          className="relative z-30 shrink-0 rounded-xl bg-primary/12 px-2.5 py-1.5 text-[11px] font-semibold text-primary active:scale-95"
                        >
                          专注
                        </button>
                      )}
                    </div>
                  );
                }

                return (
                  <div
                    key={block.id} {...slot}
                    className="relative flex items-center justify-between rounded-xl border border-dashed border-border/80 bg-secondary/35 px-3.5 py-2 text-[11px] text-muted-foreground"
                  >
                    {nowBeam}
                    <span className="tabular-nums">
                      {block.startTime} - {block.endTime}
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <CalendarClock className="h-3 w-3" />
                      <span>空闲 {block.minutes} 分钟</span>
                    </span>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* ==================== TAB 3: INSIGHTS (Weekly Stats + Overdue + Quick Tools) ==================== */}
      {subTab === "insights" && (
        <div className="space-y-3">
          {/* Compact 2x2 Bento Summary */}
          <div className="grid grid-cols-2 gap-2.5">
            <div className="apple-surface rounded-2xl p-3.5">
              <div className="text-[11px] text-muted-foreground">本周完成率</div>
              <div className="mt-1 text-xl font-bold tabular-nums text-primary">
                {weeklyStats.weekCompletionPct}%
              </div>
              <div className="mt-0.5 text-[11px] text-muted-foreground">
                已完成 {weeklyStats.weekVerified}/{weeklyStats.weekTotal} 项
              </div>
            </div>
            <div className="apple-surface rounded-2xl p-3.5">
              <div className="text-[11px] text-muted-foreground">本周学习（含估算）</div>
              <div className="mt-1 text-xl font-bold tabular-nums text-foreground">
                {formatMinutesToHours(weeklyStats.weekStudiedMinutes)}
              </div>
              <div className="mt-0.5 text-[11px] text-muted-foreground">
                总累计 {formatMinutesToHours(weeklyStats.totalStudiedMinutes)}
              </div>
            </div>
          </div>

          {/* Overdue / Deferred Attention Queue */}
          {attention.combined.length > 0 && (
            <div className="apple-surface space-y-2 rounded-2xl border border-amber-500/30 p-3.5">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-amber-700 dark:text-amber-300">
                <AlertTriangle className="h-3.5 w-3.5" />
                <span>需处理的逾期 / 顺延任务（{attention.combined.length}）</span>
              </div>
              <div className="space-y-2">
                {attention.combined.slice(0, 6).map(({ task, isOverdue }) => (
                  <div
                    key={task.id}
                    className="flex items-center justify-between gap-2 rounded-xl bg-secondary/55 px-3 py-2 text-xs"
                  >
                    <div className="min-w-0">
                      <div className="truncate font-medium text-foreground">{task.title}</div>
                      <div className="font-mono text-[10px] text-muted-foreground">
                        原定 {task.plannedDate} {isOverdue ? "· 已逾期" : "· 已顺延"}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => void handleMoveToDate(task, todayIso, "今天")}
                      className="shrink-0 rounded-lg bg-primary px-2.5 py-1 text-[11px] font-semibold text-primary-foreground"
                    >
                      移到今天
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Quick Action Utilities */}
          <div className="apple-surface space-y-2 rounded-2xl p-3.5">
            <div className="text-xs font-semibold text-foreground">快捷工具</div>
            <div className="grid grid-cols-2 gap-2 text-xs">
              <button
                type="button"
                onClick={() => void copyForAgent()}
                className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-border bg-background/80 px-3 py-2.5 font-medium hover:bg-secondary"
              >
                {copied ? <Check className="h-3.5 w-3.5 text-primary" /> : <Copy className="h-3.5 w-3.5" />}
                <span>复制排期</span>
              </button>
              <a
                href={`/api/bridge/reminders?date=${selectedDate}&format=ics`}
                className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-border bg-background/80 px-3 py-2.5 font-medium hover:bg-secondary"
              >
                <Download className="h-3.5 w-3.5" />
                <span>导出手机日历</span>
              </a>
            </div>
            <Link
              href="/?view=desktop"
              className="flex items-center justify-center gap-1.5 rounded-xl border border-dashed border-border/80 py-2 text-[11px] text-muted-foreground hover:border-primary/40 hover:text-foreground"
            >
              <Monitor className="h-3.5 w-3.5" />
              <span>切到桌面完整视图（用于导入课表 / 批量管理）</span>
            </Link>
          </div>
        </div>
      )}

      {/* Native Bottom Sheet Quick-Add Drawer */}
      {sheetOpen && (
        <Portal lockScroll>
          <div
            className="apple-backdrop-enter fixed inset-0 z-[100] flex items-end justify-center bg-black/45 backdrop-blur-sm"
            onClick={() => setSheetOpen(false)}
          >
            <form
              onSubmit={handleQuickCreate}
              onClick={(e) => e.stopPropagation()}
              role="dialog" aria-modal="true" aria-label="新建任务"
              className="mobile-sheet apple-modal-enter max-h-[92dvh] w-full max-w-md space-y-3.5 overflow-y-auto overscroll-contain rounded-t-[28px] border-t border-border bg-card p-5 pb-[calc(1.5rem+env(safe-area-inset-bottom))] shadow-2xl"
            >
              <div className="mx-auto h-1 w-10 rounded-full bg-border" />
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-semibold">新建{dayLabel}任务</h3>
                <button
                  type="button"
                  aria-label="关闭新建"
                  onClick={() => setSheetOpen(false)}
                  className="rounded-lg p-1 text-muted-foreground hover:bg-secondary"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <input
                type="text"
                required
                autoFocus
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="准备学什么？例如：统计学第三章习题..."
                className="w-full rounded-xl border border-border bg-background px-3.5 py-2.5 text-sm focus:border-primary focus:outline-none"
              />

              {/* One-tap Duration Chips */}
              <div className="space-y-1.5">
                <div className="text-[11px] font-medium text-muted-foreground">预计时长</div>
                <div className="grid grid-cols-5 gap-1.5">
                  {DURATION_PRESETS.map((mins) => (
                    <button
                      key={mins}
                      type="button"
                      onClick={() => setDuration(mins)}
                      className={cn(
                        "rounded-xl py-1.5 font-mono text-xs font-semibold transition",
                        duration === mins
                          ? "bg-primary text-primary-foreground shadow-sm"
                          : "bg-secondary/75 text-muted-foreground hover:text-foreground"
                      )}
                    >
                      {mins}m
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-1 gap-2 text-xs">
                <select aria-label="任务类别" className="rounded-xl border border-border bg-background px-3 py-2"
                  value={category} onChange={(e) => setCategory(e.target.value)}>
                  <option value="">不指定类别</option>
                  {DAILY_TASK_CATEGORIES.map((label) => <option key={label} value={label}>{label}</option>)}
                </select>
                <label className="flex min-h-11 cursor-pointer items-center gap-2 text-sm">
                  <input type="checkbox" className="h-5 w-5 accent-primary"
                    checked={isParallel} onChange={(e) => setIsParallel(e.target.checked)} />
                  并行任务 <span className="text-xs text-muted-foreground">不占主线容量</span>
                </label>
                {domains.length > 0 && (
                  <select
                    value={domainId}
                    onChange={(e) => setDomainId(e.target.value)}
                    className="rounded-xl border border-border bg-background px-3 py-2"
                  >
                    <option value="">不指定学习方向</option>
                    {domains.map((d) => (
                      <option key={d.id} value={d.id}>
                        {d.name}
                      </option>
                    ))}
                  </select>
                )}
                <input
                  type="text"
                  value={criterion}
                  onChange={(e) => setCriterion(e.target.value)}
                  placeholder="验收标准（可选，如：完成 10 道题并订正）"
                  className="rounded-xl border border-border bg-background px-3 py-2"
                />
              </div>

              <button
                type="submit"
                disabled={submitting}
                className="learnos-hero-pill h-11 w-full rounded-2xl text-sm font-semibold text-primary-foreground disabled:opacity-60"
              >
                {submitting ? "正在智能避课排入…" : `智能排入${dayLabel}空档`}
              </button>
            </form>
          </div>
        </Portal>
      )}

      {/* Completion Evidence Modal */}
      <CompleteEvidenceModal
        task={evidenceTask}
        onClose={() => setEvidenceTask(null)}
        onConfirm={async ({ task, actualMinutes, evidenceNote }) => {
          await commitTaskCompletion(task, "verified", { actualMinutes, evidenceNote });
          notify("任务已验收完成");
        }}
      />
    </div>
  );
}
