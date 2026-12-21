import { describe, expect, it } from "vitest";
import {
  CreateGoalSchema,
  CreateLearningDomainSchema,
  DEFAULT_PRD_DOMAINS,
  GOAL_LEVELS,
  isValidGoalHierarchy,
  okResponse,
  errorResponse,
} from "@shared/index";

describe("LearnOS V0.1 shared contract", () => {
  it("enforces strict 7-level goal hierarchy ordering", () => {
    expect(GOAL_LEVELS).toHaveLength(7);
    expect(isValidGoalHierarchy("long_term", "year")).toBe(true);
    expect(isValidGoalHierarchy("year", "semester")).toBe(true);
    expect(isValidGoalHierarchy("week", "day")).toBe(true);
    expect(isValidGoalHierarchy("week", "week")).toBe(false);
    expect(isValidGoalHierarchy("day", "month")).toBe(false);
  });

  it("includes all 6 default PRD learning domains", () => {
    expect(DEFAULT_PRD_DOMAINS).toHaveLength(6);
    for (const domain of DEFAULT_PRD_DOMAINS) {
      const parsed = CreateLearningDomainSchema.safeParse(domain);
      expect(parsed.success).toBe(true);
    }
  });

  it("validates goal creation payload and API envelopes", () => {
    const valid = CreateGoalSchema.safeParse({
      domainId: "00000000-0000-4000-8000-000000000010",
      level: "semester",
      title: "完成医学统计学核心模块并能独立分析多样本均数比较",
      expectedOutcome: "独立完成 5 套真实临床数据统计分析",
      acceptanceCriteria: [
        "理解基本原理与适用条件",
        "能解释不同检验方法的区别",
      ],
      targetDate: "2027-01-15",
    });
    expect(valid.success).toBe(true);

    expect(okResponse({ ping: true })).toEqual({ ok: true, data: { ping: true } });
    expect(errorResponse("PLAN_LOCKED", "今日计划已锁定")).toEqual({
      ok: false,
      error: { code: "PLAN_LOCKED", message: "今日计划已锁定" },
    });
  });
});
