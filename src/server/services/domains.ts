import { and, desc, eq, sql } from "drizzle-orm";
import {
  CreateLearningDomainSchema,
  LearningDomainSchema,
  UpdateLearningDomainSchema,
  type CreateLearningDomainInput,
  type LearningDomain,
} from "@shared/index";
import type { Database } from "@server/db/client";
import { goals, learningDomains as domains, tasks } from "@server/db/schema";
import { RequestError } from "./errors";
import { audit, serializeRow, writeForUser, type UserDb } from "./write";

const ownedDomain = (userId: string, id: string) =>
  and(eq(domains.userId, userId), eq(domains.id, id));

export async function requireDomain(db: Database, userId: string, id: string) {
  const [row] = await db.select().from(domains).where(ownedDomain(userId, id));
  if (!row) throw new RequestError("NOT_FOUND", "学习方向不存在");
  return serializeRow(row);
}

export async function listDomains({ db, userId }: UserDb): Promise<LearningDomain[]> {
  const rows = await db.select().from(domains).where(eq(domains.userId, userId))
    .orderBy(desc(domains.priority), domains.sortOrder, domains.createdAt, domains.id);
  return rows.map(serializeRow);
}

export async function insertDomain(
  tx: Database,
  userId: string,
  input: CreateLearningDomainInput,
  seedId?: string
): Promise<LearningDomain> {
  const sortOrder = input.sortOrder ?? await tx.$count(domains, eq(domains.userId, userId));
  const [row] = await tx.insert(domains).values({ ...input, userId, sortOrder, id: seedId }).returning();
  const domain = serializeRow(row);
  await audit(tx, userId, "learning_domain", null, domain, seedId ? "seed/demo" : undefined);
  return domain;
}

export function createDomain(ctx: UserDb, body: unknown) {
  const input = CreateLearningDomainSchema.parse(body);
  return writeForUser(ctx, (tx) => insertDomain(tx, ctx.userId, input));
}

export function updateDomain(ctx: UserDb, id: string, body: unknown) {
  LearningDomainSchema.shape.id.parse(id);
  const input = UpdateLearningDomainSchema.parse(body);
  return writeForUser(ctx, async (tx) => {
    const before = await requireDomain(tx, ctx.userId, id);
    if (!Object.keys(input).length) return before;
    const [row] = await tx.update(domains).set({ ...input, updatedAt: sql`clock_timestamp()` })
      .where(ownedDomain(ctx.userId, id)).returning();
    const after = serializeRow(row);
    await audit(tx, ctx.userId, "learning_domain", before, after);
    return after;
  });
}

export function deleteDomain(ctx: UserDb, id: string) {
  LearningDomainSchema.shape.id.parse(id);
  return writeForUser(ctx, async (tx) => {
    const before = await requireDomain(tx, ctx.userId, id);
    const [linked] = await tx.select({ id: goals.id }).from(goals)
      .where(and(eq(goals.userId, ctx.userId), eq(goals.domainId, id))).limit(1);
    if (linked) {
      throw new RequestError("CONFLICT", "该学习方向仍有关联目标，请先转移或删除目标，或停用该方向");
    }
    const linkedTasks = and(eq(tasks.userId, ctx.userId), eq(tasks.domainId, id));
    const original = await tx.select().from(tasks).where(linkedTasks);
    if (original.length) {
      const updated = await tx.update(tasks).set({ domainId: null, updatedAt: sql`clock_timestamp()` })
        .where(linkedTasks).returning();
      const prior = new Map(original.map((t) => [t.id, t]));
      for (const row of updated) {
        await audit(tx, ctx.userId, "task", serializeRow(prior.get(row.id)!), serializeRow(row), "unlink_domainId");
      }
    }
    await tx.delete(domains).where(ownedDomain(ctx.userId, id));
    await audit(tx, ctx.userId, "learning_domain", before, null);
    return { deletedId: before.id };
  });
}
