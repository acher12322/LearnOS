"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import {
  ArrowDown,
  ArrowRight,
  ArrowUp,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Copy,
  Download,
  Plus,
  Timer,
} from "lucide-react";
import type { TaskRecord } from "@shared/index";
import { buildDailySchedule } from "@server/engines/scheduler.engine";
import { useLearnOS } from "@/components/providers/learnos-provider";
import {
  PomodoroTimer,
  type FocusStartRequest,
} from "@/components/focus/pomodoro-timer";
import { CompleteEvidenceModal } from "@/components/focus/complete-evidence-modal";
import { LiquidSegmentedControl } from "@/components/ui/liquid-pill";
import { v02Api } from "@/lib/v02-api";
import { cn } from "@/lib/utils";
import { formatChineseDate, getTodayIso, shiftIsoDate } from "@/lib/calendar";
import { capacityLabel, planCapacity, slotTime } from "@/lib/plan-capacity";
import { emitPetEvent } from "@/lib/pet-events";

export function MobileTerminalView() {
  const {
    notify,
    profile,
    domains,
    tasks: allTasks,
    courses: allCourses,
    setTasks,
  } = useLearnOS();
  const todayIso = useMemo(() => getTodayIso(), []);
  const [selectedDate, setSelectedDate] = useState<string>(todayIso);

  const dayLabel =
    selectedDate === todayIso
      ? "今天"
      : formatChineseDate(selectedDate).split(" · ")[0];

  const schedule = useMemo(
    () => buildDailySchedule(selectedDate, allTasks, allCourses),
    [selectedDate, allTasks, allCourses]
  );

  const searchParams = useSearchParams();
  const focusParamTaskId = searchParams.get("focus");
  const handledFocusParamRef = useRef<string | null>(null);
  const [mobilePanel, setMobilePanel] = useState<"focus" | "tasks">("focus");

  const [quickOpen, setQuickOpen] = useState(false);
  const [title, setTitle] = useState("");
  const [duration, setDuration] = useState(45);
  const [domainId, setDomainId] = useState("");
  const [criterion, setCriterion] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [copied, setCopied] = useState(false);
  const [focusRequest, setFocusRequest] = useState<FocusStartRequest | null>(null);
  const [evidenceTask, setEvidenceTask] = useState<TaskRecord | null>(null);

  const scheduledTasks = schedule?.scheduledTasks ?? [];
  const doneCount = scheduledTasks.filter((s) => s.task.status === "verified").length;
  const load = useMemo(() => profile ? planCapacity(schedule, profile) : null, [schedule, profile]);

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

  const handleQuickCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;
    setSubmitting(true);
    try {
      const created = await v02Api.createTask({
        title: title.trim(),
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
      setCriterion("");
      setQuickOpen(false);
      setTasks((prev) => [...prev, created]);
      notify(`已排入${dayLabel}空档时段`);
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

  const handleClickToggleDone = (task: TaskRecord) => {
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

  const handleDeferNextDay = async (task: TaskRecord) => {
    const nextDate = shiftIsoDate(selectedDate, 1);
    const prevTasks = allTasks;
    setTasks((prev) =>
      prev.map((t) =>
        t.id === task.id ? { ...t, plannedDate: nextDate, pinnedStartTime: null } : t
      )
    );
    try {
      const updated = await v02Api.updateTask(task.id, {
        plannedDate: nextDate,
        pinnedStartTime: null,
      });
      setTasks((prev) => prev.map((t) => (t.id === task.id ? updated : t)));
      notify(`已顺延至 ${nextDate}`);
    } catch (err) {
      setTasks(prevTasks);
      notify(err instanceof Error ? err.message : "顺延失败", "error");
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
      notify("已调整任务执行顺序");
    } catch (err) {
      setTasks(prevTasks);
      notify(err instanceof Error ? err.message : "排序失败", "error");
    }
  };

  // Tasks available to bind to Pomodoro (current day first, then other unfinished tasks)
  const focusCandidateTasks = useMemo(() => {
    const dayIds = new Set(scheduledTasks.map((s) => s.task.id));
    const currentDay = scheduledTasks.map((s) => s.task);
    const others = allTasks.filter(
      (t) => !dayIds.has(t.id) && t.status !== "dropped" && t.status !== "verified"
    );
    return [...currentDay, ...others];
  }, [scheduledTasks, allTasks]);

  const startFocusForTask = (task: TaskRecord) => {
    setMobilePanel("focus");
    setFocusRequest({
      taskId: task.id,
      taskTitle: task.title,
      minutes: Math.min(60, Math.max(15, profile?.focusDefaultMinutes ?? 25)),
      nonce: Date.now(),
    });
    if (typeof window !== "undefined") {
      window.scrollTo({ top: 0, behavior: "smooth" });
    }
  };

  // Auto-start focus when navigated from Mobile Home ("开始专注" -> /mobile?focus=<taskId>)
  useEffect(() => {
    if (!focusParamTaskId || handledFocusParamRef.current === focusParamTaskId) return;
    const match = allTasks.find((t) => t.id === focusParamTaskId);
    if (!match) return;
    handledFocusParamRef.current = focusParamTaskId;
    // Consume this launch request once. Reloading the PWA must resume its
    // persisted deadline, not restart the session from the original link.
    const location = new URL(window.location.href);
    location.searchParams.delete("focus");
    window.history.replaceState(null, "", location.pathname + location.search + location.hash);
    setMobilePanel("focus");
    setFocusRequest({
      taskId: match.id,
      taskTitle: match.title,
      minutes: Math.min(60, Math.max(15, profile?.focusDefaultMinutes ?? 25)),
      nonce: Date.now(),
    });
  }, [focusParamTaskId, allTasks, profile?.focusDefaultMinutes]);

  return (
    <div className="mobile-timer mx-auto max-w-md space-y-3">
      {/* Mobile Single-Screen Focus / Queue Switcher (No Endless Scrolling!) */}
      <div className="md:hidden">
        <LiquidSegmentedControl<"focus" | "tasks">
          fullWidth
          value={mobilePanel}
          onChange={setMobilePanel}
          options={[
            { value: "focus", label: "番茄专注" },
            { value: "tasks", label: `${dayLabel}清单 (${scheduledTasks.length})` },
          ]}
        />
      </div>

      {/* Built-in Pomodoro Focus Timer — Single-Screen Hero on Mobile Focus Tab */}
      <div className={cn("focus-stage", mobilePanel === "tasks" ? "hidden md:block" : "block")}>
        <PomodoroTimer
          variant="mobile"
          tasks={focusCandidateTasks}
          defaultFocusMinutes={profile?.focusDefaultMinutes ?? 25}
          startRequest={focusRequest}
          onMarkTaskDone={(t) => handleClickToggleDone(t)}
        />
      </div>

      {/* Task Queue Section (Hidden on Mobile Focus Tab so Clock Fits in One Screen; Always Visible on Desktop) */}
      <div className={cn("focus-queue space-y-3", mobilePanel === "focus" ? "hidden md:block" : "block")}>
      {/* Header + Date Switcher */}
      <div className="space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <div>
            <h1 className="text-base font-semibold tracking-tight md:text-lg">执行清单</h1>
            <p className="text-xs text-muted-foreground">
              {formatChineseDate(selectedDate)} · 已完成 {doneCount}/{scheduledTasks.length} 项
            </p>
          </div>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => void copyForAgent()}
              className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-lg border border-border bg-card px-2.5 py-1.5 text-xs font-medium hover:bg-secondary"
            >
              {copied ? (
                <Check className="h-3.5 w-3.5 text-primary" />
              ) : (
                <Copy className="h-3.5 w-3.5" />
              )}
              <span>复制</span>
            </button>
            <a
              href={`/api/bridge/reminders?date=${selectedDate}&format=ics`}
              title="导入手机日历提醒"
              className="inline-flex shrink-0 items-center justify-center rounded-lg border border-border bg-card p-1.5 text-muted-foreground hover:text-primary"
            >
              <Download className="h-4 w-4" />
            </a>
            <button
              type="button"
              onClick={() => setQuickOpen((v) => !v)}
              className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-lg bg-primary px-3 py-1.5 text-xs font-medium text-primary-foreground"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>新建</span>
            </button>
          </div>
        </div>

        {/* Date Switcher Strip */}
        <div className="apple-surface flex items-center justify-between gap-1.5 rounded-2xl p-1.5 text-xs">
          <button
            type="button"
            onClick={() => setSelectedDate((d) => shiftIsoDate(d, -1))}
            className="inline-flex items-center gap-0.5 rounded-xl px-2.5 py-1.5 text-muted-foreground hover:bg-secondary hover:text-foreground"
          >
            <ChevronLeft className="h-3.5 w-3.5" />
            <span>前一天</span>
          </button>

          <div className="flex items-center gap-1 rounded-xl bg-secondary/75 p-0.5">
            <button
              type="button"
              onClick={() => setSelectedDate(todayIso)}
              className={cn(
                "rounded-lg px-3 py-1 font-semibold transition-all",
                selectedDate === todayIso
                  ? "bg-card text-primary shadow-sm"
                  : "text-muted-foreground hover:text-foreground"
              )}
            >
              今天
            </button>
            <button
              type="button"
              onClick={() => setSelectedDate(shiftIsoDate(todayIso, 1))}
              className={cn(
                "rounded-lg px-3 py-1 font-semibold transition-all",
                selectedDate === shiftIsoDate(todayIso, 1)
                  ? "bg-card text-primary shadow-sm"
                  : "text-muted-foreground hover:text-foreground"
              )}
            >
              明天
            </button>
          </div>

          <button
            type="button"
            onClick={() => setSelectedDate((d) => shiftIsoDate(d, 1))}
            className="inline-flex items-center gap-0.5 rounded-xl px-2.5 py-1.5 text-muted-foreground hover:bg-secondary hover:text-foreground"
          >
            <span>后一天</span>
            <ChevronRight className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {load && (
        <div className="apple-surface rounded-2xl px-4 py-3 text-xs tabular-nums">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="font-medium">主线容量　{load.plannedMinutes} / {load.capacityMinutes} 分钟</span>
            <span className={load.overloadMinutes ? "text-amber-700 dark:text-amber-300" : "text-primary"}>
              {capacityLabel(load)}
            </span>
          </div>
          <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-secondary">
            <div className={cn("h-full rounded-full transition-all", load.overloadMinutes ? "bg-amber-500" : "bg-primary")}
              style={{ width: `${Math.min(100, 100 * load.plannedMinutes / Math.max(load.capacityMinutes, 1))}%` }} />
          </div>
        </div>
      )}

      {/* Quick Create Form */}
      {quickOpen && (
        <form
          onSubmit={handleQuickCreate}
          className="apple-view-enter space-y-2.5 rounded-xl border border-primary/35 bg-card p-4"
        >
          <input
            type="text"
            required
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder={`输入${dayLabel}任务...`}
            className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm focus:border-primary focus:outline-none"
          />
          <div className="grid grid-cols-2 gap-2 text-xs">
            <select
              value={duration}
              onChange={(e) => setDuration(Number(e.target.value))}
              className="rounded-lg border border-border bg-background px-2.5 py-1.5"
            >
              <option value={25}>25 分钟（1 番茄）</option>
              <option value={30}>30 分钟</option>
              <option value={45}>45 分钟</option>
              <option value={60}>60 分钟</option>
              <option value={90}>90 分钟</option>
            </select>
            {domains.length > 0 ? (
              <select
                value={domainId}
                onChange={(e) => setDomainId(e.target.value)}
                className="rounded-lg border border-border bg-background px-2.5 py-1.5"
              >
                <option value="">不指定方向</option>
                {domains.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.name}
                  </option>
                ))}
              </select>
            ) : (
              <input
                type="text"
                value={criterion}
                onChange={(e) => setCriterion(e.target.value)}
                placeholder="验收标准（可选）"
                className="rounded-lg border border-border bg-background px-2.5 py-1.5"
              />
            )}
          </div>
          {domains.length > 0 && (
            <input
              type="text"
              value={criterion}
              onChange={(e) => setCriterion(e.target.value)}
              placeholder="验收标准（可选）"
              className="w-full rounded-lg border border-border bg-background px-2.5 py-1.5 text-xs"
            />
          )}
          <div className="flex justify-end gap-2 text-xs">
            <button
              type="button"
              onClick={() => setQuickOpen(false)}
              className="rounded-lg border border-border px-3 py-1.5 text-muted-foreground"
            >
              取消
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="rounded-lg bg-primary px-3.5 py-1.5 font-medium text-primary-foreground"
            >
              {submitting ? "排入中" : `排入${dayLabel}`}
            </button>
          </div>
        </form>
      )}

      {/* Task Cards */}
      <div className="space-y-2.5">
        {scheduledTasks.length === 0 ? (
          <div className="rounded-xl border border-dashed border-border bg-card p-8 text-center text-xs text-muted-foreground">
            {dayLabel}暂无任务，可点上方切换「明天」、点右上角「新建」。
          </div>
        ) : (
          scheduledTasks.map((s, idx) => {
            const isDone = s.task.status === "verified";
            return (
              <div
                key={s.task.id}
                className={cn(
                  "queue-task apple-surface apple-card-press space-y-3 rounded-[20px] border-l-[3.5px] p-4",
                  isDone
                    ? "border-l-emerald-500/70 opacity-85"
                    : s.task.isParallel
                      ? "border-l-indigo-500"
                      : "border-l-primary"
                )}
              >
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="inline-flex items-center gap-1.5 font-mono text-primary">
                    <span className="flex h-5 w-5 items-center justify-center rounded-full bg-primary text-[11px] font-semibold text-primary-foreground">
                      {s.order}
                    </span>
                    <Clock className="h-3 w-3" />
                    <span>
                      {slotTime(s)}
                    </span>
                  </span>
                  <div className="flex items-center gap-1 text-muted-foreground">
                    <span className="font-mono">
                      {s.task.estimatedMinutes}m
                      {s.task.actualMinutes > 0 && ` · 已专 ${s.task.actualMinutes}m`}
                    </span>
                    <button
                      type="button"
                      disabled={idx === 0}
                      onClick={() => void handleMoveTask(idx, -1)}
                      aria-label="上移任务"
                      className="rounded p-1 hover:bg-secondary disabled:opacity-25"
                    >
                      <ArrowUp className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      disabled={idx === scheduledTasks.length - 1}
                      onClick={() => void handleMoveTask(idx, 1)}
                      aria-label="下移任务"
                      className="rounded p-1 hover:bg-secondary disabled:opacity-25"
                    >
                      <ArrowDown className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>

                <div
                  className={cn(
                    "text-sm font-medium leading-snug",
                    isDone && "line-through text-muted-foreground"
                  )}
                >
                  {s.task.title}
                </div>

                {s.task.acceptanceCriteria.length > 0 && (
                  <ul className="space-y-1 text-xs text-muted-foreground">
                    {s.task.acceptanceCriteria.map((c, i) => (
                      <li key={i} className="flex items-start gap-1.5">
                        <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-primary/80" />
                        <span>{c}</span>
                      </li>
                    ))}
                  </ul>
                )}

                {s.task.evidenceNote && (
                  <div className="rounded-lg bg-secondary/55 px-2.5 py-1.5 text-xs text-muted-foreground">
                    验收备注：{s.task.evidenceNote}
                  </div>
                )}

                <div className="flex items-center gap-2 pt-0.5">
                  {!isDone && (
                    <button
                      type="button"
                      onClick={() => startFocusForTask(s.task)}
                      className="inline-flex shrink-0 items-center gap-1 rounded-xl border border-primary/35 bg-accent/80 px-3 py-2 text-xs font-semibold text-accent-foreground hover:bg-accent"
                    >
                      <Timer className="h-3.5 w-3.5 text-primary" />
                      <span>专注</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => handleClickToggleDone(s.task)}
                    className={cn(
                      "flex-1 rounded-xl py-2 text-xs font-semibold transition",
                      isDone
                        ? "border border-border bg-background text-muted-foreground"
                        : "learnos-hero-pill text-primary-foreground"
                    )}
                  >
                    {isDone ? "已验收完成（点此撤销）" : "验收完成 ✓"}
                  </button>
                  {!isDone && (
                    <button
                      type="button"
                      onClick={() => void handleDeferNextDay(s.task)}
                      title="顺延至次日"
                      className="inline-flex shrink-0 items-center gap-0.5 rounded-xl border border-border bg-background/85 px-2.5 py-2 text-xs font-medium text-muted-foreground hover:text-foreground"
                    >
                      <span>顺延</span>
                      <ArrowRight className="h-3 w-3" />
                    </button>
                  )}
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* Evidence Completion Modal */}
      </div>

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
