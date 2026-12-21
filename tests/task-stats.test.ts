import { describe, expect, it } from "vitest";
import type {
  GoalTreeNode,
  ScheduledTaskBlock,
  TaskRecord,
  UserProfile,
} from "@shared/index";
import { getCurrentWeekDays } from "@/lib/calendar";
import {
  computeStudyBudgetSummary,
  computeWeeklyExecutionStats,
  filterCalendarExecutionTasks,
  getEffectiveStudiedMinutes,
  summarizeYearExecutionTasks,
} from "@/lib/task-stats";

function makeTask(overrides: Partial<TaskRecord> = {}): TaskRecord {
  return {
    id: "00000000-0000-4000-8000-000000000001",
    userId: "00000000-0000-4000-8000-000000000099",
    domainId: null,
    goalId: null,
    title: "测试任务",
    taskType: "output",
    energyLevel: "deep",
    plannedDate: "2026-12-16",
    pinnedStartTime: null,
    estimatedMinutes: 60,
    actualMinutes: 0,
    priority: 2,
    deadlineAt: null,
    acceptanceCriteria: [],
    status: "draft",
    sortOrder: 0,
    isPlanLocked: false,
    isParallel: false,
    parallelWith: null,
    tags: [],
    note: "",
    evidenceNote: "",
    deferCount: 0,
    consecutiveDeferCount: 0,
    lastDeferReason: null,
    source: "user",
    createdAt: "2026-12-15T10:00:00.000Z",
    updatedAt: "2026-12-15T10:00:00.000Z",
    ...overrides,
  };
}

function makeGoal(overrides: Partial<GoalTreeNode> = {}): GoalTreeNode {
  return {
    id: "00000000-0000-4000-8000-000000000101",
    userId: "00000000-0000-4000-8000-000000000099",
    domainId: "00000000-0000-4000-8000-000000000201",
    parentId: null,
    level: "month",
    title: "统计学月度目标",
    expectedOutcome: "",
    acceptanceCriteria: [],
    targetDate: "2026-12-31",
    progressPct: 0,
    linkedProjectId: null,
    status: "active",
    createdAt: "2026-12-15T10:00:00.000Z",
    updatedAt: "2026-12-15T10:00:00.000Z",
    children: [],
    ...overrides,
  };
}

function makeProfile(
  overrides: Partial<Pick<UserProfile, "weekdayAvailableMinutes" | "weekendAvailableMinutes">> = {}
): Pick<UserProfile, "weekdayAvailableMinutes" | "weekendAvailableMinutes"> {
  return {
    weekdayAvailableMinutes: 240,
    weekendAvailableMinutes: 360,
    ...overrides,
  };
}

function makeBlock(task: TaskRecord, order = 1): ScheduledTaskBlock {
  return {
    order,
    task,
    startTime: "09:00",
    endTime: "10:00",
    isAutoSlotted: true,
    matchQuality: task.isParallel ? "parallel" : "ideal_deep",
  };
}

describe("LearnOS task-stats (calendar & overview consistency)", () => {
  it("filters execution tasks for calendar, excludes dropped, and resolves domain via goalId", () => {
    const domainA = "00000000-0000-4000-8000-000000000201";
    const domainB = "00000000-0000-4000-8000-000000000202";
    const goalInA = makeGoal({ id: "00000000-0000-4000-8000-000000000101", domainId: domainA });

    const tasks: TaskRecord[] = [
      makeTask({ id: "t1", plannedDate: "2026-12-17", sortOrder: 1, domainId: domainB }),
      makeTask({ id: "t2", plannedDate: "2026-12-16", sortOrder: 2, goalId: goalInA.id }),
      makeTask({ id: "t3", plannedDate: "2026-12-16", sortOrder: 1, domainId: domainA }),
      makeTask({ id: "t4", plannedDate: "2026-12-16", sortOrder: 0, status: "dropped", domainId: domainA }),
    ];

    const all = filterCalendarExecutionTasks(tasks, [goalInA], "all");
    expect(all.map((t) => t.id)).toEqual(["t3", "t2", "t1"]);

    const onlyA = filterCalendarExecutionTasks(tasks, [goalInA], domainA);
    expect(onlyA.map((t) => t.id)).toEqual(["t3", "t2"]);
  });

  it("summarizes yearly execution tasks accurately across months", () => {
    const tasks: TaskRecord[] = [
      makeTask({ id: "t1", plannedDate: "2026-12-16", estimatedMinutes: 60, status: "verified" }),
      makeTask({ id: "t2", plannedDate: "2026-12-16", estimatedMinutes: 90, actualMinutes: 75, status: "verified" }),
      makeTask({ id: "t3", plannedDate: "2026-12-17", estimatedMinutes: 60, status: "draft" }),
      makeTask({ id: "t4", plannedDate: "2026-11-05", estimatedMinutes: 45, status: "draft" }),
      makeTask({ id: "t5", plannedDate: "2027-01-02", estimatedMinutes: 60, status: "draft" }),
    ];

    const summary = summarizeYearExecutionTasks(tasks, 2026);
    expect(summary.yearTasks).toHaveLength(4);
    expect(summary.verifiedCount).toBe(2);
    expect(summary.completionPct).toBe(50);
    expect(summary.plannedMinutes).toBe(255);
    expect(summary.studiedMinutes).toBe(135); // 60 (fallback) + 75 (actual)
    expect(summary.monthlyCounts[10]).toBe(1); // Nov
    expect(summary.monthlyCounts[11]).toBe(3); // Dec
    expect(summary.peakMonthCount).toBe(3);
  });

  it("computes weekday vs weekend study budget without double-counting parallel tasks", () => {
    const profile = makeProfile({ weekdayAvailableMinutes: 240, weekendAvailableMinutes: 360 });
    const mainTask = makeTask({ id: "m1", estimatedMinutes: 180, isParallel: false });
    const parallelTask = makeTask({ id: "p1", estimatedMinutes: 90, isParallel: true });

    // 2026-12-16 is Wednesday (weekday)
    const weekdaySummary = computeStudyBudgetSummary(
      "2026-12-16",
      [makeBlock(mainTask, 1), makeBlock(parallelTask, 2)],
      profile
    );
    expect(weekdaySummary.isWeekend).toBe(false);
    expect(weekdaySummary.budgetMinutes).toBe(240);
    expect(weekdaySummary.plannedMinutes).toBe(180);
    expect(weekdaySummary.remainingMinutes).toBe(60);
    expect(weekdaySummary.overBudget).toBe(false);
    expect(weekdaySummary.utilizationPct).toBe(75);

    // 2026-12-19 is Saturday (weekend)
    const weekendSummary = computeStudyBudgetSummary(
      "2026-12-19",
      [makeBlock(makeTask({ estimatedMinutes: 400 }), 1)],
      profile
    );
    expect(weekendSummary.isWeekend).toBe(true);
    expect(weekendSummary.budgetMinutes).toBe(360);
    expect(weekendSummary.remainingMinutes).toBe(-40);
    expect(weekendSummary.overBudget).toBe(true);
    expect(weekendSummary.utilizationPct).toBe(100);
  });

  it("computes weekly completion rate, studied minutes fallback, overdue and deferred counts", () => {
    const weekDays = getCurrentWeekDays("2026-12-16"); // Mon 12/14 .. Sun 12/20
    const tasks: TaskRecord[] = [
      // Completed without explicit actualMinutes -> falls back to estimatedMinutes (60)
      makeTask({ id: "w1", plannedDate: "2026-12-16", estimatedMinutes: 60, status: "verified" }),
      // Unfinished & deferred once
      makeTask({ id: "w2", plannedDate: "2026-12-17", estimatedMinutes: 60, status: "draft", deferCount: 1 }),
      // Overdue from previous week
      makeTask({ id: "old1", plannedDate: "2026-12-10", estimatedMinutes: 45, status: "draft" }),
      // Verified from previous week with explicit actualMinutes
      makeTask({ id: "old2", plannedDate: "2026-12-11", estimatedMinutes: 60, actualMinutes: 50, status: "verified" }),
      // Dropped task should be completely ignored
      makeTask({ id: "drop1", plannedDate: "2026-12-16", estimatedMinutes: 120, actualMinutes: 120, status: "dropped" }),
    ];

    expect(getEffectiveStudiedMinutes(tasks[0])).toBe(60);
    expect(getEffectiveStudiedMinutes(tasks[3])).toBe(50);
    expect(getEffectiveStudiedMinutes(tasks[4])).toBe(0);

    const stats = computeWeeklyExecutionStats(tasks, weekDays, "2026-12-15");
    expect(stats.weekTotal).toBe(2);
    expect(stats.weekVerified).toBe(1);
    expect(stats.weekCompletionPct).toBe(50);
    expect(stats.weekStudiedMinutes).toBe(60);
    expect(stats.totalStudiedMinutes).toBe(110); // 60 + 50
    expect(stats.overdueCount).toBe(1); // old1
    expect(stats.deferredCount).toBe(1); // w2
    const wed = stats.dailyBreakdown.find((d) => d.iso === "2026-12-16");
    expect(wed).toMatchObject({ total: 1, verified: 1, pct: 100 });
  });
});
