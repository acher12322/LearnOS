import { z } from "zod";
import { TASK_STATUSES, TASK_TYPES } from "../enums";

const IsoDateRegex = /^\d{4}-\d{2}-\d{2}$/;
const TimeHHMMRegex = /^([01]\d|2[0-3]):[0-5]\d$/;

// ==================== V0.2 Additional Enums ====================

export const WEEK_PARITIES = ["all", "odd", "even"] as const;
export type WeekParity = (typeof WEEK_PARITIES)[number];

export const SCHEDULE_BLOCK_KINDS = [
  "course",
  "commute",
  "meal",
  "break",
  "appointment",
] as const;
export type ScheduleBlockKind = (typeof SCHEDULE_BLOCK_KINDS)[number];

export const SCHEDULE_BLOCK_KIND_LABELS: Record<ScheduleBlockKind, string> = {
  course: "固定课表",
  commute: "通勤/校车",
  meal: "用餐",
  break: "休息缓冲",
  appointment: "固定事务",
};

export const TASK_ENERGY_LEVELS = ["deep", "light"] as const;
export type TaskEnergyLevel = (typeof TASK_ENERGY_LEVELS)[number];

export const TASK_SOURCES = ["user", "agent_bridge", "external_import"] as const;
export type TaskSource = (typeof TASK_SOURCES)[number];

export const SCHEDULE_MATCH_QUALITIES = [
  "pinned",
  "ideal_deep",
  "ideal_light",
  "fitted",
  "parallel",
  "overflow",
] as const;
export type ScheduleMatchQuality = (typeof SCHEDULE_MATCH_QUALITIES)[number];

export const SKILL_STATUSES = ["draft", "active", "archived", "retired"] as const;
export type SkillStatus = (typeof SKILL_STATUSES)[number];

// ==================== 1. Course Timetable & Imports ====================

export const CourseSlotSchema = z.object({
  id: z.string().uuid(),
  userId: z.string().uuid(),
  semesterName: z.string().trim().min(1).max(80).default("当前学期"),
  courseName: z.string().trim().min(1).max(120),
  slotKind: z.enum(SCHEDULE_BLOCK_KINDS).default("course"),
  specificDate: z.string().regex(IsoDateRegex).nullable().default(null),
  dayOfWeek: z.number().int().min(1).max(7), // 1=Mon .. 7=Sun
  startTime: z.string().regex(TimeHHMMRegex),
  endTime: z.string().regex(TimeHHMMRegex),
  weekParity: z.enum(WEEK_PARITIES).default("all"),
  startWeek: z.number().int().min(1).max(30).default(1),
  endWeek: z.number().int().min(1).max(30).default(20),
  location: z.string().trim().max(120).default(""),
  createdAt: z.string(),
  updatedAt: z.string(),
});

export type CourseSlotRecord = z.infer<typeof CourseSlotSchema>;

export const CreateCourseSlotSchema = z
  .object({
    semesterName: z.string().trim().min(1).max(80).optional().default("当前学期"),
    courseName: z.string().trim().min(1).max(120),
    slotKind: z.enum(SCHEDULE_BLOCK_KINDS).optional().default("course"),
    specificDate: z.string().regex(IsoDateRegex).nullable().optional().default(null),
    dayOfWeek: z.number().int().min(1).max(7),
    startTime: z.string().regex(TimeHHMMRegex),
    endTime: z.string().regex(TimeHHMMRegex),
    weekParity: z.enum(WEEK_PARITIES).optional().default("all"),
    startWeek: z.number().int().min(1).max(30).optional().default(1),
    endWeek: z.number().int().min(1).max(30).optional().default(20),
    location: z.string().trim().max(120).optional().default(""),
  })
  .strict();

export type CreateCourseSlotInput = z.input<typeof CreateCourseSlotSchema>;

export const UpdateCourseSlotSchema = CreateCourseSlotSchema.partial().strict();
export type UpdateCourseSlotInput = z.infer<typeof UpdateCourseSlotSchema>;

export const ImportCourseUrlSchema = z
  .object({
    urlOrText: z.string().trim().min(2).max(50000),
    semesterName: z.string().trim().min(1).max(80).optional().default("当前学期"),
    replaceExisting: z.boolean().optional().default(false),
  })
  .strict();

export type ImportCourseUrlInput = z.infer<typeof ImportCourseUrlSchema>;

export const ImportCourseImageSchema = z
  .object({
    imageDataUrl: z.string().min(20),
    fileName: z.string().trim().max(200).optional().default("timetable.png"),
    semesterName: z.string().trim().min(1).max(80).optional().default("当前学期"),
    replaceExisting: z.boolean().optional().default(false),
  })
  .strict();

export type ImportCourseImageInput = z.infer<typeof ImportCourseImageSchema>;

export const ImportCoursesResultSchema = z.object({
  importedCount: z.number().int().min(0),
  courses: z.array(CourseSlotSchema),
  mode: z.enum(["parsed_text", "parsed_ics", "parsed_url", "parsed_image"]),
});

export type ImportCoursesResult = z.infer<typeof ImportCoursesResultSchema>;

// ==================== 2. Daily Tasks & Smart Auto-Scheduler ====================

export const TaskRecordSchema = z.object({
  id: z.string().uuid(),
  userId: z.string().uuid(),
  domainId: z.string().uuid().nullable(),
  goalId: z.string().uuid().nullable(),
  title: z.string().trim().min(1).max(200),
  taskType: z.enum(TASK_TYPES),
  energyLevel: z.enum(TASK_ENERGY_LEVELS),
  plannedDate: z.string().regex(IsoDateRegex),
  pinnedStartTime: z.string().regex(TimeHHMMRegex).nullable(),
  estimatedMinutes: z.number().int().min(15).max(360),
  actualMinutes: z.number().int().min(0).max(1440),
  priority: z.number().int().min(1).max(4), // 1 = highest
  deadlineAt: z.string().regex(IsoDateRegex).nullable(),
  acceptanceCriteria: z.array(z.string().trim().min(1).max(300)),
  status: z.enum(TASK_STATUSES),
  sortOrder: z.number().int().min(0),
  isPlanLocked: z.boolean(),
  isParallel: z.boolean().default(false),
  parallelWith: z.string().max(200).nullable().default(null),
  tags: z.array(z.string().trim().min(1).max(40)).default([]),
  note: z.string().max(2000).default(""),
  evidenceNote: z.string().max(2000).default(""),
  deferCount: z.number().int().min(0),
  consecutiveDeferCount: z.number().int().min(0),
  lastDeferReason: z.string().nullable(),
  source: z.enum(TASK_SOURCES),
  createdAt: z.string(),
  updatedAt: z.string(),
});

export type TaskRecord = z.infer<typeof TaskRecordSchema>;

export const CreateTaskSchema = z
  .object({
    domainId: z.string().uuid().nullable().optional().default(null),
    goalId: z.string().uuid().nullable().optional().default(null),
    title: z.string().trim().min(1).max(200),
    taskType: z.enum(TASK_TYPES).optional().default("input"),
    energyLevel: z.enum(TASK_ENERGY_LEVELS).optional(),
    plannedDate: z.string().regex(IsoDateRegex),
    pinnedStartTime: z.string().regex(TimeHHMMRegex).nullable().optional().default(null),
    estimatedMinutes: z.number().int().min(15).max(360).optional().default(60),
    priority: z.number().int().min(1).max(4).optional().default(2),
    deadlineAt: z.string().regex(IsoDateRegex).nullable().optional().default(null),
    acceptanceCriteria: z
      .array(z.string().trim().min(1).max(300))
      .max(20)
      .optional()
      .default([]),
    status: z.enum(TASK_STATUSES).optional().default("draft"),
    sortOrder: z.number().int().min(0).optional(),
    isPlanLocked: z.boolean().optional().default(false),
    isParallel: z.boolean().optional().default(false),
    parallelWith: z.string().trim().max(200).nullable().optional().default(null),
    tags: z.array(z.string().trim().min(1).max(40)).max(12).optional().default([]),
    note: z.string().trim().max(2000).optional().default(""),
    evidenceNote: z.string().trim().max(2000).optional().default(""),
    source: z.enum(TASK_SOURCES).optional().default("user"),
  })
  .strict();

export type CreateTaskInput = z.input<typeof CreateTaskSchema>;

export const UpdateTaskSchema = z
  .object({
    domainId: z.string().uuid().nullable().optional(),
    goalId: z.string().uuid().nullable().optional(),
    title: z.string().trim().min(1).max(200).optional(),
    taskType: z.enum(TASK_TYPES).optional(),
    energyLevel: z.enum(TASK_ENERGY_LEVELS).optional(),
    plannedDate: z.string().regex(IsoDateRegex).optional(),
    pinnedStartTime: z.string().regex(TimeHHMMRegex).nullable().optional(),
    estimatedMinutes: z.number().int().min(15).max(360).optional(),
    actualMinutes: z.number().int().min(0).max(1440).optional(),
    priority: z.number().int().min(1).max(4).optional(),
    deadlineAt: z.string().regex(IsoDateRegex).nullable().optional(),
    acceptanceCriteria: z.array(z.string().trim().min(1).max(300)).max(20).optional(),
    status: z.enum(TASK_STATUSES).optional(),
    sortOrder: z.number().int().min(0).optional(),
    isPlanLocked: z.boolean().optional(),
    isParallel: z.boolean().optional(),
    parallelWith: z.string().trim().max(200).nullable().optional(),
    tags: z.array(z.string().trim().min(1).max(40)).max(12).optional(),
    note: z.string().trim().max(2000).optional(),
    evidenceNote: z.string().trim().max(2000).optional(),
    lastDeferReason: z.string().trim().max(500).nullable().optional(),
  })
  .strict();

export type UpdateTaskInput = z.infer<typeof UpdateTaskSchema>;

export const ReorderTasksSchema = z
  .object({
    date: z.string().regex(IsoDateRegex),
    orderedTaskIds: z.array(z.string().uuid()).min(1),
  })
  .strict();

export type ReorderTasksInput = z.infer<typeof ReorderTasksSchema>;

export const ScheduledTaskBlockSchema = z.object({
  order: z.number().int().min(1),
  task: TaskRecordSchema,
  startTime: z.string().regex(TimeHHMMRegex),
  endTime: z.string().regex(TimeHHMMRegex),
  isAutoSlotted: z.boolean(),
  matchQuality: z.enum(SCHEDULE_MATCH_QUALITIES),
});

export type ScheduledTaskBlock = z.infer<typeof ScheduledTaskBlockSchema>;

export const DailyTimelineBlockSchema = z.discriminatedUnion("kind", [
  z.object({
    kind: z.literal("course"),
    id: z.string(),
    slotKind: z.enum(SCHEDULE_BLOCK_KINDS).optional().default("course"),
    startTime: z.string().regex(TimeHHMMRegex),
    endTime: z.string().regex(TimeHHMMRegex),
    courseName: z.string(),
    location: z.string(),
  }),
  z.object({
    kind: z.literal("task"),
    id: z.string(),
    startTime: z.string().regex(TimeHHMMRegex),
    endTime: z.string().regex(TimeHHMMRegex),
    scheduled: ScheduledTaskBlockSchema,
  }),
  z.object({
    kind: z.literal("free"),
    id: z.string(),
    startTime: z.string().regex(TimeHHMMRegex),
    endTime: z.string().regex(TimeHHMMRegex),
    minutes: z.number().int().min(1),
  }),
]);

export type DailyTimelineBlock = z.infer<typeof DailyTimelineBlockSchema>;

export const OverloadSuggestionSchema = z.object({
  taskId: z.string().uuid(),
  title: z.string(),
  reason: z.string(),
  suggestedAction: z.enum(["defer_tomorrow", "split_task", "shorten_duration"]),
});

export type OverloadSuggestion = z.infer<typeof OverloadSuggestionSchema>;

export const DailyScheduleResponseSchema = z.object({
  date: z.string().regex(IsoDateRegex),
  dayOfWeek: z.number().int().min(1).max(7),
  isDateLocked: z.boolean(),
  courses: z.array(CourseSlotSchema),
  scheduledTasks: z.array(ScheduledTaskBlockSchema),
  timelineBlocks: z.array(DailyTimelineBlockSchema),
  summary: z.object({
    courseMinutes: z.number().int().min(0),
    nonStudyBlockMinutes: z.number().int().min(0).optional().default(0),
    freeTotalMinutes: z.number().int().min(0),
    scheduledTaskMinutes: z.number().int().min(0),
    parallelMinutes: z.number().int().min(0).optional().default(0),
    remainingFreeMinutes: z.number().int().min(0),
    overloadMinutes: z.number().int().min(0),
    completionPct: z.number().int().min(0).max(100),
  }),
  overloadSuggestions: z.array(OverloadSuggestionSchema),
});

export type DailyScheduleResponse = z.infer<typeof DailyScheduleResponseSchema>;

// ==================== 3. Personal Agent Bidirectional Bridge (小豆 / Muse) ====================

export const BridgeConfigSchema = z.object({
  agentName: z.string().trim().min(1).max(60),
  webhookUrl: z.string().trim().max(500).default(""),
  notifyBeforeMinutes: z.number().int().min(0).max(60).default(10),
  notifyOnScheduleConfirm: z.boolean().default(true),
  notifyEveningReview: z.boolean().default(true),
  hasToken: z.boolean(),
  tokenPreview: z.string().nullable(),
  updatedAt: z.string(),
});

export type BridgeConfig = z.infer<typeof BridgeConfigSchema>;

export const UpdateBridgeConfigSchema = z
  .object({
    agentName: z.string().trim().min(1).max(60).optional(),
    webhookUrl: z
      .string()
      .trim()
      .max(500)
      .refine((v) => v === "" || /^https?:\/\//i.test(v), "Webhook 地址必须以 http:// 或 https:// 开头")
      .optional(),
    notifyBeforeMinutes: z.number().int().min(0).max(60).optional(),
    notifyOnScheduleConfirm: z.boolean().optional(),
    notifyEveningReview: z.boolean().optional(),
  })
  .strict();

export type UpdateBridgeConfigInput = z.infer<typeof UpdateBridgeConfigSchema>;

export const RotateBridgeTokenResponseSchema = z.object({
  token: z.string().min(16),
  tokenPreview: z.string(),
  createdAt: z.string(),
});

export type RotateBridgeTokenResponse = z.infer<typeof RotateBridgeTokenResponseSchema>;

export const BridgeIngestTaskItemSchema = z
  .object({
    title: z.string().trim().min(1).max(200),
    domainId: z.string().uuid().nullable().optional().default(null),
    goalId: z.string().uuid().nullable().optional().default(null),
    taskType: z.enum(TASK_TYPES).optional(),
    energyLevel: z.enum(TASK_ENERGY_LEVELS).optional(),
    estimatedMinutes: z.number().int().min(15).max(360).optional(),
    minutes: z.number().int().min(15).max(360).optional(), // alias for estimatedMinutes
    priority: z.number().int().min(1).max(4).optional().default(2),
    deadlineAt: z.string().regex(IsoDateRegex).nullable().optional().default(null),
    pinnedStartTime: z.string().regex(TimeHHMMRegex).nullable().optional(),
    startTime: z.string().regex(TimeHHMMRegex).nullable().optional(), // alias for pinnedStartTime
    endTime: z.string().regex(TimeHHMMRegex).nullable().optional(), // optional duration hint if minutes omitted
    lockTime: z.boolean().optional(),
    isPlanLocked: z.boolean().optional(),
    isParallel: z.boolean().optional().default(false),
    parallelWith: z.string().trim().max(200).nullable().optional().default(null),
    tags: z.array(z.string().trim().min(1).max(40)).max(12).optional().default([]),
    note: z.string().trim().max(2000).optional().default(""),
    evidenceNote: z.string().trim().max(2000).optional().default(""),
    acceptanceCriteria: z.array(z.string().trim().min(1).max(300)).max(20).optional(),
    criteria: z.array(z.string().trim().min(1).max(300)).max(20).optional(), // alias for acceptanceCriteria
  })
  .strict();

export const BridgePatchTaskSchema = z
  .object({
    domainId: z.string().uuid().nullable().optional(),
    goalId: z.string().uuid().nullable().optional(),
    title: z.string().trim().min(1).max(200).optional(),
    taskType: z.enum(TASK_TYPES).optional(),
    energyLevel: z.enum(TASK_ENERGY_LEVELS).optional(),
    plannedDate: z.string().regex(IsoDateRegex).optional(),
    pinnedStartTime: z.string().regex(TimeHHMMRegex).nullable().optional(),
    startTime: z.string().regex(TimeHHMMRegex).nullable().optional(),
    estimatedMinutes: z.number().int().min(15).max(360).optional(),
    minutes: z.number().int().min(15).max(360).optional(),
    actualMinutes: z.number().int().min(0).max(1440).optional(),
    priority: z.number().int().min(1).max(4).optional(),
    deadlineAt: z.string().regex(IsoDateRegex).nullable().optional(),
    acceptanceCriteria: z.array(z.string().trim().min(1).max(300)).max(20).optional(),
    criteria: z.array(z.string().trim().min(1).max(300)).max(20).optional(),
    status: z.enum(TASK_STATUSES).optional(),
    sortOrder: z.number().int().min(0).optional(),
    isParallel: z.boolean().optional(),
    parallelWith: z.string().trim().max(200).nullable().optional(),
    tags: z.array(z.string().trim().min(1).max(40)).max(12).optional(),
    note: z.string().trim().max(2000).optional(),
    evidenceNote: z.string().trim().max(2000).optional(),
    lastDeferReason: z.string().trim().max(500).nullable().optional(),
  })
  .strict();

export type BridgePatchTaskInput = z.infer<typeof BridgePatchTaskSchema>;

export const BridgeIngestInputSchema = z
  .object({
    idempotencyKey: z.string().trim().min(1).max(200).optional(),
    date: z.string().regex(IsoDateRegex).optional(),
    sourceAgent: z.string().trim().max(60).optional().default("Personal Agent"),
    rawText: z.string().trim().max(10000).optional(),
    tasks: z.array(BridgeIngestTaskItemSchema).max(30).optional(),
  })
  .strict()
  .refine(
    (d) => Boolean(d.rawText && d.rawText.length > 0) || Boolean(d.tasks && d.tasks.length > 0),
    "请提供 rawText 或 tasks 至少一项"
  );

export type BridgeIngestInput = z.input<typeof BridgeIngestInputSchema>;

export const BridgeIngestResponseSchema = z.object({
  date: z.string().regex(IsoDateRegex),
  createdCount: z.number().int().min(0),
  createdTasks: z.array(TaskRecordSchema),
  schedule: DailyScheduleResponseSchema,
  voiceSummary: z.string(),
});

export type BridgeIngestResponse = z.infer<typeof BridgeIngestResponseSchema>;

export const BridgeNowResponseSchema = z.object({
  nowTime: z.string().regex(TimeHHMMRegex),
  date: z.string().regex(IsoDateRegex),
  currentBlock: DailyTimelineBlockSchema.nullable(),
  nextTask: ScheduledTaskBlockSchema.nullable(),
  remainingCount: z.number().int().min(0),
  completedCount: z.number().int().min(0).optional(),
  summary: DailyScheduleResponseSchema.shape.summary.optional(),
  courses: z.array(CourseSlotSchema).optional(),
  scheduledTasks: z.array(ScheduledTaskBlockSchema).optional(),
  voiceSummary: z.string(),
});

export type BridgeNowResponse = z.infer<typeof BridgeNowResponseSchema>;

export const BridgeCreateSkillDraftSchema = z
  .object({
    name: z.string().trim().min(1).max(100),
    slug: z.string().trim().min(1).max(100).optional(),
    version: z.string().trim().min(1).max(20).optional().default("v1.0"),
    domainTag: z.string().trim().max(60).optional(),
    tags: z.array(z.string().trim().min(1).max(40)).max(10).optional(),
    triggerScenario: z.string().trim().max(500).optional(),
    scenario: z.string().trim().max(500).optional(),
    coreSteps: z.array(z.string().trim().min(1).max(300)).max(20).optional(),
    steps: z.array(z.string().trim().min(1).max(300)).max(20).optional(),
    commands: z.array(z.string().trim().min(1).max(300)).max(20).optional(),
    pitfalls: z.array(z.string().trim().min(1).max(300)).max(20).optional(),
    acceptanceChecklist: z.array(z.string().trim().min(1).max(300)).max(20).optional(),
    validation: z.string().trim().max(300).optional(),
    sourceSummary: z.string().trim().max(2000).optional(),
    sourceDate: z.string().trim().max(30).optional(),
    sourceEvidence: z.array(z.string().trim().min(1).max(200)).max(20).optional(),
    confidence: z.enum(["low", "medium", "high"]).optional(),
    markdownContent: z.string().optional(),
  })
  .strict();

export type BridgeCreateSkillDraftInput = z.infer<typeof BridgeCreateSkillDraftSchema>;

export const BridgeReminderItemSchema = z.object({
  triggerTime: z.string().regex(TimeHHMMRegex),
  title: z.string(),
  message: z.string(),
  kind: z.enum(["task_start", "evening_review"]),
});

export type BridgeReminderItem = z.infer<typeof BridgeReminderItemSchema>;

export const BridgeRemindersResponseSchema = z.object({
  date: z.string().regex(IsoDateRegex),
  generatedAt: z.string(),
  reminders: z.array(BridgeReminderItemSchema),
  icsContent: z.string(),
});

export type BridgeRemindersResponse = z.infer<typeof BridgeRemindersResponseSchema>;

export const BridgeNotifyInputSchema = z
  .object({
    date: z.string().regex(IsoDateRegex).optional(),
    event: z.enum(["schedule_ready", "reminder_sync", "test"]).optional().default("schedule_ready"),
  })
  .strict();

export type BridgeNotifyInput = z.infer<typeof BridgeNotifyInputSchema>;

export const BridgeNotifyResponseSchema = z.object({
  delivered: z.boolean(),
  statusCode: z.number().int().optional(),
  targetUrl: z.string(),
  message: z.string(),
});

export type BridgeNotifyResponse = z.infer<typeof BridgeNotifyResponseSchema>;

// ==================== 4. Lightweight Skill Auto-Summary ====================

export const SkillCardSchema = z.object({
  id: z.string().uuid(),
  userId: z.string().uuid(),
  name: z.string().trim().min(1).max(100),
  slug: z.string().trim().min(1).max(100),
  version: z.string().trim().min(1).max(20),
  status: z.enum(SKILL_STATUSES),
  domainTag: z.string().trim().max(60).default("通用"),
  triggerScenario: z.string().trim().max(500).default(""),
  coreSteps: z.array(z.string().trim().min(1).max(300)).default([]),
  pitfalls: z.array(z.string().trim().min(1).max(300)).default([]),
  acceptanceChecklist: z.array(z.string().trim().min(1).max(300)).default([]),
  markdownContent: z.string(),
  sourceSummary: z.string().trim().max(2000).default(""),
  createdAt: z.string(),
  updatedAt: z.string(),
});

export type SkillCard = z.infer<typeof SkillCardSchema>;

export const CreateSkillCardSchema = z
  .object({
    name: z.string().trim().min(1).max(100),
    slug: z.string().trim().min(1).max(100).optional(),
    version: z.string().trim().min(1).max(20).optional().default("v1.0"),
    status: z.enum(SKILL_STATUSES).optional().default("active"),
    domainTag: z.string().trim().max(60).optional().default("通用"),
    triggerScenario: z.string().trim().max(500).optional().default(""),
    coreSteps: z.array(z.string().trim().min(1).max(300)).max(20).optional().default([]),
    pitfalls: z.array(z.string().trim().min(1).max(300)).max(20).optional().default([]),
    acceptanceChecklist: z.array(z.string().trim().min(1).max(300)).max(20).optional().default([]),
    markdownContent: z.string().optional(),
    sourceSummary: z.string().trim().max(2000).optional().default(""),
  })
  .strict();

export type CreateSkillCardInput = z.infer<typeof CreateSkillCardSchema>;

export const UpdateSkillCardSchema = CreateSkillCardSchema.partial().strict();
export type UpdateSkillCardInput = z.infer<typeof UpdateSkillCardSchema>;

export const GenerateSkillInputSchema = z
  .object({
    titleHint: z.string().trim().max(100).optional().default(""),
    domainTag: z.string().trim().max(60).optional().default("学习与科研"),
    sourceNotes: z.string().trim().min(4).max(10000),
    includeRecentCompletedTasks: z.boolean().optional().default(true),
  })
  .strict();

export type GenerateSkillInput = z.infer<typeof GenerateSkillInputSchema>;

export const GenerateSkillResponseSchema = z.object({
  draft: CreateSkillCardSchema.extend({
    slug: z.string(),
    markdownContent: z.string(),
  }),
  mode: z.enum(["deterministic", "llm"]),
});

export type GenerateSkillResponse = z.infer<typeof GenerateSkillResponseSchema>;
