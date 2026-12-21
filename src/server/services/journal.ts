import { createHash } from "node:crypto";
import { and, desc, eq, sql } from "drizzle-orm";
import { z } from "zod";
import type { Database } from "@server/db/client";
import { auditLogs as log, tasks } from "@server/db/schema";
import { RequestError } from "./errors";
import type { UserDb } from "./write";

export function digest(input: string) {
  return createHash("sha256").update(input).digest("hex");
}

// Use the existing immutable journal, including on restricted Hyperdrive accounts.
// The UUID primary key is also the final uniqueness constraint for ingest receipts.
export function receiptId(userId: string, key: string) {
  return journalId("bridge.ingest.v1", userId, key);
}

export function journalId(scope: string, userId: string, key: string) {
  const h = digest(JSON.stringify([scope, userId, key]));
  return [h.slice(0, 8), h.slice(8, 12), "8" + h.slice(13, 16), "a" + h.slice(17, 20), h.slice(20, 32)].join("-");
}

export const clock = sql`clock_timestamp()`;
export const secretPattern = /los_[a-f0-9]{40}/i;
export function checkInput(value: unknown) {
  if (secretPattern.test(JSON.stringify(value))) {
    throw new RequestError("VALIDATION_ERROR", "请勿在内容中填写 Bridge Token");
  }
}
export function operatorReason(operator: string | undefined, reason?: string) {
  return operator ? JSON.stringify({ operator, reason: reason ?? null }) : reason;
}

export async function latest(db: Database, userId: string, type: string, entityId: string) {
  const [row] = await db.select().from(log).where(and(
    eq(log.userId, userId), eq(log.entityType, type), eq(log.entityId, entityId)
  )).orderBy(desc(log.createdAt), desc(log.id)).limit(1);
  return row;
}

// A dropped task alone is not a deletion. Only an outstanding deletion entry
// hides it. The row, including work evidence, stays in its original table.
export const liveTask = sql`(${tasks.status} <> 'dropped' OR COALESCE((
  SELECT a.action <> 'soft_delete' FROM audit_logs a
  WHERE a.user_id = ${tasks.userId} AND a.entity_id = ${tasks.id}
    AND a.entity_type = 'task' AND a.action IN ('soft_delete','restore')
  ORDER BY a.created_at DESC, a.id DESC LIMIT 1
), true))`;

const paging = z.object({
  since: z.string().max(80).optional(),
  limit: z.coerce.number().int().min(1).max(200).default(50),
});
// Microsecond timestamps avoid losing events when one batch spans several pages.
export const cursor = sql<string>`to_char(${log.createdAt} AT TIME ZONE 'UTC',
  'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') || '/' || ${log.id}::text`;
export function pageQuery(input: Record<string, unknown>) {
  const { since, limit } = paging.parse(input);
  if (!since) return { limit, where: undefined };
  const [stamp, id, ...rest] = since.split("/");
  if (rest.length || (since.includes("/") && !id)) throw new RequestError("VALIDATION_ERROR", "无效游标");
  const time = z.string().datetime({ offset: true }).parse(stamp);
  const where = id
    ? sql`(${log.createdAt}, ${log.id}) > (${time}::timestamptz, ${z.string().uuid().parse(id)}::uuid)`
    : sql`${log.createdAt} >= ${time}::timestamptz`;
  return { limit, where };
}

export const auditQuery = paging.extend({
  entityId: z.string().uuid().optional(), entityType: z.string().min(1).max(64).optional(),
}).strict();

export async function getAudit({ db, userId }: UserDb, raw: unknown) {
  const input = auditQuery.parse(raw);
  const { limit, where } = pageQuery(input);
  const rows = await db.select({ entry: log, cursor }).from(log).where(and(
    eq(log.userId, userId), where,
    sql`${log.entityType} NOT IN ('bridge_receipt','bridge_event','bridge_delivery','webhook_vault')`,
    input.entityId && eq(log.entityId, input.entityId) || undefined,
    input.entityType && eq(log.entityType, input.entityType) || undefined,
  )).orderBy(log.createdAt, log.id).limit(limit + 1);
  const entries = rows.slice(0, limit).map(({ entry }) => {
    const { reason, ...data } = entry;
    let operator = entry.actor === "system_rule" ? "system" : "user:" + userId;
    let note = reason;
    if (reason && /^\{"operator":"(?:bridge|mcp):[a-f0-9]{12}","reason":(?:null|".*")\}$/.test(reason)) {
      const parsed = JSON.parse(reason);
      operator = parsed.operator;
      note = parsed.reason;
    }
    // Never disclose historical webhook addresses or token previews via Bridge.
    if (entry.entityType === "bridge_config") {
      for (const snapshot of [entry.beforeState, entry.afterState]) {
        if (snapshot && typeof snapshot === "object") {
          for (const key of ["webhookUrl", "tokenPreview", "tokenHash", "signingKey"]) {
            Reflect.deleteProperty(snapshot, key);
          }
        }
      }
    }
    return { ...data, operator, reason: note };
  });
  return { entries, nextCursor: rows[entries.length - 1]?.cursor ?? input.since ?? null, hasMore: rows.length > limit };
}
