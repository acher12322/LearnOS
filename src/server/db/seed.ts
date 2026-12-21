import { createHash } from "node:crypto";
import { and, eq, inArray } from "drizzle-orm";
import {
  CreateGoalSchema,
  CreateLearningDomainSchema,
  DEFAULT_PRD_DOMAINS,
  GOAL_LEVELS,
  type GoalLevel,
  type SeedDemoResponse,
} from "@shared/index";
import { insertDomain } from "@server/services/domains";
import { insertGoal } from "@server/services/goals";
import { writeForUser, type UserDb } from "@server/services/write";
import { goals, learningDomains } from "./schema";

// Name-based UUIDv5, namespaced by user. Edited examples keep their identity on re-import.
function demoId(userId: string, key: string) {
  const bytes = createHash("sha1")
    .update(Buffer.from(userId.replaceAll("-", ""), "hex"))
    .update(`learnos/v01/${key}`).digest();
  bytes[6] = (bytes[6] & 0x0f) | 0x50;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = bytes.toString("hex", 0, 16);
  return [hex.slice(0, 8), hex.slice(8, 12), hex.slice(12, 16), hex.slice(16, 20), hex.slice(20)].join("-");
}

const examples: Record<GoalLevel, {
  title: string;
  expectedOutcome: string;
  acceptanceCriteria: string[];
  days: number;
}> = {
  long_term: {
    title: "三年内具备独立完成数据分析项目的能力",
    expectedOutcome: "从公开数据出发，独立设计研究、分析数据并撰写论文",
    acceptanceCriteria: ["完成两份可复现的研究报告", "能向同行解释研究局限"],
    days: 1095,
  },
  year: {
    title: "完成一项公开数据研究",
    expectedOutcome: "形成完整的研究方案、分析脚本与论文初稿",
    acceptanceCriteria: ["提交研究方案和变量字典", "同伴能复现主分析结果"],
    days: 365,
  },
  semester: {
    title: "掌握统计学核心方法",
    expectedOutcome: "能够为不同类型的资料选择合适的统计方法",
    acceptanceCriteria: ["完成五个案例分析", "说明方法选择及适用条件"],
    days: 120,
  },
  quarter: {
    title: "建立常用统计方法的分析笔记",
    expectedOutcome: "整理组间比较与回归分析的可复用示例",
    acceptanceCriteria: ["每份笔记包含示例数据、代码和结果解读"],
    days: 90,
  },
  month: {
    title: "完成多组均数比较专题",
    expectedOutcome: "用示例数据独立完成组间比较并解读结果",
    acceptanceCriteria: ["独立提交两份分析报告", "复盘错题并记录原因"],
    days: 30,
  },
  week: {
    title: "练习单因素方差分析",
    expectedOutcome: "完成一份包含假设、检验与结论的练习",
    acceptanceCriteria: ["写出适用条件", "核对统计量并解释结果"],
    days: 7,
  },
  day: {
    title: "用 R 复现一个三组均数比较案例",
    expectedOutcome: "保存一份可从头运行的脚本和简短解读",
    acceptanceCriteria: ["脚本可独立运行", "用自己的话写出三句结论"],
    days: 0,
  },
};

export function seedDemo(ctx: UserDb): Promise<SeedDemoResponse> {
  return writeForUser(ctx, async (tx) => {
    const { userId } = ctx;
    const existing = await tx.select({ id: learningDomains.id, name: learningDomains.name })
      .from(learningDomains).where(eq(learningDomains.userId, userId));
    const domainIds: string[] = [];
    let alreadySeeded = true;
    for (const [sortOrder, domain] of DEFAULT_PRD_DOMAINS.entries()) {
      const id = demoId(userId, `domain/${sortOrder}`);
      const match = existing.find((d) => d.id === id) ?? existing.find((d) => d.name === domain.name);
      if (!match) {
        const input = CreateLearningDomainSchema.parse({ ...domain, sortOrder });
        await insertDomain(tx, userId, input, id);
        alreadySeeded = false;
      }
      domainIds.push(match?.id ?? id);
    }

    const ids = GOAL_LEVELS.map((level) => demoId(userId, `goal/${level}`));
    const found = await tx.select({ id: goals.id }).from(goals)
      .where(and(eq(goals.userId, userId), inArray(goals.id, ids)));
    const today = Date.now() + 8 * 60 * 60 * 1000; // Calendar day in Asia/Shanghai.
    for (const [index, level] of GOAL_LEVELS.entries()) {
      if (found.some((goal) => goal.id === ids[index])) continue;
      const { days, ...example } = examples[level];
      const input = CreateGoalSchema.parse({
        ...example,
        level,
        domainId: domainIds[1], // 医学科研与论文
        parentId: ids[index - 1] ?? null,
        targetDate: new Date(today + days * 86_400_000).toISOString().slice(0, 10),
      });
      await insertGoal(tx, userId, input, ids[index]);
      alreadySeeded = false;
    }
    return { domainsCount: domainIds.length, goalsCount: ids.length, alreadySeeded };
  });
}
