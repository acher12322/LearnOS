import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { closeDb } from "@server/db/client";
import { buildBridgeNow, buildDailySchedule } from "@server/engines/scheduler.engine";
import { parseCoursesFromContent } from "@server/engines/reminders.engine";
import { GET as getCourses, POST as postCourse, DELETE as clearCourses } from "@/app/api/courses/route";
import { POST as importCourseUrl } from "@/app/api/courses/import-url/route";
import { GET as getTasks, POST as postTask } from "@/app/api/tasks/route";
import { PATCH as patchTask, DELETE as deleteTaskRoute } from "@/app/api/tasks/[id]/route";
import { POST as reorderTasksRoute } from "@/app/api/tasks/reorder/route";
import { GET as getDailyScheduleRoute } from "@/app/api/schedule/daily/route";
import { GET as getBridgeConfigRoute, PATCH as patchBridgeConfigRoute } from "@/app/api/bridge/config/route";
import { POST as rotateTokenRoute } from "@/app/api/bridge/token/rotate/route";
import { POST as bridgeIngestRoute } from "@/app/api/bridge/ingest/route";
import { GET as bridgeNowRoute } from "@/app/api/bridge/now/route";
import { GET as bridgeRemindersRoute } from "@/app/api/bridge/reminders/route";
import { GET as getSkillsRoute, POST as postSkillRoute } from "@/app/api/skills/route";
import { POST as generateSkillRoute } from "@/app/api/skills/generate/route";
import type { CourseSlotRecord, TaskRecord } from "@shared/index";

function jsonReq(url: string, method: string, body?: unknown, headers?: Record<string, string>) {
  return new Request(url, {
    method,
    headers: { "Content-Type": "application/json", ...(headers ?? {}) },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
}

describe("LearnOS V0.2 deterministic scheduler engine", () => {
  it("matches light tasks to compact gaps and preserves large blocks for deep work", () => {
    const courses: CourseSlotRecord[] = [
      {
        id: "00000000-0000-4000-8000-000000000011",
        userId: "00000000-0000-4000-8000-000000000001",
        semesterName: "2026秋",
        courseName: "写作入门",
        slotKind: "course",
        specificDate: null,
        dayOfWeek: 2, // 2026-12-15 is Tuesday
        startTime: "08:40",
        endTime: "10:20",
        weekParity: "all",
        startWeek: 1,
        endWeek: 20,
        location: "示例教室 A",
        createdAt: "2026-12-15T00:00:00.000Z",
        updatedAt: "2026-12-15T00:00:00.000Z",
      },
    ];
    // Morning gaps: 08:00-08:40 (40m compact) and 10:20-12:00 (100m large)
    const tasks: TaskRecord[] = [
      {
        id: "00000000-0000-4000-8000-000000000101",
        userId: "00000000-0000-4000-8000-000000000001",
        domainId: null,
        goalId: null,
        title: "深度推导多因素方差分析",
        taskType: "output",
        energyLevel: "deep",
        plannedDate: "2026-12-15",
        pinnedStartTime: null,
        estimatedMinutes: 90,
        actualMinutes: 0,
        priority: 1,
        deadlineAt: null,
        acceptanceCriteria: ["写出公式与适用条件"],
        status: "draft",
        sortOrder: 0,
        isPlanLocked: false,
        isParallel: false,
        parallelWith: null,
        tags: [],
        note: "",
        evidenceNote: "",
        deferCount: 0,
        consecutiveDeferCount: 0,
        lastDeferReason: null,
        source: "user",
        createdAt: "2026-12-15T00:00:00.000Z",
        updatedAt: "2026-12-15T00:00:00.000Z",
      },
      {
        id: "00000000-0000-4000-8000-000000000102",
        userId: "00000000-0000-4000-8000-000000000001",
        domainId: null,
        goalId: null,
        title: "背 30 个外语词汇",
        taskType: "review",
        energyLevel: "light",
        plannedDate: "2026-12-15",
        pinnedStartTime: null,
        estimatedMinutes: 30,
        actualMinutes: 0,
        priority: 2,
        deadlineAt: null,
        acceptanceCriteria: [],
        status: "draft",
        sortOrder: 1,
        isPlanLocked: false,
        isParallel: false,
        parallelWith: null,
        tags: [],
        note: "",
        evidenceNote: "",
        deferCount: 0,
        consecutiveDeferCount: 0,
        lastDeferReason: null,
        source: "user",
        createdAt: "2026-12-15T00:00:00.000Z",
        updatedAt: "2026-12-15T00:00:00.000Z",
      },
    ];

    const sched = buildDailySchedule("2026-12-15", tasks, courses);
    const light = sched.scheduledTasks.find((s) => s.task.energyLevel === "light")!;
    const deep = sched.scheduledTasks.find((s) => s.task.energyLevel === "deep")!;

    expect(light.startTime).toBe("08:00");
    expect(light.matchQuality).toBe("ideal_light");
    expect(deep.startTime).toBe("10:20");
    expect(deep.matchQuality).toBe("ideal_deep");
    expect(sched.summary.overloadMinutes).toBe(0);

    const nowInClass = buildBridgeNow(sched, "09:00");
    expect(nowInClass.currentBlock?.kind).toBe("course");
    expect(nowInClass.voiceSummary).toContain("写作入门");
  });

  it("detects overload and generates non-destructive suggestions", () => {
    const bigTasks: TaskRecord[] = Array.from({ length: 6 }, (_, i) => ({
      id: `00000000-0000-4000-8000-00000000020${i}`,
      userId: "00000000-0000-4000-8000-000000000001",
      domainId: null,
      goalId: null,
      title: `长任务 ${i + 1}`,
      taskType: "output",
      energyLevel: "deep",
      plannedDate: "2026-12-15",
      pinnedStartTime: null,
      estimatedMinutes: 180,
      actualMinutes: 0,
      priority: i < 2 ? 1 : 3,
      deadlineAt: null,
      acceptanceCriteria: [],
      status: "draft",
      sortOrder: i,
      isPlanLocked: false,
      isParallel: false,
      parallelWith: null,
      tags: [],
      note: "",
      evidenceNote: "",
      deferCount: 0,
      consecutiveDeferCount: 0,
      lastDeferReason: null,
      source: "user",
      createdAt: "2026-12-15T00:00:00.000Z",
      updatedAt: "2026-12-15T00:00:00.000Z",
    }));

    const sched = buildDailySchedule("2026-12-15", bigTasks, []);
    expect(sched.summary.overloadMinutes).toBeGreaterThan(0);
    expect(sched.overloadSuggestions.length).toBeGreaterThan(0);
  });

  it("parses both multi-line Chinese text and .ics course formats", () => {
    const textParsed = parseCoursesFromContent("周一 08:00-09:40 写作入门 (示例教室A)\n周三 14:00-15:40 单周 数据分析");
    expect(textParsed.mode).toBe("parsed_text");
    expect(textParsed.items).toHaveLength(2);
    expect(textParsed.items[1].weekParity).toBe("odd");

    const icsRaw = [
      "BEGIN:VCALENDAR",
      "BEGIN:VEVENT",
      "SUMMARY:设计基础",
      "DTSTART:20261215T080000",
      "DTEND:20261215T094000",
      "LOCATION:示例教室B",
      "END:VEVENT",
      "END:VCALENDAR",
    ].join("\r\n");
    const icsParsed = parseCoursesFromContent(icsRaw);
    expect(icsParsed.mode).toBe("parsed_ics");
    expect(icsParsed.items[0].courseName).toBe("设计基础");
    expect(icsParsed.items[0].dayOfWeek).toBe(2);
  });
});

describe("LearnOS V0.2 API integration (courses, tasks, bridge, skills)", () => {
  beforeEach(async () => {
    await closeDb();
    process.env.DATABASE_URL = "";
    process.env.PGLITE_DATA_DIR = "memory://";
    process.env.AUTH_MODE = "local";
    process.env.LOCAL_DEV_USER_ID = "00000000-0000-4000-8000-000000000001";
    process.env.LOCAL_DEV_USER_EMAIL = "learner@learnos.local";
  });

  afterAll(async () => {
    await closeDb();
  });

  it("supports course import, task scheduling, reorder, and SSRF protection", async () => {
    // Reject localhost SSRF URL
    const ssrfRes = await importCourseUrl(
      jsonReq("http://localhost/api/courses/import-url", "POST", {
        urlOrText: "http://127.0.0.1:8080/secret.ics",
      })
    );
    expect(ssrfRes.status).toBe(400);

    // Import courses via text
    const impRes = await importCourseUrl(
      jsonReq("http://localhost/api/courses/import-url", "POST", {
        urlOrText: "周二 08:00-09:40 设计基础 (示例教室B)\n周二 14:00-15:40 研究方法导论",
      })
    );
    expect(impRes.status).toBe(201);
    const impJson = await impRes.json();
    expect(impJson.data.importedCount).toBe(2);

    const listCoursesRes = await getCourses(new Request("http://localhost/api/courses?dayOfWeek=2"));
    expect((await listCoursesRes.json()).data).toHaveLength(2);

    // Create 2 tasks on Tuesday 2026-12-15
    const t1 = await (
      await postTask(
        jsonReq("http://localhost/api/tasks", "POST", {
          title: "整理设计基础重点",
          plannedDate: "2026-12-15",
          estimatedMinutes: 60,
          energyLevel: "deep",
          acceptanceCriteria: ["输出 1 页思维导图"],
        })
      )
    ).json();
    const t2 = await (
      await postTask(
        jsonReq("http://localhost/api/tasks", "POST", {
          title: "完成 R 语言三组检验练习",
          plannedDate: "2026-12-15",
          estimatedMinutes: 60,
          energyLevel: "deep",
        })
      )
    ).json();

    // Reorder t2 before t1
    const reordered = await (
      await reorderTasksRoute(
        jsonReq("http://localhost/api/tasks/reorder", "POST", {
          date: "2026-12-15",
          orderedTaskIds: [t2.data.id, t1.data.id],
        })
      )
    ).json();
    expect(reordered.ok).toBe(true);
    expect(reordered.data.scheduledTasks[0].task.id).toBe(t2.data.id);
    expect(reordered.data.scheduledTasks[0].startTime).toBe("09:40");

    // Update & delete task
    const patched = await patchTask(
      jsonReq(`http://localhost/api/tasks/${t1.data.id}`, "PATCH", { status: "verified" }),
      { params: Promise.resolve({ id: t1.data.id }) }
    );
    expect((await patched.json()).data.status).toBe("verified");

    const del = await deleteTaskRoute(
      new Request(`http://localhost/api/tasks/${t1.data.id}`, { method: "DELETE" }),
      { params: Promise.resolve({ id: t1.data.id }) }
    );
    expect(del.status).toBe(200);

    const clearRes = await clearCourses(new Request("http://localhost/api/courses", { method: "DELETE" }));
    expect((await clearRes.json()).data.deletedCount).toBe(2);
  });

  it("authenticates 小豆/Muse via Bridge Bearer Token for ingest, now, and .ics reminders", async () => {
    // Configure bridge & rotate token
    await patchBridgeConfigRoute(
      jsonReq("http://localhost/api/bridge/config", "PATCH", {
        agentName: "小豆",
        notifyBeforeMinutes: 15,
      })
    );
    const cfg = await (await getBridgeConfigRoute(new Request("http://localhost/api/bridge/config"))).json();
    expect(cfg.data.agentName).toBe("小豆");

    const rot = await (
      await rotateTokenRoute(new Request("http://localhost/api/bridge/token/rotate", { method: "POST" }))
    ).json();
    const token: string = rot.data.token;
    expect(token.startsWith("los_")).toBe(true);

    // Switch AUTH_MODE to supabase so ONLY Bearer token can authenticate (no browser cookie!)
    process.env.AUTH_MODE = "supabase";

    const badRes = await bridgeIngestRoute(
      jsonReq(
        "http://localhost/api/bridge/ingest",
        "POST",
        { date: "2026-12-16", rawText: "测试未授权" },
        { Authorization: "Bearer invalid-token" }
      )
    );
    expect(badRes.status).toBe(401);

    const ingestRes = await bridgeIngestRoute(
      jsonReq(
        "http://localhost/api/bridge/ingest",
        "POST",
        {
          date: "2026-12-16",
          sourceAgent: "小豆",
          rawText: "复习课程案例 | 60m | 总结 3 个鉴别要点\n背外语词根 | 30m",
        },
        { Authorization: `Bearer ${token}` }
      )
    );
    expect(ingestRes.status).toBe(201);
    const ingestJson = await ingestRes.json();
    expect(ingestJson.data.createdCount).toBe(2);
    expect(ingestJson.data.voiceSummary).toContain("小豆");

    const nowRes = await bridgeNowRoute(
      new Request("http://localhost/api/bridge/now?date=2026-12-16&time=08:15", {
        headers: { Authorization: `Bearer ${token}` },
      })
    );
    expect(nowRes.status).toBe(200);
    const nowJson = await nowRes.json();
    expect(nowJson.data.remainingCount).toBe(2);
    expect(nowJson.data.voiceSummary.length).toBeGreaterThan(5);

    const icsRes = await bridgeRemindersRoute(
      new Request("http://localhost/api/bridge/reminders?date=2026-12-16&format=ics", {
        headers: { Authorization: `Bearer ${token}` },
      })
    );
    expect(icsRes.status).toBe(200);
    expect(icsRes.headers.get("content-type")).toContain("text/calendar");
    const icsBody = await icsRes.text();
    expect(icsBody).toContain("BEGIN:VCALENDAR");
    expect(icsBody).toContain("BEGIN:VEVENT");
    expect(icsBody).toContain("TRIGGER:-PT15M");

    // Restore local mode for remaining checks
    process.env.AUTH_MODE = "local";
    const schedRes = await getDailyScheduleRoute(
      new Request("http://localhost/api/schedule/daily?date=2026-12-16")
    );
    expect((await schedRes.json()).data.scheduledTasks).toHaveLength(2);
    const tasksRes = await getTasks(new Request("http://localhost/api/tasks?date=2026-12-16"));
    expect((await tasksRes.json()).data).toHaveLength(2);
  });

  it("auto-generates and persists lightweight Skill cards with SKILL.md", async () => {
    const genRes = await generateSkillRoute(
      jsonReq("http://localhost/api/skills/generate", "POST", {
        titleHint: "示例分析流程",
        domainTag: "医学科研",
        sourceNotes:
          "先检查变量类型与正态性。避免在方差不齐时直接用标准单因素方差分析。确保最后用 R 脚本复现 P 值并写出结论。",
      })
    );
    expect(genRes.status).toBe(200);
    const genJson = await genRes.json();
    expect(genJson.data.draft.markdownContent).toContain("---");
    expect(genJson.data.draft.markdownContent).toContain("示例分析流程");
    expect(genJson.data.draft.pitfalls.length).toBeGreaterThan(0);

    const saveRes = await postSkillRoute(
      jsonReq("http://localhost/api/skills", "POST", genJson.data.draft)
    );
    expect(saveRes.status).toBe(201);

    const listRes = await getSkillsRoute(new Request("http://localhost/api/skills"));
    expect((await listRes.json()).data).toHaveLength(1);

    // Ensure postCourse standalone works too
    const cRes = await postCourse(
      jsonReq("http://localhost/api/courses", "POST", {
        courseName: "批判性思维",
        dayOfWeek: 5,
        startTime: "10:00",
        endTime: "11:40",
      })
    );
    expect(cRes.status).toBe(201);
  });
});
