import { eq, sql } from "drizzle-orm";
import { z } from "zod";
import { requestOrigin } from "@server/request-origin";
import { auditLogs, bridgeConfigs, userProfiles } from "@server/db/schema";
import { kickDelivery } from "./delivery";
import { audit, writeForUser, type UserDb } from "./write";
import { checkInput, clock, latest } from "./journal";
import { activeHook, checkWebhookUrl, seal } from "./signing";
import { RequestError } from "./errors";

const settings = z.discriminatedUnion("enabled", [
  z.object({
    enabled: z.literal(true), url: z.string().trim().url().max(500),
    signingKey: z.string().min(32).max(256).refine((s) => s.trim() === s),
    retryPending: z.boolean().default(false),
  }).strict(),
  z.object({ enabled: z.literal(false) }).strict(),
]);

export async function webhookStatus({ db, userId }: UserDb) {
  const hook = await activeHook(db, userId);
  return { enabled: Boolean(hook), url: hook?.url ?? "", since: hook?.since ?? null };
}

// Only the owner session may change the destination. The write-only secret
// is sealed with a Worker secret and authenticated against this account + URL.
export async function setWebhook(ctx: UserDb, raw: unknown) {
  const input = settings.parse(raw);
  checkInput(input);
  if (input.enabled) checkWebhookUrl(input.url);
  const result = await writeForUser(ctx, async (tx) => {
    const old = await latest(tx, ctx.userId, "webhook_vault", ctx.userId);
    const previous = old?.afterState as { since?: string } | null;
    const url = input.enabled ? input.url : "";
    // Use the same clock and microsecond precision as the event rows. Worker
    // wall time can lag the database and accidentally release older events.
    const [boundary] = await tx.select({
      at: sql<string>`to_char(clock_timestamp() AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"')`,
    }).from(userProfiles).where(eq(userProfiles.id, ctx.userId));
    const since = input.enabled && input.retryPending && previous?.since ? previous.since : boundary.at;
    const encrypted = input.enabled ? seal(ctx.userId, url, input.signingKey, since) : null;
    await tx.insert(bridgeConfigs).values({ userId: ctx.userId, webhookUrl: url })
      .onConflictDoUpdate({ target: bridgeConfigs.userId, set: { webhookUrl: url, updatedAt: clock } });
    await tx.insert(auditLogs).values({
      userId: ctx.userId, entityId: ctx.userId, entityType: "webhook_vault", actor: "user",
      action: input.enabled ? "configure" : "disable", afterState: encrypted, createdAt: clock,
    });
    const value = { enabled: input.enabled, url, since: input.enabled ? since : null };
    await audit(tx, ctx.userId, "webhook_config",
      { id: ctx.userId, enabled: Boolean(previous?.since), since: previous?.since ?? null },
      { id: ctx.userId, enabled: input.enabled, since: value.since, host: url ? new URL(url).host : null });
    return value;
  });
  if (input.enabled && input.retryPending) await kickDelivery(ctx);
  return result;
}

export function requireOwnerRequest(request: Request) {
  const origin = request.headers.get("origin");
  if (request.headers.has("authorization") || (origin !== null && origin !== requestOrigin(request))) {
    throw new RequestError("FORBIDDEN", "请在本人登录的 LearnOS 中管理连接");
  }
}
