import { sql } from "drizzle-orm";
import {
  boolean,
  check,
  date,
  foreignKey,
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  text,
  timestamp,
  unique,
  uuid,
  varchar,
} from "drizzle-orm/pg-core";
import {
  AUDIT_ACTORS,
  DOMAIN_COLORS,
  GOAL_LEVELS,
  GOAL_STATUSES,
  SCHEDULE_BLOCK_KINDS,
  SKILL_STATUSES,
  SupervisionConfigSchema,
  TASK_ENERGY_LEVELS,
  TASK_SOURCES,
  TASK_STATUSES,
  TASK_TYPES,
  WEEK_PARITIES,
  type CareerPath,
  type SupervisionConfig,
} from "../../shared";

export const goalLevel = pgEnum("goal_level", GOAL_LEVELS);
export const goalStatus = pgEnum("goal_status", GOAL_STATUSES);
export const domainColor = pgEnum("domain_color", DOMAIN_COLORS);
export const auditActor = pgEnum("audit_actor", AUDIT_ACTORS);

// V0.2 enums
export const weekParity = pgEnum("week_parity", WEEK_PARITIES);
export const scheduleBlockKind = pgEnum("schedule_block_kind", SCHEDULE_BLOCK_KINDS);
export const taskType = pgEnum("task_type", TASK_TYPES);
export const taskEnergyLevel = pgEnum("task_energy_level", TASK_ENERGY_LEVELS);
export const taskStatus = pgEnum("task_status", TASK_STATUSES);
export const taskSource = pgEnum("task_source", TASK_SOURCES);
export const skillStatus = pgEnum("skill_status", SKILL_STATUSES);

const timestamps = () => ({
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

// The server connects as the migration owner. No direct access through Supabase's public API.
export const userProfiles = pgTable("user_profiles", {
  id: uuid("id").primaryKey(),
  email: text("email").notNull(),
  displayName: varchar("display_name", { length: 80 }).notNull(),
  bio: varchar("bio", { length: 1000 }).notNull().default(""),
  careerPaths: jsonb("career_paths").$type<CareerPath[]>().notNull().default([]),
  weekdayAvailableMinutes: integer("weekday_available_minutes").notNull().default(240),
  weekendAvailableMinutes: integer("weekend_available_minutes").notNull().default(360),
  focusDefaultMinutes: integer("focus_default_minutes").notNull().default(45),
  supervisionConfig: jsonb("supervision_config").$type<SupervisionConfig>()
    .notNull().default(SupervisionConfigSchema.parse({})),
  ...timestamps(),
}, (t) => [
  check("weekday_minutes_range", sql`${t.weekdayAvailableMinutes} between 30 and 960`),
  check("weekend_minutes_range", sql`${t.weekendAvailableMinutes} between 30 and 960`),
  check("focus_minutes_range", sql`${t.focusDefaultMinutes} between 10 and 180`),
]).enableRLS();

const owner = () => uuid("user_id").notNull().references(() => userProfiles.id);

export const learningDomains = pgTable("learning_domains", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: owner(),
  name: varchar("name", { length: 80 }).notNull(),
  description: varchar("description", { length: 500 }).notNull().default(""),
  priority: integer("priority").notNull().default(3),
  colorToken: domainColor("color_token").notNull().default("teal"),
  isActive: boolean("is_active").notNull().default(true),
  sortOrder: integer("sort_order").notNull().default(0),
  ...timestamps(),
}, (t) => [
  unique("domain_owner_id").on(t.userId, t.id),
  index("domains_user_order").on(t.userId, t.priority.desc(), t.sortOrder),
  check("domain_priority_range", sql`${t.priority} between 1 and 5`),
  check("domain_sort_order_nonnegative", sql`${t.sortOrder} >= 0`),
]).enableRLS();

export const goals = pgTable("goals", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: owner(),
  domainId: uuid("domain_id").notNull(),
  parentId: uuid("parent_id"),
  level: goalLevel("level").notNull(),
  title: varchar("title", { length: 160 }).notNull(),
  expectedOutcome: varchar("expected_outcome", { length: 1000 }).notNull().default(""),
  acceptanceCriteria: jsonb("acceptance_criteria").$type<string[]>().notNull().default([]),
  targetDate: date("target_date", { mode: "string" }),
  progressPct: integer("progress_pct").notNull().default(0),
  linkedProjectId: uuid("linked_project_id"),
  status: goalStatus("status").notNull().default("active"),
  ...timestamps(),
}, (t) => [
  unique("goal_owner_id").on(t.userId, t.id),
  foreignKey({
    name: "goal_domain_fk",
    columns: [t.userId, t.domainId],
    foreignColumns: [learningDomains.userId, learningDomains.id],
  }).onDelete("restrict"),
  foreignKey({
    name: "goal_parent_fk",
    columns: [t.userId, t.parentId],
    foreignColumns: [t.userId, t.id],
  }).onDelete("restrict"),
  index("goals_user_domain").on(t.userId, t.domainId),
  index("goals_user_parent").on(t.userId, t.parentId),
  check("goal_not_self_parent", sql`${t.parentId} <> ${t.id}`),
  check("goal_progress_range", sql`${t.progressPct} between 0 and 100`),
]).enableRLS();

export const auditLogs = pgTable("audit_logs", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: owner(),
  actor: auditActor("actor").notNull(),
  entityType: text("entity_type").notNull(),
  entityId: uuid("entity_id").notNull(),
  action: text("action").notNull(),
  beforeState: jsonb("before_state"),
  afterState: jsonb("after_state"),
  reason: text("reason"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  index("audit_user_entity").on(t.userId, t.entityId, t.createdAt),
]).enableRLS();

// ==================== V0.2 Tables ====================

export const courseSlots = pgTable("course_slots", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: owner(),
  semesterName: varchar("semester_name", { length: 80 }).notNull().default("当前学期"),
  courseName: varchar("course_name", { length: 120 }).notNull(),
  slotKind: scheduleBlockKind("slot_kind").notNull().default("course"),
  specificDate: date("specific_date", { mode: "string" }),
  dayOfWeek: integer("day_of_week").notNull(),
  startTime: varchar("start_time", { length: 5 }).notNull(),
  endTime: varchar("end_time", { length: 5 }).notNull(),
  weekParity: weekParity("week_parity").notNull().default("all"),
  startWeek: integer("start_week").notNull().default(1),
  endWeek: integer("end_week").notNull().default(20),
  location: varchar("location", { length: 120 }).notNull().default(""),
  ...timestamps(),
}, (t) => [
  index("course_slots_user_day").on(t.userId, t.dayOfWeek, t.startTime),
  check("course_day_range", sql`${t.dayOfWeek} between 1 and 7`),
  check("course_week_range", sql`${t.startWeek} between 1 and 30 and ${t.endWeek} between 1 and 30 and ${t.startWeek} <= ${t.endWeek}`),
  check("course_time_order", sql`${t.startTime} < ${t.endTime}`),
]).enableRLS();

export const tasks = pgTable("tasks", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: owner(),
  domainId: uuid("domain_id"),
  goalId: uuid("goal_id"),
  title: varchar("title", { length: 200 }).notNull(),
  taskType: taskType("task_type").notNull().default("input"),
  energyLevel: taskEnergyLevel("energy_level").notNull().default("deep"),
  plannedDate: date("planned_date", { mode: "string" }).notNull(),
  pinnedStartTime: varchar("pinned_start_time", { length: 5 }),
  estimatedMinutes: integer("estimated_minutes").notNull().default(60),
  actualMinutes: integer("actual_minutes").notNull().default(0),
  priority: integer("priority").notNull().default(2),
  deadlineAt: date("deadline_at", { mode: "string" }),
  acceptanceCriteria: jsonb("acceptance_criteria").$type<string[]>().notNull().default([]),
  status: taskStatus("status").notNull().default("draft"),
  sortOrder: integer("sort_order").notNull().default(0),
  isPlanLocked: boolean("is_plan_locked").notNull().default(false),
  isParallel: boolean("is_parallel").notNull().default(false),
  parallelWith: varchar("parallel_with", { length: 200 }),
  tags: jsonb("tags").$type<string[]>().notNull().default([]),
  note: text("note").notNull().default(""),
  evidenceNote: text("evidence_note").notNull().default(""),
  deferCount: integer("defer_count").notNull().default(0),
  consecutiveDeferCount: integer("consecutive_defer_count").notNull().default(0),
  lastDeferReason: text("last_defer_reason"),
  source: taskSource("source").notNull().default("user"),
  ...timestamps(),
}, (t) => [
  foreignKey({
    name: "tasks_domain_fk",
    columns: [t.userId, t.domainId],
    foreignColumns: [learningDomains.userId, learningDomains.id],
  }).onDelete("restrict"),
  foreignKey({
    name: "tasks_goal_fk",
    columns: [t.userId, t.goalId],
    foreignColumns: [goals.userId, goals.id],
  }).onDelete("restrict"),
  index("tasks_user_date_order").on(t.userId, t.plannedDate, t.sortOrder),
  index("tasks_user_domain").on(t.userId, t.domainId),
  index("tasks_user_goal").on(t.userId, t.goalId),
  check("task_est_range", sql`${t.estimatedMinutes} between 15 and 360`),
  check("task_priority_range", sql`${t.priority} between 1 and 4`),
  check("task_sort_nonneg", sql`${t.sortOrder} >= 0`),
]).enableRLS();

export const bridgeConfigs = pgTable("bridge_configs", {
  userId: uuid("user_id").primaryKey().references(() => userProfiles.id),
  agentName: varchar("agent_name", { length: 60 }).notNull().default("小豆 / Muse"),
  webhookUrl: varchar("webhook_url", { length: 500 }).notNull().default(""),
  notifyBeforeMinutes: integer("notify_before_minutes").notNull().default(10),
  notifyOnScheduleConfirm: boolean("notify_on_schedule_confirm").notNull().default(true),
  notifyEveningReview: boolean("notify_evening_review").notNull().default(true),
  tokenHash: varchar("token_hash", { length: 128 }),
  tokenPreview: varchar("token_preview", { length: 40 }),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  unique("bridge_token_hash_unique").on(t.tokenHash),
  check("bridge_notify_range", sql`${t.notifyBeforeMinutes} between 0 and 60`),
]).enableRLS();

export const skillCards = pgTable("skill_cards", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: owner(),
  name: varchar("name", { length: 100 }).notNull(),
  slug: varchar("slug", { length: 100 }).notNull(),
  version: varchar("version", { length: 20 }).notNull().default("v1.0"),
  status: skillStatus("status").notNull().default("active"),
  domainTag: varchar("domain_tag", { length: 60 }).notNull().default("通用"),
  triggerScenario: varchar("trigger_scenario", { length: 500 }).notNull().default(""),
  coreSteps: jsonb("core_steps").$type<string[]>().notNull().default([]),
  pitfalls: jsonb("pitfalls").$type<string[]>().notNull().default([]),
  acceptanceChecklist: jsonb("acceptance_checklist").$type<string[]>().notNull().default([]),
  markdownContent: text("markdown_content").notNull().default(""),
  sourceSummary: varchar("source_summary", { length: 2000 }).notNull().default(""),
  ...timestamps(),
}, (t) => [
  index("skill_cards_user_updated").on(t.userId, t.updatedAt.desc()),
]).enableRLS();
