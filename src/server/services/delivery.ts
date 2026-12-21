import { and, eq, ne, sql } from "drizzle-orm";
import type { Database } from "@server/db/client";
import { auditLogs as log, bridgeConfigs, userProfiles } from "@server/db/schema";
import { eventBody } from "./events";
import { clock, latest } from "./journal";
import { activeHook, postSigned } from "./signing";
import type { UserDb } from "./write";

export const BACKOFF_MS = [1, 2, 4, 8, 16].map((minutes) => minutes * 60_000);

interface State {
  generation: string;
  attempts: number;
  nextAt: number | null;
  status: number | null;
  state: "leased" | "sent" | "failed" | "retry";
}

const last = sql<State | null>`(
  SELECT d.after_state FROM audit_logs d
  WHERE d.user_id = "audit_logs".user_id AND d.entity_id = "audit_logs".id AND d.entity_type = 'bridge_delivery'
  ORDER BY d.created_at DESC, d.id DESC LIMIT 1
)`;

async function lock(tx: Database, userId: string) {
  await tx.select({ id: userProfiles.id }).from(userProfiles).where(eq(userProfiles.id, userId)).for("update");
}

function journal(userId: string, entityId: string, state: State) {
  return { userId, actor: "system_rule" as const, entityType: "bridge_delivery", entityId,
    action: state.state, afterState: state, createdAt: clock };
}

// Lease under the same user lock as event creation. Never hold a database lock
// across HTTP. If a Worker dies, its lease expires without consuming a retry.
async function claim({ db, userId }: UserDb, now: number, masterKey?: string) {
  return db.transaction(async (tx) => {
    await lock(tx, userId);
    const hook = await activeHook(tx, userId, masterKey);
    if (!hook) return null;
    const rows = await tx.select({ event: log, previous: last }).from(log).where(and(
      eq(log.userId, userId), eq(log.entityType, "bridge_event"),
      sql`${log.createdAt} >= ${hook.since}::timestamptz`,
      sql`coalesce((
        SELECT CASE WHEN d.action = 'sent' THEN false
          WHEN d.after_state->>'generation' <> ${hook.generation} THEN true
          WHEN d.action = 'failed' THEN false
          ELSE (d.after_state->>'nextAt')::bigint <= ${now} END
        FROM audit_logs d WHERE d.user_id = "audit_logs".user_id AND d.entity_id = "audit_logs".id
        AND d.entity_type = 'bridge_delivery' ORDER BY d.created_at DESC, d.id DESC LIMIT 1
      ), true)`,
    )).orderBy(log.createdAt, log.id).limit(12);
    if (!rows.length) return null;
    const jobs = rows.map(({ event, previous }) => {
      const attempts = previous?.generation === hook.generation ? previous.attempts : 0;
      const state: State = { generation: hook.generation, attempts, nextAt: now + 90_000, state: "leased", status: null };
      return { id: crypto.randomUUID(), event, state };
    });
    await tx.insert(log).values(jobs.map((j) => ({ ...journal(userId, j.event.id, j.state), id: j.id })));
    return { jobs, hook };
  });
}

export async function deliverDue(ctx: UserDb, now = Date.now(), masterKey?: string) {
  const claimBatch = await claim(ctx, now, masterKey);
  if (!claimBatch) return 0;
  const { jobs, hook } = claimBatch;
  for (let i = 0; i < jobs.length; i += 4) {
    const results = await Promise.all(jobs.slice(i, i + 4).map(async (job) => {
      const attempts = job.state.attempts + 1;
      const status = await postSigned(hook, job.event.id, { source: "LearnOS", ...eventBody(job.event) }, attempts)
        .catch(() => null);
      const ok = status !== null && status >= 200 && status < 300;
      const backoff = BACKOFF_MS[attempts - 1];
      const state: State = {
        generation: hook.generation, attempts, status,
        state: ok ? "sent" : backoff ? "retry" : "failed",
        nextAt: !ok && backoff ? now + backoff : null,
      };
      return { job, state };
    }));
    await ctx.db.transaction(async (tx) => {
      await lock(tx, ctx.userId);
      for (const { job, state } of results) {
        const prior = await latest(tx, ctx.userId, "bridge_delivery", job.event.id);
        if (prior?.id === job.id) {
          await tx.insert(log).values({ ...journal(ctx.userId, job.event.id, state), beforeState: job.state });
        }
      }
    });
  }
  return jobs.length;
}

export async function runDeliveryCron(db: Database, masterKey?: string) {
  const accounts = await db.select({ id: bridgeConfigs.userId }).from(bridgeConfigs)
    .where(ne(bridgeConfigs.webhookUrl, ""));
  for (const { id } of accounts) {
    await deliverDue({ db, userId: id }, Date.now(), masterKey).catch(() => {
      console.error("LearnOS webhook flush failed");
    });
  }
}

// The next cron tick recovers a missed kickoff. A delivery failure cannot
// turn a successful committed write into an apparent failed request.
export async function kickDelivery(ctx: UserDb) {
  const work = deliverDue(ctx).catch(() => { console.error("LearnOS webhook kickoff failed"); });
  const cf = (globalThis as unknown as Record<symbol, { ctx?: { waitUntil(p: Promise<unknown>): void } }>)
    [Symbol.for("__cloudflare-context__")];
  if (cf?.ctx) cf.ctx.waitUntil(work);
  else await work;
}
