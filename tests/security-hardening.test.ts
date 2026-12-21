import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { closeDb, getDb } from "@server/db/client";
import { isSafePublicHttpUrl } from "@server/engines/reminders.engine";
import { createDomain, deleteDomain } from "@server/services/domains";
import { createGoal, deleteGoal } from "@server/services/goals";
import { ensureProfile } from "@server/services/profile";
import { createTask, deleteTask, listTasks, updateTask } from "@server/services/tasks";

const USER_A = { id: "00000000-0000-4000-8000-000000000011", email: "a@learnos.test" };
const USER_B = { id: "00000000-0000-4000-8000-000000000022", email: "b@learnos.test" };

describe("V0.2 Security Hardening", () => {
  beforeEach(async () => {
    vi.stubEnv("DATABASE_URL", "");
    vi.stubEnv("PGLITE_DATA_DIR", "memory://");
    await closeDb();
  });

  afterEach(async () => {
    await closeDb();
    vi.unstubAllEnvs();
  });

  it("blocks cross-user domainId/goalId references on tasks and unbinds cleanly on delete", async () => {
    const db = await getDb();
    await ensureProfile(db, USER_A);
    await ensureProfile(db, USER_B);

    const ctxA = { db, userId: USER_A.id };
    const ctxB = { db, userId: USER_B.id };

    const domainA = await createDomain(ctxA, { name: "医学统计" });
    const goalA = await createGoal(ctxA, {
      domainId: domainA.id,
      level: "year",
      title: "完成统计专项",
    });

    await expect(
      createTask(ctxB, {
        title: "越权关联他人方向",
        plannedDate: "2026-12-20",
        domainId: domainA.id,
      })
    ).rejects.toThrow(/学习方向不存在/);

    await expect(
      createTask(ctxB, {
        title: "越权关联他人目标",
        plannedDate: "2026-12-20",
        goalId: goalA.id,
      })
    ).rejects.toThrow(/关联目标不存在/);

    const ownTask = await createTask(ctxA, {
      title: "完成方差分析练习",
      plannedDate: "2026-12-20",
      domainId: domainA.id,
      goalId: goalA.id,
    });
    expect(ownTask.domainId).toBe(domainA.id);
    expect(ownTask.goalId).toBe(goalA.id);

    // Deleting goal & domain should unbind task references instead of leaving orphans or failing
    await deleteGoal(ctxA, goalA.id);
    await deleteDomain(ctxA, domainA.id);

    const afterTasks = await listTasks(ctxA, "2026-12-20");
    expect(afterTasks[0].goalId).toBeNull();
    expect(afterTasks[0].domainId).toBeNull();
  });

  it("enforces isPlanLocked and rejects invalid UUIDs cleanly", async () => {
    const db = await getDb();
    await ensureProfile(db, USER_A);
    const ctxA = { db, userId: USER_A.id };

    const task = await createTask(ctxA, {
      title: "精读写作入门章节",
      plannedDate: "2026-12-20",
    });

    await updateTask(ctxA, task.id, { isPlanLocked: true });

    await expect(updateTask(ctxA, task.id, { title: "偷偷改成刷手机" })).rejects.toThrow(/已锁定/);
    await expect(deleteTask(ctxA, task.id)).rejects.toThrow(/已锁定/);

    // Recording execution progress is allowed while locked
    const prog = await updateTask(ctxA, task.id, { status: "in_progress", actualMinutes: 25 });
    expect(prog.status).toBe("in_progress");

    // Explicit unlock restores structural edit & delete
    await updateTask(ctxA, task.id, { isPlanLocked: false, title: "精读写作入门第3章" });
    await deleteTask(ctxA, task.id);

    await expect(updateTask(ctxA, "not-a-uuid", { title: "bad" })).rejects.toThrow();
  });

  it("blocks private IPv4/IPv6/numeric SSRF targets while allowing normal public URLs", () => {
    expect(isSafePublicHttpUrl("http://127.0.0.1:8080/a.ics")).toBe(false);
    expect(isSafePublicHttpUrl("http://169.254.169.254/latest/meta-data/")).toBe(false);
    expect(isSafePublicHttpUrl("http://[::1]/secret")).toBe(false);
    expect(isSafePublicHttpUrl("http://[fd00::1]/internal")).toBe(false);
    expect(isSafePublicHttpUrl("http://2130706433/loopback")).toBe(false);
    expect(isSafePublicHttpUrl("https://user:pass@example.com/a.ics")).toBe(false);
    expect(isSafePublicHttpUrl("https://calendar.example.edu/calendar.ics")).toBe(true);
    expect(isSafePublicHttpUrl("https://api.example.com/webhook")).toBe(true);
  });
});
