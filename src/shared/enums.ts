export const GOAL_LEVELS = [
  "long_term",
  "year",
  "semester",
  "quarter",
  "month",
  "week",
  "day",
] as const;

export type GoalLevel = (typeof GOAL_LEVELS)[number];

export const GOAL_LEVEL_ORDER: Record<GoalLevel, number> = {
  long_term: 0,
  year: 1,
  semester: 2,
  quarter: 3,
  month: 4,
  week: 5,
  day: 6,
};

export const GOAL_LEVEL_LABELS: Record<GoalLevel, string> = {
  long_term: "长期方向 (1-5年)",
  year: "年度目标",
  semester: "学期目标",
  quarter: "季度目标",
  month: "月度目标",
  week: "每周目标",
  day: "每日任务目标",
};

/**
 * Child goal must be strictly deeper in the 7-level hierarchy than its parent.
 */
export function isValidGoalHierarchy(parentLevel: GoalLevel, childLevel: GoalLevel): boolean {
  return GOAL_LEVEL_ORDER[childLevel] > GOAL_LEVEL_ORDER[parentLevel];
}

export const GOAL_STATUSES = [
  "active",
  "paused",
  "completed",
  "archived",
  "dropped",
] as const;

export type GoalStatus = (typeof GOAL_STATUSES)[number];

export const GOAL_STATUS_LABELS: Record<GoalStatus, string> = {
  active: "进行中",
  paused: "已暂停",
  completed: "已完成",
  archived: "已归档",
  dropped: "已放弃",
};

export const TASK_TYPES = [
  "input",
  "output",
  "practice",
  "review",
  "assessment",
] as const;

export type TaskType = (typeof TASK_TYPES)[number];

export const TASK_TYPE_LABELS: Record<TaskType, string> = {
  input: "输入型学习",
  output: "输出型学习",
  practice: "练习型学习",
  review: "复习型学习",
  assessment: "考核型学习",
};

export const TASK_STATUSES = [
  "draft",
  "confirmed",
  "in_progress",
  "submitted",
  "verified",
  "needs_rework",
  "deferred",
  "dropped",
] as const;

export type TaskStatus = (typeof TASK_STATUSES)[number];

export const KNOWLEDGE_MASTERIES = [
  "unlearned",
  "learning",
  "initial",
  "shaky",
  "mastered",
  "needs_review",
] as const;

export type KnowledgeMastery = (typeof KNOWLEDGE_MASTERIES)[number];

export const KNOWLEDGE_MASTERY_LABELS: Record<KnowledgeMastery, string> = {
  unlearned: "未学习",
  learning: "学习中",
  initial: "初步掌握",
  shaky: "掌握不牢",
  mastered: "已掌握",
  needs_review: "待复习",
};

export const DEFER_REASON_TYPES = [
  "procrastination",
  "special_exception",
] as const;

export type DeferReasonType = (typeof DEFER_REASON_TYPES)[number];

export const DEFER_RESOLUTIONS = [
  "reschedule",
  "split",
  "shrink",
  "lower_expectation",
  "drop",
] as const;

export type DeferResolution = (typeof DEFER_RESOLUTIONS)[number];

export const PROPOSAL_STATUSES = [
  "pending",
  "approved",
  "rejected",
  "expired",
] as const;

export type ProposalStatus = (typeof PROPOSAL_STATUSES)[number];

export const AUDIT_ACTORS = [
  "user",
  "system_rule",
  "ai_proposal_confirmed",
] as const;

export type AuditActor = (typeof AUDIT_ACTORS)[number];

export const DOMAIN_COLORS = [
  "teal",
  "blue",
  "indigo",
  "amber",
  "rose",
  "emerald",
  "slate",
] as const;

export type DomainColor = (typeof DOMAIN_COLORS)[number];
