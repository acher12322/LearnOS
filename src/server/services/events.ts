import { and, asc, eq, gte, inArray, ne, sql } from "drizzle-orm";
import { z } from "zod";
import type { CourseSlotRecord, SkillCard, TaskRecord, UserProfile } from "@shared/index";
import { planCapacity } from "@/lib/plan-capacity";
import { buildDailySchedule } from "@server/engines/scheduler.engine";
import type { Database } from "@server/db/client";
import { auditLogs, bridgeConfigs, courseSlots, tasks, userProfiles } from "@server/db/schema";
import { localClock } from "./agent-time";
import { clock, cursor, pageQuery } from "./journal";
import { serializeRow, type Change, type UserDb } from "./write";

type Profile = typeof userProfiles.$inferSelect;
type EventName = "task.created" | "task.completed" | "task.deferred" | "task.overload" |
  "skill.draft_submitted" | "block.changed";
type Event = { event: EventName; entityId: string; data: Record<string, unknown> };

function taskChanges(changes: Change[], output: Event[], days: Set<string>) {
  for (const change of changes) {
    if (change.entityType === "task" && change.after) {
      const before = change.before as TaskRecord | null;
      const task = change.after as TaskRecord;
      const { id, title, plannedDate, estimatedMinutes, actualMinutes, isParallel, status, deferCount } = task;
      const data = { id, title, plannedDate, estimatedMinutes, actualMinutes, isParallel, status, deferCount };
      if (!before) output.push({ event: "task.created", entityId: id, data });
      if (change.action !== "restore" && status === "verified" && before?.status !== "verified") {
        output.push({ event: "task.completed", entityId: id, data });
      }
      if ((before && deferCount > before.deferCount) || (!before && status === "deferred")) {
        output.push({ event: "task.deferred", entityId: id, data: { ...data, previousDate: before?.plannedDate } });
      }
      if (!before || before.plannedDate !== plannedDate || before.estimatedMinutes !== estimatedMinutes ||
        before.pinnedStartTime !== task.pinnedStartTime || before.sortOrder !== task.sortOrder ||
        before.isParallel !== isParallel || before.priority !== task.priority ||
        (before.status === "dropped") !== (status === "dropped")) {
        days.add(plannedDate);
        if (before) days.add(before.plannedDate);
      }
    } else if (change.entityType === "course_slot") {
      const block = (change.after ?? change.before) as CourseSlotRecord;
      output.push({
        event: "block.changed", entityId: block.id,
        data: { action: change.action, id: block.id, title: block.courseName, kind: block.slotKind,
          date: block.specificDate, dayOfWeek: block.dayOfWeek, startTime: block.startTime, endTime: block.endTime },
      });
    } else if (change.entityType === "skill_card") {
      const card = change.after as SkillCard | null;
      if (card?.status === "draft" && (change.before as SkillCard | null)?.status !== "draft") {
        output.push({ event: "skill.draft_submitted", entityId: card.id, data: { id: card.id, name: card.name } });
      }
    }
  }
}

// Reverse this transaction in memory to compare the previous and new capacity.
// A batch emits one overload event per affected day, not one per item or subsequent edit.
async function overloadChanges(tx: Database, profile: Profile, changes: Change[], days: Set<string>, out: Event[]) {
  const revised = changes.find((c) => c.entityType === "user_profile")?.after as UserProfile | undefined;
  const budgetChanged = revised && (profile.weekdayAvailableMinutes !== revised.weekdayAvailableMinutes ||
    profile.weekendAvailableMinutes !== revised.weekendAvailableMinutes);
  const changedBlocks = changes.filter((c) => c.entityType === "course_slot");
  const allUpcoming = budgetChanged || changedBlocks.length > 0;
  if (!allUpcoming && !days.size) return;
  const taskRows = await tx.select().from(tasks).where(and(eq(tasks.userId, profile.id),
    ne(tasks.status, "dropped"),
    allUpcoming ? gte(tasks.plannedDate, localClock().day) : inArray(tasks.plannedDate, [...days])
  )).orderBy(tasks.plannedDate, tasks.sortOrder, tasks.priority, tasks.createdAt);
  if (!taskRows.length) return;
  const current = taskRows.map(serializeRow);
  if (allUpcoming) current.forEach((task) => days.add(task.plannedDate));
  const blocks = (await tx.select().from(courseSlots).where(eq(courseSlots.userId, profile.id))).map(serializeRow);
  const beforeTasks = new Map(current.map((t) => [t.id, t]));
  const beforeBlocks = new Map(blocks.map((b) => [b.id, b]));
  for (const c of [...changes].reverse()) {
    const id = (c.after ?? c.before)!.id;
    if (c.entityType === "task") {
      if (c.before) beforeTasks.set(id, c.before as TaskRecord);
      else beforeTasks.delete(id);
    } else if (c.entityType === "course_slot") {
      if (c.before) beforeBlocks.set(id, c.before as CourseSlotRecord);
      else beforeBlocks.delete(id);
    }
  }
  for (const day of days) {
    const schedule = buildDailySchedule(day, current, blocks);
    const load = planCapacity(schedule, revised ?? profile);
    if (load.overloadMinutes <= 0) continue;
    const previous = planCapacity(buildDailySchedule(day, [...beforeTasks.values()], [...beforeBlocks.values()]), profile);
    if (load.overloadMinutes > previous.overloadMinutes) {
      out.push({ event: "task.overload", entityId: schedule.scheduledTasks[0].task.id,
        data: { date: day, ...load, previousOverloadMinutes: previous.overloadMinutes } });
    }
  }
}

export async function storeEvents(tx: Database, profile: Profile, changes: Change[]) {
  const events: Event[] = [];
  const days = new Set<string>();
  taskChanges(changes, events, days);
  await overloadChanges(tx, profile, changes, days, events);
  if (!events.length) return false;
  await tx.insert(auditLogs).values(events.map(({ event, entityId, data }) => ({
    userId: profile.id, actor: "system_rule" as const, entityType: "bridge_event",
    entityId, action: event, afterState: data, createdAt: clock,
  })));
  const [config] = await tx.select({ enabled: sql<boolean>`length(${bridgeConfigs.webhookUrl}) > 0` })
    .from(bridgeConfigs).where(eq(bridgeConfigs.userId, profile.id));
  return Boolean(config?.enabled);
}

export function eventBody(row: typeof auditLogs.$inferSelect) {
  return { id: row.id, event: row.action, entityId: row.entityId, occurredAt: row.createdAt.toISOString(), data: row.afterState };
}

export const eventsQuery = z.object({
  since: z.string().max(80).optional(), limit: z.coerce.number().int().min(1).max(200).default(50),
}).strict();

export async function getEvents({ db, userId }: UserDb, raw: unknown) {
  const input = eventsQuery.parse(raw);
  const { limit, where } = pageQuery(input);
  const rows = await db.select({ entry: auditLogs, cursor }).from(auditLogs)
    .where(and(eq(auditLogs.userId, userId), eq(auditLogs.entityType, "bridge_event"), where))
    .orderBy(asc(auditLogs.createdAt), asc(auditLogs.id)).limit(limit + 1);
  const events = rows.slice(0, limit).map(({ entry }) => eventBody(entry));
  return { events, nextCursor: rows[events.length - 1]?.cursor ?? input.since ?? null, hasMore: rows.length > limit };
}
