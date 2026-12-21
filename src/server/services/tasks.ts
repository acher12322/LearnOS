import { and, asc, desc, eq, gte, inArray, lte, not, sql } from "drizzle-orm";
import { z } from "zod";
import {
  CreateTaskSchema,
  ReorderTasksSchema,
  TaskRecordSchema,
  UpdateTaskSchema,
  type DailyScheduleResponse,
  type TaskRecord,
} from "@shared/index";
import type { Database } from "@server/db/client";
import { auditLogs, goals, tasks } from "@server/db/schema";
import {
  buildDailySchedule,
  inferEnergyLevel,
} from "@server/engines/scheduler.engine";
import { listCourses } from "./courses";
import { requireDomain } from "./domains";
import { RequestError } from "./errors";
import { audit, serializeRow, writeForUser, type UserDb } from "./write";

import { isoDay } from "./agent-time";
import { journalId, liveTask } from "./journal";

type TaskRow = typeof tasks.$inferSelect;

async function validateTaskLinks(
  tx: Database,
  userId: string,
  domainId: string | null | undefined,
  goalId: string | null | undefined
) {
  if (domainId) {
    await requireDomain(tx, userId, domainId);
  }
  if (goalId) {
    const [goal] = await tx
      .select({ id: goals.id })
      .from(goals)
      .where(and(eq(goals.id, goalId), eq(goals.userId, userId)));
    if (!goal) throw new RequestError("NOT_FOUND", "关联目标不存在");
  }
}

export function toTask(row: TaskRow): TaskRecord {
  return serializeRow(row);
}

export async function listTasks(
  { db, userId }: UserDb,
  date?: string
): Promise<TaskRecord[]> {
  const cond = date
    ? and(eq(tasks.userId, userId), eq(tasks.plannedDate, date))
    : eq(tasks.userId, userId);

  const rows = await db
    .select()
    .from(tasks)
    .where(and(liveTask, cond))
    .orderBy(asc(tasks.plannedDate), asc(tasks.sortOrder), asc(tasks.priority), asc(tasks.createdAt));

  return rows.map(toTask);
}

export async function listTasksFiltered(
  { db, userId }: UserDb,
  filter: {
    date?: string;
    from?: string;
    to?: string;
    status?: TaskRecord["status"];
    source?: TaskRecord["source"];
  }
): Promise<TaskRecord[]> {
  const rows = await db
    .select()
    .from(tasks)
    .where(
      and(
        eq(tasks.userId, userId),
        liveTask,
        filter.date ? eq(tasks.plannedDate, filter.date) : undefined,
        filter.from ? gte(tasks.plannedDate, filter.from) : undefined,
        filter.to ? lte(tasks.plannedDate, filter.to) : undefined,
        filter.status ? eq(tasks.status, filter.status) : undefined,
        filter.source ? eq(tasks.source, filter.source) : undefined
      )
    )
    .orderBy(asc(tasks.plannedDate), asc(tasks.sortOrder), asc(tasks.priority), asc(tasks.createdAt));

  return rows.map(toTask);
}

export async function createTask(
  ctx: UserDb,
  raw: unknown
): Promise<TaskRecord> {
  const input = CreateTaskSchema.parse(raw);
  isoDay.parse(input.plannedDate);
  if (input.deadlineAt) isoDay.parse(input.deadlineAt);
  const energyLevel =
    input.energyLevel ??
    inferEnergyLevel(input.title, input.taskType, input.estimatedMinutes);

  return writeForUser(ctx, async (tx) => {
    await validateTaskLinks(tx, ctx.userId, input.domainId, input.goalId);
    let sortOrder = input.sortOrder;
    if (sortOrder === undefined) {
      const existing = await tx
        .select({ sortOrder: tasks.sortOrder })
        .from(tasks)
        .where(
          and(
            eq(tasks.userId, ctx.userId),
            liveTask, eq(tasks.plannedDate, input.plannedDate)
          )
        );
      sortOrder = existing.reduce((max, r) => Math.max(max, r.sortOrder + 1), 0);
    }

    const [inserted] = await tx
      .insert(tasks)
      .values({
        userId: ctx.userId,
        domainId: input.domainId,
        goalId: input.goalId,
        title: input.title,
        taskType: input.taskType,
        energyLevel,
        plannedDate: input.plannedDate,
        pinnedStartTime: input.pinnedStartTime,
        estimatedMinutes: input.estimatedMinutes,
        priority: input.priority,
        deadlineAt: input.deadlineAt,
        acceptanceCriteria: input.acceptanceCriteria,
        status: input.status,
        deferCount: input.status === "deferred" ? 1 : 0,
        consecutiveDeferCount: input.status === "deferred" ? 1 : 0,
        sortOrder,
        isPlanLocked: input.isPlanLocked,
        isParallel: input.isParallel,
        parallelWith: input.parallelWith,
        tags: input.tags,
        note: input.note,
        evidenceNote: input.evidenceNote,
        source: input.source,
      })
      .returning();

    const record = toTask(inserted);
    await audit(tx, ctx.userId, "task", null, record);
    return record;
  });
}

export async function updateTask(
  ctx: UserDb,
  id: string,
  raw: unknown,
  fromBridge = false
): Promise<TaskRecord> {
  TaskRecordSchema.shape.id.parse(id);
  const input = UpdateTaskSchema.parse(raw);
  if (input.plannedDate) isoDay.parse(input.plannedDate);
  if (input.deadlineAt) isoDay.parse(input.deadlineAt);
  return writeForUser(ctx, async (tx) => {
    const [existing] = await tx
      .select()
      .from(tasks)
      .where(and(liveTask, eq(tasks.id, id), eq(tasks.userId, ctx.userId)));
    if (!existing) throw new RequestError("NOT_FOUND", "任务不存在");

    // Enforce plan lock: locked tasks allow execution updates (status/actualMinutes) or explicit unlock,
    // but block arbitrary structural changes to title/date/time/duration/priority.
    const isUnlocking = !fromBridge && input.isPlanLocked === false;
    if (existing.isPlanLocked && !isUnlocking) {
      const structuralFieldsChanged =
        input.title !== undefined ||
        input.plannedDate !== undefined ||
        input.pinnedStartTime !== undefined ||
        input.estimatedMinutes !== undefined ||
        input.priority !== undefined ||
        (fromBridge && (input.sortOrder !== undefined || input.isParallel !== undefined ||
          input.parallelWith !== undefined || input.deadlineAt !== undefined || input.status === "dropped"));
      if (structuralFieldsChanged) {
        throw new RequestError("CONFLICT", "该任务已锁定计划，请先解锁后再修改内容或排期");
      }
    }

    await validateTaskLinks(tx, ctx.userId, input.domainId, input.goalId);

    const before = toTask(existing);
    const isDeferred =
      (input.status === "deferred" && existing.status !== "deferred") ||
      (input.plannedDate !== undefined && input.plannedDate > existing.plannedDate);
    const deferPatch = isDeferred
      ? {
          deferCount: existing.deferCount + 1,
          consecutiveDeferCount: existing.consecutiveDeferCount + 1,
        }
      : input.status === "verified"
        ? { consecutiveDeferCount: 0 }
        : {};

    const [updated] = await tx
      .update(tasks)
      .set({ ...input, ...deferPatch, updatedAt: new Date() })
      .where(and(liveTask, eq(tasks.id, id), eq(tasks.userId, ctx.userId)))
      .returning();

    const after = toTask(updated);
    await audit(tx, ctx.userId, "task", before, after, fromBridge ? "bridge_update" : undefined);
    return after;
  });
}

const focusSession = z.object({
  startedAt: z.number().int().positive().safe(),
  minutes: z.number().int().min(1).max(1440),
}).strict();

// The main page and mini window can both observe the same deadline. The audit
// row is also the receipt. Always add to the server value under the owner lock.
export async function recordFocus(ctx: UserDb, id: string, raw: unknown) {
  TaskRecordSchema.shape.id.parse(id);
  const { startedAt, minutes } = focusSession.parse(raw);
  const receipt = journalId("pomodoro.v1", ctx.userId, String(startedAt));
  return writeForUser(ctx, async (tx) => {
    const match = and(liveTask, eq(tasks.id, id), eq(tasks.userId, ctx.userId));
    const [task] = await tx.select().from(tasks).where(match);
    if (!task) throw new RequestError("NOT_FOUND", "任务不存在");
    const [previous] = await tx.select({ taskId: auditLogs.entityId }).from(auditLogs)
      .where(and(eq(auditLogs.id, receipt), eq(auditLogs.userId, ctx.userId)));
    if (previous) {
      if (previous.taskId !== id) throw new RequestError("CONFLICT", "这段专注已计入另一项任务");
      return toTask(task);
    }
    const actualMinutes = Math.min(1440, task.actualMinutes + minutes);
    const [saved] = await tx.update(tasks).set({ actualMinutes, updatedAt: new Date() }).where(match).returning();
    const result = toTask(saved);
    await audit(tx, ctx.userId, "task", toTask(task), result, "pomodoro", "user", "focus", receipt);
    return result;
  });
}

export async function deleteTask(ctx: UserDb, id: string): Promise<{ deletedId: string }> {
  const { deletedId } = await softDeleteTask(ctx, id);
  return { deletedId };
}

export async function softDeleteTask(ctx: UserDb, id: string) {
  TaskRecordSchema.shape.id.parse(id);
  return writeForUser(ctx, async (tx) => {
    const where = and(liveTask, eq(tasks.userId, ctx.userId), eq(tasks.id, id));
    const [existing] = await tx.select().from(tasks).where(where);
    if (!existing) throw new RequestError("NOT_FOUND", "任务不存在");
    if (existing.isPlanLocked) throw new RequestError("CONFLICT", "该任务已锁定计划，请先解锁后再删除");
    const [row] = await tx.update(tasks).set({ status: "dropped", updatedAt: new Date() })
      .where(where).returning();
    await audit(tx, ctx.userId, "task", toTask(existing), toTask(row), "30d", "user", "soft_delete");
    return { deletedId: existing.id, date: existing.plannedDate };
  });
}

export async function restoreTask(ctx: UserDb, id: string) {
  TaskRecordSchema.shape.id.parse(id);
  return writeForUser(ctx, async (tx) => {
    const where = and(eq(tasks.userId, ctx.userId), eq(tasks.id, id), not(liveTask));
    const [deleted] = await tx.select().from(tasks).where(where);
    if (!deleted) throw new RequestError("NOT_FOUND", "未找到可恢复的任务");
    const [entry] = await tx.select({
      before: auditLogs.beforeState,
      expired: sql<boolean>`${auditLogs.createdAt} + interval '30 days' <= clock_timestamp()`,
    }).from(auditLogs).where(and(eq(auditLogs.userId, ctx.userId), eq(auditLogs.entityId, id),
      eq(auditLogs.entityType, "task"), eq(auditLogs.action, "soft_delete")))
      .orderBy(desc(auditLogs.createdAt), desc(auditLogs.id)).limit(1);
    if (!entry || entry.expired) throw new RequestError("CONFLICT", "已超过 30 天恢复期限");
    // Keep any domain/goal unlinks that happened while this task was in the trash.
    const { status } = TaskRecordSchema.parse(entry.before);
    const [row] = await tx.update(tasks).set({ status, updatedAt: new Date() }).where(where).returning();
    const task = toTask(row);
    await audit(tx, ctx.userId, "task", toTask(deleted), task, undefined, "user", "restore");
    return { task };
  });
}

export async function listDeletedTasks({ db, userId }: UserDb) {
  const rows = await db.select({
    id: tasks.id, title: tasks.title, plannedDate: tasks.plannedDate,
    // Qualify outer names explicitly in SELECT expressions. Drizzle removes
    // column prefixes on single-table projections, including inside raw SQL.
    deletedAt: sql<string>`(SELECT max(a.created_at) FROM audit_logs a WHERE a.user_id = "tasks".user_id
      AND a.entity_id = "tasks".id AND a.entity_type = 'task' AND a.action = 'soft_delete')`,
  }).from(tasks).where(and(eq(tasks.userId, userId), not(liveTask)));
  return { tasks: rows.flatMap((row) => {
    const date = new Date(row.deletedAt);
    const expires = date.getTime() + 30 * 86_400_000;
    return expires <= Date.now() ? [] : [{ ...row, deletedAt: date.toISOString(), restoreUntil: new Date(expires).toISOString() }];
  }).sort((a, b) => b.deletedAt.localeCompare(a.deletedAt)) };
}

export async function getDailySchedule(
  ctx: UserDb,
  dateIso: string
): Promise<DailyScheduleResponse> {
  if (!isoDay.safeParse(dateIso).success) {
    throw new RequestError("VALIDATION_ERROR", "日期格式必须为 YYYY-MM-DD");
  }
  const [dayTasks, allCourses] = await Promise.all([
    listTasks(ctx, dateIso),
    listCourses(ctx),
  ]);
  return buildDailySchedule(dateIso, dayTasks, allCourses);
}

export async function reorderTasks(
  ctx: UserDb,
  raw: unknown
): Promise<DailyScheduleResponse> {
  const input = ReorderTasksSchema.parse(raw);

  await writeForUser(ctx, async (tx) => {
    const owned = await tx
      .select()
      .from(tasks)
      .where(
        and(
          eq(tasks.userId, ctx.userId),
          liveTask, eq(tasks.plannedDate, input.date),
          inArray(tasks.id, input.orderedTaskIds)
        )
      );
    const previous = new Map(owned.map((row) => [row.id, row]));
    for (let idx = 0; idx < input.orderedTaskIds.length; idx++) {
      const taskId = input.orderedTaskIds[idx];
      const before = previous.get(taskId);
      if (!before || before.sortOrder === idx) continue;
      const [row] = await tx
        .update(tasks)
        .set({ sortOrder: idx, updatedAt: new Date() })
        .where(and(liveTask, eq(tasks.id, taskId), eq(tasks.userId, ctx.userId))).returning();
      await audit(tx, ctx.userId, "task", toTask(before), toTask(row), "reorder");
      previous.set(taskId, row);
    }
  });

  return getDailySchedule(ctx, input.date);
}
