import { z } from "zod";
import { zodToJsonSchema } from "zod-to-json-schema";
import {
  BridgeCreateSkillDraftSchema, BridgeIngestInputSchema, BridgeIngestTaskItemSchema, BridgePatchTaskSchema,
} from "@shared/index";
import { auditLogs } from "@server/db/schema";
import { isoDay, localClock } from "./agent-time";
import { blockPatch, createBlock, newBlock, updateBlock } from "./blocks";
import {
  createBridgeSkillDraft, deleteBridgeTask, getBridgeContext, getBridgeNow, getBridgeReminders,
  ingestFromBridge, listBridgeTasks, taskFilters, updateBridgeTask,
} from "./bridge";
import { deleteCourse, listCourses } from "./courses";
import { eventsQuery, getEvents } from "./events";
import { auditQuery, checkInput, clock, getAudit, operatorReason } from "./journal";
import { listSkills } from "./skills";
import { getStats, statsQuery } from "./stats";
import { getDailySchedule, listDeletedTasks, restoreTask } from "./tasks";
import type { UserDb } from "./write";

const empty = z.object({}).strict();
const date = isoDay.optional().describe("YYYY-MM-DD，默认上海时间今天");
const forDay = empty.extend({ date });
const id = z.string().uuid();
const byId = empty.extend({ id });
const taskCreate = BridgeIngestTaskItemSchema.extend({
  date, idempotencyKey: z.string().trim().min(1).max(200).optional(),
  sourceAgent: z.string().trim().min(1).max(60).default("Muse"),
});

function tool<S extends z.ZodTypeAny>(
  name: string, description: string, mode: "read" | "write" | "delete", schema: S,
  run: (ctx: UserDb, args: z.output<S>) => Promise<object>
) {
  const inputSchema = zodToJsonSchema(schema, { target: "jsonSchema7", $refStrategy: "none" });
  return {
    spec: { name, description, inputSchema,
      annotations: { readOnlyHint: mode === "read", destructiveHint: mode === "delete", openWorldHint: false } },
    invoke: (ctx: UserDb, raw: unknown) => run(ctx, schema.parse(raw)),
  };
}

const tools = [
  tool("context", "读取个人档案、目标、排期、固定占用、历史、未来 7 天任务和技能。days 控制回顾天数。", "read",
    forDay.extend({ days: z.number().int().min(1).max(30).default(7) }),
    (ctx, a) => getBridgeContext(ctx, a.date, a.days)),
  tool("schedule", "读取指定日期的排期、并行任务、空余时段和超载信息。", "read", forDay,
    (ctx, a) => getDailySchedule(ctx, a.date ?? localClock().day)),
  tool("now", "读取当前占用、下一项任务和进度。time 使用上海时间 HH:MM。", "read",
    forDay.extend({ time: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/).optional() }),
    (ctx, a) => getBridgeNow(ctx, a.date, a.time)),
  tool("reminders", "读取提醒清单和日历文本，是否通知由 Agent 决定。", "read", forDay,
    (ctx, a) => getBridgeReminders(ctx, a.date)),
  tool("ingest", "批量写入任务并排期。传非空 tasks 或 rawText。重试同一请求须复用 idempotencyKey。", "write",
    BridgeIngestInputSchema, ingestFromBridge),
  tool("tasks_list", "按日期、区间、状态或来源获取任务。date、from 和 to 均可省略。", "read",
    taskFilters.strict(), (ctx, args) => listBridgeTasks(ctx, new URLSearchParams(
      Object.entries(args).filter((pair): pair is [string, string] => typeof pair[1] === "string")
    ))),
  tool("task_create", "创建一项任务并返回新排期。minutes 为预计分钟数。建议传入唯一 idempotencyKey。", "write",
    taskCreate, (ctx, { date, sourceAgent, idempotencyKey, ...task }) =>
      ingestFromBridge(ctx, { date, sourceAgent, idempotencyKey, tasks: [task] })),
  tool("task_update", "按 id 更新 patch 中的字段。完成用 verified、延期用 deferred。已锁定计划不能改排期。", "write",
    byId.extend({ patch: BridgePatchTaskSchema.refine((v) => Object.keys(v).length > 0) }),
    (ctx, a) => updateBridgeTask(ctx, a.id, a.patch)),
  tool("task_delete", "软删除指定的未锁定任务。可在 30 天内恢复。", "delete", byId,
    (ctx, a) => deleteBridgeTask(ctx, a.id)),
  tool("tasks_deleted", "列出可恢复的任务、删除时间及恢复截止时间。", "read", empty, listDeletedTasks),
  tool("task_restore", "恢复 30 天内误删的任务，保留原状态、证据和实际用时。", "write", byId,
    (ctx, a) => restoreTask(ctx, a.id)),
  tool("blocks_list", "列出课表、通勤、用餐和预约等固定占用，dayOfWeek 从周一 1 到周日 7。", "read",
    empty.extend({ dayOfWeek: z.number().int().min(1).max(7).optional() }),
    async (ctx, a) => ({ blocks: await listCourses(ctx, a.dayOfWeek) })),
  tool("block_create", "创建固定占用。填写 title、startTime、endTime 和一次性 date 或周期 dayOfWeek。", "write",
    newBlock, createBlock),
  tool("block_update", "按 id 和 patch 修改固定占用。时间使用 HH:MM。", "write",
    byId.extend({ patch: blockPatch }), (ctx, a) => updateBlock(ctx, a.id, a.patch)),
  tool("block_delete", "删除指定的固定占用。固定占用删除后不能通过任务回收站恢复。", "delete", byId,
    (ctx, a) => deleteCourse(ctx, a.id)),
  tool("skills_list", "读取本人的 Skill 方法库及状态。", "read", empty,
    async (ctx) => ({ skills: await listSkills(ctx) })),
  tool("skill_submit", "提交 Skill 草稿供用户审阅。不会自动激活。", "write",
    BridgeCreateSkillDraftSchema, createBridgeSkillDraft),
  tool("events", "按时间升序补拉事件。since 可用 ISO 时间或上页 nextCursor。按 id 去重，hasMore 为真时继续。", "read",
    eventsQuery, getEvents),
  tool("audit", "按 entityId 或 entityType 查询审计记录、操作者及改动前后状态。since 支持时间或游标。", "read",
    auditQuery, getAudit),
  tool("stats", "读取最近 1 到 30 天的原始统计，按日、排定时段、类别分组。实际用时仅计已记录值。", "read",
    statsQuery, getStats),
];

export const toolList = tools.map((t) => t.spec);
export async function callTool(ctx: UserDb, params: unknown) {
  const id = crypto.randomUUID();
  let chosen: (typeof tools)[number] | undefined;
  let ok = false;
  try {
    const parsed = z.object({ name: z.string().min(1).max(128), arguments: z.record(z.unknown()).default({}) }).parse(params);
    chosen = tools.find((t) => t.spec.name === parsed.name);
    if (!chosen) return null;
    checkInput(parsed.arguments);
    const data = await chosen.invoke(ctx, parsed.arguments);
    ok = true;
    return data;
  } finally {
    // Do not persist client-provided names, arguments, headers or tool output.
    // Domain writes also have their own before/after audit in the mutation transaction.
    await ctx.db.insert(auditLogs).values({
      userId: ctx.userId, entityId: id, entityType: "mcp_tool", actor: "ai_proposal_confirmed", action: "call",
      reason: operatorReason(ctx.operator), createdAt: clock,
      afterState: { id, name: chosen?.spec.name ?? "unknown", ok },
    });
  }
}
