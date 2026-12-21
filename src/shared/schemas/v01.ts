import { z } from "zod";
import {
  DOMAIN_COLORS,
  GOAL_LEVELS,
  GOAL_STATUSES,
  type DomainColor,
} from "../enums";

const IsoDateRegex = /^\d{4}-\d{2}-\d{2}$/;
const TimeHHMMRegex = /^([01]\d|2[0-3]):[0-5]\d$/;

// ==================== User Profile (V0.1) ====================

export const CareerPathSchema = z.object({
  id: z.string().min(1).max(64),
  name: z.string().trim().min(1).max(80),
  horizon: z.string().trim().max(40).default("1-5年"),
  priority: z.number().int().min(1).max(5).default(3),
  notes: z.string().trim().max(500).default(""),
});

export type CareerPath = z.infer<typeof CareerPathSchema>;

export const SupervisionConfigSchema = z.object({
  dailyConfirmTime: z.string().regex(TimeHHMMRegex).default("08:30"),
  eveningReviewTime: z.string().regex(TimeHHMMRegex).default("22:00"),
  deferWarningThreshold: z.number().int().min(1).max(5).default(2),
  deferHardReviewThreshold: z.number().int().min(2).max(10).default(3),
  requireEvidenceForCompletion: z.boolean().default(true),
});

export type SupervisionConfig = z.infer<typeof SupervisionConfigSchema>;

export const UserProfileSchema = z.object({
  id: z.string().uuid(),
  email: z.string().email(),
  displayName: z.string().trim().min(1).max(80),
  bio: z.string().trim().max(1000).default(""),
  careerPaths: z.array(CareerPathSchema).default([]),
  weekdayAvailableMinutes: z.number().int().min(30).max(960).default(240),
  weekendAvailableMinutes: z.number().int().min(30).max(960).default(360),
  focusDefaultMinutes: z.number().int().min(10).max(180).default(45),
  supervisionConfig: SupervisionConfigSchema,
  createdAt: z.string(),
  updatedAt: z.string(),
});

export type UserProfile = z.infer<typeof UserProfileSchema>;

export const UpdateUserProfileSchema = z
  .object({
    displayName: z.string().trim().min(1).max(80).optional(),
    bio: z.string().trim().max(1000).optional(),
    careerPaths: z.array(CareerPathSchema).max(12).optional(),
    weekdayAvailableMinutes: z.number().int().min(30).max(960).optional(),
    weekendAvailableMinutes: z.number().int().min(30).max(960).optional(),
    focusDefaultMinutes: z.number().int().min(10).max(180).optional(),
    supervisionConfig: SupervisionConfigSchema.partial().optional(),
  })
  .strict();

export type UpdateUserProfileInput = z.infer<typeof UpdateUserProfileSchema>;

// ==================== Learning Domains (V0.1) ====================

export const LearningDomainSchema = z.object({
  id: z.string().uuid(),
  userId: z.string().uuid(),
  name: z.string().trim().min(1).max(80),
  description: z.string().trim().max(500).default(""),
  priority: z.number().int().min(1).max(5),
  colorToken: z.enum(DOMAIN_COLORS),
  isActive: z.boolean(),
  sortOrder: z.number().int().min(0),
  createdAt: z.string(),
  updatedAt: z.string(),
});

export type LearningDomain = z.infer<typeof LearningDomainSchema>;

export const CreateLearningDomainSchema = z
  .object({
    name: z.string().trim().min(1).max(80),
    description: z.string().trim().max(500).optional().default(""),
    priority: z.number().int().min(1).max(5).optional().default(3),
    colorToken: z.enum(DOMAIN_COLORS).optional().default("teal"),
    sortOrder: z.number().int().min(0).optional(),
  })
  .strict();

export type CreateLearningDomainInput = z.infer<typeof CreateLearningDomainSchema>;

export const UpdateLearningDomainSchema = z
  .object({
    name: z.string().trim().min(1).max(80).optional(),
    description: z.string().trim().max(500).optional(),
    priority: z.number().int().min(1).max(5).optional(),
    colorToken: z.enum(DOMAIN_COLORS).optional(),
    isActive: z.boolean().optional(),
    sortOrder: z.number().int().min(0).optional(),
  })
  .strict();

export type UpdateLearningDomainInput = z.infer<typeof UpdateLearningDomainSchema>;

export const DEFAULT_PRD_DOMAINS: ReadonlyArray<{
  name: string;
  description: string;
  priority: number;
  colorToken: DomainColor;
}> = [
  {
    name: "医学基础与临床能力",
    description: "医学核心基础课、临床思维、病例与技能训练",
    priority: 5,
    colorToken: "teal",
  },
  {
    name: "医学科研与论文",
    description: "医学统计学、课题设计、文献精读（关联 Zotero）与论文写作",
    priority: 5,
    colorToken: "blue",
  },
  {
    name: "人工智能与数据分析",
    description: "Python/R 数据分析、机器学习、AI Agent 工程与实战",
    priority: 4,
    colorToken: "indigo",
  },
  {
    name: "英语能力",
    description: "医学文献阅读、学术写作与听说表达",
    priority: 4,
    colorToken: "amber",
  },
  {
    name: "AI大健康项目",
    description: "医学与 AI 交叉应用原型与真实落地项目",
    priority: 4,
    colorToken: "emerald",
  },
  {
    name: "科普创作与个人项目",
    description: "医学/AI 科普输出与个人数字系统建设",
    priority: 3,
    colorToken: "rose",
  },
];

// ==================== 7-Level Goals (V0.1) ====================

export const GoalSchema = z.object({
  id: z.string().uuid(),
  userId: z.string().uuid(),
  domainId: z.string().uuid(),
  parentId: z.string().uuid().nullable(),
  level: z.enum(GOAL_LEVELS),
  title: z.string().trim().min(1).max(160),
  expectedOutcome: z.string().trim().max(1000).default(""),
  acceptanceCriteria: z.array(z.string().trim().min(1).max(300)).default([]),
  targetDate: z.string().regex(IsoDateRegex).nullable(),
  progressPct: z.number().int().min(0).max(100),
  linkedProjectId: z.string().uuid().nullable(),
  status: z.enum(GOAL_STATUSES),
  createdAt: z.string(),
  updatedAt: z.string(),
});

export type Goal = z.infer<typeof GoalSchema>;

export type GoalTreeNode = Goal & {
  children: GoalTreeNode[];
};

export const CreateGoalSchema = z
  .object({
    domainId: z.string().uuid(),
    parentId: z.string().uuid().nullable().optional().default(null),
    level: z.enum(GOAL_LEVELS),
    title: z.string().trim().min(1).max(160),
    expectedOutcome: z.string().trim().max(1000).optional().default(""),
    acceptanceCriteria: z
      .array(z.string().trim().min(1).max(300))
      .max(20)
      .optional()
      .default([]),
    targetDate: z.string().regex(IsoDateRegex).nullable().optional().default(null),
    progressPct: z.number().int().min(0).max(100).optional().default(0),
    linkedProjectId: z.string().uuid().nullable().optional().default(null),
    status: z.enum(GOAL_STATUSES).optional().default("active"),
  })
  .strict();

export type CreateGoalInput = z.infer<typeof CreateGoalSchema>;

export const UpdateGoalSchema = z
  .object({
    domainId: z.string().uuid().optional(),
    parentId: z.string().uuid().nullable().optional(),
    level: z.enum(GOAL_LEVELS).optional(),
    title: z.string().trim().min(1).max(160).optional(),
    expectedOutcome: z.string().trim().max(1000).optional(),
    acceptanceCriteria: z.array(z.string().trim().min(1).max(300)).max(20).optional(),
    targetDate: z.string().regex(IsoDateRegex).nullable().optional(),
    progressPct: z.number().int().min(0).max(100).optional(),
    linkedProjectId: z.string().uuid().nullable().optional(),
    status: z.enum(GOAL_STATUSES).optional(),
  })
  .strict();

export type UpdateGoalInput = z.infer<typeof UpdateGoalSchema>;

export const GoalQuerySchema = z.object({
  domainId: z.string().uuid().optional(),
  level: z.enum(GOAL_LEVELS).optional(),
  status: z.enum(GOAL_STATUSES).optional(),
  tree: z
    .enum(["true", "false"])
    .optional()
    .transform((v) => v === "true"),
});

export type GoalQuery = z.infer<typeof GoalQuerySchema>;

// ==================== Auth & Seed Responses ====================

export const AuthMeResponseSchema = z.object({
  authMode: z.enum(["local", "supabase"]),
  user: z.object({
    id: z.string().uuid(),
    email: z.string().email(),
  }),
  profile: UserProfileSchema,
});

export type AuthMeResponse = z.infer<typeof AuthMeResponseSchema>;

export const SeedDemoResponseSchema = z.object({
  domainsCount: z.number().int().min(0),
  goalsCount: z.number().int().min(0),
  alreadySeeded: z.boolean(),
});

export type SeedDemoResponse = z.infer<typeof SeedDemoResponseSchema>;
