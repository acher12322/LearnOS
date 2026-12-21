import type { GoalTreeNode } from "@shared/index";
import { parseIsoParts } from "./calendar";
import type { DailyTaskCategory } from "./task-category";

export interface CourseSlot {
  id: string;
  dayOfWeek: number; // 1=Mon .. 7=Sun
  start: string; // "HH:MM"
  end: string; // "HH:MM"
  name: string;
  location?: string;
}

const COURSE_STORAGE_KEY = "learnos_timetable_v1";

export const DEFAULT_COURSES: CourseSlot[] = [
  { id: "c-mon-1", dayOfWeek: 1, start: "08:00", end: "09:40", name: "写作入门", location: "示例教室 A" },
  { id: "c-mon-2", dayOfWeek: 1, start: "14:00", end: "15:40", name: "数据分析基础", location: "示例教室 B" },
  { id: "c-tue-1", dayOfWeek: 2, start: "08:00", end: "09:40", name: "设计思维", location: "示例教室 C" },
  { id: "c-tue-2", dayOfWeek: 2, start: "14:00", end: "15:40", name: "研究方法导论", location: "示例教室 B" },
  { id: "c-wed-1", dayOfWeek: 3, start: "10:00", end: "11:40", name: "学术英语阅读", location: "示例教室 A" },
  { id: "c-thu-1", dayOfWeek: 4, start: "08:00", end: "09:40", name: "项目管理基础", location: "示例教室 C" },
  { id: "c-thu-2", dayOfWeek: 4, start: "14:00", end: "16:30", name: "编程实践工作坊", location: "示例实验室" },
  { id: "c-fri-1", dayOfWeek: 5, start: "10:00", end: "11:40", name: "批判性思维", location: "示例教室 A" },
];

export function loadCourses(): CourseSlot[] {
  if (typeof window === "undefined") return DEFAULT_COURSES;
  try {
    const raw = window.localStorage.getItem(COURSE_STORAGE_KEY);
    if (!raw) {
      window.localStorage.setItem(COURSE_STORAGE_KEY, JSON.stringify(DEFAULT_COURSES));
      return DEFAULT_COURSES;
    }
    return JSON.parse(raw) as CourseSlot[];
  } catch {
    return DEFAULT_COURSES;
  }
}

export function saveCourses(courses: CourseSlot[]): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(COURSE_STORAGE_KEY, JSON.stringify(courses));
  } catch {
    // ignore storage errors
  }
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

export function getDayOfWeekFromIso(iso: string): number {
  const p = parseIsoParts(iso);
  if (!p) return 1;
  const jsDay = new Date(p.year, p.month - 1, p.day).getDay();
  return jsDay === 0 ? 7 : jsDay; // 1=Mon..7=Sun
}

export interface ScheduleInputTask {
  goal: GoalTreeNode;
  category: DailyTaskCategory;
  durationMin: number;
  fixedStart: string | null;
}

export interface ScheduledTaskItem extends ScheduleInputTask {
  order: number; // 1, 2, 3, 4...
  startMin: number;
  endMin: number;
  startLabel: string;
  endLabel: string;
  isAutoSlotted: boolean;
  overflow: boolean;
}

export type TimelineBlock =
  | {
      kind: "course";
      id: string;
      startMin: number;
      endMin: number;
      startLabel: string;
      endLabel: string;
      name: string;
      location?: string;
    }
  | {
      kind: "task";
      id: string;
      startMin: number;
      endMin: number;
      startLabel: string;
      endLabel: string;
      task: ScheduledTaskItem;
    }
  | {
      kind: "free";
      id: string;
      startMin: number;
      endMin: number;
      startLabel: string;
      endLabel: string;
      minutes: number;
    };

interface Interval {
  start: number;
  end: number;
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

/**
 * Deterministic daily scheduler:
 * Excludes today's fixed course timetable and meal breaks, computes free windows,
 * and auto-assigns tasks (1, 2, 3, 4...) into available gaps with zero course overlap.
 */
export function computeDailySchedule(
  dateIso: string,
  tasks: ScheduleInputTask[],
  allCourses: CourseSlot[]
) {
  const dow = getDayOfWeekFromIso(dateIso);
  const coursesToday = allCourses
    .filter((c) => c.dayOfWeek === dow)
    .map((c) => ({
      ...c,
      startMin: toMinutes(c.start),
      endMin: toMinutes(c.end),
    }))
    .sort((a, b) => a.startMin - b.startMin);

  // Active study/work windows of a day (excluding lunch 12:00-13:30 & dinner 18:00-19:00)
  const baseWindows: Interval[] = [
    { start: 8 * 60, end: 12 * 60 },
    { start: 13 * 60 + 30, end: 18 * 60 },
    { start: 19 * 60, end: 22 * 60 + 30 },
  ];

  const courseIntervals: Interval[] = coursesToday.map((c) => ({
    start: c.startMin,
    end: c.endMin,
  }));

  const freeAfterCourses = subtractIntervals(baseWindows, courseIntervals);
  const courseMinutes = coursesToday.reduce((s, c) => s + Math.max(0, c.endMin - c.startMin), 0);
  const freeTotalMinutes = freeAfterCourses.reduce((s, f) => s + (f.end - f.start), 0);

  // Reserve pinned tasks first, then pack auto-slotted tasks into remaining free windows
  let remainingGaps = [...freeAfterCourses];
  const rawScheduled: Array<Omit<ScheduledTaskItem, "order">> = [];

  // 1. Pinned tasks
  const pinned = tasks.filter((t) => t.fixedStart);
  const autoTasks = tasks.filter((t) => !t.fixedStart);

  for (const t of pinned) {
    const startMin = toMinutes(t.fixedStart!);
    const endMin = startMin + t.durationMin;
    rawScheduled.push({
      ...t,
      startMin,
      endMin,
      startLabel: fromMinutes(startMin),
      endLabel: fromMinutes(endMin),
      isAutoSlotted: false,
      overflow: false,
    });
    remainingGaps = subtractIntervals(remainingGaps, [{ start: startMin, end: endMin + 10 }]);
  }

  // 2. Auto-slotted tasks placed into free windows (with 10m breathing buffer)
  let fallbackCursor = 22 * 60 + 30;
  for (const t of autoTasks) {
    const gapIdx = remainingGaps.findIndex((g) => g.end - g.start >= t.durationMin);
    if (gapIdx !== -1) {
      const gap = remainingGaps[gapIdx];
      const startMin = gap.start;
      const endMin = startMin + t.durationMin;
      rawScheduled.push({
        ...t,
        startMin,
        endMin,
        startLabel: fromMinutes(startMin),
        endLabel: fromMinutes(endMin),
        isAutoSlotted: true,
        overflow: false,
      });
      remainingGaps = subtractIntervals(remainingGaps, [{ start: startMin, end: endMin + 10 }]);
    } else if (remainingGaps.length > 0) {
      // Fit into the largest remaining gap even if slightly tight
      const best = [...remainingGaps].sort((a, b) => b.end - b.start - (a.end - a.start))[0];
      const startMin = best.start;
      const endMin = Math.min(best.end, startMin + t.durationMin);
      rawScheduled.push({
        ...t,
        startMin,
        endMin,
        startLabel: fromMinutes(startMin),
        endLabel: fromMinutes(endMin),
        isAutoSlotted: true,
        overflow: endMin - startMin < t.durationMin,
      });
      remainingGaps = subtractIntervals(remainingGaps, [{ start: startMin, end: endMin + 10 }]);
    } else {
      const startMin = fallbackCursor;
      const endMin = Math.min(23 * 60 + 50, startMin + t.durationMin);
      fallbackCursor = endMin + 5;
      rawScheduled.push({
        ...t,
        startMin,
        endMin,
        startLabel: fromMinutes(startMin),
        endLabel: fromMinutes(endMin),
        isAutoSlotted: true,
        overflow: true,
      });
    }
  }

  // Sort chronologically and assign crisp 1, 2, 3, 4 numbering
  const scheduledTasks: ScheduledTaskItem[] = rawScheduled
    .sort((a, b) => a.startMin - b.startMin)
    .map((item, idx) => ({
      ...item,
      order: idx + 1,
    }));

  // Build unified chronological timeline (Courses + Numbered Tasks + Remaining Free Windows)
  const timelineBlocks: TimelineBlock[] = [
    ...coursesToday.map<TimelineBlock>((c) => ({
      kind: "course",
      id: c.id,
      startMin: c.startMin,
      endMin: c.endMin,
      startLabel: c.start,
      endLabel: c.end,
      name: c.name,
      location: c.location,
    })),
    ...scheduledTasks.map<TimelineBlock>((task) => ({
      kind: "task",
      id: `task-${task.goal.id}`,
      startMin: task.startMin,
      endMin: task.endMin,
      startLabel: task.startLabel,
      endLabel: task.endLabel,
      task,
    })),
    ...remainingGaps.map<TimelineBlock>((g, i) => ({
      kind: "free",
      id: `free-${i}-${g.start}`,
      startMin: g.start,
      endMin: g.end,
      startLabel: fromMinutes(g.start),
      endLabel: fromMinutes(g.end),
      minutes: g.end - g.start,
    })),
  ].sort((a, b) => a.startMin - b.startMin);

  const scheduledTaskMinutes = scheduledTasks.reduce(
    (s, t) => s + Math.max(0, t.endMin - t.startMin),
    0
  );
  const remainingFreeMinutes = remainingGaps.reduce((s, g) => s + (g.end - g.start), 0);

  return {
    dayOfWeek: dow,
    coursesToday,
    scheduledTasks,
    timelineBlocks,
    summary: {
      courseMinutes,
      freeTotalMinutes,
      scheduledTaskMinutes,
      remainingFreeMinutes,
    },
  };
}
