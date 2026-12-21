import { describe, expect, it } from "vitest";
import {
  BridgeIngestInputSchema,
  CreateCourseSlotSchema,
  CreateTaskSchema,
  GenerateSkillInputSchema,
  ImportCourseUrlSchema,
  UpdateBridgeConfigSchema,
} from "@shared/index";

describe("LearnOS V0.2 shared contract", () => {
  it("validates course schedule slot and URL/text import payloads", () => {
    const course = CreateCourseSlotSchema.safeParse({
      courseName: "医学统计学",
      dayOfWeek: 1,
      startTime: "14:00",
      endTime: "15:40",
      weekParity: "all",
      location: "示例教室 B",
    });
    expect(course.success).toBe(true);

    const imp = ImportCourseUrlSchema.safeParse({
      urlOrText: "周一 08:00-09:40 写作入门\n周二 14:00-15:40 研究方法导论",
    });
    expect(imp.success).toBe(true);
  });

  it("validates task creation and Personal Agent bridge ingest/config schemas", () => {
    const task = CreateTaskSchema.safeParse({
      title: "完成单因素方差分析 6 道实战题",
      taskType: "practice",
      energyLevel: "deep",
      plannedDate: "2026-12-15",
      estimatedMinutes: 60,
      priority: 1,
      acceptanceCriteria: ["写出正态性与方差齐性适用条件", "正确解释两两比较结果"],
    });
    expect(task.success).toBe(true);

    const ingestText = BridgeIngestInputSchema.safeParse({
      date: "2026-12-15",
      sourceAgent: "小豆",
      rawText: "复习设计思维 | 60m | 整理思维导图",
    });
    expect(ingestText.success).toBe(true);

    const badIngest = BridgeIngestInputSchema.safeParse({
      date: "2026-12-15",
    });
    expect(badIngest.success).toBe(false);

    const badWebhook = UpdateBridgeConfigSchema.safeParse({
      webhookUrl: "ftp://invalid.local",
    });
    expect(badWebhook.success).toBe(false);
  });

  it("validates lightweight Skill auto-summary generation payload", () => {
    const req = GenerateSkillInputSchema.safeParse({
      titleHint: "医学统计学检验选择",
      domainTag: "医学科研",
      sourceNotes: "先判断资料类型和正态性，满足齐性用单因素方差分析，否则用 Kruskal-Wallis",
    });
    expect(req.success).toBe(true);
  });
});
