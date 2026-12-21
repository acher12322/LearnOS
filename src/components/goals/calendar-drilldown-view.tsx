"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import {
  Calendar as CalendarIcon,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Circle,
  ListTree,
  Plus,
  Trash2,
  X,
} from "lucide-react";
import {
  DOMAIN_COLORS,
  GOAL_LEVEL_LABELS,
  GOAL_LEVEL_ORDER,
  type DomainColor,
  type GoalLevel,
  type GoalStatus,
  type GoalTreeNode,
  type LearningDomain,
  type TaskRecord,
} from "@shared/index";
import { useLearnOS } from "@/components/providers/learnos-provider";
import { GoalEditorDrawer } from "./goal-editor-drawer";
import { TaskDetailModal } from "./task-detail-modal";
import { LiquidSegmentedControl } from "@/components/ui/liquid-pill";
import { Portal } from "@/components/ui/portal";
import {
  cn,
  DOMAIN_COLOR_STYLES,
  formatMinutesToHours,
  GOAL_LEVEL_BADGE_STYLES,
} from "@/lib/utils";
import {
  getTodayIso,
  getWeeksOfMonth,
  parseIsoParts,
  type WeekBucket,
} from "@/lib/calendar";
import {
  filterCalendarExecutionTasks,
  summarizeYearExecutionTasks,
} from "@/lib/task-stats";
import { emitPetEvent } from "@/lib/pet-events";
import { v02Api } from "@/lib/v02-api";

const MONTHS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12];

interface CalendarDrilldownProps {
  onSwitchToOutline: () => void;
}

export function CalendarDrilldownView({ onSwitchToOutline }: CalendarDrilldownProps) {
  const searchParams = useSearchParams();
  const {
    domains,
    tasks, setTasks,
    goalsFlat,
    createDomain,
    deleteDomain,
    createGoal,
    updateGoal,
    deleteGoal,
    notify,
  } = useLearnOS();

  const todayIso = useMemo(() => getTodayIso(), []);
  const todayParts = useMemo(
    () => parseIsoParts(todayIso) ?? { year: 2026, month: 12, day: 15 },
    [todayIso]
  );

  const [domainId, setDomainId] = useState<string>("all");
  const [year, setYear] = useState<number>(todayParts.year);
  const [selectedMonth, setSelectedMonth] = useState<number | null>(null);
  const [selectedWeekIndex, setSelectedWeekIndex] = useState<number | null>(null);

  // Inline Add Domain + Cascade Delete Confirmation
  const [addDomainOpen, setAddDomainOpen] = useState(false);
  const [newDomainName, setNewDomainName] = useState("");
  const [newDomainColor, setNewDomainColor] = useState<DomainColor>("teal");
  const [confirmDeleteDomain, setConfirmDeleteDomain] = useState<{
    domain: LearningDomain;
    goalCount: number;
  } | null>(null);
  const [deletingDomain, setDeletingDomain] = useState(false);

  // Modals / Drawers / Quick Add
  const [detailGoalId, setDetailGoalId] = useState<string | null>(null);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [editingGoal, setEditingGoal] = useState<GoalTreeNode | null>(null);
  const [presetParent, setPresetParent] = useState<GoalTreeNode | null>(null);
  const [duration, setDuration] = useState(60);
  const [quickAddDate, setQuickAddDate] = useState<string | null>(null);
  const [quickAddLevel, setQuickAddLevel] = useState<GoalLevel>("day");
  const [quickTitle, setQuickTitle] = useState("");
  const [quickAdding, setQuickAdding] = useState(false);
  const quickAddRef = useRef<HTMLFormElement | null>(null);

  useEffect(() => {
    if (quickAddDate) {
      quickAddRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" });
    }
  }, [quickAddDate]);

  useEffect(() => {
    const d = searchParams.get("domain");
    if (d) setDomainId(d);
    const m = searchParams.get("month");
    if (m && Number(m) >= 1 && Number(m) <= 12) {
      setSelectedMonth(Number(m));
      setSelectedWeekIndex(null);
    }
  }, [searchParams]);

  const domainMap = useMemo(() => new Map(domains.map((d) => [d.id, d])), [domains]);
  const detailGoal = useMemo(
    () => goalsFlat.find((g) => g.id === detailGoalId) ?? null,
    [goalsFlat, detailGoalId]
  );

  const macroScopedGoals = useMemo(() => {
    if (domainId === "all") return goalsFlat;
    return goalsFlat.filter((g) => g.domainId === domainId);
  }, [goalsFlat, domainId]);

  const yearlyDirectionGoals = useMemo(() => {
    return macroScopedGoals.filter((g) => {
      if (
        g.level === "long_term" ||
        g.level === "year" ||
        g.level === "semester" ||
        g.level === "quarter"
      ) {
        const p = parseIsoParts(g.targetDate);
        return !p || p.year === year;
      }
      return false;
    });
  }, [macroScopedGoals, year]);

  // Execution tasks keep their own identity. Never persist synthetic goal records.
  const execution = useMemo(
    () => filterCalendarExecutionTasks(tasks, goalsFlat, domainId),
    [tasks, goalsFlat, domainId]
  );
  const verified = (list: TaskRecord[]) => list.filter((t) => t.status === "verified").length;

  const toggleTaskDoneInline = async (task: TaskRecord) => {
    const prevStatus = task.status;
    const nextStatus = prevStatus === "verified" ? "draft" : "verified";
    setTasks((prev) =>
      prev.map((t) => (t.id === task.id ? { ...t, status: nextStatus } : t))
    );
    try {
      const updated = await v02Api.updateTask(task.id, { status: nextStatus });
      setTasks((prev) => prev.map((t) => (t.id === task.id ? updated : t)));
      if (nextStatus === "verified") emitPetEvent("celebrate", task.title);
    } catch (err) {
      setTasks((prev) =>
        prev.map((t) => (t.id === task.id ? { ...t, status: prevStatus } : t))
      );
      notify(err instanceof Error ? err.message : "任务状态更新失败", "error");
    }
  };

  const taskLink = (t: TaskRecord) => (
    <Link
      key={"task-" + t.id}
      href={`/?date=${t.plannedDate}&task=${t.id}`}
      title={`${t.title}（${t.estimatedMinutes} 分钟）`}
      className={cn(
        "block rounded-lg border-l-2 bg-accent/80 px-2 py-1.5 text-xs leading-5 break-words transition hover:bg-accent hover:shadow-sm",
        t.status === "verified"
          ? "border-l-emerald-500 line-through text-muted-foreground opacity-75"
          : "border-l-primary text-foreground"
      )}
    >
      {t.status === "verified" ? "✓ " : ""}
      {t.title} · <span className="whitespace-nowrap font-mono text-[11px] opacity-80">{t.estimatedMinutes} 分钟</span>
    </Link>
  );

  const yearSummary = useMemo(
    () => summarizeYearExecutionTasks(execution, year),
    [execution, year]
  );
  const {
    yearTasks,
    verifiedCount: yearVerifiedCount,
    plannedMinutes: yearPlannedMinutes,
    studiedMinutes: yearStudiedMinutes,
    completionPct: yearCompletionPct,
    monthlyCounts: counts,
    peakMonthCount: peak,
  } = yearSummary;
  const goalsByMonth = useMemo(() => {
    const map = new Map<number, GoalTreeNode[]>();
    for (const m of MONTHS) map.set(m, []);
    for (const g of macroScopedGoals) {
      const p = parseIsoParts(g.targetDate);
      if (p && p.year === year) {
        map.get(p.month)!.push(g);
      }
    }
    return map;
  }, [macroScopedGoals, year]);

  const monthWeeks: WeekBucket[] = useMemo(() => {
    if (!selectedMonth) return [];
    return getWeeksOfMonth(year, selectedMonth);
  }, [year, selectedMonth]);

  const activeWeek: WeekBucket | null = useMemo(() => {
    if (!selectedMonth || !selectedWeekIndex) return null;
    return monthWeeks.find((w) => w.weekIndex === selectedWeekIndex) ?? null;
  }, [selectedMonth, selectedWeekIndex, monthWeeks]);

  const goalsOnDateMacro = (iso: string) =>
    macroScopedGoals.filter((g) => g.targetDate === iso);

  const goalsOnDateUnified = (iso: string) =>
    goalsFlat.filter((g) => g.targetDate === iso);

  const goalsInWeekMacro = (wk: WeekBucket) =>
    macroScopedGoals.filter(
      (g) => g.targetDate && g.targetDate >= wk.startIso && g.targetDate <= wk.endIso
    );

  const monthLevelGoals = useMemo(() => {
    if (!selectedMonth) return [];
    return (goalsByMonth.get(selectedMonth) ?? []).filter(
      (g) => g.level === "month" || g.level === "semester" || g.level === "quarter"
    );
  }, [goalsByMonth, selectedMonth]);

  const handleSaveDrawer = async (payload: {
    id?: string;
    domainId: string;
    parentId: string | null;
    level: GoalLevel;
    title: string;
    expectedOutcome: string;
    acceptanceCriteria: string[];
    targetDate: string | null;
    progressPct: number;
    status: GoalStatus;
  }) => {
    try {
      if (payload.id) {
        const { id, ...rest } = payload;
        await updateGoal(id, rest);
      } else {
        const { id: _unused, ...rest } = payload;
        await createGoal({ ...rest, linkedProjectId: null });
      }
    } catch (err) {
      notify(err instanceof Error ? err.message : "保存失败", "error");
      throw err;
    }
  };

  const handleQuickAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (quickAdding || !quickTitle.trim() || !quickAddDate) return;
    if (quickAddLevel === "day") {
      const safeMinutes = Math.min(
        360,
        Math.max(15, Number.isFinite(duration) && duration > 0 ? Math.round(duration) : 60)
      );
      setQuickAdding(true);
      try {
        const created = await v02Api.createTask({
          title: quickTitle.trim(),
          plannedDate: quickAddDate,
          estimatedMinutes: safeMinutes,
          energyLevel: "deep",
          pinnedStartTime: null,
          acceptanceCriteria: [],
          taskType: "output",
          priority: 2,
          domainId: domainId === "all" ? null : domainId,
          goalId: null,
          deadlineAt: null,
          status: "draft",
          source: "user",
        });
        setTasks((prev) => [...prev.filter((t) => t.id !== created.id), created]);
        setQuickTitle("");
        setQuickAddDate(null);
        notify("已排入 " + quickAddDate + "，总览和日历已更新");
      } catch (err) {
        notify(err instanceof Error ? err.message : "添加任务失败", "error");
      } finally {
        setQuickAdding(false);
      }
      return;
    }
    const targetDomainId = domainId !== "all" ? domainId : domains[0]?.id;
    if (!quickTitle.trim() || !targetDomainId || !quickAddDate) {
      notify("请先保留至少一个规划方向并填写内容", "error");
      return;
    }
    setQuickAdding(true);
    try {
      await createGoal({
        domainId: targetDomainId,
        parentId: null,
        level: quickAddLevel,
        title: quickTitle.trim(),
        expectedOutcome: "",
        acceptanceCriteria: [],
        targetDate: quickAddDate,
        progressPct: 0,
        linkedProjectId: null,
        status: "active",
      });
      setQuickTitle("");
      setQuickAddDate(null);
    } catch (err) {
      notify(err instanceof Error ? err.message : "添加失败", "error");
    } finally {
      setQuickAdding(false);
    }
  };

  const handleCreateDomainInline = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newDomainName.trim()) return;
    try {
      await createDomain({
        name: newDomainName.trim(),
        description: "",
        priority: 4,
        colorToken: newDomainColor,
      });
      setNewDomainName("");
      setAddDomainOpen(false);
    } catch (err) {
      notify(err instanceof Error ? err.message : "添加失败", "error");
    }
  };

  const requestDeleteDomain = (e: React.MouseEvent, d: LearningDomain) => {
    e.stopPropagation();
    const linked = goalsFlat.filter((g) => g.domainId === d.id);
    if (linked.length === 0) {
      void deleteDomain(d.id)
        .then(() => {
          if (domainId === d.id) setDomainId("all");
        })
        .catch((err) => notify(err instanceof Error ? err.message : "删除失败", "error"));
      return;
    }
    setConfirmDeleteDomain({ domain: d, goalCount: linked.length });
  };

  const executeCascadeDeleteDomain = async () => {
    if (!confirmDeleteDomain) return;
    setDeletingDomain(true);
    try {
      const target = confirmDeleteDomain.domain;
      // Delete deepest child goals first so referential integrity stays clean
      const linked = goalsFlat
        .filter((g) => g.domainId === target.id)
        .sort((a, b) => GOAL_LEVEL_ORDER[b.level] - GOAL_LEVEL_ORDER[a.level]);
      for (const g of linked) {
        await deleteGoal(g.id);
      }
      await deleteDomain(target.id);
      if (domainId === target.id) setDomainId("all");
      setConfirmDeleteDomain(null);
    } catch (err) {
      notify(err instanceof Error ? err.message : "删除方向失败", "error");
    } finally {
      setDeletingDomain(false);
    }
  };

  const handleDeleteSingleGoal = async (e: React.MouseEvent, g: GoalTreeNode) => {
    e.stopPropagation();
    try {
      await deleteGoal(g.id);
    } catch (err) {
      notify(err instanceof Error ? err.message : "请先删除该目标下的子目标", "error");
    }
  };

  const toggleDoneInline = async (e: React.MouseEvent, g: GoalTreeNode) => {
    e.stopPropagation();
    const nextDone = g.status !== "completed";
    try {
      await updateGoal(g.id, {
        status: nextDone ? "completed" : "active",
        progressPct: nextDone ? 100 : Math.min(g.progressPct, 50),
      });
    } catch (err) {
      notify(err instanceof Error ? err.message : "更新失败", "error");
    }
  };

  const renderTaskPill = (g: GoalTreeNode) => {
    const dom = domainMap.get(g.domainId);
    const dStyle = dom ? DOMAIN_COLOR_STYLES[dom.colorToken] : DOMAIN_COLOR_STYLES.slate;
    const isDone = g.status === "completed";

    return (
      <div
        key={g.id}
        onClick={() => setDetailGoalId(g.id)}
        className="group flex cursor-pointer items-start gap-2 rounded-lg border border-border bg-background/80 px-2.5 py-2 text-xs transition hover:border-primary/40 hover:bg-card"
      >
        <button
          type="button"
          onClick={(e) => void toggleDoneInline(e, g)}
          className="mt-0.5 shrink-0 text-muted-foreground hover:text-primary"
        >
          {isDone ? (
            <CheckCircle2 className="h-3.5 w-3.5 text-primary" />
          ) : (
            <Circle className="h-3.5 w-3.5" />
          )}
        </button>
        <div className="min-w-0 flex-1">
          <div
            className={cn(
              "font-medium leading-snug",
              isDone && "line-through text-muted-foreground"
            )}
          >
            {g.title}
          </div>
          <div className="mt-1 flex items-center gap-1.5 text-[10px] text-muted-foreground">
            <span className={cn("h-1.5 w-1.5 rounded-full", dStyle.dot)} />
            <span>{GOAL_LEVEL_LABELS[g.level]}</span>
            <span className="font-mono">{g.progressPct}%</span>
          </div>
        </div>
        <button
          type="button"
          onClick={(e) => void handleDeleteSingleGoal(e, g)}
          title="删除"
          className="shrink-0 rounded p-0.5 text-muted-foreground/60 opacity-0 transition hover:text-destructive group-hover:opacity-100"
        >
          <Trash2 className="h-3 w-3" />
        </button>
      </div>
    );
  };

  return (
    <div className="study-calendar space-y-5">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold tracking-tight">规划日历</h1>
          <p className="mt-0.5 text-xs text-muted-foreground">
            按大类查看年、月计划。点任务查看当天，点日期旁的 ＋ 排任务。
          </p>
        </div>

        <div className="flex items-center gap-2">
          <LiquidSegmentedControl
            ariaLabel="切换日历与大纲视图"
            value="calendar"
            onChange={(next) => {
              if (next === "outline") onSwitchToOutline();
            }}
            options={[
              {
                value: "calendar",
                label: (
                  <span className="inline-flex items-center gap-1">
                    <CalendarIcon className="h-3.5 w-3.5" />
                    <span>日历</span>
                  </span>
                ),
              },
              {
                value: "outline",
                label: (
                  <span className="inline-flex items-center gap-1">
                    <ListTree className="h-3.5 w-3.5" />
                    <span>大纲</span>
                  </span>
                ),
              },
            ]}
            className="rounded-xl border border-border/80 bg-card/80 p-0.5 text-xs"
            indicatorClassName="rounded-lg bg-accent shadow-sm"
            itemClassName="rounded-lg px-2.5 py-1"
            activeItemClassName="text-accent-foreground font-semibold"
          />

          <button
            onClick={() => {
              setEditingGoal(null);
              setPresetParent(null);
              setDrawerOpen(true);
            }}
            className="learnos-hero-pill inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-xl px-3.5 py-2 text-xs font-semibold text-primary-foreground"
          >
            <Plus className="h-3.5 w-3.5" />
            <span>新建目标</span>
          </button>
        </div>
      </div>

      {/* Directly Editable Top-Level Planning Categories (with Direct × Delete & + Add!) */}
      {!activeWeek && (
        <div className="space-y-2">
          <div className="no-scrollbar -mx-1 flex flex-nowrap items-center gap-1.5 overflow-x-auto px-1 pb-0.5 sm:mx-0 sm:flex-wrap sm:overflow-visible sm:px-0 sm:pb-0">
            <button
              onClick={() => setDomainId("all")}
              className={cn(
                "shrink-0 rounded-full border px-3 py-1 text-xs font-medium transition",
                domainId === "all"
                  ? "border-primary bg-primary text-primary-foreground"
                  : "border-border bg-card text-muted-foreground hover:text-foreground"
              )}
            >
              全部
            </button>

            {domains.map((d) => {
              const st = DOMAIN_COLOR_STYLES[d.colorToken] ?? DOMAIN_COLOR_STYLES.teal;
              const active = domainId === d.id;
              return (
                <div
                  key={d.id}
                  onClick={() => setDomainId(d.id)}
                  className={cn(
                    "inline-flex shrink-0 cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-full border py-1 pl-3 pr-1.5 text-xs font-medium transition",
                    active
                      ? "border-primary bg-accent text-accent-foreground"
                      : "border-border bg-card text-muted-foreground hover:text-foreground"
                  )}
                >
                  <span className={cn("h-2 w-2 rounded-full", st.dot)} />
                  <span>{d.name}</span>
                  <button
                    type="button"
                    onClick={(e) => requestDeleteDomain(e, d)}
                    title={`删除「${d.name}」`}
                    className="ml-0.5 rounded-full p-0.5 text-muted-foreground/70 transition hover:bg-destructive/15 hover:text-destructive"
                  >
                    <X className="h-3 w-3" />
                  </button>
                </div>
              );
            })}

            <button
              type="button"
              onClick={() => setAddDomainOpen((v) => !v)}
              className="inline-flex shrink-0 items-center gap-1 rounded-full border border-dashed border-border px-2.5 py-1 text-xs text-muted-foreground transition hover:border-primary/50 hover:text-primary"
            >
              <Plus className="h-3 w-3" />
              <span>新增大类</span>
            </button>
          </div>

          {addDomainOpen && (
            <form
              onSubmit={handleCreateDomainInline}
              className="flex flex-wrap items-center gap-2 rounded-xl border border-primary/40 bg-card p-2.5 text-xs"
            >
              <input
                type="text"
                autoFocus
                required
                value={newDomainName}
                onChange={(e) => setNewDomainName(e.target.value)}
                placeholder="输入自己的规划大类（如：学业 / 科研 / 个人项目）..."
                className="h-8 min-w-[200px] flex-1 rounded-lg border border-border bg-background px-2.5 text-xs focus:border-primary focus:outline-none"
              />
              <div className="flex items-center gap-1.5">
                {DOMAIN_COLORS.map((c) => (
                  <button
                    key={c}
                    type="button"
                    onClick={() => setNewDomainColor(c)}
                    className={cn(
                      "flex h-5 w-5 items-center justify-center rounded-full border",
                      newDomainColor === c ? "border-foreground scale-110" : "border-border"
                    )}
                  >
                    <span className={cn("h-3 w-3 rounded-full", DOMAIN_COLOR_STYLES[c].dot)} />
                  </button>
                ))}
              </div>
              <button
                type="button"
                onClick={() => setAddDomainOpen(false)}
                className="rounded-lg border border-border px-2.5 py-1 text-muted-foreground"
              >
                取消
              </button>
              <button
                type="submit"
                className="rounded-lg bg-primary px-3 py-1 font-medium text-primary-foreground"
              >
                添加
              </button>
            </form>
          )}
        </div>
      )}

      {/* Breadcrumb Bar */}
      <div className="apple-surface flex flex-wrap items-center justify-between gap-2 rounded-2xl px-4 py-2.5 text-xs">
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            onClick={() => {
              setSelectedMonth(null);
              setSelectedWeekIndex(null);
            }}
            className={cn(
              "rounded px-2 py-1 font-medium transition",
              selectedMonth === null
                ? "bg-accent text-accent-foreground"
                : "text-muted-foreground hover:bg-secondary hover:text-foreground"
            )}
          >
            {year} 年度
          </button>

          {selectedMonth !== null && (
            <>
              <ChevronRight className="h-3.5 w-3.5 text-muted-foreground" />
              <button
                onClick={() => setSelectedWeekIndex(null)}
                className={cn(
                  "rounded px-2 py-1 font-medium transition",
                  selectedWeekIndex === null
                    ? "bg-accent text-accent-foreground"
                    : "text-muted-foreground hover:bg-secondary hover:text-foreground"
                )}
              >
                {selectedMonth} 月
              </button>
            </>
          )}

          {activeWeek && (
            <>
              <ChevronRight className="h-3.5 w-3.5 text-muted-foreground" />
              <span className="rounded bg-accent px-2 py-1 font-medium text-accent-foreground">
                {activeWeek.label}
              </span>
            </>
          )}
        </div>

        <div className="flex items-center gap-1">
          <button
            onClick={() => setYear((y) => y - 1)}
            className="rounded p-1 text-muted-foreground hover:bg-secondary hover:text-foreground"
          >
            <ChevronLeft className="h-4 w-4" />
          </button>
          <span className="px-1.5 font-mono font-semibold">{year}</span>
          <button
            onClick={() => setYear((y) => y + 1)}
            className="rounded p-1 text-muted-foreground hover:bg-secondary hover:text-foreground"
          >
            <ChevronRight className="h-4 w-4" />
          </button>
        </div>
      </div>

      {/* Inline Quick Add Bar */}
      {quickAddDate && (
        <form
          ref={quickAddRef}
          onSubmit={handleQuickAdd}
          className="flex flex-wrap items-center gap-2 rounded-xl border border-primary/40 bg-card p-3 text-xs shadow-sm"
        >
          <span className="rounded bg-accent px-2 py-1 font-mono font-medium text-accent-foreground">
            {quickAddDate}
          </span>
          {quickAddLevel === "day" && (
            <label className="inline-flex items-center gap-1 text-muted-foreground">
              <span>时长</span>
              <input
                className="w-16 rounded-lg border border-border bg-background px-2 py-1 font-mono text-xs text-foreground"
                type="number"
                min={15}
                max={360}
                required
                value={duration || ""}
                onChange={(e) => setDuration(Number(e.target.value))}
              />
              <span>分钟</span>
            </label>
          )}
          <input
            type="text"
            autoFocus
            required
            value={quickTitle}
            onChange={(e) => setQuickTitle(e.target.value)}
            placeholder={quickAddLevel === "day" ? "输入执行任务" : "输入年度目标"}
            className="min-w-[200px] flex-1 rounded-lg border border-border bg-background px-3 py-1.5 text-xs focus:border-primary focus:outline-none"
          />
          <button
            type="button"
            onClick={() => setQuickAddDate(null)}
            className="rounded-lg border border-border px-2.5 py-1.5 text-muted-foreground"
          >
            取消
          </button>
          <button
            type="submit"
            disabled={quickAdding}
            className="rounded-lg bg-primary px-3 py-1.5 font-medium text-primary-foreground"
          >
            确定
          </button>
        </form>
      )}

      {/* LEVEL 1: YEAR CALENDAR (12 MONTHS) */}
      {selectedMonth === null && (
        <div key={`year-${year}-${domainId}`} className="apple-view-enter space-y-5">
          {yearlyDirectionGoals.length > 0 && (
            <section className="space-y-2">
              <div className="flex items-center justify-between">
                <h2 className="text-xs font-semibold text-muted-foreground">{year} 年度规划</h2>
                <button
                  onClick={() => {
                    setQuickAddLevel("year");
                    setQuickAddDate(`${year}-12-31`);
                  }}
                  className="text-xs text-primary hover:underline"
                >
                  + 年度目标
                </button>
              </div>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                {yearlyDirectionGoals.map((g) => {
                  const dom = domainMap.get(g.domainId);
                  const dStyle = dom
                    ? DOMAIN_COLOR_STYLES[dom.colorToken]
                    : DOMAIN_COLOR_STYLES.slate;
                  return (
                    <div
                      key={g.id}
                      onClick={() => setDetailGoalId(g.id)}
                      className="group flex cursor-pointer items-center justify-between gap-2 rounded-xl border border-border bg-card px-3.5 py-2.5 text-xs transition hover:border-primary/40"
                    >
                      <div className="flex min-w-0 items-center gap-2">
                        <span className={cn("h-2 w-2 shrink-0 rounded-full", dStyle.dot)} />
                        <span
                          className={cn(
                            "shrink-0 rounded border px-1.5 py-0.5 text-[10px]",
                            GOAL_LEVEL_BADGE_STYLES[g.level]
                          )}
                        >
                          {GOAL_LEVEL_LABELS[g.level]}
                        </span>
                        <span className="truncate font-medium">{g.title}</span>
                      </div>
                      <div className="flex shrink-0 items-center gap-2">
                        <span className="font-mono text-primary">{g.progressPct}%</span>
                        <button
                          type="button"
                          onClick={(e) => void handleDeleteSingleGoal(e, g)}
                          title="删除此规划"
                          className="rounded p-1 text-muted-foreground/60 transition hover:bg-destructive/10 hover:text-destructive"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>
          )}

          <div className="calendar-year apple-surface rounded-[22px] p-5 text-sm">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <strong className="text-[15px] font-semibold tracking-tight">{year} 年执行进度</strong>
                <span className="rounded-full bg-primary/15 px-2.5 py-0.5 font-mono text-xs font-semibold text-primary">
                  {yearCompletionPct}%
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                <span className="rounded-full bg-card/85 px-2.5 py-1 shadow-sm">
                  已完成{" "}
                  <strong className="font-mono text-foreground">
                    {yearVerifiedCount}/{yearTasks.length}
                  </strong>
                </span>
                <span className="rounded-full bg-card/85 px-2.5 py-1 shadow-sm">
                  计划{" "}
                  <strong className="font-mono text-foreground">
                    {yearPlannedMinutes} 分钟
                  </strong>
                </span>
                <span className="rounded-full bg-card/85 px-2.5 py-1 shadow-sm">
                  累计学习{" "}
                  <strong className="font-mono text-foreground">
                    {formatMinutesToHours(yearStudiedMinutes)}
                  </strong>
                </span>
              </div>
            </div>
            <div className="mt-4 flex h-[74px] items-end gap-1 sm:gap-2" aria-label="每月任务数量">
              {MONTHS.map((m) => {
                const count = counts[m - 1];
                const isCur = year === todayParts.year && m === todayParts.month;
                return (
                  <button
                    type="button"
                    key={m}
                    onClick={() => {
                      setSelectedMonth(m);
                      setSelectedWeekIndex(null);
                    }}
                    className={cn(
                      "group flex h-full min-w-0 flex-1 flex-col items-center justify-end whitespace-nowrap rounded-xl px-0 py-1 text-center text-[11px] sm:text-xs transition hover:bg-card/80",
                      isCur ? "font-semibold text-primary" : "text-muted-foreground"
                    )}
                    title={`${m} 月 · ${count} 项任务`}
                  >
                    {count > 0 && (
                      <span className="mb-1 font-mono text-[10px] font-semibold leading-none text-primary">
                        {count}
                      </span>
                    )}
                    <span
                      className={cn(
                        "mb-1.5 block w-full max-w-[34px] rounded-md transition-all group-hover:brightness-105",
                        count > 0
                          ? "learnos-bar-grad-v shadow-sm"
                          : "bg-border/70"
                      )}
                      style={{
                        height: count > 0 ? Math.max(8, Math.round((36 * count) / peak)) : 4,
                      }}
                    />
                    <span>
                      {m}
                      <span className="hidden sm:inline">月</span>
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
          <div className="calendar-months grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
            {MONTHS.map((m) => {
              const items = goalsByMonth.get(m) ?? [];
              const monthTasks = execution.filter((t) =>
                t.plannedDate.startsWith(year + "-" + String(m).padStart(2, "0") + "-")
              );
              const completed = verified(monthTasks);
              const doneCount = items.filter((g) => g.status === "completed").length;
              const avg = monthTasks.length
                ? Math.round((completed * 100) / monthTasks.length)
                : items.length
                  ? Math.round(items.reduce((acc, g) => acc + g.progressPct, 0) / items.length)
                  : 0;
              const isCurrentMonth = year === todayParts.year && m === todayParts.month;
              const preview = items.find((g) => g.level === "month") ?? items[0];
              const hasAny = monthTasks.length > 0 || items.length > 0;

              return (
                <button
                  key={m}
                  data-current={isCurrentMonth}
                  data-empty={!hasAny}
                  type="button"
                  onClick={() => {
                    setSelectedMonth(m);
                    setSelectedWeekIndex(null);
                  }}
                  className={cn(
                    "apple-card-press flex flex-col justify-between rounded-[20px] border p-4 text-left transition hover:border-primary/50",
                    isCurrentMonth
                      ? "apple-surface border-primary/55 ring-1 ring-primary/20"
                      : hasAny
                        ? "apple-surface border-border"
                        : "border-border/65 bg-card/65 opacity-80 hover:bg-card hover:opacity-100"
                  )}
                >
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between gap-1">
                      <span className="text-sm font-semibold">
                        {m} 月
                        {isCurrentMonth && (
                          <span className="ml-1.5 rounded-full bg-primary/15 px-2 py-0.5 text-[10px] font-semibold text-primary">
                            本月
                          </span>
                        )}
                      </span>
                      <span
                        className={cn(
                          "font-mono text-xs",
                          hasAny ? "font-semibold text-primary" : "text-muted-foreground/80"
                        )}
                      >
                        {monthTasks.length === 0 && items.length > 0
                          ? `${items.length} 项目标`
                          : `${monthTasks.length} 项任务`}
                      </span>
                    </div>
                    {monthTasks.length > 0 ? (
                      <div className="space-y-0.5 text-xs text-muted-foreground">
                        <p className="line-clamp-1 font-medium text-foreground/85">{monthTasks[0].title}</p>
                        {monthTasks[1] ? (
                          <p className="line-clamp-1">
                            {monthTasks[1].title}
                            {monthTasks.length > 2 ? ` 等 ${monthTasks.length} 项` : ""}
                          </p>
                        ) : (
                          preview && <p className="line-clamp-1">目标：{preview.title}</p>
                        )}
                      </div>
                    ) : (
                      <p className="line-clamp-2 text-xs text-muted-foreground/80">
                        {preview?.title ?? "暂无排期"}
                      </p>
                    )}
                  </div>

                  <div className="mt-3.5 space-y-1.5">
                    <div className="h-1.5 w-full overflow-hidden rounded-full bg-secondary">
                      <div
                        className="learnos-bar-grad h-full rounded-full"
                        style={{ width: `${avg}%` }}
                      />
                    </div>
                    <div className="flex justify-between gap-1 font-mono text-[11px] text-muted-foreground">
                      <span>
                        {monthTasks.length
                          ? `完成 ${completed}/${monthTasks.length}`
                          : `目标 ${doneCount}/${items.length}`}
                      </span>
                      {monthTasks.length > 0 && items.length > 0 && (
                        <span>目标 {doneCount}/{items.length}</span>
                      )}
                      <span>{avg}%</span>
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* LEVEL 2: MONTH VIEW (WEEKS) */}
      {selectedMonth !== null && selectedWeekIndex === null && (
        <div key={`month-${year}-${selectedMonth}-${domainId}`} className="apple-view-enter space-y-4">
          {monthLevelGoals.length > 0 && (
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              {monthLevelGoals.map((g) => renderTaskPill(g))}
            </div>
          )}

          <div className="space-y-3">
            {monthWeeks.map((wk) => {
              const wkItems = goalsInWeekMacro(wk);
              const weekTasks = execution.filter(t => t.plannedDate >= wk.startIso && t.plannedDate <= wk.endIso);
              const done = wkItems.filter((g) => g.status === "completed").length;
              const isThisWeek = todayIso >= wk.startIso && todayIso <= wk.endIso;

              return (
                <div
                  key={wk.weekIndex}
                  data-this-week={isThisWeek}
                  className={cn(
                    "apple-surface rounded-[20px] p-4",
                    isThisWeek && "border-primary/45 ring-1 ring-primary/15"
                  )}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2 pb-3">
                    <button
                      type="button"
                      onClick={() => setSelectedWeekIndex(wk.weekIndex)}
                      className="flex items-center gap-2 text-left hover:text-primary"
                    >
                      <span className="text-sm font-semibold">{wk.label}</span>
                      {isThisWeek && (
                        <span className="rounded bg-accent px-1.5 py-0.5 text-[10px] text-accent-foreground">
                          本周
                        </span>
                      )}
                    </button>

                    <div className="flex items-center gap-2 text-xs">
                      <span className="font-mono text-muted-foreground">
                        任务 {verified(weekTasks)}/{weekTasks.length}{wkItems.length > 0 && ` · 目标 ${done}/${wkItems.length}`}
                      </span>
                      <button
                        type="button"
                        onClick={() => setSelectedWeekIndex(wk.weekIndex)}
                        className="rounded-md bg-secondary px-2.5 py-1 text-[11px] font-medium hover:opacity-90"
                      >
                        每日视图 →
                      </button>
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-7">
                    {wk.days.map((d) => {
                      const dayItems = goalsOnDateMacro(d.iso);
                      const entries = weekTasks.filter(t => t.plannedDate === d.iso);
                      const isToday = d.iso === todayIso;
                      return (
                        <div
                          key={d.iso}
                          data-today={isToday}
                          data-occupied={entries.length > 0 || dayItems.length > 0}
                          className={cn(
                            "rounded-lg border p-2 text-xs",
                            isToday
                              ? "border-primary bg-accent/40"
                              : "border-border bg-background/60"
                          )}
                        >
                          <div className="mb-1.5 flex items-center justify-between text-xs">
                            <span className={cn("font-medium", isToday && "text-primary")}>
                              {d.weekdayLabel} {d.dayNum}
                            </span>
                            <button
                              type="button"
                              title={`在 ${d.iso} 添加任务`}
                              onClick={() => {
                                setQuickAddLevel("day");
                                setQuickAddDate(d.iso);
                              }}
                              className="rounded px-1 text-muted-foreground hover:bg-secondary hover:text-primary"
                            >
                              +
                            </button>
                          </div>
                          {entries.length > 0 && (
                            <div className="space-y-1">
                              {entries.slice(0, 2).map(taskLink)}
                              {entries.length > 2 && (
                                <button
                                  type="button"
                                  className="block pt-0.5 text-xs font-medium text-primary hover:underline"
                                  onClick={() => setSelectedWeekIndex(wk.weekIndex)}
                                >
                                  还有 {entries.length - 2} 项任务 →
                                </button>
                              )}
                            </div>
                          )}
                          {entries.length > 0 && dayItems.length === 0 ? null : dayItems.length > 0 ? (
                            <div className={cn("space-y-1", entries.length > 0 && "mt-1.5 border-t border-border/60 pt-1.5")}>
                              {dayItems.slice(0, 2).map((item) => (
                                <button
                                  key={item.id}
                                  type="button"
                                  onClick={() => setDetailGoalId(item.id)}
                                  className={cn(
                                    "block w-full truncate rounded bg-card px-1.5 py-1 text-left text-xs hover:text-primary",
                                    item.status === "completed" &&
                                      "line-through text-muted-foreground"
                                  )}
                                >
                                  {item.title}
                                </button>
                              ))}
                              {dayItems.length > 2 && (
                                <button
                                  type="button"
                                  onClick={() => setSelectedWeekIndex(wk.weekIndex)}
                                  className="text-xs text-primary hover:underline"
                                >
                                  +{dayItems.length - 2}
                                </button>
                              )}
                            </div>
                          ) : (
                            <div className="py-1 text-xs text-muted-foreground/45">—</div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* LEVEL 3: UNIFIED DAILY VIEW */}
      {activeWeek && (
        <div key={`week-${year}-${selectedMonth}-${activeWeek.weekIndex}`} className="apple-view-enter grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-4">
          {activeWeek.days.map((d) => {
            const items = goalsOnDateUnified(d.iso);
            const daily = tasks.filter(t => t.plannedDate === d.iso && t.status !== "dropped")
              .sort((a,b) => a.sortOrder - b.sortOrder);
            const isToday = d.iso === todayIso;
            return (
              <div
                key={d.iso}
                className={cn(
                  "apple-surface flex flex-col rounded-[20px] p-4",
                  isToday && "border-primary/55 ring-1 ring-primary/20"
                )}
              >
                <div className="mb-2.5 flex items-center justify-between border-b border-border pb-2">
                  <span className={cn("text-sm font-semibold", isToday && "text-primary")}>
                    {d.weekdayLabel} · {selectedMonth}/{d.dayNum}
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setQuickAddLevel("day");
                      setQuickAddDate(d.iso);
                    }}
                    className="inline-flex items-center gap-0.5 rounded border border-border px-1.5 py-0.5 text-[11px] text-muted-foreground hover:text-primary"
                  >
                    <Plus className="h-3 w-3" />
                    <span>任务</span>
                  </button>
                </div>

                <div className="flex-1 space-y-2">
                  <Link
                    href={`/?date=${d.iso}`}
                    className="block text-xs font-medium text-primary hover:underline"
                  >
                    排任务 · 已完成 {verified(daily)}/{daily.length} →
                  </Link>
                  {daily.map((t) => {
                    const isDone = t.status === "verified";
                    return (
                      <div
                        key={"daily-task-" + t.id}
                        className={cn(
                          "flex items-start gap-2 rounded-xl border-l-2 bg-accent/80 p-2 transition hover:bg-accent hover:shadow-sm",
                          isDone ? "border-l-emerald-500 opacity-75" : "border-l-primary"
                        )}
                      >
                        <button
                          type="button"
                          onClick={() => void toggleTaskDoneInline(t)}
                          title={isDone ? "标记为未完成" : "标记为已完成"}
                          aria-label={isDone ? `撤销完成 ${t.title}` : `完成 ${t.title}`}
                          className="mt-0.5 shrink-0 text-muted-foreground hover:text-primary"
                        >
                          {isDone ? (
                            <CheckCircle2 className="h-4 w-4 text-primary" />
                          ) : (
                            <Circle className="h-4 w-4" />
                          )}
                        </button>
                        <Link
                          href={`/?date=${t.plannedDate}&task=${t.id}`}
                          title={`${t.title}（${t.estimatedMinutes} 分钟）`}
                          className={cn(
                            "min-w-0 flex-1 text-xs leading-5 break-words",
                            isDone && "line-through text-muted-foreground opacity-75"
                          )}
                        >
                          {t.title} · <span className="font-mono">{t.estimatedMinutes} 分钟</span>
                        </Link>
                      </div>
                    );
                  })}
                  {daily.length && !items.length ? null : items.length > 0 ? (
                    items.map((g) => renderTaskPill(g))
                  ) : (
                    <div className="py-6 text-center text-xs text-muted-foreground/45">暂无任务</div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Cascade Delete Domain Confirm Dialog */}
      {confirmDeleteDomain && (
        <Portal lockScroll>
          <div
            className="apple-backdrop-enter fixed inset-0 z-[100] flex items-center justify-center bg-black/50 p-4 backdrop-blur-sm"
            onClick={() => !deletingDomain && setConfirmDeleteDomain(null)}
          >
            <div
              role="dialog"
              aria-modal="true"
              aria-label="删除方向确认"
              className="apple-modal-enter w-full max-w-sm space-y-3 rounded-[22px] border border-border bg-card p-5 shadow-2xl"
              onClick={(e) => e.stopPropagation()}
            >
              <h3 className="text-sm font-semibold">
                删除「{confirmDeleteDomain.domain.name}」？
              </h3>
              <p className="text-xs leading-relaxed text-muted-foreground">
                该大类下当前有 <strong className="text-foreground">{confirmDeleteDomain.goalCount}</strong> 项关联规划/目标，确认后将一并清空删除。
              </p>
              <div className="flex justify-end gap-2 pt-1 text-xs">
                <button
                  type="button"
                  disabled={deletingDomain}
                  onClick={() => setConfirmDeleteDomain(null)}
                  className="rounded-xl border border-border px-3.5 py-1.5 text-muted-foreground"
                >
                  取消
                </button>
                <button
                  type="button"
                  disabled={deletingDomain}
                  onClick={() => void executeCascadeDeleteDomain()}
                  className="rounded-xl bg-destructive px-4 py-1.5 font-medium text-destructive-foreground disabled:opacity-50"
                >
                  {deletingDomain ? "删除中..." : "确认删除"}
                </button>
              </div>
            </div>
          </div>
        </Portal>
      )}

      {/* Task Detail Modal */}
      <TaskDetailModal
        goal={detailGoal}
        domain={detailGoal ? domainMap.get(detailGoal.domainId) : undefined}
        onClose={() => setDetailGoalId(null)}
        onUpdateProgress={async (id, progressPct, done) => {
          await updateGoal(id, {
            progressPct,
            status: done ? "completed" : "active",
          });
        }}
        onEdit={(g) => {
          setEditingGoal(g);
          setDrawerOpen(true);
        }}
        onAddSubGoal={(g) => {
          setEditingGoal(null);
          setPresetParent(g);
          setDrawerOpen(true);
        }}
        onDelete={async (id) => {
          await deleteGoal(id);
        }}
      />

      {/* Full Editor Drawer */}
      <GoalEditorDrawer
        open={drawerOpen}
        onClose={() => setDrawerOpen(false)}
        domains={domains}
        allGoals={goalsFlat}
        editingGoal={editingGoal}
        presetParent={presetParent}
        defaultDomainId={domainId !== "all" ? domainId : undefined}
        onSave={handleSaveDrawer}
      />
    </div>
  );
}
