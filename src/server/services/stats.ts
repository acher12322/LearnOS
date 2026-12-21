import { and, eq, gte, lt, sql } from "drizzle-orm";
import { z } from "zod";
import { DAILY_TASK_CATEGORIES } from "@/lib/task-category";
import { planCapacity } from "@/lib/plan-capacity";
import type { TaskRecord } from "@shared/index";
import { auditLogs, goals, learningDomains, userProfiles } from "@server/db/schema";
import { availableWindows, buildDailySchedule, toMinutes } from "@server/engines/scheduler.engine";
import { isoDay, localClock, shiftDay } from "./agent-time";
import { listCourses } from "./courses";
import { listTasksFiltered } from "./tasks";
import type { UserDb } from "./write";

export const statsQuery = z.object({
  days: z.coerce.number().int().min(1).max(30).default(7).describe("包含结束日，默认 7 天，最多 30 天"),
  date: isoDay.optional().describe("结束日期 YYYY-MM-DD，默认上海时间今天"),
}).strict();

const periods = [
  { period: "night", start: "00:00", end: "08:00" },
  { period: "morning", start: "08:00", end: "12:00" },
  { period: "afternoon", start: "12:00", end: "18:00" },
  { period: "evening", start: "18:00", end: "24:00" },
];

function counters() {
  return {
    totalTasks: 0, completedTasks: 0, parallelTasks: 0, tasksWithActualMinutes: 0,
    plannedMinutes: 0, actualMinutes: 0, actualFocusMinutes: 0, parallelMinutes: 0,
    actualParallelMinutes: 0, deferredCount: 0, taskLifetimeDeferrals: 0, capacityMinutes: 0,
  };
}
type Counts = ReturnType<typeof counters>;
function collect(counts: Counts, task: TaskRecord) {
  counts.totalTasks++;
  if (task.status === "verified") counts.completedTasks++;
  if (task.actualMinutes > 0) counts.tasksWithActualMinutes++;
  counts.actualMinutes += task.actualMinutes;
  counts.taskLifetimeDeferrals += task.deferCount;
  if (task.isParallel) {
    counts.parallelTasks++;
    counts.parallelMinutes += task.estimatedMinutes;
    counts.actualParallelMinutes += task.actualMinutes;
  } else {
    counts.plannedMinutes += task.estimatedMinutes;
    counts.actualFocusMinutes += task.actualMinutes;
  }
}
function pct(n: number, total: number) {
  return total > 0 ? Math.round(n / total * 1000) / 10 : null;
}
function metrics(c: Counts) {
  return { ...c,
    completionRatePct: pct(c.completedTasks, c.totalTasks),
    capacityUtilizationPct: pct(c.actualFocusMinutes, c.capacityMinutes),
    plannedLoadPct: pct(c.plannedMinutes, c.capacityMinutes),
  };
}

export async function getStats(ctx: UserDb, raw: unknown) {
  const { db, userId } = ctx;
  const { days, date = localClock().day } = statsQuery.parse(raw);
  const from = shiftDay(date, 1 - days);
  const end = new Date(date + "T00:00:00+08:00");
  end.setUTCDate(end.getUTCDate() + 1);
  const [[profile], tasks, blocks, deferrals, domainRows, goalRows] = await Promise.all([
    db.select({ weekdayAvailableMinutes: userProfiles.weekdayAvailableMinutes,
      weekendAvailableMinutes: userProfiles.weekendAvailableMinutes }).from(userProfiles).where(eq(userProfiles.id, userId)),
    listTasksFiltered(ctx, { from, to: date }),
    listCourses(ctx),
    // An item moved out of the reporting window still counts as a deferral
    // on the day it was moved. Count increments, not saves to a deferred task.
    db.select({ at: auditLogs.createdAt, before: auditLogs.beforeState, after: auditLogs.afterState })
      .from(auditLogs).where(and(eq(auditLogs.userId, userId), eq(auditLogs.entityType, "task"),
        gte(auditLogs.createdAt, new Date(from + "T00:00:00+08:00")), lt(auditLogs.createdAt, end),
        sql`COALESCE(${auditLogs.afterState}->>'deferCount', '0') <> COALESCE(${auditLogs.beforeState}->>'deferCount', '0')`)),
    db.select({ id: learningDomains.id, name: learningDomains.name }).from(learningDomains)
      .where(eq(learningDomains.userId, userId)),
    db.select({ id: goals.id, outcome: goals.expectedOutcome }).from(goals).where(eq(goals.userId, userId)),
  ]);
  const domains = new Map(domainRows.map((d) => [d.id, d.name]));
  const goalCategories = new Map(goalRows.map((g) => [g.id, /^\[分类:([^|\]]+)/.exec(g.outcome)?.[1]]));
  const categoryGroups = new Map<string, Counts>();
  function category(task: TaskRecord) {
    const label = task.tags?.find((tag) => DAILY_TASK_CATEGORIES.some((c) => c === tag))
      ?? (task.goalId ? goalCategories.get(task.goalId) : null)
      ?? (task.domainId ? domains.get(task.domainId) : null) ?? "未分类";
    if (!categoryGroups.has(label)) categoryGroups.set(label, counters());
    return categoryGroups.get(label)!;
  }
  const totals = counters();
  const dayGroups = new Map<string, Counts>();
  const periodGroups = periods.map((period) => ({ ...period, counts: counters() }));
  const unplaced = counters();
  function periodFor(time: string) {
    return periodGroups.find((p) => time >= p.start && time < p.end)?.counts ?? unplaced;
  }
  for (let i = 0; i < days; i++) {
    const day = shiftDay(from, i);
    const schedule = buildDailySchedule(day, tasks, blocks);
    const group = counters();
    dayGroups.set(day, group);
    group.capacityMinutes = planCapacity(schedule, profile).capacityMinutes;
    totals.capacityMinutes += group.capacityMinutes;
    // There is no per-period budget in the profile. Use each period's actual
    // available windows, capped by the daily budget, not an invented allocation.
    const windows = availableWindows(schedule.courses);
    for (const p of periodGroups) {
      const minutes = windows.reduce((sum, w) =>
        sum + Math.max(0, Math.min(w.end, toMinutes(p.end)) - Math.max(w.start, toMinutes(p.start))), 0);
      p.counts.capacityMinutes += Math.min(minutes, group.capacityMinutes);
    }
    for (const slot of schedule.scheduledTasks) {
      const period = slot.matchQuality === "overflow" ? unplaced : periodFor(slot.startTime);
      for (const row of [group, totals, period, category(slot.task)]) collect(row, slot.task);
    }
  }
  for (const entry of deferrals) {
    const before = entry.before as TaskRecord | null;
    const after = entry.after as TaskRecord | null;
    if (!after) continue;
    const delta = (after.deferCount ?? 0) - (before?.deferCount ?? 0);
    if (delta <= 0) continue;
    const when = localClock(entry.at.getTime());
    const group = dayGroups.get(when.day);
    if (group) for (const row of [group, totals, periodFor(when.time), category(after)]) row.deferredCount += delta;
  }
  return {
    from, to: date, days, timeZone: "Asia/Shanghai",
    basis: {
      tasks: "current_planned_date_excluding_dropped", completion: "verified",
      period: "scheduled_start", actualMinutes: "recorded_only_including_parallel",
      deferredCount: "audit_increment_at_action_time", capacity: "main_only_current_calendar_and_budget",
      periodCapacity: "available_window_capped_by_daily_budget", categoryCapacity: "share_of_total_capacity",
      category: "explicit_tag_then_goal_label_then_domain", zeroDenominator: null,
    },
    totals: metrics(totals),
    daily: Array.from(dayGroups, ([date, c]) => ({ date, ...metrics(c) })),
    byPeriod: periodGroups.map(({ counts, ...p }) => ({ ...p, ...metrics(counts) })),
    unplaced: metrics(unplaced),
    byCategory: Array.from(categoryGroups, ([category, c]) =>
      ({ category, ...metrics({ ...c, capacityMinutes: totals.capacityMinutes }) })),
  };
}
