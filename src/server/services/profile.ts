import { eq, sql } from "drizzle-orm";
import {
  UpdateUserProfileSchema,
  type AuthMeResponse,
  type UserProfile,
} from "@shared/index";
import type { Database } from "@server/db/client";
import { userProfiles } from "@server/db/schema";
import { audit, serializeRow, writeForUser, type UserDb } from "./write";

export async function ensureProfile(
  db: Database,
  user: AuthMeResponse["user"]
): Promise<UserProfile> {
  const [existing] = await db.select().from(userProfiles).where(eq(userProfiles.id, user.id));
  if (existing?.email === user.email) return serializeRow(existing);

  if (!existing) {
    const created = await db.transaction(async (tx) => {
      const [row] = await tx.insert(userProfiles)
        .values({ id: user.id, email: user.email, displayName: "学习者" })
        .onConflictDoNothing({ target: userProfiles.id }).returning();
      if (!row) return null;
      const profile = serializeRow(row);
      await audit(tx, user.id, "user_profile", null, profile, "first_access", "system_rule", "provision");
      return profile;
    });
    if (created) return created;
  }

  // A concurrent first request may already have created the profile. Synchronize only
  // the verified address and leave all user preferences untouched.
  return writeForUser({ db, userId: user.id }, async (tx, current) => {
    if (current.email === user.email) return serializeRow(current);
    const [row] = await tx.update(userProfiles)
      .set({ email: user.email, updatedAt: sql`clock_timestamp()` })
      .where(eq(userProfiles.id, user.id)).returning();
    await audit(tx, user.id, "user_profile", serializeRow(current), serializeRow(row), "同步账号邮箱");
    return serializeRow(row);
  });
}

export function updateProfile(ctx: UserDb, body: unknown): Promise<UserProfile> {
  const input = UpdateUserProfileSchema.parse(body);
  return writeForUser(ctx, async (tx, current) => {
    const before = serializeRow(current);
    if (!Object.keys(input).length) return before;
    const [row] = await tx.update(userProfiles).set({
      ...input,
      supervisionConfig: { ...current.supervisionConfig, ...input.supervisionConfig },
      updatedAt: sql`clock_timestamp()`,
    }).where(eq(userProfiles.id, ctx.userId)).returning();
    const after = serializeRow(row);
    await audit(tx, ctx.userId, "user_profile", before, after);
    return after;
  });
}
