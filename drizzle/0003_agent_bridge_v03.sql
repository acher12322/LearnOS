CREATE TYPE "public"."schedule_block_kind" AS ENUM('course', 'commute', 'meal', 'break', 'appointment');--> statement-breakpoint
ALTER TYPE "public"."skill_status" ADD VALUE IF NOT EXISTS 'retired';--> statement-breakpoint
ALTER TABLE "public"."course_slots" ADD COLUMN IF NOT EXISTS "slot_kind" "public"."schedule_block_kind" DEFAULT 'course' NOT NULL;--> statement-breakpoint
ALTER TABLE "public"."course_slots" ADD COLUMN IF NOT EXISTS "specific_date" date;--> statement-breakpoint
ALTER TABLE "public"."tasks" ADD COLUMN IF NOT EXISTS "is_parallel" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "public"."tasks" ADD COLUMN IF NOT EXISTS "parallel_with" varchar(200);--> statement-breakpoint
ALTER TABLE "public"."tasks" ADD COLUMN IF NOT EXISTS "tags" jsonb DEFAULT '[]'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "public"."tasks" ADD COLUMN IF NOT EXISTS "note" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "public"."tasks" ADD COLUMN IF NOT EXISTS "evidence_note" text DEFAULT '' NOT NULL;
