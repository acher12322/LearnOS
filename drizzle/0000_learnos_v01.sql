CREATE TYPE "public"."audit_actor" AS ENUM('user', 'system_rule', 'ai_proposal_confirmed');--> statement-breakpoint
CREATE TYPE "public"."domain_color" AS ENUM('teal', 'blue', 'indigo', 'amber', 'rose', 'emerald', 'slate');--> statement-breakpoint
CREATE TYPE "public"."goal_level" AS ENUM('long_term', 'year', 'semester', 'quarter', 'month', 'week', 'day');--> statement-breakpoint
CREATE TYPE "public"."goal_status" AS ENUM('active', 'paused', 'completed', 'archived', 'dropped');--> statement-breakpoint
CREATE TABLE "audit_logs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"actor" "audit_actor" NOT NULL,
	"entity_type" text NOT NULL,
	"entity_id" uuid NOT NULL,
	"action" text NOT NULL,
	"before_state" jsonb,
	"after_state" jsonb,
	"reason" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "audit_logs" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "goals" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"domain_id" uuid NOT NULL,
	"parent_id" uuid,
	"level" "goal_level" NOT NULL,
	"title" varchar(160) NOT NULL,
	"expected_outcome" varchar(1000) DEFAULT '' NOT NULL,
	"acceptance_criteria" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"target_date" date,
	"progress_pct" integer DEFAULT 0 NOT NULL,
	"linked_project_id" uuid,
	"status" "goal_status" DEFAULT 'active' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "goal_owner_id" UNIQUE("user_id","id"),
	CONSTRAINT "goal_not_self_parent" CHECK ("goals"."parent_id" <> "goals"."id"),
	CONSTRAINT "goal_progress_range" CHECK ("goals"."progress_pct" between 0 and 100)
);
--> statement-breakpoint
ALTER TABLE "goals" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "learning_domains" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"name" varchar(80) NOT NULL,
	"description" varchar(500) DEFAULT '' NOT NULL,
	"priority" integer DEFAULT 3 NOT NULL,
	"color_token" "domain_color" DEFAULT 'teal' NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL,
	"sort_order" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "domain_owner_id" UNIQUE("user_id","id"),
	CONSTRAINT "domain_priority_range" CHECK ("learning_domains"."priority" between 1 and 5),
	CONSTRAINT "domain_sort_order_nonnegative" CHECK ("learning_domains"."sort_order" >= 0)
);
--> statement-breakpoint
ALTER TABLE "learning_domains" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "user_profiles" (
	"id" uuid PRIMARY KEY NOT NULL,
	"email" text NOT NULL,
	"display_name" varchar(80) NOT NULL,
	"bio" varchar(1000) DEFAULT '' NOT NULL,
	"career_paths" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"weekday_available_minutes" integer DEFAULT 240 NOT NULL,
	"weekend_available_minutes" integer DEFAULT 360 NOT NULL,
	"focus_default_minutes" integer DEFAULT 45 NOT NULL,
	"supervision_config" jsonb DEFAULT '{"dailyConfirmTime":"08:30","eveningReviewTime":"22:00","deferWarningThreshold":2,"deferHardReviewThreshold":3,"requireEvidenceForCompletion":true}'::jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "weekday_minutes_range" CHECK ("user_profiles"."weekday_available_minutes" between 30 and 960),
	CONSTRAINT "weekend_minutes_range" CHECK ("user_profiles"."weekend_available_minutes" between 30 and 960),
	CONSTRAINT "focus_minutes_range" CHECK ("user_profiles"."focus_default_minutes" between 10 and 180)
);
--> statement-breakpoint
ALTER TABLE "user_profiles" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "audit_logs" ADD CONSTRAINT "audit_logs_user_id_user_profiles_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user_profiles"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "goals" ADD CONSTRAINT "goals_user_id_user_profiles_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user_profiles"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "goals" ADD CONSTRAINT "goal_domain_fk" FOREIGN KEY ("user_id","domain_id") REFERENCES "public"."learning_domains"("user_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "goals" ADD CONSTRAINT "goal_parent_fk" FOREIGN KEY ("user_id","parent_id") REFERENCES "public"."goals"("user_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "learning_domains" ADD CONSTRAINT "learning_domains_user_id_user_profiles_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user_profiles"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "audit_user_entity" ON "audit_logs" USING btree ("user_id","entity_id","created_at");--> statement-breakpoint
CREATE INDEX "goals_user_domain" ON "goals" USING btree ("user_id","domain_id");--> statement-breakpoint
CREATE INDEX "goals_user_parent" ON "goals" USING btree ("user_id","parent_id");--> statement-breakpoint
CREATE INDEX "domains_user_order" ON "learning_domains" USING btree ("user_id","priority" DESC NULLS LAST,"sort_order");
--> statement-breakpoint
-- Drizzle Kit does not generate triggers. Keep audit history append-only for server writes too.
CREATE FUNCTION public.learnos_protect_audit_logs() RETURNS trigger
LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  RAISE EXCEPTION 'audit_logs is append-only' USING ERRCODE = '55000';
END;
$$;
--> statement-breakpoint
CREATE TRIGGER audit_logs_append_only BEFORE UPDATE OR DELETE OR TRUNCATE ON public.audit_logs
FOR EACH STATEMENT EXECUTE FUNCTION public.learnos_protect_audit_logs();
