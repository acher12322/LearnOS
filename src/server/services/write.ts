import { eq } from "drizzle-orm";
import type { PgInsertValue } from "drizzle-orm/pg-core";
import type {
  AuditActor,
  CourseSlotRecord,
  Goal,
  LearningDomain,
  SkillCard,
  TaskRecord,
  UserProfile,
} from "@shared/index";
import type { Database } from "@server/db/client";
import { auditLogs, userProfiles } from "@server/db/schema";
import { storeEvents } from "./events";
import { kickDelivery } from "./delivery";
import { checkInput, clock, operatorReason } from "./journal";
import { RequestError } from "./errors";

export type UserDb = { db: Database; userId: string; operator?: string };
type ProfileRow = typeof userProfiles.$inferSelect;

// Use a stable JSON representation for both REST responses and audit snapshots.
export function serializeRow<T extends { createdAt: Date; updatedAt: Date }>(row: T) {
  const { createdAt, updatedAt, ...fields } = row;
  return { ...fields, createdAt: createdAt.toISOString(), updatedAt: updatedAt.toISOString() };
}

// Transaction-local buffers avoid one database round trip per task in bulk imports.
// Only committed work can start a delivery. The durable event is inserted before commit.
export type Change = { entityType: AuditEntityType; before: Snapshot | null; after: Snapshot | null; action: string };
type Batch = { changes: Change[]; records: PgInsertValue<typeof auditLogs>[]; operator?: string };
const batches = new WeakMap<Database, Batch>();

export async function writeForUser<T>(
  ctx: UserDb,
  change: (tx: Database, profile: ProfileRow) => Promise<T>
): Promise<T> {
  const { db, userId, operator } = ctx;
  let dispatch = false;
  const result = await db.transaction(async (tx) => {
    const [profile] = await tx.select().from(userProfiles)
      .where(eq(userProfiles.id, userId)).for("update");
    if (!profile) throw new RequestError("NOT_FOUND", "用户档案不存在");
    const batch: Batch = { changes: [], records: [], operator };
    batches.set(tx, batch);
    try {
      const value = await change(tx, profile);
      if (batch.records.length) {
        await tx.insert(auditLogs).values(batch.records);
        dispatch = await storeEvents(tx, profile, batch.changes);
      }
      return value;
    } finally {
      batches.delete(tx);
    }
  });
  if (dispatch) await kickDelivery(ctx);
  return result;
}

type Snapshot =
  | UserProfile
  | LearningDomain
  | Goal
  | CourseSlotRecord
  | TaskRecord
  | SkillCard
  | { id: string; [key: string]: unknown };

export type AuditEntityType =
  | "user_profile"
  | "learning_domain"
  | "goal"
  | "course_slot"
  | "task"
  | "bridge_config"
  | "webhook_config"
  | "bridge_notify"
  | "skill_card";

export async function audit(
  tx: Database,
  userId: string,
  entityType: AuditEntityType,
  before: Snapshot | null,
  after: Snapshot | null,
  reason?: string,
  actor: AuditActor = "user",
  action = before === null ? "create" : after === null ? "delete" : "update",
  id?: string
) {
  const entity = after ?? before;
  if (!entity) throw new Error("Missing audit snapshot");
  const batch = batches.get(tx);
  const record: PgInsertValue<typeof auditLogs> = {
    id, userId, entityType, entityId: entity.id, action,
    actor: batch?.operator ? "ai_proposal_confirmed" : actor,
    beforeState: before, afterState: after,
    reason: operatorReason(batch?.operator, reason), createdAt: clock,
  };
  checkInput([before, after, reason]);
  if (!batch) {
    await tx.insert(auditLogs).values(record);
    return;
  }
  batch.records.push(record);
  batch.changes.push({ entityType, before, after, action });
}
