import { randomUUID } from "node:crypto";
import { eq, sql } from "drizzle-orm";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import {
  AuthMeResponseSchema,
  DEFAULT_PRD_DOMAINS,
  GOAL_LEVELS,
  GoalSchema,
  LearningDomainSchema,
  SeedDemoResponseSchema,
  SupervisionConfigSchema,
  UserProfileSchema,
  type Goal,
} from "@shared/index";
import { closeDb, getDb } from "@server/db/client";
import { auditLogs, goals, userProfiles } from "@server/db/schema";
import { PATCH as patchProfile } from "@/app/api/profile/route";
import {
  addDomain, addGoal, api, deletion, failure, history, localUser, success, tree,
} from "./helpers";

let userId: string;

// Never touch the developer's database. A fresh identity isolates each case within one WASM instance.
beforeAll(async () => {
  vi.stubEnv("DATABASE_URL", "");
  vi.stubEnv("PGLITE_DATA_DIR", "memory://");
  const [a, b] = await Promise.all([getDb(), getDb()]);
  expect(a).toBe(b);
  expect(a).toHaveProperty("$client.dataDir", "memory://");
}, 60_000);

beforeEach(() => { userId = localUser(); });
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});
afterAll(async () => {
  await closeDb();
  vi.unstubAllEnvs();
});

function supabaseRequest(expired = false) {
  vi.stubEnv("AUTH_MODE", "supabase");
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://learnos-test.supabase.co");
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY", "test-anon-key");
  const session = {
    access_token: "test-access", refresh_token: "test-refresh",
    expires_at: Math.floor(Date.now() / 1000) + (expired ? -300 : 3600),
    user: { id: userId, email: "unverified@example.org" },
  };
  const data = Buffer.from(JSON.stringify(session)).toString("base64url");
  return new Request("http://localhost/api/auth/me", {
    headers: { cookie: "sb-learnos-test-auth-token=base64-" + data },
  });
}

describe("identity and profile", () => {
  it("bootstraps exactly one profile on simultaneous first access, with shared defaults", async () => {
    const [auth, profile] = await Promise.all([
      success(api.me(), AuthMeResponseSchema), success(api.profile(), UserProfileSchema),
    ]);
    expect(auth).toEqual({
      authMode: "local",
      user: { id: userId, email: "test@learnos.local" },
      profile,
    });
    expect(profile).toMatchObject({
      id: userId, email: "test@learnos.local", bio: "", careerPaths: [],
      weekdayAvailableMinutes: 240, weekendAvailableMinutes: 360, focusDefaultMinutes: 45,
      supervisionConfig: SupervisionConfigSchema.parse({}),
    });
    expect(await (await getDb()).$count(userProfiles, eq(userProfiles.id, userId))).toBe(1);
    expect(await history(userId)).toEqual([]);
  });

  it("preserves multi-path preferences, merges partial supervision changes and audits both states", async () => {
    const before = await success(api.profile(), UserProfileSchema);
    const first = await success(api.updateProfile({
      displayName: "  林同学 ", bio: " 临床与数据分析 ",
      careerPaths: [{ id: "one", name: "临床" }, { id: "two", name: "科研", priority: 5 }],
      weekdayAvailableMinutes: 180, weekendAvailableMinutes: 420, focusDefaultMinutes: 30,
      supervisionConfig: { dailyConfirmTime: "07:20", requireEvidenceForCompletion: false },
    }), UserProfileSchema);
    const second = await success(api.updateProfile({
      supervisionConfig: { eveningReviewTime: "21:15" },
    }), UserProfileSchema);
    expect(second).toMatchObject({
      displayName: "林同学", bio: "临床与数据分析",
      careerPaths: [
        { id: "one", name: "临床", priority: 3, horizon: "1-5年", notes: "" },
        { id: "two", name: "科研", priority: 5 },
      ],
      weekdayAvailableMinutes: 180, weekendAvailableMinutes: 420, focusDefaultMinutes: 30,
      supervisionConfig: {
        ...before.supervisionConfig,
        dailyConfirmTime: "07:20", requireEvidenceForCompletion: false, eveningReviewTime: "21:15",
      },
    });
    expect(await success(api.profile(), UserProfileSchema)).toEqual(second);
    expect(await history(userId)).toMatchObject([
      { userId, actor: "user", entityType: "user_profile", entityId: userId, action: "update",
        beforeState: before, afterState: first },
      { beforeState: first, afterState: second },
    ]);
  });

  it("merges concurrent preference edits and records the actual intermediate version", async () => {
    const original = await success(api.profile(), UserProfileSchema);
    await Promise.all([
      success(api.updateProfile({ supervisionConfig: { dailyConfirmTime: "08:45" } }), UserProfileSchema),
      success(api.updateProfile({ supervisionConfig: { eveningReviewTime: "21:30" } }), UserProfileSchema),
    ]);
    const current = await success(api.profile(), UserProfileSchema);
    expect(current.supervisionConfig).toMatchObject({ dailyConfirmTime: "08:45", eveningReviewTime: "21:30" });
    const logs = await history(userId);
    expect(logs).toHaveLength(2);
    expect(logs[0].beforeState).toEqual(original);
    expect(logs[1].beforeState).toEqual(logs[0].afterState);
    expect(logs[1].afterState).toEqual(current);
  });

  it("updates a changed local email without replacing the user's settings", async () => {
    const before = await success(api.updateProfile({ displayName: "阿林" }), UserProfileSchema);
    localUser(userId, "new@learnos.local");
    const { profile } = await success(api.me(), AuthMeResponseSchema);
    expect(profile).toMatchObject({ email: "new@learnos.local", displayName: "阿林" });
    expect((await history(userId)).at(-1)).toMatchObject({ beforeState: before, afterState: profile });
  });

  it("rejects unauthenticated Supabase access before reading or writing any local data", async () => {
    vi.stubEnv("AUTH_MODE", "supabase");
    await failure(api.me(), 401, "UNAUTHORIZED");
    await failure(api.updateProfile({ displayName: "ignored" }), 401, "UNAUTHORIZED");
    await failure(api.seed(), 401, "UNAUTHORIZED");
    expect(await (await getDb()).$count(userProfiles, eq(userProfiles.id, userId))).toBe(0);
  });

  it("uses the user verified by Supabase Auth, not the copy embedded in the cookie", async () => {
    const verified = { id: randomUUID(), email: "alice@example.org" };
    const getUser = vi.fn(async () => Response.json(verified));
    vi.stubGlobal("fetch", getUser);
    const auth = await success(api.me(supabaseRequest()), AuthMeResponseSchema);
    expect(getUser).toHaveBeenCalledWith(
      "https://learnos-test.supabase.co/auth/v1/user", expect.objectContaining({ method: "GET" })
    );
    expect(auth).toMatchObject({ authMode: "supabase", user: verified, profile: verified });
    expect(await (await getDb()).$count(userProfiles, eq(userProfiles.id, userId))).toBe(0);
  });

  it("rejects a revoked Supabase session and does not fall back to the local user", async () => {
    vi.stubGlobal("fetch", async () => Response.json({ message: "Session revoked" }, { status: 401 }));
    await failure(api.me(supabaseRequest()), 401, "UNAUTHORIZED");
    expect(await (await getDb()).$count(userProfiles, eq(userProfiles.id, userId))).toBe(0);
  });

  it("propagates the refreshed Supabase session cookie to the HTTP response", async () => {
    const user = { id: randomUUID(), email: "alice@example.org" };
    vi.stubGlobal("fetch", async (url: string) => {
      if (url.includes("grant_type=refresh_token")) {
        return Response.json({
          access_token: "renewed", refresh_token: "renewed-refresh", expires_in: 3600,
          token_type: "bearer", user,
        });
      }
      return Response.json(user);
    });
    const response = api.me(supabaseRequest(true));
    expect((await success(response, AuthMeResponseSchema)).user).toEqual(user);
    expect((await response).headers.get("set-cookie")).toContain("sb-learnos-test-auth-token=base64-");
  });
});

describe("learning domains", () => {
  it("creates, orders, edits, disables and deletes a domain with immutable snapshots", async () => {
    const a = await addDomain({ name: "  医学  " });
    const b = await addDomain({ name: "AI", priority: 5, sortOrder: 7 });
    const c = await addDomain({ name: "英语", priority: 5, sortOrder: 2 });
    expect(a).toMatchObject({
      userId, name: "医学", priority: 3, colorToken: "teal", isActive: true, description: "", sortOrder: 0,
    });
    expect(await success(api.domains(), LearningDomainSchema.array())).toEqual([c, b, a]);
    const updated = await success(api.updateDomain(a.id, {
      name: "临床", description: "临床学习", priority: 5, sortOrder: 1, isActive: false, colorToken: "blue",
    }), LearningDomainSchema);
    expect(updated).toMatchObject({ name: "临床", isActive: false, colorToken: "blue" });
    expect(await success(api.domains(), LearningDomainSchema.array())).toEqual([updated, c, b]);
    expect(await success(api.deleteDomain(a.id), deletion)).toEqual({ deletedId: a.id });
    await failure(api.deleteDomain(a.id), 404, "NOT_FOUND");
    const logs = (await history(userId)).filter((log) => log.entityId === a.id);
    expect(logs).toMatchObject([
      { actor: "user", entityType: "learning_domain", action: "create", beforeState: null, afterState: a },
      { action: "update", beforeState: a, afterState: updated },
      { action: "delete", beforeState: updated, afterState: null },
    ]);
  });

  it("protects referenced domains, including those with archived goals, until reassigned", async () => {
    const a = await addDomain();
    const b = await addDomain({ name: "新方向" });
    const goal = await addGoal({ domainId: a.id, level: "day", title: "练习", status: "archived" });
    await failure(api.deleteDomain(a.id), 409, "CONFLICT");
    expect(await history(userId)).toHaveLength(3);
    const moved = await success(api.updateGoal(goal.id, { domainId: b.id }), GoalSchema);
    expect(moved.domainId).toBe(b.id);
    await success(api.deleteDomain(a.id), deletion);
    expect(await success(api.domains(), LearningDomainSchema.array())).toEqual([b]);
  });
});

describe("seven-level goals", () => {
  it("creates all levels, nests them, filters the tree and audits progress through deletion", async () => {
    const { id: domainId } = await addDomain();
    const chain: Goal[] = [];
    for (const level of GOAL_LEVELS) {
      chain.push(await addGoal({
        domainId, level, title: "目标 " + level, parentId: chain.at(-1)?.id ?? null,
      }));
    }
    expect(await success(api.goals(), GoalSchema.array())).toEqual(chain);
    let nodes = await success(api.goals("?tree=true"), tree);
    for (const row of chain) {
      expect(nodes).toHaveLength(1);
      const { children, ...actual } = nodes[0];
      expect(actual).toEqual(row);
      nodes = children;
    }
    expect(nodes).toEqual([]);

    const day = chain[6];
    const patch = {
      title: "完成方差分析", expectedOutcome: "提交分析脚本", acceptanceCriteria: ["运行通过", "能解释结果"],
      targetDate: "2028-02-29", linkedProjectId: randomUUID(), status: "paused", progressPct: 69,
    };
    const updated = await success(api.updateGoal(day.id, patch), GoalSchema);
    expect(updated).toMatchObject({ ...patch, id: day.id, parentId: chain[5].id });
    const filter = `?domainId=${domainId}&status=paused&level=day`;
    expect(await success(api.goals(filter + "&tree=true"), tree)).toEqual([{ ...updated, children: [] }]);
    expect(await success(api.goals(filter + "&tree=false"), GoalSchema.array())).toEqual([updated]);
    expect(await success(api.goals("?domainId=" + randomUUID()), GoalSchema.array())).toEqual([]);

    await failure(api.deleteGoal(chain[5].id), 409, "CONFLICT");
    expect(await success(api.deleteGoal(day.id), deletion)).toEqual({ deletedId: day.id });
    await failure(api.updateGoal(day.id, patch), 404, "NOT_FOUND");
    const logs = (await history(userId)).filter((log) => log.entityId === day.id);
    expect(logs).toMatchObject([
      { actor: "user", entityType: "goal", action: "create", beforeState: null, afterState: day },
      { action: "update", beforeState: day, afterState: updated },
      { action: "delete", beforeState: updated, afterState: null },
    ]);
    for (const node of chain.slice(0, -1).reverse()) await success(api.deleteGoal(node.id), deletion);
    expect(await success(api.goals("?tree=true"), tree)).toEqual([]);
    await success(api.deleteDomain(domainId), deletion);
  });

  it("allows any root level, strictly deeper non-adjacent children, moves and explicit nulls", async () => {
    const { id: domainId } = await addDomain();
    const year = await addGoal({ domainId, title: "年度", level: "year" });
    const month = await addGoal({ domainId, title: "月度", level: "month" });
    const week = await addGoal({
      domainId, title: "每周", parentId: year.id, level: "week",
      targetDate: "2027-04-10", linkedProjectId: randomUUID(),
    });
    const moved = await success(api.updateGoal(week.id, { parentId: month.id }), GoalSchema);
    expect(moved.parentId).toBe(month.id);
    const detached = await success(api.updateGoal(week.id, {
      parentId: null, linkedProjectId: null, targetDate: null, progressPct: 100, status: "completed",
    }), GoalSchema);
    expect(detached).toMatchObject({
      parentId: null, linkedProjectId: null, targetDate: null, progressPct: 100, status: "completed",
    });
    expect(await success(api.goals("?tree=true"), tree)).toHaveLength(3);
  });

  it("rejects inverted or equal levels, self references and cycles even when changing level and parent together", async () => {
    const { id: domainId } = await addDomain();
    const year = await addGoal({ domainId, title: "年度", level: "year" });
    const month = await addGoal({ domainId, title: "月度", level: "month", parentId: year.id });
    const week = await addGoal({ domainId, title: "每周", level: "week", parentId: month.id });
    const day = await addGoal({ domainId, title: "每日", level: "day", parentId: week.id });
    const invalid = (res: Promise<Response>) => failure(res, 400, "VALIDATION_ERROR");
    await invalid(api.createGoal({ domainId, title: "倒挂", level: "week", parentId: day.id }));
    await invalid(api.createGoal({ domainId, title: "同级", level: "week", parentId: week.id }));
    await invalid(api.updateGoal(week.id, { parentId: week.id }));
    await invalid(api.updateGoal(month.id, { parentId: day.id }));
    await invalid(api.updateGoal(year.id, { parentId: week.id, level: "day" }));
    await invalid(api.updateGoal(year.id, { level: "month" }));
    await invalid(api.updateGoal(week.id, { level: "year" }));
    await failure(api.updateGoal(day.id, { parentId: randomUUID() }), 404, "NOT_FOUND");
    expect(await success(api.goals(), GoalSchema.array())).toEqual([year, month, week, day]);
    expect(await history(userId)).toHaveLength(5);
  });

  it("prevents a pair of individually valid concurrent moves from creating invalid edges", async () => {
    const { id: domainId } = await addDomain();
    const a = await addGoal({ domainId, title: "A", level: "year" });
    const b = await addGoal({ domainId, title: "B", level: "year" });
    const responses = await Promise.all([
      api.updateGoal(a.id, { level: "month", parentId: b.id }),
      api.updateGoal(b.id, { level: "month", parentId: a.id }),
    ]);
    expect(responses.map((res) => res.status).sort()).toEqual([200, 400]);
    const roots = await success(api.goals("?tree=true"), tree);
    expect(roots).toHaveLength(1);
    expect(roots[0].children).toHaveLength(1);
    expect(await history(userId)).toHaveLength(4);
  });
});

describe("request validation and user isolation", () => {
  it("rejects invalid JSON, fields, route IDs and goal filters without an audit entry", async () => {
    const malformed = new Request("http://localhost/api/profile", { method: "PATCH", body: "{" });
    await failure(patchProfile(malformed), 400, "VALIDATION_ERROR");
    await failure(api.updateProfile({ email: "spoof@example.org" }), 400, "VALIDATION_ERROR");
    await failure(api.updateProfile({ supervisionConfig: { dailyConfirmTime: "24:01" } }), 400, "VALIDATION_ERROR");
    await failure(api.updateProfile({ focusDefaultMinutes: 9 }), 400, "VALIDATION_ERROR");
    await failure(api.createDomain({ name: "   " }), 400, "VALIDATION_ERROR");
    await failure(api.createDomain({ name: "英语", priority: 6 }), 400, "VALIDATION_ERROR");
    await failure(api.updateDomain("?", { name: "英语" }), 400, "VALIDATION_ERROR");
    await failure(api.deleteDomain("missing"), 400, "VALIDATION_ERROR");
    await failure(api.deleteGoal("missing"), 400, "VALIDATION_ERROR");
    await failure(api.updateGoal("?", { title: "测试" }), 400, "VALIDATION_ERROR");
    for (const query of [
      "?tree=1", "?status=open", "?level=hour", "?domainId=x", "?userId=someone", "?tree=bad&tree=true",
    ]) {
      await failure(api.goals(query), 400, "VALIDATION_ERROR");
    }
    expect(await history(userId)).toEqual([]);
  });

  it("validates goal writes against shared schemas and rejects impossible calendar dates", async () => {
    const { id: domainId } = await addDomain();
    const input = { domainId, title: "统计", level: "day" };
    const goal = await addGoal(input);
    for (const patch of [
      { userId: randomUUID() }, { progressPct: 101 }, { progressPct: -1 }, { status: "done" },
      { title: "  " }, { acceptanceCriteria: [""] }, { acceptanceCriteria: Array(21).fill("报告") },
      { targetDate: "2027-02-29" }, { targetDate: "2026-06-31" }, { targetDate: "0000-01-01" },
      { linkedProjectId: "bad" }, { parentId: "bad" },
    ]) {
      await failure(api.createGoal({ ...input, ...patch }), 400, "VALIDATION_ERROR");
      await failure(api.updateGoal(goal.id, patch), 400, "VALIDATION_ERROR");
    }
    expect(await history(userId)).toHaveLength(2);
  });

  it("never reads, links, updates or deletes someone else's records, including at the FK boundary", async () => {
    const a = await addDomain();
    const root = await addGoal({ domainId: a.id, title: "私有", level: "year" });
    const secondId = localUser();
    expect(await success(api.domains(), LearningDomainSchema.array())).toEqual([]);
    expect(await success(api.goals("?tree=true"), tree)).toEqual([]);
    const b = await addDomain({ name: "其他方向" });
    const child = { domainId: b.id, title: "练习", level: "day" } as const;
    const own = await addGoal(child);
    await failure(api.updateDomain(a.id, { name: "修改" }), 404, "NOT_FOUND");
    await failure(api.deleteDomain(a.id), 404, "NOT_FOUND");
    await failure(api.createGoal({ ...child, domainId: a.id }), 404, "NOT_FOUND");
    await failure(api.createGoal({ ...child, parentId: root.id }), 404, "NOT_FOUND");
    await failure(api.updateGoal(own.id, { parentId: root.id }), 404, "NOT_FOUND");
    await failure(api.updateGoal(own.id, { domainId: a.id }), 404, "NOT_FOUND");
    await failure(api.updateGoal(root.id, { title: "修改" }), 404, "NOT_FOUND");
    await failure(api.deleteGoal(root.id), 404, "NOT_FOUND");

    const db = await getDb();
    const raw = { ...child, userId: secondId };
    await expect(db.insert(goals).values({ ...raw, parentId: root.id })).rejects.toMatchObject({ code: "23503" });
    await expect(db.insert(goals).values({ ...raw, domainId: a.id })).rejects.toMatchObject({ code: "23503" });
    expect(await history(secondId)).toHaveLength(2);
    localUser(userId);
    expect(await success(api.goals(), GoalSchema.array())).toEqual([root]);
    expect(await history(userId)).toHaveLength(2);
  });
});

describe("audit integrity", () => {
  it("rolls back the actual change if its audit insert fails", async () => {
    const db = await getDb();
    const original = await addDomain();
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    // Fail just the next insert on this isolated in-memory database.
    await db.execute(sql`ALTER TABLE audit_logs ADD CONSTRAINT test_block_audit CHECK (false) NOT VALID`);
    try {
      await failure(api.updateDomain(original.id, { name: "不可提交" }), 500, "INTERNAL_ERROR");
      expect(log).toHaveBeenCalledOnce();
      expect(await success(api.domains(), LearningDomainSchema.array())).toEqual([original]);
      expect(await history(userId)).toHaveLength(1);
    } finally {
      await db.execute(sql`ALTER TABLE audit_logs DROP CONSTRAINT test_block_audit`);
    }
  });

  it("protects snapshots from modification, deletion and truncation", async () => {
    const db = await getDb();
    await addDomain();
    const [entry] = await history(userId);
    await expect(db.update(auditLogs).set({ reason: "edited" })
      .where(eq(auditLogs.id, entry.id))).rejects.toMatchObject({ code: "55000" });
    await expect(db.delete(auditLogs).where(eq(auditLogs.id, entry.id)))
      .rejects.toMatchObject({ code: "55000" });
    await expect(db.execute(sql`TRUNCATE audit_logs`)).rejects.toMatchObject({ code: "55000" });
    expect(await history(userId)).toEqual([entry]);
  });
});

describe("POST /api/seed/demo", () => {
  it("loads one complete PRD example under concurrent requests and writes one log per insert", async () => {
    const results = await Promise.all([
      success(api.seed(), SeedDemoResponseSchema), success(api.seed(), SeedDemoResponseSchema),
    ]);
    expect(results).toEqual(expect.arrayContaining([
      { domainsCount: 6, goalsCount: 7, alreadySeeded: false },
      { domainsCount: 6, goalsCount: 7, alreadySeeded: true },
    ]));
    const domains = await success(api.domains(), LearningDomainSchema.array());
    expect(domains).toMatchObject(DEFAULT_PRD_DOMAINS);
    let nodes = await success(api.goals("?tree=true"), tree);
    for (const level of GOAL_LEVELS) {
      expect(nodes).toHaveLength(1);
      expect(nodes[0]).toMatchObject({ level, userId, domainId: domains[1].id });
      expect(nodes[0].acceptanceCriteria.length).toBeGreaterThan(0);
      nodes = nodes[0].children;
    }
    expect(nodes).toEqual([]);
    const logs = await history(userId);
    expect(logs).toHaveLength(13);
    expect(logs.every((entry) =>
      entry.actor === "user" && entry.action === "create" && entry.reason === "seed/demo"
    )).toBe(true);
  });

  it("preserves edited examples and custom work, restores a missing leaf and isolates a second account", async () => {
    const custom = await addDomain({ name: "自定义方向" });
    const existing = await addDomain({ name: DEFAULT_PRD_DOMAINS[1].name, colorToken: "rose" });
    await success(api.seed(), SeedDemoResponseSchema);
    const domains = await success(api.domains(), LearningDomainSchema.array());
    expect(domains).toHaveLength(7);
    expect(domains).toEqual(expect.arrayContaining([custom, existing]));
    const root = (await success(api.goals("?level=long_term"), GoalSchema.array()))[0];
    const day = (await success(api.goals("?level=day"), GoalSchema.array()))[0];
    expect(root.domainId).toBe(existing.id);
    const edited = await success(api.updateGoal(root.id, { title: "我的计划", progressPct: 42 }), GoalSchema);
    await success(api.deleteGoal(day.id), deletion);
    const logCount = (await history(userId)).length;
    expect((await success(api.seed(), SeedDemoResponseSchema)).alreadySeeded).toBe(false);
    expect((await success(api.seed(), SeedDemoResponseSchema)).alreadySeeded).toBe(true);
    expect(await history(userId)).toHaveLength(logCount + 1);
    expect(await success(api.goals("?level=long_term"), GoalSchema.array())).toEqual([edited]);
    expect(await success(api.goals("?level=day"), GoalSchema.array())).toMatchObject([{ id: day.id }]);

    const secondId = localUser();
    expect((await success(api.seed(), SeedDemoResponseSchema)).alreadySeeded).toBe(false);
    const other = await success(api.goals(), GoalSchema.array());
    expect(other).toHaveLength(7);
    expect(other.every((g) => g.userId === secondId && g.id !== root.id)).toBe(true);
    expect(await history(secondId)).toHaveLength(13);
  });
});
