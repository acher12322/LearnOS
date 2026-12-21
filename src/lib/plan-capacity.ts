import type { DailyScheduleResponse, ScheduledTaskBlock, UserProfile } from "@shared/index";

export type Availability = Pick<UserProfile, "weekdayAvailableMinutes" | "weekendAvailableMinutes">;

export function slotTime(slot: ScheduledTaskBlock) {
  return slot.matchQuality === "overflow" ? "待重排" : `${slot.startTime}–${slot.endTime}`;
}

export function capacityLabel(plan: ReturnType<typeof planCapacity>) {
  const over = plan.plannedMinutes - plan.capacityMinutes;
  return over > 0 ? `超出 ${over} 分钟` : plan.overloadMinutes > 0 ?
    `待重排 ${plan.overloadMinutes} 分钟` : `余 ${plan.remainingMinutes} 分钟`;
}

// The timetable gives the physical upper bound. The user's budget can be lower.
// Parallel work contributes to output, never a second time to focused load.
export function planCapacity(schedule: DailyScheduleResponse, profile: Availability) {
  const { summary, scheduledTasks, dayOfWeek } = schedule;
  const budget = dayOfWeek >= 6 ? profile.weekendAvailableMinutes : profile.weekdayAvailableMinutes;
  const capacityMinutes = Math.min(budget, summary.freeTotalMinutes);
  const main = scheduledTasks.filter((s) => !s.task.isParallel);
  const plannedMinutes = main.reduce((sum, s) => sum + s.task.estimatedMinutes, 0);
  const actualFocusMinutes = main.reduce((sum, s) => sum + s.task.actualMinutes, 0);
  const completed = scheduledTasks.filter((s) => s.task.status === "verified").length;
  return {
    capacityMinutes, plannedMinutes, actualFocusMinutes, completed, total: scheduledTasks.length,
    parallelMinutes: summary.parallelMinutes ?? 0,
    completionPct: scheduledTasks.length ? Math.round(100 * completed / scheduledTasks.length) : 0,
    remainingMinutes: Math.max(0, capacityMinutes - plannedMinutes),
    overloadMinutes: Math.max(0, plannedMinutes - capacityMinutes, summary.overloadMinutes),
  };
}
