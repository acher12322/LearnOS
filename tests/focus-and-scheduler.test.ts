import { describe, expect, it } from "vitest";
import type { CourseSlotRecord, TaskRecord } from "@shared/index";
import { buildDailySchedule } from "@server/engines/scheduler.engine";
import {
  completePomodoroSession,
  computeElapsedFocusMinutes,
  createInitialPomodoroState,
  extendPomodoro,
  formatCountdown,
  getLiveRemainingSeconds,
  pausePomodoro,
  startPomodoro,
} from "@/lib/focus-timer";
import { getAttentionTasks } from "@/lib/task-stats";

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

describe("Pomodoro focus timer engine", () => {
  it("tracks wall-clock countdown across sleep, pause, extend, and logs elapsed minutes", () => {
    const t0 = 1_700_000_000_000;
    const init = createInitialPomodoroState(25, "2026-12-16");
    expect(formatCountdown(init.remainingSeconds)).toBe("25:00");

    const running = startPomodoro(init, t0, {
      taskId: "t1",
      taskTitle: "统计学复习",
    });
    // Simulate 10 minutes elapsed while screen slept
    const t10m = t0 + 10 * 60 * 1000;
    expect(getLiveRemainingSeconds(running, t10m)).toBe(15 * 60);
    expect(computeElapsedFocusMinutes(running, t10m)).toBe(10);

    // Pause, extend +5m, verify remaining becomes 20m
    const paused = pausePomodoro(running, t10m);
    expect(paused.status).toBe("paused");
    const extended = extendPomodoro(paused, 5, t10m);
    expect(extended.remainingSeconds).toBe(20 * 60);
    expect(extended.durationSeconds).toBe(30 * 60);
    expect(startPomodoro(extended, t10m + 300_000).startedAt).toBe(t0);

    // Short focus under 30s does not log noise minutes
    const freshRun = startPomodoro(init, t0);
    expect(computeElapsedFocusMinutes(freshRun, t0 + 15_000)).toBe(0);
    expect(computeElapsedFocusMinutes(freshRun, t0 + 45_000)).toBe(1);

    // Completing focus increments today's counter, completing break does not
    const doneFocus = completePomodoroSession(running, "2026-12-16");
    expect(startPomodoro(doneFocus, t10m).startedAt).toBe(t10m);
    expect(doneFocus.completedSessionsToday).toBe(1);
    const runningBreak = startPomodoro(doneFocus, t10m, {
      phase: "short_break",
      minutes: 5,
      todayIso: "2026-12-16",
    });
    const doneBreak = completePomodoroSession(runningBreak, "2026-12-16");
    expect(doneBreak.completedSessionsToday).toBe(1);
  });
});

describe("Smart scheduler avoidPastSlots option", () => {
  it("places unfinished auto-tasks after current time while keeping completed tasks intact", () => {
    const courses: CourseSlotRecord[] = [
      {
        id: "00000000-0000-4000-8000-000000000301",
        userId: "00000000-0000-4000-8000-000000000099",
        semesterName: "当前学期",
        courseName: "医学统计学",
        slotKind: "course",
        specificDate: null,
        dayOfWeek: 3, // 2026-12-16 is Wednesday
        startTime: "14:00",
        endTime: "15:40",
        weekParity: "all",
        startWeek: 1,
        endWeek: 20,
        location: "示例教室 B",
        createdAt: "2026-12-15T10:00:00.000Z",
        updatedAt: "2026-12-15T10:00:00.000Z",
      },
    ];

    const tasks: TaskRecord[] = [
      makeTask({ id: "done1", title: "上午已完成", status: "verified", sortOrder: 0, estimatedMinutes: 60 }),
      makeTask({ id: "todo1", title: "下午待做", status: "draft", sortOrder: 1, estimatedMinutes: 60 }),
    ];

    // At 15:05 (905m), unfinished task should skip morning & class and slot at 15:40
    const sched = buildDailySchedule("2026-12-16", tasks, courses, {
      nowMinutes: 15 * 60 + 5,
      avoidPastSlots: true,
    });

    const doneBlock = sched.scheduledTasks.find((b) => b.task.id === "done1");
    const todoBlock = sched.scheduledTasks.find((b) => b.task.id === "todo1");
    expect(doneBlock?.startTime).toBe("08:00");
    expect(todoBlock?.startTime).toBe("15:40");
    expect(todoBlock?.endTime).toBe("16:40");

    // Late night (22:30) does not cause false overload
    const lateSched = buildDailySchedule("2026-12-16", tasks, courses, {
      nowMinutes: 22 * 60 + 30,
      avoidPastSlots: true,
    });
    expect(lateSched.summary.overloadMinutes).toBe(0);
  });
});

describe("getAttentionTasks helper", () => {
  it("lists overdue and deferred unfinished tasks without duplicates and excludes verified/dropped", () => {
    const tasks: TaskRecord[] = [
      makeTask({ id: "t-both", plannedDate: "2026-12-12", deferCount: 2, status: "draft" }),
      makeTask({ id: "t-defer", plannedDate: "2026-12-17", deferCount: 1, status: "draft" }),
      makeTask({ id: "t-done", plannedDate: "2026-12-10", deferCount: 2, status: "verified" }),
      makeTask({ id: "t-drop", plannedDate: "2026-12-10", deferCount: 1, status: "dropped" }),
      makeTask({ id: "t-ok", plannedDate: "2026-12-16", deferCount: 0, status: "draft" }),
    ];

    const res = getAttentionTasks(tasks, "2026-12-15");
    expect(res.overdueTasks.map((t) => t.id)).toEqual(["t-both"]);
    expect(res.deferredTasks.map((t) => t.id)).toEqual(["t-both", "t-defer"]);
    expect(res.combined.map((x) => ({ id: x.task.id, o: x.isOverdue, d: x.isDeferred }))).toEqual([
      { id: "t-both", o: true, d: true },
      { id: "t-defer", o: false, d: true },
    ]);
  });
});
