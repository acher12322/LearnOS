import type {
  BridgeNowResponse,
  CourseSlotRecord,
  DailyScheduleResponse,
  DailyTimelineBlock,
  OverloadSuggestion,
  ScheduledTaskBlock,
  ScheduleMatchQuality,
  TaskEnergyLevel,
  TaskRecord,
} from "@shared/index";

interface Interval {
  start: number;
  end: number;
}

export function toMinutes(hhmm: string): number {
  const [h, m] = hhmm.split(":").map(Number);
  return (h || 0) * 60 + (m || 0);
}

export function fromMinutes(total: number): string {
  const clamped = Math.max(0, Math.min(23 * 60 + 59, Math.round(total)));
  const h = Math.floor(clamped / 60);
  const m = clamped % 60;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
}

export function getDayOfWeek(dateIso: string): number {
  const [y, m, d] = dateIso.split("-").map(Number);
  const jsDay = new Date(y, (m || 1) - 1, d || 1).getDay();
  return jsDay === 0 ? 7 : jsDay; // 1=Mon..7=Sun
}

/**
 * Computes ISO week number parity (odd/even) for bi-weekly course matching.
 */
export function getIsoWeekNumber(dateIso: string): number {
  const [y, m, d] = dateIso.split("-").map(Number);
  const dt = new Date(Date.UTC(y, (m || 1) - 1, d || 1));
  const dayNum = dt.getUTCDay() || 7;
  dt.setUTCDate(dt.getUTCDate() + 4 - dayNum);
  const yearStart = new Date(Date.UTC(dt.getUTCFullYear(), 0, 1));
  return Math.ceil(((dt.getTime() - yearStart.getTime()) / 86400000 + 1) / 7);
}

export function inferEnergyLevel(
  title: string,
  taskType: TaskRecord["taskType"],
  estimatedMinutes: number
): TaskEnergyLevel {
  const lower = title.toLowerCase();
  if (/背单词|词汇|整理|会议|纪要|卡片|打卡|回顾|买菜|运动|跑步/.test(lower)) {
    return "light";
  }
  if (taskType === "output" || taskType === "assessment" || estimatedMinutes >= 60) {
    return "deep";
  }
  if (taskType === "review" && estimatedMinutes <= 45) {
    return "light";
  }
  return estimatedMinutes >= 50 ? "deep" : "light";
}

function subtractIntervals(base: Interval[], blocked: Interval[]): Interval[] {
  let result = [...base];
  for (const b of blocked) {
    const next: Interval[] = [];
    for (const r of result) {
      if (b.end <= r.start || b.start >= r.end) {
        next.push(r);
      } else {
        if (b.start > r.start) next.push({ start: r.start, end: b.start });
        if (b.end < r.end) next.push({ start: b.end, end: r.end });
      }
    }
    result = next;
  }
  return result.filter((i) => i.end - i.start >= 15);
}

export function availableWindows(coursesToday: CourseSlotRecord[]): Interval[] {
  // Active daily study/work windows (excluding lunch 12:00-13:30 & dinner 18:00-19:00)
  const baseWindows: Interval[] = [
    { start: 8 * 60, end: 12 * 60 },
    { start: 13 * 60 + 30, end: 18 * 60 },
    { start: 19 * 60, end: 22 * 60 + 30 },
  ];

  const courseIntervals: Interval[] = coursesToday.map((c) => ({
    start: toMinutes(c.startTime),
    end: toMinutes(c.endTime),
  }));

  return subtractIntervals(baseWindows, courseIntervals);
}

const BUFFER_MIN = 10;

/**
 * Deterministic Smart Auto-Scheduler:
 * 1. Filters today's fixed courses (matching weekday & odd/even week parity).
 * 2. Computes free time windows around courses and meal breaks.
 * 3. Places pinned tasks first.
 * 4. Matches `deep` tasks to large contiguous gaps (>= max(duration, 75m)) and
 *    `light` tasks to compact gaps (<= 70m) so deep-work blocks stay intact.
 * 5. Detects overload without mutating locked plans and produces actionable suggestions.
 */
export interface DailyScheduleOptions {
  /** Current local minutes since midnight (0..1439). */
  nowMinutes?: number;
  /** When true (and nowMinutes < 22:00), unfinished auto-slotted tasks start at or after ceilTo10(nowMinutes). */
  avoidPastSlots?: boolean;
}

export function buildDailySchedule(
  dateIso: string,
  allTasks: TaskRecord[],
  allCourses: CourseSlotRecord[],
  options?: DailyScheduleOptions
): DailyScheduleResponse {
  const dayOfWeek = getDayOfWeek(dateIso);
  const weekNum = getIsoWeekNumber(dateIso);
  const parity: "odd" | "even" = weekNum % 2 === 1 ? "odd" : "even";

  const coursesToday = allCourses
    .filter((c) => {
      if (c.specificDate) {
        return c.specificDate === dateIso;
      }
      return (
        c.dayOfWeek === dayOfWeek &&
        (c.weekParity === "all" || c.weekParity === parity)
      );
    })
    .sort((a, b) => a.startTime.localeCompare(b.startTime));

  const dayTasks = allTasks.filter(
    (t) => t.plannedDate === dateIso && t.status !== "dropped"
  );

  const freeAfterCourses = availableWindows(coursesToday);
  const courseMinutes = coursesToday
    .filter((c) => (c.slotKind ?? "course") === "course")
    .reduce(
      (sum, c) => sum + Math.max(0, toMinutes(c.endTime) - toMinutes(c.startTime)),
      0
    );
  const nonStudyBlockMinutes = coursesToday
    .filter((c) => (c.slotKind ?? "course") !== "course")
    .reduce(
      (sum, c) => sum + Math.max(0, toMinutes(c.endTime) - toMinutes(c.startTime)),
      0
    );
  const freeTotalMinutes = freeAfterCourses.reduce(
    (sum, f) => sum + (f.end - f.start),
    0
  );

  let remainingGaps: Interval[] = [...freeAfterCourses];
  const rawPlaced: Array<{
    task: TaskRecord;
    startMin: number;
    endMin: number;
    isAutoSlotted: boolean;
    matchQuality: ScheduleMatchQuality;
  }> = [];

  const mainTasks = dayTasks.filter((t) => !t.isParallel);
  const parallelTasks = dayTasks.filter((t) => t.isParallel);

  // 1. Pinned main tasks reserve their explicit slot first
  const pinned = mainTasks
    .filter((t) => Boolean(t.pinnedStartTime))
    .sort((a, b) => (a.pinnedStartTime ?? "").localeCompare(b.pinnedStartTime ?? ""));

  for (const task of pinned) {
    const startMin = toMinutes(task.pinnedStartTime!);
    const endMin = Math.min(23 * 60 + 55, startMin + task.estimatedMinutes);
    rawPlaced.push({
      task,
      startMin,
      endMin,
      isAutoSlotted: false,
      matchQuality: "pinned",
    });
    remainingGaps = subtractIntervals(remainingGaps, [
      { start: startMin, end: endMin + BUFFER_MIN },
    ]);
  }

  // 2. Sort auto-slotted main tasks by manual sortOrder, then priority (1 highest), then deadline
  const autoTasks = mainTasks
    .filter((t) => !t.pinnedStartTime)
    .sort((a, b) => {
      if (a.sortOrder !== b.sortOrder) return a.sortOrder - b.sortOrder;
      if (a.priority !== b.priority) return a.priority - b.priority;
      if (a.deadlineAt && b.deadlineAt) return a.deadlineAt.localeCompare(b.deadlineAt);
      if (a.deadlineAt) return -1;
      if (b.deadlineAt) return 1;
      return a.createdAt.localeCompare(b.createdAt);
    });

  let overloadMinutes = 0;
  let overflowCursor = 22 * 60 + 30;
  const overloadSuggestions: OverloadSuggestion[] = [];

  const minAutoStart =
    options?.avoidPastSlots &&
    typeof options.nowMinutes === "number" &&
    options.nowMinutes > 8 * 60 &&
    options.nowMinutes < 22 * 60
      ? Math.ceil(options.nowMinutes / 10) * 10
      : null;

  for (const task of autoTasks) {
    const needed = task.estimatedMinutes;
    const floorStart = task.status === "verified" ? null : minAutoStart;
    const effectiveGapStart = (g: Interval) =>
      floorStart !== null ? Math.max(g.start, floorStart) : g.start;
    const effectiveGapLen = (g: Interval) => g.end - effectiveGapStart(g);

    let chosenIdx = -1;
    let quality: ScheduleMatchQuality = "fitted";

    if (task.energyLevel === "deep") {
      // Deep work: prefer large contiguous block >= max(needed, 75m)
      const deepThreshold = Math.max(needed, 75);
      chosenIdx = remainingGaps.findIndex((g) => effectiveGapLen(g) >= deepThreshold);
      if (chosenIdx !== -1) {
        quality = "ideal_deep";
      } else {
        chosenIdx = remainingGaps.findIndex((g) => effectiveGapLen(g) >= needed);
        quality = "fitted";
      }
    } else {
      // Light work: prefer compact small gaps (<= 75m) first to preserve big deep blocks
      let bestCompactIdx = -1;
      let smallestCompactLen = Number.POSITIVE_INFINITY;
      remainingGaps.forEach((g, idx) => {
        const len = effectiveGapLen(g);
        if (len >= needed && len <= 75 && len < smallestCompactLen) {
          smallestCompactLen = len;
          bestCompactIdx = idx;
        }
      });
      if (bestCompactIdx !== -1) {
        chosenIdx = bestCompactIdx;
        quality = "ideal_light";
      } else {
        chosenIdx = remainingGaps.findIndex((g) => effectiveGapLen(g) >= needed);
        quality = "fitted";
      }
    }

    if (chosenIdx !== -1) {
      const gap = remainingGaps[chosenIdx];
      const startMin = effectiveGapStart(gap);
      const endMin = startMin + needed;
      rawPlaced.push({
        task,
        startMin,
        endMin,
        isAutoSlotted: true,
        matchQuality: quality,
      });
      remainingGaps = subtractIntervals(remainingGaps, [
        { start: startMin, end: endMin + BUFFER_MIN },
      ]);
    } else {
      // Overload: cannot fit cleanly into remaining free windows
      overloadMinutes += needed;
      const startMin = Math.min(23 * 60 + 40, overflowCursor);
      const endMin = Math.min(23 * 60 + 55, startMin + Math.min(needed, 30));
      overflowCursor = Math.min(23 * 60 + 50, endMin + 5);
      rawPlaced.push({
        task,
        startMin,
        endMin,
        isAutoSlotted: true,
        matchQuality: "overflow",
      });
      overloadSuggestions.push({
        taskId: task.id,
        title: task.title,
        reason: `超出今日排除课表后的可用间余（需 ${needed} 分钟）`,
        suggestedAction:
          needed >= 90 ? "split_task" : task.priority >= 3 ? "defer_tomorrow" : "shorten_duration",
      });
    }
  }

  // 3. Place parallel side-tasks without consuming primary focus capacity
  for (const task of parallelTasks) {
    let startMin: number;
    if (task.pinnedStartTime) {
      startMin = toMinutes(task.pinnedStartTime);
    } else if (task.parallelWith) {
      const needle = task.parallelWith.toLowerCase();
      const companion = rawPlaced.find(
        (p) =>
          p.task.title.toLowerCase().includes(needle) ||
          needle.includes(p.task.title.toLowerCase())
      );
      startMin = companion?.startMin ?? rawPlaced[0]?.startMin ?? (freeAfterCourses[0]?.start ?? 8 * 60);
    } else {
      startMin = rawPlaced[0]?.startMin ?? (freeAfterCourses[0]?.start ?? 8 * 60);
    }
    const endMin = Math.min(23 * 60 + 55, startMin + task.estimatedMinutes);
    rawPlaced.push({
      task,
      startMin,
      endMin,
      isAutoSlotted: !task.pinnedStartTime,
      matchQuality: "parallel",
    });
  }

  const scheduledTasks: ScheduledTaskBlock[] = rawPlaced
    .sort((a, b) => a.startMin - b.startMin || (a.task.isParallel ? 1 : 0) - (b.task.isParallel ? 1 : 0))
    .map((item, idx) => ({
      order: idx + 1,
      task: item.task,
      startTime: fromMinutes(item.startMin),
      endTime: fromMinutes(item.endMin),
      isAutoSlotted: item.isAutoSlotted,
      matchQuality: item.matchQuality,
    }));

  const timelineBlocks: DailyTimelineBlock[] = [
    ...coursesToday.map<DailyTimelineBlock>((c) => ({
      kind: "course",
      id: `course-${c.id}`,
      slotKind: c.slotKind ?? "course",
      startTime: c.startTime,
      endTime: c.endTime,
      courseName: c.courseName,
      location: c.location,
    })),
    ...scheduledTasks.map<DailyTimelineBlock>((scheduled) => ({
      kind: "task",
      id: `task-${scheduled.task.id}`,
      startTime: scheduled.startTime,
      endTime: scheduled.endTime,
      scheduled,
    })),
    ...remainingGaps.map<DailyTimelineBlock>((g, i) => ({
      kind: "free",
      id: `free-${i}-${g.start}`,
      startTime: fromMinutes(g.start),
      endTime: fromMinutes(g.end),
      minutes: g.end - g.start,
    })),
  ].sort((a, b) => toMinutes(a.startTime) - toMinutes(b.startTime));

  const scheduledTaskMinutes = scheduledTasks
    .filter((t) => t.matchQuality !== "overflow" && !t.task.isParallel)
    .reduce((sum, t) => sum + t.task.estimatedMinutes, 0);
  const parallelMinutes = scheduledTasks
    .filter((t) => t.task.isParallel)
    .reduce((sum, t) => sum + t.task.estimatedMinutes, 0);
  const remainingFreeMinutes = remainingGaps.reduce((s, g) => s + (g.end - g.start), 0);
  const doneCount = scheduledTasks.filter(
    (s) => s.task.status === "verified" || s.task.status === "submitted"
  ).length;
  const completionPct = scheduledTasks.length
    ? Math.round((doneCount / scheduledTasks.length) * 100)
    : 0;
  const isDateLocked = dayTasks.some((t) => t.isPlanLocked);

  return {
    date: dateIso,
    dayOfWeek,
    isDateLocked,
    courses: coursesToday,
    scheduledTasks,
    timelineBlocks,
    summary: {
      courseMinutes,
      nonStudyBlockMinutes,
      freeTotalMinutes,
      scheduledTaskMinutes,
      parallelMinutes,
      remainingFreeMinutes,
      overloadMinutes,
      completionPct,
    },
    overloadSuggestions,
  };
}

/**
 * Generates "What should I do RIGHT NOW?" response + natural Chinese voice summary
 * for Personal Agents like 小豆 / Muse.
 */
export function buildBridgeNow(
  schedule: DailyScheduleResponse,
  nowTimeHHMM: string
): BridgeNowResponse {
  const nowMin = toMinutes(nowTimeHHMM);
  const currentBlock =
    schedule.timelineBlocks.find(
      (b) => toMinutes(b.startTime) <= nowMin && nowMin < toMinutes(b.endTime) &&
        (b.kind !== "task" || (b.scheduled.matchQuality !== "overflow" && b.scheduled.task.status !== "verified"))
    ) ?? null;

  const pendingTasks = schedule.scheduledTasks.filter(
    (t) => t.task.status !== "verified" && t.task.status !== "dropped"
  );
  const nextTask =
    pendingTasks.find((t) => t.matchQuality !== "overflow" && toMinutes(t.endTime) > nowMin) ?? null;

  let voiceSummary = "";
  if (currentBlock?.kind === "course") {
    voiceSummary = `当前日程为「${currentBlock.courseName}」（${currentBlock.startTime}-${currentBlock.endTime}）`;
    if (nextTask) {
      voiceSummary += `，${nextTask.startTime}-${nextTask.endTime} ${nextTask.task.isParallel ? "并行" : "安排"}第 ${nextTask.order} 项「${nextTask.task.title}」。`;
    }
  } else if (currentBlock?.kind === "task") {
    const t = currentBlock.scheduled;
    const crit = t.task.acceptanceCriteria[0] ? `，验收标准：${t.task.acceptanceCriteria[0]}` : "";
    voiceSummary = `现在 ${t.startTime}-${t.endTime} 建议专注第 ${t.order} 项任务「${t.task.title}」${crit}。`;
  } else if (nextTask) {
    voiceSummary = `当前处于空闲时段，今日还有 ${pendingTasks.length} 项待完成，下一项是 ${nextTask.startTime}-${nextTask.endTime} 的第 ${nextTask.order} 项「${nextTask.task.title}」。`;
  } else if (pendingTasks.length) {
    voiceSummary = `当日还有 ${pendingTasks.length} 项未完成，暂无可用的后续排期。`;
  } else {
    voiceSummary = `${schedule.date} 暂无待办任务。`;
  }

  const completedCount = schedule.scheduledTasks.filter(
    (t) => t.task.status === "verified"
  ).length;

  return {
    nowTime: nowTimeHHMM,
    date: schedule.date,
    currentBlock,
    nextTask,
    remainingCount: pendingTasks.length,
    completedCount,
    summary: schedule.summary,
    courses: schedule.courses,
    scheduledTasks: schedule.scheduledTasks,
    voiceSummary,
  };
}
