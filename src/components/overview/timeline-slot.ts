import type { DailyTimelineBlock } from "@shared/index";
import { toMinutes } from "@server/engines/scheduler.engine";

// Keep short slots legible and long classes compact. Never infer a time from
// an overflow placeholder, or change where the scheduler placed a task.
export function timelineSlot(block: DailyTimelineBlock, now?: number) {
  const scheduled = block.kind === "task" ? block.scheduled : null;
  const overflow = scheduled?.matchQuality === "overflow";
  const start = toMinutes(block.startTime);
  const end = toMinutes(block.endTime);
  const kind = overflow ? "overflow"
    : scheduled?.task.status === "verified" ? "done"
    : scheduled?.task.isParallel ? "parallel"
    : block.kind;

  return {
    "data-slot": kind,
    "data-current": !overflow && now !== undefined && now >= start && now < end,
    style: overflow || kind === "free" ? undefined : {
      minHeight: Math.max(56, Math.min(88, 44 + (end - start) * 0.4)),
    },
  };
}

export function formatMinutesHHMM(totalMinutes: number): string {
  const clamped = Math.max(0, Math.min(23 * 60 + 59, Math.floor(totalMinutes)));
  const h = Math.floor(clamped / 60);
  const m = clamped % 60;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
}

/**
 * Returns the live vertical progress (8%..92%) inside a timeline block when `nowMinutes`
 * falls within `[startTime, endTime)`, or `null` otherwise.
 */
export function getNowBlockProgressPct(
  block: DailyTimelineBlock,
  nowMinutes: number | undefined
): number | null {
  if (nowMinutes === undefined) return null;
  if (block.kind === "task" && block.scheduled.matchQuality === "overflow") return null;
  const start = toMinutes(block.startTime);
  const end = toMinutes(block.endTime);
  if (end <= start || nowMinutes < start || nowMinutes >= end) return null;
  const raw = ((nowMinutes - start) / (end - start)) * 100;
  return Math.max(10, Math.min(90, Math.round(raw)));
}
