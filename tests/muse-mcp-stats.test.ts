import { afterAll, beforeAll, expect, it, vi } from "vitest";
import { randomUUID } from "node:crypto";
import { closeDb, getDb } from "@server/db/client";
import { ensureProfile, updateProfile } from "@server/services/profile";
import { ingestFromBridge, rotateBridgeToken } from "@server/services/bridge";
import { localClock, shiftDay } from "@server/services/agent-time";
import { deleteTask, updateTask } from "@server/services/tasks";
import { getAudit } from "@server/services/journal";
import { createBlock } from "@server/services/blocks";
import { getStats } from "@server/services/stats";
import * as mcp from "@/app/api/bridge/mcp/route";
import * as stats from "@/app/api/bridge/stats/route";
import { PATCH as patchBlock } from "@/app/api/bridge/blocks/[id]/route";

const endpoint = "https://learnz.cc.cd/api/bridge/";
const day = localClock().day;
beforeAll(() => {
  vi.stubEnv("AUTH_MODE", "local");
  vi.stubEnv("PGLITE_DATA_DIR", "memory://");
  vi.stubEnv("DATABASE_URL", "");
});
afterAll(async () => { await closeDb(); vi.unstubAllEnvs(); });

async function agent() {
  const db = await getDb();
  const userId = randomUUID();
  await ensureProfile(db, { id: userId, email: userId + "@example.invalid" });
  const ctx = { db, userId };
  const { token } = await rotateBridgeToken(ctx);
  const headers = { authorization: "Bearer " + token, "content-type": "application/json" };
  const request = (data: unknown, overrides: Record<string, string> = {}) => new Request(endpoint + "mcp", {
    method: "POST", headers: { ...headers, ...overrides }, body: JSON.stringify(data),
  });
  const rpc = async (method: string, params: object = {}) =>
    (await mcp.POST(request({ jsonrpc: "2.0", id: 0, method, params }))).json();
  const call = async (name: string, args: object = {}) => {
    const message = await rpc("tools/call", { name, arguments: args });
    if (message.error || message.result?.isError) throw new Error("Tool failed " + name);
    expect(message.result?.content[0].type).toBe("text");
    return message.result.structuredContent;
  };
  return { ctx, request, headers, rpc, call };
}

it("negotiates JSON-RPC, discovers strict schemas, rejects browser sessions, wrong origins, invalid versions and invalid tokens", async () => {
  const { ctx, headers, request, rpc } = await agent();
  const init = { jsonrpc: "2.0", id: 3, method: "initialize", params: {
    protocolVersion: "2025-06-18", clientInfo: { name: "Muse", version: "1.0" }, capabilities: {},
  } };
  expect((await mcp.POST(new Request(endpoint + "mcp", { method: "POST" }))).status).toBe(401);
  const invalid = await mcp.POST(request(init, { authorization: "Bearer invalid" }));
  expect(invalid.status).toBe(401);
  expect(invalid.headers.get("www-authenticate")).toContain("Bearer");
  expect((await mcp.POST(request(init, { origin: "https://other.example" }))).status).toBe(403);
  expect((await mcp.POST(request(init, { "mcp-protocol-version": "unknown" }))).status).toBe(400);
  expect((await mcp.GET(new Request(endpoint + "mcp", { headers }))).status).toBe(405);
  expect((await (await mcp.POST(request(init))).json()).result.protocolVersion).toBe("2025-06-18");
  expect((await mcp.POST(request({ jsonrpc: "2.0", method: "notifications/initialized" }))).status).toBe(202);
  expect((await rpc("ping")).result).toEqual({});
  const { result, id } = await rpc("tools/list");
  expect(id).toBe(0);
  const names = new Set<string>();
  for (const spec of result.tools) {
    names.add(spec.name);
    expect(spec.inputSchema).toMatchObject({ type: "object", additionalProperties: false });
    expect(spec.description).toBeTruthy();
  }
  expect(names.size).toBe(20);
  expect(names.has("rotate_token")).toBe(false);
  const unknown = await rpc("tools/call", { name: "unsafe" });
  expect(unknown.error.code).toBe(-32602);
  expect((await rpc("unknown")).error.code).toBe(-32601);
  const invalidCall = await rpc("tools/call", { name: "task_create", arguments: { minutes: 1, title: "bad" } });
  expect(invalidCall.error.code).toBe(-32602);
  const logs = await getAudit(ctx, { entityType: "mcp_tool" });
  expect(logs.entries).toHaveLength(2);
  expect(logs.entries[1].afterState).toMatchObject({ name: "task_create", ok: false });
  await rotateBridgeToken(ctx);
  expect((await mcp.POST(request(init))).status).toBe(401);
});

it("runs all agent tools through the same service as REST and audits reads, writes, lock conflicts and restores", async () => {
  const { call, rpc, headers } = await agent();
  const item = { date: day, title: "调研", minutes: 25, idempotencyKey: "qa-01", startTime: "10:00" };
  const { createdTasks: [task] } = await call("task_create", item);
  expect((await call("task_create", item)).createdTasks[0].id).toBe(task.id);
  const { createdTasks: [locked] } = await call("ingest", { tasks: [{ title: "写作", isPlanLocked: true }] });
  const conflict = await rpc("tools/call", { name: "task_delete", arguments: { id: locked.id } });
  expect(conflict.result.isError).toBe(true);
  expect((await call("context")).todaySchedule.scheduledTasks).toHaveLength(2);
  expect((await call("schedule")).scheduledTasks).toHaveLength(2);
  expect((await call("now", { time: "10:15" })).date).toBe(day);
  expect((await call("reminders")).date).toBe(day);
  expect((await call("tasks_list", { source: "agent_bridge" })).tasks).toHaveLength(2);
  const id = task.id;
  const changed = await call("task_update", { id, patch: { status: "verified", actualMinutes: 24 } });
  expect(changed.task.actualMinutes).toBe(24);
  await call("task_delete", { id });
  expect((await call("tasks_deleted")).tasks.map((t: { id: string }) => t.id)).toEqual([id]);
  expect((await call("task_restore", { id })).task.status).toBe("verified");
  const b = await call("block_create", { title: "校车", date: day, kind: "commute", startTime: "09:00", endTime: "09:30" });
  expect((await call("blocks_list")).blocks[0].id).toBe(b.id);
  expect((await call("block_update", { id: b.id, patch: { title: "返程" } })).courseName).toBe("返程");
  const patch = await patchBlock(new Request(endpoint + "blocks/" + b.id, {
    method: "PATCH", headers, body: JSON.stringify({ date: shiftDay(day, 1) }),
  }), { params: Promise.resolve({ id: b.id }) });
  expect((await patch.json()).data.specificDate).toBe(shiftDay(day, 1));
  await call("block_delete", { id: b.id });
  expect((await call("blocks_list")).blocks).toHaveLength(0);
  expect((await call("skill_submit", { name: "写作方法", steps: ["记录"] })).status).toBe("draft");
  expect((await call("skills_list")).skills).toHaveLength(1);
  const events = await call("events", { limit: 1 });
  expect(events.hasMore).toBe(true);
  expect((await call("events", { since: events.nextCursor })).events[0].id).not.toBe(events.events[0].id);
  expect((await call("stats", { days: 30 })).totals.actualMinutes).toBe(24);
  const { entries } = await call("audit", { entityId: id });
  expect(entries).toHaveLength(4);
  expect(entries[0].operator).toMatch(/^mcp:[a-f0-9]{12}$/);
  expect((await call("audit", { entityType: "mcp_tool" })).entries.length).toBeGreaterThan(20);
});

it("returns raw 7/30-day statistics with explicit denominators, no estimates, and no double counting of parallel tasks", async () => {
  const { ctx, headers } = await agent();
  await updateProfile(ctx, { weekdayAvailableMinutes: 120, weekendAvailableMinutes: 120 });
  await createBlock(ctx, { date: day, title: "会议", startTime: "09:00", endTime: "12:00", kind: "appointment" });
  const { createdTasks: [a, b, c, removed, moved] } = await ingestFromBridge(ctx, { tasks: [
    { title: "调研", startTime: "08:00", minutes: 50, tags: ["科研"] },
    { title: "听力", startTime: "08:00", minutes: 30, isParallel: true, tags: ["学习"] },
    { title: "总结", startTime: "20:00", minutes: 45, tags: ["科研"] },
    { title: "误建", minutes: 15 }, { title: "改日", minutes: 30, tags: ["工作"] },
  ] });
  await updateTask(ctx, a.id, { status: "verified", actualMinutes: 45 });
  await updateTask(ctx, b.id, { status: "verified", actualMinutes: 30 });
  await updateTask(ctx, c.id, { status: "deferred" });
  await updateTask(ctx, c.id, { status: "deferred" });
  await updateTask(ctx, moved.id, { plannedDate: shiftDay(day, 1) });
  await deleteTask(ctx, removed.id);
  await ingestFromBridge(ctx, { date: shiftDay(day, -8), rawText: "科研 | 复习 | 45m" });
  const response = await stats.GET(new Request(endpoint + "stats?days=7", { headers }));
  expect(response.status).toBe(200);
  const { data } = await response.json();
  expect(data.daily).toHaveLength(7);
  expect(data.daily[0].completionRatePct).toBeNull();
  expect(data.daily[6]).toMatchObject({ totalTasks: 3, completedTasks: 2, completionRatePct: 66.7,
    plannedMinutes: 95, actualMinutes: 75, actualFocusMinutes: 45, parallelMinutes: 30,
    capacityMinutes: 120, capacityUtilizationPct: 37.5, deferredCount: 2, taskLifetimeDeferrals: 1 });
  expect(data.byPeriod[1]).toMatchObject({ period: "morning", actualMinutes: 75, completionRatePct: 100 });
  expect(data.byCategory).toEqual(expect.arrayContaining([expect.objectContaining({
    category: "科研", completionRatePct: 50, actualMinutes: 45,
  })]));
  const current = await getStats(ctx, { days: 1 });
  expect(current.byPeriod[1].capacityMinutes).toBe(60);
  expect(current.byPeriod[1].capacityUtilizationPct).toBe(75);
  const month = await getStats(ctx, { days: 30 });
  expect(month.daily).toHaveLength(30);
  expect(month.totals.totalTasks).toBe(4);
  expect(month.totals.actualMinutes).toBe(75);
  expect((await getStats((await agent()).ctx, {})).totals.totalTasks).toBe(0);
  expect((await stats.GET(new Request(endpoint + "stats?days=31", { headers }))).status).toBe(400);
  expect((await stats.GET(new Request(endpoint + "stats?date=2026-02-30", { headers }))).status).toBe(400);
});
