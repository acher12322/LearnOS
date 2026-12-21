import { createHmac, randomBytes, randomUUID } from "node:crypto";
import { afterAll, afterEach, beforeAll, expect, it, vi } from "vitest";
import { eq, sql } from "drizzle-orm";
import { closeDb, getDb } from "@server/db/client";
import { auditLogs, bridgeConfigs, tasks } from "@server/db/schema";
import { ensureProfile } from "@server/services/profile";
import { createBridgeSkillDraft, ingestFromBridge, rotateBridgeToken, updateBridgeConfig, updateBridgeTask } from "@server/services/bridge";
import { createTask, deleteTask, listDeletedTasks, listTasksFiltered, recordFocus, restoreTask, updateTask } from "@server/services/tasks";
import { getStats } from "@server/services/stats";
import { writeForUser, audit } from "@server/services/write";
import { getEvents } from "@server/services/events";
import { getAudit, latest } from "@server/services/journal";
import { createCourse, deleteCourse, updateCourse } from "@server/services/courses";
import { BACKOFF_MS, deliverDue } from "@server/services/delivery";
import { requireOwnerRequest, setWebhook, webhookStatus } from "@server/services/webhook";
import { localClock, shiftDay } from "@server/services/agent-time";
import { buildBridgeNow } from "@server/engines/scheduler.engine";
import { buildDailyReminders } from "@server/engines/reminders.engine";
import { GET as events } from "@/app/api/bridge/events/route";
import { POST as ingest } from "@/app/api/bridge/ingest/route";
import { POST as restore } from "@/app/api/bridge/tasks/[id]/restore/route";
import { PATCH as webhook } from "@/app/api/bridge/webhook/route";
import { GET as reminders } from "@/app/api/bridge/reminders/route";

beforeAll(() => {
  vi.stubEnv("DATABASE_URL", "");
  vi.stubEnv("PGLITE_DATA_DIR", "memory://");
  vi.stubEnv("AUTH_MODE", "supabase");
  vi.stubEnv("LEARNOS_WEBHOOK_MASTER_KEY", randomBytes(32).toString("base64"));
});
afterEach(() => { vi.unstubAllGlobals(); });
afterAll(async () => { await closeDb(); vi.unstubAllEnvs(); });

async function owner() {
  const db = await getDb();
  const userId = randomUUID();
  await ensureProfile(db, { id: userId, email: userId + "@example.invalid" });
  return { db, userId };
}

const day = localClock().day;
const batch = { date: day, idempotencyKey: "chat:42", sourceAgent: "Muse", tasks: [{ title: "读书", minutes: 25 }] };
function request(token: string, path: string, body?: unknown) {
  return new Request("https://learnz.cc.cd/api/bridge/" + path, {
    method: body ? "POST" : "GET", body: body ? JSON.stringify(body) : undefined,
    headers: { authorization: "Bearer " + token, "content-type": "application/json" },
  });
}

it("serializes competing ingests, matches content, scopes receipts to the owner and audits the operator", async () => {
  const ctx = await owner();
  const { token } = await rotateBridgeToken(ctx);
  const responses = await Promise.all(Array.from({ length: 3 }, () => ingest(request(token, "ingest", batch))));
  expect(responses.every((r) => r.ok)).toBe(true);
  const results = await Promise.all(responses.map((r) => r.json()));
  expect(results[1]).toEqual(results[0]);
  const [task] = await listTasksFiltered(ctx, {});
  expect((await getEvents(ctx, {})).events.map((e) => e.event)).toEqual(["task.created"]);
  const { entries } = await getAudit(ctx, { entityId: task.id });
  expect(entries).toHaveLength(1);
  expect(entries[0]).toMatchObject({ operator: expect.stringMatching(/^bridge:[a-f0-9]{12}$/),
    action: "create", beforeState: null, afterState: { title: "读书" } });
  const mismatch = await ingest(request(token, "ingest", { ...batch, rawText: "另外的任务" }));
  expect(mismatch.status).toBe(409);
  expect(await listTasksFiltered(ctx, {})).toHaveLength(1);
  const other = await owner();
  expect((await ingestFromBridge(other, batch)).createdTasks[0].id).not.toBe(task.id);
  const leak = await ingest(request(token, "ingest", { rawText: token }));
  expect(leak.status).toBe(400);
  const stored = await ctx.db.select().from(auditLogs).where(eq(auditLogs.userId, ctx.userId));
  const config = await ctx.db.select().from(bridgeConfigs).where(eq(bridgeConfigs.userId, ctx.userId));
  expect(JSON.stringify([stored, config, results]).includes(token)).toBe(false);
  expect(stored.filter((r) => r.entityType === "bridge_receipt")).toHaveLength(1);
  expect(stored.filter((r) => r.action === "provision")).toHaveLength(1);
  expect(stored.filter((r) => r.entityType === "bridge_event")).toHaveLength(1);
  expect((await events(request("bad", "events"))).status).toBe(401);
  expect((await events(request(token, "events?since=bad"))).status).toBe(400);
  expect([401, 403]).toContain((await webhook(request(token, "webhook", { enabled: false }))).status);
});

it("deduplicates simultaneous clocks, keeps agent edits, isolates users and never revives a deleted task", async () => {
  const ctx = await owner();
  const [first, second] = (await ingestFromBridge(ctx, {
    tasks: [{ title: "读书" }, { title: "写作" }],
  })).createdTasks;
  const input = { startedAt: Date.now(), minutes: 45 };
  await updateBridgeTask(ctx, first.id, { actualMinutes: 7 });
  const pair = await Promise.all([recordFocus(ctx, first.id, input), recordFocus(ctx, first.id, input)]);
  expect(pair.map(t => t.actualMinutes)).toEqual([52, 52]);
  await expect(recordFocus(ctx, second.id, input)).rejects.toMatchObject({ code: "CONFLICT" });
  await expect(recordFocus(await owner(), first.id, input)).rejects.toMatchObject({ code: "NOT_FOUND" });
  await expect(recordFocus(ctx, first.id, { ...input, minutes: -1 })).rejects.toThrow();
  const audit = (await getAudit(ctx, { entityId: first.id })).entries.filter(e => e.action === "focus");
  expect(audit).toHaveLength(1);
  expect(audit[0]).toMatchObject({ beforeState: { actualMinutes: 7 }, afterState: { actualMinutes: 52 } });
  await updateTask(ctx, first.id, { actualMinutes: 55 });
  expect((await recordFocus(ctx, first.id, input)).actualMinutes).toBe(55);
  expect((await recordFocus(ctx, first.id, { ...input, startedAt: input.startedAt + 123 })).actualMinutes).toBe(100);
  await deleteTask(ctx, first.id);
  await expect(recordFocus(ctx, first.id, input)).rejects.toMatchObject({ code: "NOT_FOUND" });
});

it("keeps numbered titles and preserves every rawText item across SQL batches", async () => {
  const ctx = await owner();
  const lines = Array.from({ length: 301 }, (_, i) => `${i + 1}. 科研 | 2026报告${i} | 15m`);
  const result = await ingestFromBridge(ctx, { date: day, rawText: lines.join("\n") });
  expect(result.createdCount).toBe(301);
  const unplaced = result.schedule.scheduledTasks.find((s) => s.matchQuality === "overflow")!;
  const reminders = buildDailyReminders(result.schedule, 10, "21:00");
  expect(reminders.icsContent).not.toContain(unplaced.task.id);
  expect(reminders.reminders.some(r => r.title === `#${unplaced.order} ${unplaced.task.title}`)).toBe(false);
  const now = buildBridgeNow(result.schedule, "23:55");
  expect(now.nextTask).toBeNull();
  expect(now.remainingCount).toBe(301);
  expect(result.createdTasks[300]).toMatchObject({ title: "2026报告300", tags: ["科研"], sortOrder: 300 });
  const page = await getEvents(ctx, { limit: 200 });
  const next = await getEvents(ctx, { limit: 200, since: page.nextCursor });
  const entries = [...page.events, ...next.events];
  expect(new Set(entries.filter((entry) => entry.event === "task.created").map((e) => e.entityId)).size).toBe(301);
  expect(entries.filter((e) => e.event === "task.overload")).toHaveLength(1);
});

it("captures all six events and advances a stable cursor, including ties and repeated dispositions", async () => {
  const ctx = await owner();
  const { createdTasks } = await ingestFromBridge(ctx, {
    tasks: Array.from({ length: 4 }, (_, i) => ({ title: "阅读" + i, minutes: 300 })),
  });
  const { id } = createdTasks[0];
  await updateBridgeTask(ctx, id, { status: "deferred" });
  await updateBridgeTask(ctx, id, { status: "deferred" });
  await updateTask(ctx, id, { status: "verified", actualMinutes: 30 });
  await updateTask(ctx, id, { status: "verified", actualMinutes: 32 });
  await createBridgeSkillDraft(ctx, { name: "如何查重", steps: ["导入引用"] });
  const block = await createCourse(ctx, { courseName: "通勤", slotKind: "commute", dayOfWeek: 2, startTime: "10:00", endTime: "11:00" });
  await updateCourse(ctx, block.id, { courseName: "返程" });
  await deleteCourse(ctx, block.id);
  const all = (await getEvents(ctx, {})).events;
  const count = (event: string) => all.filter((e) => e.event === event).length;
  expect(count("task.created")).toBe(4);
  expect(count("task.overload")).toBeGreaterThan(0);
  expect(count("task.deferred")).toBe(1);
  expect(count("task.completed")).toBe(1);
  expect(count("block.changed")).toBe(3);
  expect(count("skill.draft_submitted")).toBe(1);
  let since: string | null = null;
  const ids: string[] = [];
  for (let i = 0; i < all.length; i++) {
    const page = await getEvents(ctx, { since: since ?? undefined, limit: 1 });
    expect(page.hasMore).toBe(i + 1 < all.length);
    since = page.nextCursor;
    ids.push(...page.events.map((e) => e.id));
  }
  expect(ids).toEqual(all.map((e) => e.id));
  expect(await getEvents(ctx, { since })).toEqual({ events: [], nextCursor: since, hasMore: false });
  expect((await getEvents(await owner(), {})).events).toHaveLength(0);
  expect((await getEvents(ctx, { since: all[0].occurredAt })).events).toHaveLength(all.length);
});

it("keeps ordinary dropped tasks distinct, hides soft deletes from all reads and restores the exact status once", async () => {
  const ctx = await owner();
  const { token } = await rotateBridgeToken(ctx);
  const { createdTasks: [{ id }, b] } = await ingestFromBridge(ctx, { tasks: [{ title: "完成" }, { title: "放弃" }] });
  await updateTask(ctx, id, { status: "verified", actualMinutes: 45, evidenceNote: "记录保留" });
  await updateTask(ctx, b.id, { status: "dropped" });
  await deleteTask(ctx, id);
  expect((await listTasksFiltered(ctx, {})).map((t) => t.id)).toEqual([b.id]);
  expect((await listDeletedTasks(ctx)).tasks.map((t) => t.id)).toEqual([id]);
  await expect(updateTask(ctx, id, { status: "verified" })).rejects.toMatchObject({ status: 404 });
  await expect(restoreTask(await owner(), id)).rejects.toMatchObject({ status: 404 });
  const response = await restore(request(token, "tasks/" + id + "/restore", {}), { params: Promise.resolve({ id }) });
  expect(response.status).toBe(200);
  expect((await response.json()).data.task).toMatchObject({ id, status: "verified", actualMinutes: 45, evidenceNote: "记录保留" });
  expect((await getEvents(ctx, {})).events.filter((e) => e.event === "task.completed")).toHaveLength(1);
  await expect(restoreTask(ctx, id)).rejects.toMatchObject({ status: 404 });
  expect((await getAudit(ctx, { entityId: id })).entries.map((a) => a.action)).toEqual(["create", "update", "soft_delete", "restore"]);
  expect((await listDeletedTasks(ctx)).tasks).toEqual([]);
});

it("applies the 30 day cutoff without rewriting the immutable deletion log", async () => {
  const ctx = await owner();
  const { createdTasks: [task] } = await ingestFromBridge(ctx, batch);
  await ctx.db.update(tasks).set({ status: "dropped" }).where(eq(tasks.id, task.id));
  await ctx.db.insert(auditLogs).values({ userId: ctx.userId, entityType: "task", entityId: task.id,
    actor: "user", beforeState: task, action: "soft_delete", createdAt: sql`clock_timestamp() - interval '31 days'` });
  expect((await listDeletedTasks(ctx)).tasks).toHaveLength(0);
  await expect(restoreTask(ctx, task.id)).rejects.toMatchObject({ status: 409 });
});

it("emits a signed POST, retries five times, retains pull access, and recovers a failed address", async () => {
  const ctx = await owner();
  const signingKey = randomBytes(32).toString("hex");
  const settings = { enabled: true, signingKey, url: "https://missing.example.org/hooks" };
  const calls: { id: string; attempt: number; valid: boolean }[] = [];
  vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
    const headers = new Headers(init.headers);
    const timestamp = headers.get("x-learnos-timestamp");
    const signature = createHmac("sha256", signingKey).update(timestamp + "." + init.body).digest("hex");
    const body = JSON.parse(init.body as string);
    calls.push({ id: body.id, attempt: Number(headers.get("x-learnos-attempt")),
      valid: headers.get("x-learnos-signature") === "sha256=" + signature &&
        body.id === headers.get("x-learnos-event-id") && init.redirect === "error" && init.method === "POST" });
    if (url === settings.url) throw new Error("unreachable");
    return new Response(null, { status: 204 });
  });
  await setWebhook(ctx, settings);
  await ingestFromBridge(ctx, batch);
  const first = (await getEvents(ctx, {})).events[0];
  expect(calls).toEqual([{ id: first.id, valid: true, attempt: 1 }]);
  let now = Date.now();
  for (const backoff of BACKOFF_MS) {
    expect(await deliverDue(ctx, now + backoff - 2000)).toBe(0);
    now += backoff;
    const concurrent = await Promise.all([deliverDue(ctx, now), deliverDue(ctx, now)]);
    expect(concurrent[0] + concurrent[1]).toBe(1);
  }
  expect(calls.map((c) => c.attempt)).toEqual([1, 2, 3, 4, 5, 6]);
  expect(await deliverDue(ctx, now + 1e7)).toBe(0);
  expect((await latest(ctx.db, ctx.userId, "bridge_delivery", first.id))?.action).toBe("failed");
  expect((await getEvents(ctx, {})).events).toEqual([first]);
  await setWebhook(ctx, { ...settings, url: "https://receiver.example.org/events", retryPending: true });
  expect(calls).toHaveLength(7);
  expect(await deliverDue(ctx)).toBe(0);
  expect(calls.at(-1)).toEqual({ id: first.id, valid: true, attempt: 1 });
  expect(await deliverDue(ctx, now + 1e7)).toBe(0);
  expect((await latest(ctx.db, ctx.userId, "bridge_delivery", first.id))?.action).toBe("sent");
  const log = await ctx.db.select().from(auditLogs).where(eq(auditLogs.userId, ctx.userId));
  expect(JSON.stringify(log).includes(signingKey)).toBe(false);
  expect(JSON.stringify(await getAudit(ctx, {}))).not.toContain("cipher");
  await setWebhook(ctx, { enabled: false });
  await updateTask(ctx, first.entityId, { status: "verified" });
  expect(calls).toHaveLength(7);
  expect((await webhookStatus(ctx)).enabled).toBe(false);
});

it("rejects unsafe callbacks, cannot reactivate a former key via legacy settings and does not backfill by default", async () => {
  const ctx = await owner();
  const signingKey = randomBytes(32).toString("base64");
  const settings = { enabled: true, url: "https://receiver.example.org/events", signingKey };
  for (const url of ["http://example.org", "https://127.0.0.1", "https://user:pass@example.org", "https://x.internal", "https://t.com?token=x"]) {
    await expect(setWebhook(ctx, { ...settings, url })).rejects.toMatchObject({ status: 400 });
  }
  await ingestFromBridge(ctx, { ...batch, date: shiftDay(day, -1) });
  vi.stubGlobal("fetch", vi.fn());
  await setWebhook(ctx, settings);
  expect(await deliverDue(ctx)).toBe(0);
  await updateBridgeConfig(ctx, { webhookUrl: "" });
  await updateBridgeConfig(ctx, { webhookUrl: settings.url });
  expect((await webhookStatus(ctx)).enabled).toBe(false);
  expect(fetch).not.toHaveBeenCalled();
});

it("makes the journal atomic and does not burn a key when the request fails", async () => {
  const ctx = await owner();
  const raw = { ...batch, tasks: [{ title: "撤销", domainId: randomUUID() }] };
  await expect(ingestFromBridge(ctx, raw)).rejects.toMatchObject({ status: 404 });
  expect((await getEvents(ctx, {})).events).toEqual([]);
  await expect(writeForUser(ctx, async (tx) => {
    const [task] = await tx.insert(tasks).values({ userId: ctx.userId, plannedDate: day, title: "仅测试",
      priority: 2, taskType: "input", estimatedMinutes: 25 }).returning();
    await audit(tx, ctx.userId, "task", null, { id: task.id });
    throw new Error("ABORT");
  })).rejects.toThrow("ABORT");
  expect(await listTasksFiltered(ctx, {})).toHaveLength(0);
  expect((await getAudit(ctx, { entityType: "task" })).entries).toEqual([]);
  expect((await ingestFromBridge(ctx, batch)).createdCount).toBe(1);
});

it("counts a new deferred task exactly once and keeps the same cursor when no more events exist", async () => {
  const ctx = await owner();
  const task = await createTask(ctx, { plannedDate: day, title: "明日阅读", estimatedMinutes: 35, status: "deferred" });
  await updateTask(ctx, task.id, { status: "deferred" });
  expect((await getStats(ctx, { days: 1 })).totals.deferredCount).toBe(1);
  const page = await getEvents(ctx, { since: "" });
  expect(page.events.filter((e) => e.event === "task.deferred")).toHaveLength(1);
  expect(await getEvents(ctx, { since: page.nextCursor })).toEqual({ events: [], hasMore: false, nextCursor: page.nextCursor });
});

it("preserves the owner-only boundary and rejects malformed credentials even when login fallback is enabled", async () => {
  const req = (origin: string, host: string, authority = "localhost:3000") => new Request("http://" + authority + "/api/bridge/config",
    { headers: { origin, host } });
  expect(() => requireOwnerRequest(req("http://127.0.0.1:3000", "127.0.0.1:3000"))).not.toThrow();
  expect(() => requireOwnerRequest(req("http://other.example", "other.example"))).toThrow();
  expect(() => requireOwnerRequest(req("http://example.org", "example.org", "learnz.cc.cd"))).toThrow();
  expect(() => requireOwnerRequest(request("invalid", "config"))).toThrow();
  const previous = process.env.AUTH_MODE;
  vi.stubEnv("AUTH_MODE", "local");
  try {
    const r = await reminders(new Request("https://learnz.cc.cd/api/bridge/reminders?format=ics",
      { headers: { authorization: "Basic nope" } }));
    expect(r.status).toBe(401);
  } finally { vi.stubEnv("AUTH_MODE", previous); }
});
