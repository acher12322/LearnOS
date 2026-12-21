import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { closeDb, getDb } from "@server/db/client";
import { ensureProfile } from "@server/services/profile";
import { rotateBridgeToken } from "@server/services/bridge";
import { updateTask } from "@server/services/tasks";
import * as bridgeIngest from "@/app/api/bridge/ingest/route";
import * as bridgeTasks from "@/app/api/bridge/tasks/route";
import * as bridgeTaskId from "@/app/api/bridge/tasks/[id]/route";
import * as bridgeBlocks from "@/app/api/bridge/blocks/route";
import * as bridgeContext from "@/app/api/bridge/context/route";
import * as bridgeSkills from "@/app/api/bridge/skills/route";
import * as bridgeDocs from "@/app/api/bridge/docs/route";

const USER = { id: "00000000-0000-4000-8000-000000000033", email: "xiaodou@learnos.test" };

function authedReq(path: string, token: string, method = "GET", body?: unknown) {
  return new Request("https://learnz.cc.cd/api/" + path, {
    method,
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`,
    },
    body: body ? JSON.stringify(body) : undefined,
  });
}

describe("LearnOS v0.3 Personal Agent Bridge (小豆 feedback)", () => {
  beforeEach(async () => {
    vi.stubEnv("AUTH_MODE", "supabase");
    vi.stubEnv("DATABASE_URL", "");
    vi.stubEnv("PGLITE_DATA_DIR", "memory://");
    await closeDb();
  });

  afterEach(async () => {
    await closeDb();
    vi.unstubAllEnvs();
  });

  it("supports startTime, parallel tasks, non-study commute blocks, Bridge task CRUD, lock guardrails, context, and Skill drafts", async () => {
    const db = await getDb();
    await ensureProfile(db, USER);
    const { token } = await rotateBridgeToken({ db, userId: USER.id });

    // 1. Add a one-off shuttle bus block (13:30-14:15 on 2026-12-16)
    const blockRes = await bridgeBlocks.POST(
      authedReq("bridge/blocks", token, "POST", {
        title: "示例通勤",
        kind: "commute",
        date: "2026-12-16",
        startTime: "13:30",
        endTime: "14:15",
        location: "示例站点",
      })
    );
    expect(blockRes.status).toBe(201);

    // 2. Ingest main task at 08:30 + parallel side-task using 小豆 aliases (startTime, minutes, criteria)
    const ingestRes = await bridgeIngest.POST(
      authedReq("bridge/ingest", token, "POST", {
        date: "2026-12-16",
        sourceAgent: "小豆",
        tasks: [
          {
            title: "示例 · 整理课堂笔记",
            startTime: "08:30",
            minutes: 80,
            criteria: ["提交示例笔记"],
            tags: ["统计学"],
            note: "主线任务",
          },
          {
            title: "Learner 软件骨架搭建",
            minutes: 80,
            isParallel: true,
            parallelWith: "示例 · 整理课堂笔记",
            tags: ["软件开发"],
            note: "并行副线",
          },
        ],
      })
    );
    const ingestBody = await ingestRes.json();
    expect(ingestRes.status).toBe(201);
    expect(ingestBody.ok).toBe(true);

    const sched = ingestBody.data.schedule;
    const mainSlot = sched.scheduledTasks.find(
      (s: { task: { title: string } }) => s.task.title === "示例 · 整理课堂笔记"
    );
    const sideSlot = sched.scheduledTasks.find(
      (s: { task: { title: string } }) => s.task.title === "Learner 软件骨架搭建"
    );
    expect(mainSlot.startTime).toBe("08:30");
    expect(mainSlot.endTime).toBe("09:50");
    expect(sideSlot.startTime).toBe("08:30");
    expect(sideSlot.matchQuality).toBe("parallel");
    // Parallel side-task should NOT double-count main focus minutes
    expect(sched.summary.scheduledTaskMinutes).toBe(80);
    expect(sched.summary.parallelMinutes).toBe(80);
    expect(sched.summary.nonStudyBlockMinutes).toBe(45);

    // 3. Read & PATCH unlocked task via Bridge Token
    const listRes = await bridgeTasks.GET(
      authedReq("bridge/tasks?date=2026-12-16", token)
    );
    const listBody = await listRes.json();
    expect(listBody.data.tasks.length).toBe(2);

    const patchRes = await bridgeTaskId.PATCH(
      authedReq(`bridge/tasks/${mainSlot.task.id}`, token, "PATCH", {
        startTime: "09:00",
        status: "verified",
        actualMinutes: 75,
        evidenceNote: "已整理完前三章并做完 6 题",
      }),
      { params: Promise.resolve({ id: mainSlot.task.id }) }
    );
    const patchBody = await patchRes.json();
    expect(patchRes.status).toBe(200);
    expect(patchBody.data.task.pinnedStartTime).toBe("09:00");
    expect(patchBody.data.task.evidenceNote).toContain("前三章");

    // 4. Lock task on user side -> Bridge structural PATCH & DELETE must return 409 CONFLICT
    await updateTask({ db, userId: USER.id }, mainSlot.task.id, { isPlanLocked: true });
    const blockedPatch = await bridgeTaskId.PATCH(
      authedReq(`bridge/tasks/${mainSlot.task.id}`, token, "PATCH", {
        title: "AI 擅自改标题",
      }),
      { params: Promise.resolve({ id: mainSlot.task.id }) }
    );
    expect(blockedPatch.status).toBe(409);

    const blockedDel = await bridgeTaskId.DELETE(
      authedReq(`bridge/tasks/${mainSlot.task.id}`, token, "DELETE"),
      { params: Promise.resolve({ id: mainSlot.task.id }) }
    );
    expect(blockedDel.status).toBe(409);

    // Deleting an UNLOCKED task via Bridge succeeds
    const okDel = await bridgeTaskId.DELETE(
      authedReq(`bridge/tasks/${sideSlot.task.id}`, token, "DELETE"),
      { params: Promise.resolve({ id: sideSlot.task.id }) }
    );
    expect(okDel.status).toBe(200);

    // 5. Submit Skill draft from 小豆 -> must enter as status='draft'
    const skillRes = await bridgeSkills.POST(
      authedReq("bridge/skills", token, "POST", {
        name: "环境依赖安装与排错",
        scenario: "新项目缺少依赖或本地报错时",
        tags: ["开发", "环境配置"],
        steps: ["记录报错", "核对版本"],
        commands: ["npm run typecheck"],
        pitfalls: ["不要盲目删 lockfile"],
        validation: "新环境按步骤可复现通过",
        sourceDate: "2026-12-16",
        sourceEvidence: ["commit:abc1234"],
        confidence: "medium",
      })
    );
    const skillBody = await skillRes.json();
    expect(skillRes.status).toBe(201);
    expect(skillBody.data.status).toBe("draft");

    // 6. Full learning context & machine-readable docs
    const ctxRes = await bridgeContext.GET(
      authedReq("bridge/context?date=2026-12-16&days=7", token)
    );
    const ctxBody = await ctxRes.json();
    expect(ctxRes.status).toBe(200);
    expect(ctxBody.data.todaySchedule.date).toBe("2026-12-16");
    expect(ctxBody.data.fixedBlocks.length).toBe(1);
    expect(ctxBody.data.skills.length).toBe(1);

    const docsRes = await bridgeDocs.GET(
      new Request("https://learnz.cc.cd/api/bridge/docs")
    );
    const docsBody = await docsRes.json();
    expect(docsRes.status).toBe(200);
    expect(docsBody.data.version).toBe("v0.3");
  });
});
