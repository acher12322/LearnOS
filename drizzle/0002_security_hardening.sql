-- Clean any dangling optional references before adding composite ownership FKs
UPDATE "public"."tasks" t
SET "domain_id" = NULL
WHERE t."domain_id" IS NOT NULL
  AND NOT EXISTS (
    SELECT 1 FROM "public"."learning_domains" d
    WHERE d."user_id" = t."user_id" AND d."id" = t."domain_id"
  );--> statement-breakpoint
UPDATE "public"."tasks" t
SET "goal_id" = NULL
WHERE t."goal_id" IS NOT NULL
  AND NOT EXISTS (
    SELECT 1 FROM "public"."goals" g
    WHERE g."user_id" = t."user_id" AND g."id" = t."goal_id"
  );--> statement-breakpoint
ALTER TABLE "public"."tasks" ADD CONSTRAINT "tasks_domain_fk" FOREIGN KEY ("user_id","domain_id") REFERENCES "public"."learning_domains"("user_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "public"."tasks" ADD CONSTRAINT "tasks_goal_fk" FOREIGN KEY ("user_id","goal_id") REFERENCES "public"."goals"("user_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "tasks_user_domain" ON "public"."tasks" USING btree ("user_id","domain_id");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "tasks_user_goal" ON "public"."tasks" USING btree ("user_id","goal_id");--> statement-breakpoint
-- Supabase-aware least-privilege grants and defense-in-depth RLS policies (no-op on local PGlite)
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    REVOKE ALL ON TABLE "public"."bridge_configs" FROM PUBLIC, anon, authenticated;
    REVOKE ALL ON TABLE "public"."audit_logs" FROM PUBLIC, anon, authenticated;
    REVOKE ALL ON TABLE "public"."user_profiles" FROM PUBLIC, anon;
    REVOKE ALL ON TABLE "public"."learning_domains" FROM PUBLIC, anon;
    REVOKE ALL ON TABLE "public"."goals" FROM PUBLIC, anon;
    REVOKE ALL ON TABLE "public"."course_slots" FROM PUBLIC, anon;
    REVOKE ALL ON TABLE "public"."tasks" FROM PUBLIC, anon;
    REVOKE ALL ON TABLE "public"."skill_cards" FROM PUBLIC, anon;
  END IF;

  IF EXISTS (
    SELECT 1
    FROM pg_proc p
    JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'auth' AND p.proname = 'uid'
  ) THEN
    -- Server-only sensitive tables: explicit deny for client API roles
    DROP POLICY IF EXISTS "bridge_configs_deny_client" ON "public"."bridge_configs";
    CREATE POLICY "bridge_configs_deny_client" ON "public"."bridge_configs"
      AS RESTRICTIVE FOR ALL TO anon, authenticated USING (false) WITH CHECK (false);

    DROP POLICY IF EXISTS "audit_logs_deny_client" ON "public"."audit_logs";
    CREATE POLICY "audit_logs_deny_client" ON "public"."audit_logs"
      AS RESTRICTIVE FOR ALL TO anon, authenticated USING (false) WITH CHECK (false);

    -- user_profiles: owner-only read/create/update (no client-side hard delete)
    DROP POLICY IF EXISTS "user_profiles_select_own" ON "public"."user_profiles";
    CREATE POLICY "user_profiles_select_own" ON "public"."user_profiles"
      FOR SELECT TO authenticated USING ((select auth.uid()) = id);
    DROP POLICY IF EXISTS "user_profiles_insert_own" ON "public"."user_profiles";
    CREATE POLICY "user_profiles_insert_own" ON "public"."user_profiles"
      FOR INSERT TO authenticated WITH CHECK ((select auth.uid()) = id);
    DROP POLICY IF EXISTS "user_profiles_update_own" ON "public"."user_profiles";
    CREATE POLICY "user_profiles_update_own" ON "public"."user_profiles"
      FOR UPDATE TO authenticated
      USING ((select auth.uid()) = id)
      WITH CHECK ((select auth.uid()) = id);

    -- learning_domains
    DROP POLICY IF EXISTS "learning_domains_select_own" ON "public"."learning_domains";
    CREATE POLICY "learning_domains_select_own" ON "public"."learning_domains"
      FOR SELECT TO authenticated USING ((select auth.uid()) = user_id);
    DROP POLICY IF EXISTS "learning_domains_insert_own" ON "public"."learning_domains";
    CREATE POLICY "learning_domains_insert_own" ON "public"."learning_domains"
      FOR INSERT TO authenticated WITH CHECK ((select auth.uid()) = user_id);
    DROP POLICY IF EXISTS "learning_domains_update_own" ON "public"."learning_domains";
    CREATE POLICY "learning_domains_update_own" ON "public"."learning_domains"
      FOR UPDATE TO authenticated
      USING ((select auth.uid()) = user_id)
      WITH CHECK ((select auth.uid()) = user_id);
    DROP POLICY IF EXISTS "learning_domains_delete_own" ON "public"."learning_domains";
    CREATE POLICY "learning_domains_delete_own" ON "public"."learning_domains"
      FOR DELETE TO authenticated USING ((select auth.uid()) = user_id);

    -- goals
    DROP POLICY IF EXISTS "goals_select_own" ON "public"."goals";
    CREATE POLICY "goals_select_own" ON "public"."goals"
      FOR SELECT TO authenticated USING ((select auth.uid()) = user_id);
    DROP POLICY IF EXISTS "goals_insert_own" ON "public"."goals";
    CREATE POLICY "goals_insert_own" ON "public"."goals"
      FOR INSERT TO authenticated WITH CHECK ((select auth.uid()) = user_id);
    DROP POLICY IF EXISTS "goals_update_own" ON "public"."goals";
    CREATE POLICY "goals_update_own" ON "public"."goals"
      FOR UPDATE TO authenticated
      USING ((select auth.uid()) = user_id)
      WITH CHECK ((select auth.uid()) = user_id);
    DROP POLICY IF EXISTS "goals_delete_own" ON "public"."goals";
    CREATE POLICY "goals_delete_own" ON "public"."goals"
      FOR DELETE TO authenticated USING ((select auth.uid()) = user_id);

    -- course_slots
    DROP POLICY IF EXISTS "course_slots_select_own" ON "public"."course_slots";
    CREATE POLICY "course_slots_select_own" ON "public"."course_slots"
      FOR SELECT TO authenticated USING ((select auth.uid()) = user_id);
    DROP POLICY IF EXISTS "course_slots_insert_own" ON "public"."course_slots";
    CREATE POLICY "course_slots_insert_own" ON "public"."course_slots"
      FOR INSERT TO authenticated WITH CHECK ((select auth.uid()) = user_id);
    DROP POLICY IF EXISTS "course_slots_update_own" ON "public"."course_slots";
    CREATE POLICY "course_slots_update_own" ON "public"."course_slots"
      FOR UPDATE TO authenticated
      USING ((select auth.uid()) = user_id)
      WITH CHECK ((select auth.uid()) = user_id);
    DROP POLICY IF EXISTS "course_slots_delete_own" ON "public"."course_slots";
    CREATE POLICY "course_slots_delete_own" ON "public"."course_slots"
      FOR DELETE TO authenticated USING ((select auth.uid()) = user_id);

    -- tasks
    DROP POLICY IF EXISTS "tasks_select_own" ON "public"."tasks";
    CREATE POLICY "tasks_select_own" ON "public"."tasks"
      FOR SELECT TO authenticated USING ((select auth.uid()) = user_id);
    DROP POLICY IF EXISTS "tasks_insert_own" ON "public"."tasks";
    CREATE POLICY "tasks_insert_own" ON "public"."tasks"
      FOR INSERT TO authenticated WITH CHECK ((select auth.uid()) = user_id);
    DROP POLICY IF EXISTS "tasks_update_own" ON "public"."tasks";
    CREATE POLICY "tasks_update_own" ON "public"."tasks"
      FOR UPDATE TO authenticated
      USING ((select auth.uid()) = user_id)
      WITH CHECK ((select auth.uid()) = user_id);
    DROP POLICY IF EXISTS "tasks_delete_own" ON "public"."tasks";
    CREATE POLICY "tasks_delete_own" ON "public"."tasks"
      FOR DELETE TO authenticated USING ((select auth.uid()) = user_id);

    -- skill_cards
    DROP POLICY IF EXISTS "skill_cards_select_own" ON "public"."skill_cards";
    CREATE POLICY "skill_cards_select_own" ON "public"."skill_cards"
      FOR SELECT TO authenticated USING ((select auth.uid()) = user_id);
    DROP POLICY IF EXISTS "skill_cards_insert_own" ON "public"."skill_cards";
    CREATE POLICY "skill_cards_insert_own" ON "public"."skill_cards"
      FOR INSERT TO authenticated WITH CHECK ((select auth.uid()) = user_id);
    DROP POLICY IF EXISTS "skill_cards_update_own" ON "public"."skill_cards";
    CREATE POLICY "skill_cards_update_own" ON "public"."skill_cards"
      FOR UPDATE TO authenticated
      USING ((select auth.uid()) = user_id)
      WITH CHECK ((select auth.uid()) = user_id);
    DROP POLICY IF EXISTS "skill_cards_delete_own" ON "public"."skill_cards";
    CREATE POLICY "skill_cards_delete_own" ON "public"."skill_cards"
      FOR DELETE TO authenticated USING ((select auth.uid()) = user_id);
  END IF;
END
$$;
