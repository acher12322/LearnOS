import { and, eq, sql } from "drizzle-orm";
import { z } from "zod";
import {
  CreateGoalSchema,
  GoalQuerySchema,
  GoalSchema,
  UpdateGoalSchema,
  isValidGoalHierarchy,
  type CreateGoalInput,
  type Goal,
  type GoalTreeNode,
} from "@shared/index";
import type { Database } from "@server/db/client";
import { goals, tasks } from "@server/db/schema";
import { requireDomain } from "./domains";
import { RequestError } from "./errors";
import { audit, serializeRow, writeForUser, type UserDb } from "./write";

const ownedGoal = (userId: string, id: string) => and(eq(goals.userId, userId), eq(goals.id, id));
const childrenOf = (userId: string, id: string) =>
  and(eq(goals.userId, userId), eq(goals.parentId, id));
const calendarDate = z.string().date().refine((value) => !value.startsWith("0000"));

async function requireGoal(db: Database, userId: string, id: string) {
  const [row] = await db.select().from(goals).where(ownedGoal(userId, id));
  if (!row) throw new RequestError("NOT_FOUND", "目标不存在");
  return serializeRow(row);
}

export function buildGoalTree(rows: readonly Goal[]): GoalTreeNode[] {
  const nodes = new Map<string, GoalTreeNode>();
  for (const row of rows) nodes.set(row.id, { ...row, children: [] });
  const roots: GoalTreeNode[] = [];
  for (const node of nodes.values()) {
    const parent = node.parentId && nodes.get(node.parentId);
    // A filter can exclude the parent. Keep the matching subtree and the original parentId.
    if (parent) parent.children.push(node);
    else roots.push(node);
  }
  return roots;
}

export async function listGoals({ db, userId }: UserDb, params: URLSearchParams) {
  const filters = Object.fromEntries(params);
  if (Object.keys(filters).length !== params.size) {
    throw new RequestError("VALIDATION_ERROR", "同一筛选条件只能提供一次");
  }
  const query = GoalQuerySchema.strict().parse(filters);
  const rows = await db.select().from(goals).where(and(
    eq(goals.userId, userId),
    query.domainId ? eq(goals.domainId, query.domainId) : undefined,
    query.level && eq(goals.level, query.level),
    query.status && eq(goals.status, query.status)
  )).orderBy(goals.createdAt, goals.id);
  const results = rows.map(serializeRow);
  return query.tree ? buildGoalTree(results) : results;
}

async function validateGoal(
  tx: Database,
  userId: string,
  next: CreateGoalInput,
  current?: Goal
) {
  // The shared schema checks the format. PostgreSQL also requires a real calendar date.
  if (next.targetDate !== null) {
    calendarDate.parse(next.targetDate, { path: ["targetDate"] });
  }
  await requireDomain(tx, userId, next.domainId);
  if (next.parentId) {
    if (next.parentId.toLowerCase() === current?.id) {
      throw new RequestError("VALIDATION_ERROR", "目标不能将自己设为父目标");
    }
    const parent = await requireGoal(tx, userId, next.parentId);
    if (!isValidGoalHierarchy(parent.level, next.level)) {
      throw new RequestError("VALIDATION_ERROR", "子目标层级必须严格低于父目标层级");
    }
  }

  // Check both sides of a level change. Every edge must strictly increase in rank,
  // so even a simultaneous level change and move under a descendant cannot form a cycle.
  if (current && next.level !== current.level) {
    const children = await tx.select({ level: goals.level }).from(goals)
      .where(childrenOf(userId, current.id));
    if (children.some((child) => !isValidGoalHierarchy(next.level, child.level))) {
      throw new RequestError("VALIDATION_ERROR", "新层级必须高于所有现有子目标的层级");
    }
  }
}

export async function insertGoal(
  tx: Database,
  userId: string,
  input: CreateGoalInput,
  seedId?: string
): Promise<Goal> {
  await validateGoal(tx, userId, input);
  const [row] = await tx.insert(goals).values({ ...input, userId, id: seedId }).returning();
  const goal = serializeRow(row);
  await audit(tx, userId, "goal", null, goal, seedId ? "seed/demo" : undefined);
  return goal;
}

export function createGoal(ctx: UserDb, body: unknown) {
  const input = CreateGoalSchema.parse(body);
  return writeForUser(ctx, (tx) => insertGoal(tx, ctx.userId, input));
}

export function updateGoal(ctx: UserDb, id: string, body: unknown) {
  GoalSchema.shape.id.parse(id);
  const input = UpdateGoalSchema.parse(body);
  return writeForUser(ctx, async (tx) => {
    const before = await requireGoal(tx, ctx.userId, id);
    if (!Object.keys(input).length) return before;
    await validateGoal(tx, ctx.userId, { ...before, ...input }, before);
    const [row] = await tx.update(goals).set({ ...input, updatedAt: sql`clock_timestamp()` })
      .where(ownedGoal(ctx.userId, id)).returning();
    const after = serializeRow(row);
    await audit(tx, ctx.userId, "goal", before, after);
    return after;
  });
}

export function deleteGoal(ctx: UserDb, id: string) {
  GoalSchema.shape.id.parse(id);
  return writeForUser(ctx, async (tx) => {
    const before = await requireGoal(tx, ctx.userId, id);
    const [child] = await tx.select({ id: goals.id }).from(goals)
      .where(childrenOf(ctx.userId, id)).limit(1);
    if (child) throw new RequestError("CONFLICT", "该目标下仍有子目标，请先删除或重新挂接子目标");
    const linkedTasks = and(eq(tasks.userId, ctx.userId), eq(tasks.goalId, id));
    const original = await tx.select().from(tasks).where(linkedTasks);
    if (original.length) {
      const updated = await tx.update(tasks).set({ goalId: null, updatedAt: sql`clock_timestamp()` })
        .where(linkedTasks).returning();
      const prior = new Map(original.map((t) => [t.id, t]));
      for (const row of updated) {
        await audit(tx, ctx.userId, "task", serializeRow(prior.get(row.id)!), serializeRow(row), "unlink_goalId");
      }
    }
    await tx.delete(goals).where(ownedGoal(ctx.userId, id));
    await audit(tx, ctx.userId, "goal", before, null);
    return { deletedId: before.id };
  });
}
