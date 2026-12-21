CREATE TYPE "public"."skill_status" AS ENUM('draft', 'active', 'archived');--> statement-breakpoint
CREATE TYPE "public"."task_energy_level" AS ENUM('deep', 'light');--> statement-breakpoint
CREATE TYPE "public"."task_source" AS ENUM('user', 'agent_bridge', 'external_import');--> statement-breakpoint
CREATE TYPE "public"."task_status" AS ENUM('draft', 'confirmed', 'in_progress', 'submitted', 'verified', 'needs_rework', 'deferred', 'dropped');--> statement-breakpoint
CREATE TYPE "public"."task_type" AS ENUM('input', 'output', 'practice', 'review', 'assessment');--> statement-breakpoint
CREATE TYPE "public"."week_parity" AS ENUM('all', 'odd', 'even');--> statement-breakpoint
CREATE TABLE "bridge_configs" (
	"user_id" uuid PRIMARY KEY NOT NULL,
	"agent_name" varchar(60) DEFAULT '小豆 / Muse' NOT NULL,
	"webhook_url" varchar(500) DEFAULT '' NOT NULL,
	"notify_before_minutes" integer DEFAULT 10 NOT NULL,
	"notify_on_schedule_confirm" boolean DEFAULT true NOT NULL,
	"notify_evening_review" boolean DEFAULT true NOT NULL,
	"token_hash" varchar(128),
	"token_preview" varchar(40),
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "bridge_token_hash_unique" UNIQUE("token_hash"),
	CONSTRAINT "bridge_notify_range" CHECK ("bridge_configs"."notify_before_minutes" between 0 and 60)
);
--> statement-breakpoint
ALTER TABLE "bridge_configs" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "course_slots" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"semester_name" varchar(80) DEFAULT '当前学期' NOT NULL,
	"course_name" varchar(120) NOT NULL,
	"day_of_week" integer NOT NULL,
	"start_time" varchar(5) NOT NULL,
	"end_time" varchar(5) NOT NULL,
	"week_parity" "week_parity" DEFAULT 'all' NOT NULL,
	"start_week" integer DEFAULT 1 NOT NULL,
	"end_week" integer DEFAULT 20 NOT NULL,
	"location" varchar(120) DEFAULT '' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "course_day_range" CHECK ("course_slots"."day_of_week" between 1 and 7),
	CONSTRAINT "course_week_range" CHECK ("course_slots"."start_week" between 1 and 30 and "course_slots"."end_week" between 1 and 30 and "course_slots"."start_week" <= "course_slots"."end_week"),
	CONSTRAINT "course_time_order" CHECK ("course_slots"."start_time" < "course_slots"."end_time")
);
--> statement-breakpoint
ALTER TABLE "course_slots" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "skill_cards" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"name" varchar(100) NOT NULL,
	"slug" varchar(100) NOT NULL,
	"version" varchar(20) DEFAULT 'v1.0' NOT NULL,
	"status" "skill_status" DEFAULT 'active' NOT NULL,
	"domain_tag" varchar(60) DEFAULT '通用' NOT NULL,
	"trigger_scenario" varchar(500) DEFAULT '' NOT NULL,
	"core_steps" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"pitfalls" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"acceptance_checklist" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"markdown_content" text DEFAULT '' NOT NULL,
	"source_summary" varchar(2000) DEFAULT '' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "skill_cards" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "tasks" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"domain_id" uuid,
	"goal_id" uuid,
	"title" varchar(200) NOT NULL,
	"task_type" "task_type" DEFAULT 'input' NOT NULL,
	"energy_level" "task_energy_level" DEFAULT 'deep' NOT NULL,
	"planned_date" date NOT NULL,
	"pinned_start_time" varchar(5),
	"estimated_minutes" integer DEFAULT 60 NOT NULL,
	"actual_minutes" integer DEFAULT 0 NOT NULL,
	"priority" integer DEFAULT 2 NOT NULL,
	"deadline_at" date,
	"acceptance_criteria" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"status" "task_status" DEFAULT 'draft' NOT NULL,
	"sort_order" integer DEFAULT 0 NOT NULL,
	"is_plan_locked" boolean DEFAULT false NOT NULL,
	"defer_count" integer DEFAULT 0 NOT NULL,
	"consecutive_defer_count" integer DEFAULT 0 NOT NULL,
	"last_defer_reason" text,
	"source" "task_source" DEFAULT 'user' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "task_est_range" CHECK ("tasks"."estimated_minutes" between 15 and 360),
	CONSTRAINT "task_priority_range" CHECK ("tasks"."priority" between 1 and 4),
	CONSTRAINT "task_sort_nonneg" CHECK ("tasks"."sort_order" >= 0)
);
--> statement-breakpoint
ALTER TABLE "tasks" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "bridge_configs" ADD CONSTRAINT "bridge_configs_user_id_user_profiles_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user_profiles"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "course_slots" ADD CONSTRAINT "course_slots_user_id_user_profiles_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user_profiles"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "skill_cards" ADD CONSTRAINT "skill_cards_user_id_user_profiles_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user_profiles"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tasks" ADD CONSTRAINT "tasks_user_id_user_profiles_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user_profiles"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "course_slots_user_day" ON "course_slots" USING btree ("user_id","day_of_week","start_time");--> statement-breakpoint
CREATE INDEX "skill_cards_user_updated" ON "skill_cards" USING btree ("user_id","updated_at" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "tasks_user_date_order" ON "tasks" USING btree ("user_id","planned_date","sort_order");