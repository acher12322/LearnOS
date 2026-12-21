import crypto from "node:crypto";
import { capacityLabel, planCapacity, slotTime } from "@/lib/plan-capacity";
import { z } from "zod";
import { and, eq } from "drizzle-orm";
import {
  BridgeCreateSkillDraftSchema,
  BridgeIngestInputSchema,
  BridgeNotifyInputSchema,
  BridgePatchTaskSchema,
  TASK_SOURCES,
  TASK_STATUSES,
  TaskRecordSchema,
  UpdateBridgeConfigSchema,
  type BridgeConfig,
  type BridgeIngestResponse,
  type BridgeNotifyResponse,
  type BridgeNowResponse,
  type BridgeRemindersResponse,
  type RotateBridgeTokenResponse,
  type SkillCard,
  type TaskRecord,
} from "@shared/index";
import type { Database } from "@server/db/client";
import { auditLogs, bridgeConfigs, goals, tasks, userProfiles } from "@server/db/schema";
import { activeHook, checkWebhookUrl, postSigned } from "./signing";
import { isoDay, localClock, shiftDay } from "./agent-time";
import { checkInput, clock, digest, liveTask, operatorReason, receiptId } from "./journal";
import {
  buildBridgeNow,
  inferEnergyLevel,
  toMinutes,
} from "@server/engines/scheduler.engine";
import {
  buildDailyReminders,
} from "@server/engines/reminders.engine";
import { listCourses } from "./courses";
import { listDomains, requireDomain } from "./domains";
import { RequestError } from "./errors";
import { listGoals } from "./goals";
import { createSkill, listSkills } from "./skills";
import { getDailySchedule, listTasksFiltered, softDeleteTask, toTask, updateTask } from "./tasks";
import { audit, serializeRow, writeForUser, type UserDb } from "./write";

function todayIsoLocal(): string {
  return localClock().day;
}

function nowHHMMLocal(): string {
  return localClock().time;
}

function toBridgeConfig(row: typeof bridgeConfigs.$inferSelect): BridgeConfig {
  return {
    agentName: row.agentName,
    webhookUrl: row.webhookUrl,
    notifyBeforeMinutes: row.notifyBeforeMinutes,
    notifyOnScheduleConfirm: row.notifyOnScheduleConfirm,
    notifyEveningReview: row.notifyEveningReview,
    hasToken: Boolean(row.tokenHash),
    tokenPreview: row.tokenPreview,
    updatedAt: row.updatedAt.toISOString(),
  };
}

export async function resolveUserIdByBridgeToken(
  db: Database,
  bearerToken: string
): Promise<string | null> {
  const clean = bearerToken.trim();
  if (!clean) return null;
  const hash = digest(clean);
  const [row] = await db
    .select({ userId: bridgeConfigs.userId })
    .from(bridgeConfigs)
    .where(eq(bridgeConfigs.tokenHash, hash));
  return row?.userId ?? null;
}

export async function getBridgeConfig(ctx: UserDb): Promise<BridgeConfig> {
  const [existing] = await ctx.db
    .select()
    .from(bridgeConfigs)
    .where(eq(bridgeConfigs.userId, ctx.userId));
  if (existing) return toBridgeConfig(existing);

  // Reading settings must not create an unaudited row.
  return {
    agentName: "小豆 / Muse", webhookUrl: "", notifyBeforeMinutes: 10,
    notifyOnScheduleConfirm: true, notifyEveningReview: true, hasToken: false,
    tokenPreview: null, updatedAt: new Date(0).toISOString(),
  };
}

export async function updateBridgeConfig(
  ctx: UserDb,
  raw: unknown
): Promise<BridgeConfig> {
  const input = UpdateBridgeConfigSchema.parse(raw);
  if (input.webhookUrl) checkWebhookUrl(input.webhookUrl);
  return writeForUser(ctx, async (tx) => {
    const [existing] = await tx
      .select()
      .from(bridgeConfigs)
      .where(eq(bridgeConfigs.userId, ctx.userId));

    if (!existing) {
      const [inserted] = await tx
        .insert(bridgeConfigs)
        .values({ userId: ctx.userId, ...input })
        .returning();
      const after = toBridgeConfig(inserted);
      await audit(tx, ctx.userId, "bridge_config", null, { id: ctx.userId, ...after });
      return after;
    }

    const before = toBridgeConfig(existing);
    if (input.webhookUrl !== undefined && input.webhookUrl !== existing.webhookUrl && existing.webhookUrl) {
      // The legacy URL field can turn a destination off, never reactivate a past secret.
      await tx.insert(auditLogs).values({
        userId: ctx.userId, entityId: ctx.userId, entityType: "webhook_vault", actor: "user",
        action: "disable", afterState: null, createdAt: clock,
      });
    }
    const [updated] = await tx
      .update(bridgeConfigs)
      .set({ ...input, updatedAt: new Date() })
      .where(eq(bridgeConfigs.userId, ctx.userId))
      .returning();
    const after = toBridgeConfig(updated);
    await audit(
      tx,
      ctx.userId,
      "bridge_config",
      { id: ctx.userId, ...before },
      { id: ctx.userId, ...after }
    );
    return after;
  });
}

export async function rotateBridgeToken(
  ctx: UserDb
): Promise<RotateBridgeTokenResponse> {
  const token = `los_${crypto.randomBytes(20).toString("hex")}`;
  const tokenHash = digest(token);
  const tokenPreview = `los_•••• · ${tokenHash.slice(0, 8)}`;
  const now = new Date();

  await writeForUser(ctx, async (tx) => {
    const [existing] = await tx
      .select()
      .from(bridgeConfigs)
      .where(eq(bridgeConfigs.userId, ctx.userId));
    if (!existing) {
      await tx.insert(bridgeConfigs).values({
        userId: ctx.userId,
        tokenHash,
        tokenPreview,
        updatedAt: now,
      });
    } else {
      await tx
        .update(bridgeConfigs)
        .set({ tokenHash, tokenPreview, updatedAt: now })
        .where(eq(bridgeConfigs.userId, ctx.userId));
    }
    await audit(
      tx,
      ctx.userId,
      "bridge_config",
      existing ? { id: ctx.userId, tokenPreview: existing.tokenPreview } : null,
      { id: ctx.userId, tokenPreview },
      "rotate_bridge_token"
    );
  });

  return { token, tokenPreview, createdAt: now.toISOString() };
}

function parseRawTextToTasks(rawText: string) {
  const lines = rawText
    .split(/[\r\n；;]+/)
    .map((s) => s.replace(/^\s*(?:[-•*]+\s*|\d+[.、)]\s*)?/, "").trim())
    .filter((s) => s.length >= 2);

  return lines.map((line) => {
    const parts = line.split(/[|｜]/).map((s) => s.trim());
    // Support both "任务 | 60m | 验收标准" and "分类 | 任务 | 60m | 验收标准"
    const categoryPrefixes = new Set(["学习", "工作", "科研", "项目", "生活"]);
    let title = parts[0];
    let rest = parts.slice(1);
    if (parts.length >= 2 && categoryPrefixes.has(parts[0])) {
      title = parts[1];
      rest = parts.slice(2);
    }

    let estimatedMinutes = 60;
    let pinnedStartTime: string | null = null;
    const acceptanceCriteria: string[] = [];

    for (const seg of rest) {
      if (!seg) continue;
      const dur = seg.match(/^(\d+)\s*(?:m|min|分|分钟)?$/i);
      const time = seg.match(/^([01]\d|2[0-3]):([0-5]\d)$/);
      if (dur) {
        estimatedMinutes = Math.max(15, Math.min(360, Number(dur[1])));
      } else if (time) {
        pinnedStartTime = seg;
      } else {
        acceptanceCriteria.push(seg);
      }
    }

    return {
      domainId: null as string | null,
      goalId: null as string | null,
      title: title.slice(0, 200),
      taskType: "input" as const,
      energyLevel: inferEnergyLevel(title, "input", estimatedMinutes),
      estimatedMinutes,
      priority: 2,
      deadlineAt: null as string | null,
      pinnedStartTime,
      isPlanLocked: false,
      isParallel: false,
      parallelWith: null as string | null,
      tags: categoryPrefixes.has(parts[0]) ? [parts[0]] : [],
      note: "",
      evidenceNote: "",
      acceptanceCriteria,
    };
  });
}

export async function ingestFromBridge(
  ctx: UserDb,
  raw: unknown
): Promise<BridgeIngestResponse> {
  const input = BridgeIngestInputSchema.parse(raw);
  checkInput(input);
  const date = isoDay.parse(input.date ?? todayIsoLocal());
  const receipt = input.idempotencyKey ? receiptId(ctx.userId, input.idempotencyKey) : null;
  const requestHash = digest(JSON.stringify(input));

  const items = [
    ...(input.tasks ?? []).map((t) => {
      const pinnedStartTime = t.pinnedStartTime ?? t.startTime ?? null;
      let estimatedMinutes = t.estimatedMinutes ?? t.minutes;
      if (estimatedMinutes === undefined && pinnedStartTime && t.endTime) {
        const diff = toMinutes(t.endTime) - toMinutes(pinnedStartTime);
        if (diff >= 15 && diff <= 360) estimatedMinutes = diff;
      }
      estimatedMinutes = estimatedMinutes ?? 60;
      const acceptanceCriteria = t.acceptanceCriteria ?? t.criteria ?? [];
      const taskType = t.taskType ?? ("input" as const);
      return {
        domainId: t.domainId ?? null,
        goalId: t.goalId ?? null,
        title: t.title,
        taskType,
        energyLevel: t.energyLevel ?? inferEnergyLevel(t.title, taskType, estimatedMinutes),
        estimatedMinutes,
        priority: t.priority,
        deadlineAt: t.deadlineAt ?? null,
        pinnedStartTime,
        isPlanLocked: t.isPlanLocked ?? t.lockTime ?? false,
        isParallel: t.isParallel ?? false,
        parallelWith: t.parallelWith ?? null,
        tags: t.tags ?? [],
        note: t.note ?? "",
        evidenceNote: t.evidenceNote ?? "",
        acceptanceCriteria,
      };
    }),
    ...(input.rawText ? parseRawTextToTasks(input.rawText) : []),
  ];

  if (items.length === 0 || items.some((item) => !item.title.trim())) {
    throw new RequestError("VALIDATION_ERROR", "未解析到有效任务，请检查格式");
  }

  return writeForUser(ctx, async (tx, profile) => {
    if (receipt) {
      const [previous] = await tx.select({ data: auditLogs.afterState }).from(auditLogs)
        .where(and(eq(auditLogs.id, receipt), eq(auditLogs.userId, ctx.userId),
          eq(auditLogs.entityType, "bridge_receipt")));
      if (previous) {
        const saved = previous.data as { requestHash: string; response: BridgeIngestResponse };
        if (saved.requestHash !== requestHash) {
          throw new RequestError("CONFLICT", "该幂等键已用于其他内容，请使用新键");
        }
        return saved.response;
      }
    }
    for (const item of items) {
      if (item.deadlineAt) isoDay.parse(item.deadlineAt);
      if (item.domainId) {
        await requireDomain(tx, ctx.userId, item.domainId);
      }
      if (item.goalId) {
        const [goal] = await tx
          .select({ id: goals.id })
          .from(goals)
          .where(and(eq(goals.id, item.goalId), eq(goals.userId, ctx.userId)));
        if (!goal) throw new RequestError("NOT_FOUND", "关联目标不存在");
      }
    }

    const existing = await tx
      .select({ sortOrder: tasks.sortOrder })
      .from(tasks)
      .where(and(liveTask, eq(tasks.userId, ctx.userId), eq(tasks.plannedDate, date)));
    let nextOrder = existing.reduce((m, r) => Math.max(m, r.sortOrder + 1), 0);

    // Keep each SQL statement bounded without truncating the supported rawText payload.
    const createdTasks: TaskRecord[] = [];
    for (let offset = 0; offset < items.length; offset += 300) {
      const rows = await tx.insert(tasks).values(
        items.slice(offset, offset + 300).map((item) => ({
          userId: ctx.userId,
          domainId: item.domainId,
          goalId: item.goalId,
          title: item.title,
          taskType: item.taskType,
          energyLevel: item.energyLevel,
          plannedDate: date,
          pinnedStartTime: item.pinnedStartTime,
          estimatedMinutes: item.estimatedMinutes,
          priority: item.priority,
          deadlineAt: item.deadlineAt,
          acceptanceCriteria: item.acceptanceCriteria,
          status: "draft" as const,
          sortOrder: nextOrder++,
          isPlanLocked: item.isPlanLocked,
          isParallel: item.isParallel,
          parallelWith: item.parallelWith,
          tags: item.tags,
          note: item.note,
          evidenceNote: item.evidenceNote,
          source: "agent_bridge" as const,
        }))
      ).returning();
      createdTasks.push(...rows.map(toTask));
    }
    for (const t of createdTasks) {
      await audit(
        tx,
        ctx.userId,
        "task",
        null,
        t,
        `ingested_from:${input.sourceAgent}`,
        "ai_proposal_confirmed"
      );
    }
    const schedule = await getDailySchedule({ ...ctx, db: tx }, date);
    const slotPreview = schedule.scheduledTasks
      .slice(0, 4)
      .map((s) => `${s.order}.${slotTime(s)}${s.task.isParallel ? "[并行]" : ""} ${s.task.title}`)
      .join("；");
    const load = planCapacity(schedule, profile);
    const voiceSummary = `已接收 ${input.sourceAgent} 的 ${createdTasks.length} 项任务。${date} 排期预览  ${slotPreview}。主线容量${capacityLabel(load)}。`;

    const response = { date, createdCount: createdTasks.length, createdTasks, schedule, voiceSummary };
    if (receipt) {
      await tx.insert(auditLogs).values({
        id: receipt, userId: ctx.userId, actor: "system_rule", entityType: "bridge_receipt",
        entityId: receipt, action: "ingest", afterState: { requestHash, response },
        reason: operatorReason(ctx.operator), createdAt: clock,
      });
    }
    return response;
  });
}

export const taskFilters = z.object({
  date: isoDay.optional(), from: isoDay.optional(), to: isoDay.optional(),
  status: z.enum(TASK_STATUSES).optional(), source: z.enum(TASK_SOURCES).optional(),
});
export async function listBridgeTasks(
  ctx: UserDb,
  params: URLSearchParams
): Promise<{ tasks: TaskRecord[] }> {
  const list = await listTasksFiltered(ctx, taskFilters.parse(Object.fromEntries(params)));
  return { tasks: list };
}

export async function updateBridgeTask(
  ctx: UserDb,
  id: string,
  raw: unknown
): Promise<{ task: TaskRecord; schedule: Awaited<ReturnType<typeof getDailySchedule>> }> {
  TaskRecordSchema.shape.id.parse(id);
  const parsed = BridgePatchTaskSchema.parse(raw);

  // Map friendly Agent aliases to canonical Task columns
  const { startTime, minutes, criteria, ...rest } = parsed;
  const patch = {
    ...rest,
    ...(startTime !== undefined && rest.pinnedStartTime === undefined
      ? { pinnedStartTime: startTime }
      : {}),
    ...(minutes !== undefined && rest.estimatedMinutes === undefined
      ? { estimatedMinutes: minutes }
      : {}),
    ...(criteria !== undefined && rest.acceptanceCriteria === undefined
      ? { acceptanceCriteria: criteria }
      : {}),
  };

  const updatedTask = await updateTask(ctx, id, patch, true);
  const schedule = await getDailySchedule(ctx, updatedTask.plannedDate);
  return { task: updatedTask, schedule };
}

export async function deleteBridgeTask(
  ctx: UserDb,
  id: string
): Promise<{ deletedId: string; date: string }> {
  return softDeleteTask(ctx, id);
}

export async function getBridgeContext(
  ctx: UserDb,
  dateIso?: string,
  historyDays = 7
) {
  const date = isoDay.parse(dateIso ?? todayIsoLocal());
  const clampedDays = Math.max(1, Math.min(30, historyDays));
  const historyFrom = shiftDay(date, -clampedDays);
  const upcomingTo = shiftDay(date, 7);

  const [
    profileRows,
    domains,
    allGoals,
    allBlocks,
    todaySchedule,
    recentTasks,
    skills,
  ] = await Promise.all([
    ctx.db.select().from(userProfiles).where(eq(userProfiles.id, ctx.userId)),
    listDomains(ctx),
    listGoals(ctx, new URLSearchParams()),
    listCourses(ctx),
    getDailySchedule(ctx, date),
    listTasksFiltered(ctx, { from: historyFrom, to: upcomingTo }),
    listSkills(ctx),
  ]);

  const profile = profileRows[0] ? serializeRow(profileRows[0]) : null;
  const historyTasks = recentTasks.filter((t) => t.plannedDate < date);
  const upcomingTasks = recentTasks.filter((t) => t.plannedDate > date);

  const completedHistory = historyTasks.filter((t) => t.status === "verified");
  const deferredHistory = historyTasks.filter(
    (t) => t.status === "deferred" || t.deferCount > 0
  );
  const totalActualMinutes = historyTasks.reduce((s, t) => s + t.actualMinutes, 0);
  const completionRatePct = historyTasks.length
    ? Math.round((completedHistory.length / historyTasks.length) * 100)
    : 0;

  return {
    date,
    generatedAt: new Date().toISOString(),
    profile: profile
      ? {
          displayName: profile.displayName,
          bio: profile.bio,
          careerPaths: profile.careerPaths,
          weekdayAvailableMinutes: profile.weekdayAvailableMinutes,
          weekendAvailableMinutes: profile.weekendAvailableMinutes,
          focusDefaultMinutes: profile.focusDefaultMinutes,
          supervisionConfig: profile.supervisionConfig,
        }
      : null,
    domains: domains.map((d) => ({
      id: d.id,
      name: d.name,
      priority: d.priority,
      isActive: d.isActive,
    })),
    goals: allGoals,
    fixedBlocks: allBlocks,
    todaySchedule,
    upcomingTasks,
    history: {
      rangeFrom: historyFrom,
      rangeTo: shiftDay(date, -1),
      stats: {
        totalTasks: historyTasks.length,
        completedTasks: completedHistory.length,
        deferredTasks: deferredHistory.length,
        completionRatePct,
        totalActualMinutes,
      },
      tasks: historyTasks,
    },
    skills: skills.map((s) => ({
      id: s.id,
      name: s.name,
      slug: s.slug,
      version: s.version,
      status: s.status,
      domainTag: s.domainTag,
      triggerScenario: s.triggerScenario,
      updatedAt: s.updatedAt,
    })),
  };
}

export async function createBridgeSkillDraft(
  ctx: UserDb,
  raw: unknown
): Promise<SkillCard> {
  const input = BridgeCreateSkillDraftSchema.parse(raw);
  const coreSteps = [
    ...(input.coreSteps ?? input.steps ?? []),
    ...(input.commands ?? []).map((cmd) => `命令：${cmd}`),
  ].slice(0, 20);
  const acceptanceChecklist = [
    ...(input.acceptanceChecklist ?? []),
    ...(input.validation ? [input.validation] : []),
  ].slice(0, 20);
  const evidenceParts = [
    input.sourceSummary ?? "",
    input.sourceDate ? `日期：${input.sourceDate}` : "",
    input.confidence ? `置信度：${input.confidence}` : "",
    input.sourceEvidence?.length ? `证据：${input.sourceEvidence.join("；")}` : "",
  ].filter(Boolean);

  // Dialectical guardrail: Agent-submitted skills ALWAYS enter as `draft` awaiting human activation.
  return createSkill(ctx, {
    name: input.name,
    slug: input.slug,
    version: input.version,
    status: "draft",
    domainTag: input.domainTag ?? input.tags?.[0] ?? "Agent 沉淀",
    triggerScenario: input.triggerScenario ?? input.scenario ?? "",
    coreSteps,
    pitfalls: input.pitfalls ?? [],
    acceptanceChecklist,
    markdownContent: input.markdownContent,
    sourceSummary: evidenceParts.join(" | ").slice(0, 2000),
  });
}

export async function getBridgeNow(
  ctx: UserDb,
  dateIso?: string,
  timeHHMM?: string
): Promise<BridgeNowResponse> {
  const date = dateIso ?? todayIsoLocal();
  const time = timeHHMM ?? nowHHMMLocal();
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) {
    throw new RequestError("VALIDATION_ERROR", "time 格式必须为 HH:MM");
  }
  const schedule = await getDailySchedule(ctx, date);
  return buildBridgeNow(schedule, time);
}

export async function getBridgeReminders(
  ctx: UserDb,
  dateIso?: string
): Promise<BridgeRemindersResponse> {
  const date = dateIso ?? todayIsoLocal();
  const [schedule, config, profileRows] = await Promise.all([
    getDailySchedule(ctx, date),
    getBridgeConfig(ctx),
    ctx.db
      .select({ supervisionConfig: userProfiles.supervisionConfig })
      .from(userProfiles)
      .where(eq(userProfiles.id, ctx.userId)),
  ]);
  const eveningReviewTime =
    profileRows[0]?.supervisionConfig?.eveningReviewTime ?? "22:00";
  return buildDailyReminders(schedule, config.notifyBeforeMinutes, eveningReviewTime);
}

export async function dispatchBridgeNotify(
  ctx: UserDb,
  raw: unknown
): Promise<BridgeNotifyResponse> {
  const input = BridgeNotifyInputSchema.parse(raw);
  const date = input.date ?? todayIsoLocal();
  const config = await getBridgeConfig(ctx);

  if (!config.webhookUrl) {
    throw new RequestError(
      "VALIDATION_ERROR",
      `尚未配置 ${config.agentName} 的 Webhook 回调地址，请先在「连接与档案」中填写并保存`
    );
  }
  const hook = await activeHook(ctx.db, ctx.userId);
  if (!hook) throw new RequestError("VALIDATION_ERROR", "请先在连接设置中保存 Webhook 签名密钥");

  const [schedule, reminders] = await Promise.all([
    getDailySchedule(ctx, date),
    getBridgeReminders(ctx, date),
  ]);

  const notificationId = crypto.randomUUID();
  const status = await postSigned(hook, notificationId, {
        source: "LearnOS",
        event: input.event,
        agentName: config.agentName,
        date,
        summary: schedule.summary,
        tasks: schedule.scheduledTasks.map((s) => ({
          order: s.order,
          title: s.task.title,
          startTime: s.startTime,
          endTime: s.endTime,
          acceptanceCriteria: s.task.acceptanceCriteria,
        })),
        reminders: reminders.reminders,
  }, 1).catch(() => null);
  const delivered = status !== null && status >= 200 && status < 300;
  await writeForUser(ctx, (tx) => audit(tx, ctx.userId, "bridge_notify", null,
    { id: notificationId, event: input.event, date, status, delivered }));
  if (!status) throw new RequestError("WEBHOOK_FAILED", "无法连接到已配置的 Webhook 地址");
  return {
    delivered, statusCode: status, targetUrl: config.webhookUrl,
    message: delivered ? `已成功将 ${date} 排期与提醒推送至 ${config.agentName}` : `推送返回异常状态码 HTTP ${status}`,
  };
}
