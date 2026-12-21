import { and, desc, eq } from "drizzle-orm";
import {
  CreateSkillCardSchema,
  GenerateSkillInputSchema,
  SkillCardSchema,
  UpdateSkillCardSchema,
  type GenerateSkillResponse,
  type SkillCard,
} from "@shared/index";
import { skillCards, tasks } from "@server/db/schema";
import {
  generateSkillDraft,
  renderSkillMarkdown,
  slugifySkillName,
} from "@server/engines/skill-generator.engine";
import { RequestError } from "./errors";
import { liveTask } from "./journal";
import { toTask } from "./tasks";
import { audit, serializeRow, writeForUser, type UserDb } from "./write";

function toSkill(row: typeof skillCards.$inferSelect): SkillCard {
  return serializeRow(row);
}

export async function listSkills({ db, userId }: UserDb): Promise<SkillCard[]> {
  const rows = await db
    .select()
    .from(skillCards)
    .where(eq(skillCards.userId, userId))
    .orderBy(desc(skillCards.updatedAt));
  return rows.map(toSkill);
}

export async function createSkill(ctx: UserDb, raw: unknown): Promise<SkillCard> {
  const input = CreateSkillCardSchema.parse(raw);
  const slug = input.slug?.trim() || slugifySkillName(input.name);
  const markdownContent =
    input.markdownContent?.trim() ||
    renderSkillMarkdown({
      name: input.name,
      slug,
      version: input.version,
      domainTag: input.domainTag,
      triggerScenario: input.triggerScenario,
      coreSteps: input.coreSteps,
      pitfalls: input.pitfalls,
      acceptanceChecklist: input.acceptanceChecklist,
    });

  return writeForUser(ctx, async (tx) => {
    const [inserted] = await tx
      .insert(skillCards)
      .values({
        userId: ctx.userId,
        name: input.name,
        slug,
        version: input.version,
        status: input.status,
        domainTag: input.domainTag,
        triggerScenario: input.triggerScenario,
        coreSteps: input.coreSteps,
        pitfalls: input.pitfalls,
        acceptanceChecklist: input.acceptanceChecklist,
        markdownContent,
        sourceSummary: input.sourceSummary,
      })
      .returning();
    const record = toSkill(inserted);
    await audit(tx, ctx.userId, "skill_card", null, record);
    return record;
  });
}

export async function updateSkill(
  ctx: UserDb,
  id: string,
  raw: unknown
): Promise<SkillCard> {
  SkillCardSchema.shape.id.parse(id);
  const input = UpdateSkillCardSchema.parse(raw);
  return writeForUser(ctx, async (tx) => {
    const [existing] = await tx
      .select()
      .from(skillCards)
      .where(and(eq(skillCards.id, id), eq(skillCards.userId, ctx.userId)));
    if (!existing) throw new RequestError("NOT_FOUND", "Skill 卡片不存在");

    const before = toSkill(existing);
    const merged = {
      name: input.name ?? existing.name,
      slug: input.slug ?? existing.slug,
      version: input.version ?? existing.version,
      domainTag: input.domainTag ?? existing.domainTag,
      triggerScenario: input.triggerScenario ?? existing.triggerScenario,
      coreSteps: input.coreSteps ?? existing.coreSteps,
      pitfalls: input.pitfalls ?? existing.pitfalls,
      acceptanceChecklist: input.acceptanceChecklist ?? existing.acceptanceChecklist,
    };

    const markdownContent =
      input.markdownContent ?? renderSkillMarkdown(merged);

    const [updated] = await tx
      .update(skillCards)
      .set({
        ...input,
        markdownContent,
        updatedAt: new Date(),
      })
      .where(and(eq(skillCards.id, id), eq(skillCards.userId, ctx.userId)))
      .returning();
    const after = toSkill(updated);
    await audit(tx, ctx.userId, "skill_card", before, after);
    return after;
  });
}

export async function deleteSkill(
  ctx: UserDb,
  id: string
): Promise<{ deletedId: string }> {
  SkillCardSchema.shape.id.parse(id);
  return writeForUser(ctx, async (tx) => {
    const [existing] = await tx
      .select()
      .from(skillCards)
      .where(and(eq(skillCards.id, id), eq(skillCards.userId, ctx.userId)));
    if (!existing) throw new RequestError("NOT_FOUND", "Skill 卡片不存在");

    const before = toSkill(existing);
    await tx
      .delete(skillCards)
      .where(and(eq(skillCards.id, id), eq(skillCards.userId, ctx.userId)));
    await audit(tx, ctx.userId, "skill_card", before, null);
    return { deletedId: id };
  });
}

export async function autoGenerateSkill(
  ctx: UserDb,
  raw: unknown
): Promise<GenerateSkillResponse> {
  const input = GenerateSkillInputSchema.parse(raw);
  let recentCompleted = [] as ReturnType<typeof toTask>[];

  if (input.includeRecentCompletedTasks) {
    const rows = await ctx.db
      .select()
      .from(tasks)
      .where(and(liveTask, eq(tasks.userId, ctx.userId), eq(tasks.status, "verified")))
      .orderBy(desc(tasks.updatedAt))
      .limit(5);
    recentCompleted = rows.map(toTask);
  }

  return generateSkillDraft(input, recentCompleted);
}
