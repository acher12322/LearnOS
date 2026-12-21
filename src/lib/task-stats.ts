import type {
  GoalTreeNode,
  ScheduledTaskBlock,
  TaskRecord,
  UserProfile,
} from "@shared/index";

/**
 * Computes effective studied minutes for a task:
 * - Uses recorded `actualMinutes` when > 0
 * - Falls back to `estimatedMinutes` when task is verified (checked off)
 * - Excludes dropped tasks
 */
export function getEffectiveStudiedMinutes(task: TaskRecord): number {
  if (task.status === "dropped") return 0;
  if (task.actualMinutes > 0) return task.actualMinutes;
  return task.status === "verified" ? task.estimatedMinutes : 0;
}

export interface StudyBudgetSummary {
  isWeekend: boolean;
  budgetMinutes: number | null;
  plannedMinutes: number;
  remainingMinutes: number | null;
  overBudget: boolean;
  utilizationPct: number;
}

export function computeStudyBudgetSummary(
  selectedDate: string,
  scheduledTasks: ScheduledTaskBlock[],
  profile: Pick<UserProfile, "weekdayAvailableMinutes" | "weekendAvailableMinutes"> | null
): StudyBudgetSummary {
  const dayOfWeek = new Date(`${selectedDate}T12:00:00`).getDay();
  const isWeekend = dayOfWeek === 0 || dayOfWeek === 6;
  const budgetMinutes = profile
    ? isWeekend
      ? profile.weekendAvailableMinutes
      : profile.weekdayAvailableMinutes
    : null;
  const plannedMinutes = scheduledTasks.reduce(
    (sum, block) => sum + (block.task.isParallel ? 0 : block.task.estimatedMinutes),
    0
  );
  const remainingMinutes = budgetMinutes !== null ? budgetMinutes - plannedMinutes : null;
  const overBudget = remainingMinutes !== null && remainingMinutes < 0;
  const utilizationPct =
    budgetMinutes && budgetMinutes > 0
      ? Math.min(100, Math.round((plannedMinutes / budgetMinutes) * 100))
      : 0;

  return {
    isWeekend,
    budgetMinutes,
    plannedMinutes,
    remainingMinutes,
    overBudget,
    utilizationPct,
  };
}

export interface WeeklyExecutionStats {
  weekTotal: number;
  weekVerified: number;
  weekCompletionPct: number;
  weekStudiedMinutes: number;
  totalStudiedMinutes: number;
  overdueCount: number;
  deferredCount: number;
  dailyBreakdown: Array<{
    iso: string;
    weekdayLabel: string;
    total: number;
    verified: number;
    pct: number;
  }>;
}

export function computeWeeklyExecutionStats(
  allTasks: TaskRecord[],
  weekDays: Array<{ iso: string; weekdayLabel: string }>,
  todayIso: string
): WeeklyExecutionStats {
  const activeTasks = allTasks.filter((t) => t.status !== "dropped");
  const startIso = weekDays[0]?.iso ?? todayIso;
  const endIso = weekDays[weekDays.length - 1]?.iso ?? todayIso;

  const weekTasks = activeTasks.filter(
    (t) => t.plannedDate >= startIso && t.plannedDate <= endIso
  );
  const weekVerified = weekTasks.filter((t) => t.status === "verified").length;
  const weekCompletionPct =
    weekTasks.length > 0 ? Math.round((weekVerified / weekTasks.length) * 100) : 0;

  const weekStudiedMinutes = weekTasks.reduce(
    (sum, t) => sum + getEffectiveStudiedMinutes(t),
    0
  );
  const totalStudiedMinutes = activeTasks.reduce(
    (sum, t) => sum + getEffectiveStudiedMinutes(t),
    0
  );

  const overdueCount = activeTasks.filter((t) => {
    if (t.status === "verified") return false;
    const dueDate = (t.deadlineAt ?? t.plannedDate).slice(0, 10);
    return dueDate < todayIso;
  }).length;

  const deferredCount = activeTasks.filter(
    (t) => t.status !== "verified" && (t.deferCount > 0 || t.status === "deferred")
  ).length;

  const dailyBreakdown = weekDays.map((d) => {
    const dayList = weekTasks.filter((t) => t.plannedDate === d.iso);
    const dayDone = dayList.filter((t) => t.status === "verified").length;
    return {
      iso: d.iso,
      weekdayLabel: d.weekdayLabel,
      total: dayList.length,
      verified: dayDone,
      pct: dayList.length > 0 ? Math.round((dayDone / dayList.length) * 100) : 0,
    };
  });

  return {
    weekTotal: weekTasks.length,
    weekVerified,
    weekCompletionPct,
    weekStudiedMinutes,
    totalStudiedMinutes,
    overdueCount,
    deferredCount,
    dailyBreakdown,
  };
}

/**
 * Filters execution tasks for the Planning Calendar (excludes dropped tasks,
 * resolves domain membership directly or via linked goal, and sorts deterministically).
 */
export function filterCalendarExecutionTasks(
  tasks: TaskRecord[],
  goalsFlat: GoalTreeNode[],
  domainId: string
): TaskRecord[] {
  const goalDomainMap = new Map(goalsFlat.map((g) => [g.id, g.domainId]));
  return tasks
    .filter((t) => {
      if (t.status === "dropped") return false;
      if (domainId === "all") return true;
      const resolvedDomain = t.domainId ?? (t.goalId ? goalDomainMap.get(t.goalId) ?? null : null);
      return resolvedDomain === domainId;
    })
    .sort((a, b) => a.plannedDate.localeCompare(b.plannedDate) || a.sortOrder - b.sortOrder);
}

export interface YearExecutionSummary {
  yearTasks: TaskRecord[];
  verifiedCount: number;
  plannedMinutes: number;
  studiedMinutes: number;
  completionPct: number;
  monthlyCounts: number[]; // length 12, index 0 = Jan
  peakMonthCount: number;
}

export function summarizeYearExecutionTasks(
  executionTasks: TaskRecord[],
  year: number
): YearExecutionSummary {
  const prefix = `${year}-`;
  const yearTasks = executionTasks.filter((t) => t.plannedDate.startsWith(prefix));
  const monthlyCounts = Array<number>(12).fill(0);
  let verifiedCount = 0;
  let plannedMinutes = 0;
  let studiedMinutes = 0;

  for (const t of yearTasks) {
    const mIdx = Number(t.plannedDate.slice(5, 7)) - 1;
    if (mIdx >= 0 && mIdx < 12) {
      monthlyCounts[mIdx]++;
    }
    if (t.status === "verified") verifiedCount++;
    plannedMinutes += t.estimatedMinutes;
    studiedMinutes += getEffectiveStudiedMinutes(t);
  }

  const completionPct =
    yearTasks.length > 0 ? Math.round((verifiedCount / yearTasks.length) * 100) : 0;

  return {
    yearTasks,
    verifiedCount,
    plannedMinutes,
    studiedMinutes,
    completionPct,
    monthlyCounts,
    peakMonthCount: Math.max(1, ...monthlyCounts),
  };
}

export interface AttentionTasksResult {
  overdueTasks: TaskRecord[];
  deferredTasks: TaskRecord[];
  combined: Array<{ task: TaskRecord; isOverdue: boolean; isDeferred: boolean }>;
}

/**
 * Lists unfinished, non-dropped tasks that are overdue (< todayIso) or have been deferred.
 */
export function getAttentionTasks(
  allTasks: TaskRecord[],
  todayIso: string
): AttentionTasksResult {
  const overdueTasks: TaskRecord[] = [];
  const deferredTasks: TaskRecord[] = [];
  const combined: AttentionTasksResult["combined"] = [];

  const active = allTasks
    .filter((t) => t.status !== "dropped" && t.status !== "verified")
    .sort((a, b) => a.plannedDate.localeCompare(b.plannedDate) || a.sortOrder - b.sortOrder);

  for (const t of active) {
    const dueDate = (t.deadlineAt ?? t.plannedDate).slice(0, 10);
    const isOverdue = dueDate < todayIso;
    const isDeferred = t.deferCount > 0 || t.status === "deferred";
    if (isOverdue) overdueTasks.push(t);
    if (isDeferred) deferredTasks.push(t);
    if (isOverdue || isDeferred) {
      combined.push({ task: t, isOverdue, isDeferred });
    }
  }

  return { overdueTasks, deferredTasks, combined };
}

