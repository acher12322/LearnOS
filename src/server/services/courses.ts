import { and, asc, eq } from "drizzle-orm";
import {
  CourseSlotSchema,
  CreateCourseSlotSchema,
  ImportCourseImageSchema,
  ImportCourseUrlSchema,
  UpdateCourseSlotSchema,
  type CourseSlotRecord,
  type ImportCoursesResult,
} from "@shared/index";
import { courseSlots } from "@server/db/schema";
import {
  isSafePublicHttpUrl,
  parseCoursesFromContent,
} from "@server/engines/reminders.engine";
import { RequestError } from "./errors";
import { isoDay } from "./agent-time";
import { audit, serializeRow, writeForUser, type UserDb } from "./write";

type CourseRow = typeof courseSlots.$inferSelect;

function toCourse(row: CourseRow): CourseSlotRecord {
  return serializeRow(row);
}

export async function listCourses(
  { db, userId }: UserDb,
  dayOfWeek?: number
): Promise<CourseSlotRecord[]> {
  const cond =
    dayOfWeek && dayOfWeek >= 1 && dayOfWeek <= 7
      ? and(eq(courseSlots.userId, userId), eq(courseSlots.dayOfWeek, dayOfWeek))
      : eq(courseSlots.userId, userId);

  const rows = await db
    .select()
    .from(courseSlots)
    .where(cond)
    .orderBy(asc(courseSlots.dayOfWeek), asc(courseSlots.startTime));

  return rows.map(toCourse);
}

export async function createCourse(
  ctx: UserDb,
  raw: unknown
): Promise<CourseSlotRecord> {
  const input = CreateCourseSlotSchema.parse(raw);
  if (input.specificDate) isoDay.parse(input.specificDate);
  if (input.startTime >= input.endTime) {
    throw new RequestError("VALIDATION_ERROR", "课程结束时间必须晚于开始时间");
  }
  if (input.startWeek > input.endWeek) {
    throw new RequestError("VALIDATION_ERROR", "起始周不能大于结束周");
  }

  return writeForUser(ctx, async (tx) => {
    const [inserted] = await tx
      .insert(courseSlots)
      .values({ userId: ctx.userId, ...input })
      .returning();
    const record = toCourse(inserted);
    await audit(tx, ctx.userId, "course_slot", null, record);
    return record;
  });
}

export async function updateCourse(
  ctx: UserDb,
  id: string,
  raw: unknown
): Promise<CourseSlotRecord> {
  CourseSlotSchema.shape.id.parse(id);
  const input = UpdateCourseSlotSchema.parse(raw);
  if (input.specificDate) isoDay.parse(input.specificDate);
  return writeForUser(ctx, async (tx) => {
    const [existing] = await tx
      .select()
      .from(courseSlots)
      .where(and(eq(courseSlots.id, id), eq(courseSlots.userId, ctx.userId)));
    if (!existing) throw new RequestError("NOT_FOUND", "课程记录不存在");

    const nextStart = input.startTime ?? existing.startTime;
    const nextEnd = input.endTime ?? existing.endTime;
    const nextStartWeek = input.startWeek ?? existing.startWeek;
    const nextEndWeek = input.endWeek ?? existing.endWeek;

    if (nextStart >= nextEnd) {
      throw new RequestError("VALIDATION_ERROR", "课程结束时间必须晚于开始时间");
    }
    if (nextStartWeek > nextEndWeek) {
      throw new RequestError("VALIDATION_ERROR", "起始周不能大于结束周");
    }

    const before = toCourse(existing);
    const [updated] = await tx
      .update(courseSlots)
      .set({ ...input, updatedAt: new Date() })
      .where(and(eq(courseSlots.id, id), eq(courseSlots.userId, ctx.userId)))
      .returning();
    const after = toCourse(updated);
    await audit(tx, ctx.userId, "course_slot", before, after);
    return after;
  });
}

export async function deleteCourse(
  ctx: UserDb,
  id: string
): Promise<{ deletedId: string }> {
  CourseSlotSchema.shape.id.parse(id);
  return writeForUser(ctx, async (tx) => {
    const [existing] = await tx
      .select()
      .from(courseSlots)
      .where(and(eq(courseSlots.id, id), eq(courseSlots.userId, ctx.userId)));
    if (!existing) throw new RequestError("NOT_FOUND", "课程记录不存在");

    const before = toCourse(existing);
    await tx
      .delete(courseSlots)
      .where(and(eq(courseSlots.id, id), eq(courseSlots.userId, ctx.userId)));
    await audit(tx, ctx.userId, "course_slot", before, null);
    return { deletedId: id };
  });
}

export async function clearAllCourses(
  ctx: UserDb
): Promise<{ deletedCount: number }> {
  return writeForUser(ctx, async (tx) => {
    const existing = await tx.delete(courseSlots).where(eq(courseSlots.userId, ctx.userId)).returning();
    for (const row of existing) await audit(tx, ctx.userId, "course_slot", toCourse(row), null, "clear");
    return { deletedCount: existing.length };
  });
}

export async function importCoursesFromUrlOrText(
  ctx: UserDb,
  raw: unknown
): Promise<ImportCoursesResult> {
  const input = ImportCourseUrlSchema.parse(raw);
  let textToParse = input.urlOrText;
  let fetchedFromUrl = false;

  if (/^https?:\/\//i.test(input.urlOrText) && !input.urlOrText.includes("\n")) {
    if (!isSafePublicHttpUrl(input.urlOrText)) {
      throw new RequestError("VALIDATION_ERROR", "不支持访问内网或无效的课表链接地址");
    }
    try {
      const resp = await fetch(input.urlOrText, {
        redirect: "error",
        signal: AbortSignal.timeout(8000),
      });
      if (!resp.ok) {
        throw new RequestError("BAD_REQUEST", `课表链接读取失败 (HTTP ${resp.status})`);
      }
      const contentLength = Number(resp.headers.get("content-length") ?? "0");
      if (contentLength > 2 * 1024 * 1024) {
        throw new RequestError("VALIDATION_ERROR", "课表文件过大（上限 2 MB）");
      }
      textToParse = (await resp.text()).slice(0, 2 * 1024 * 1024);
      fetchedFromUrl = true;
    } catch (err) {
      if (err instanceof RequestError) throw err;
      throw new RequestError("BAD_REQUEST", "无法拉取该课表链接，请检查网络或直接粘贴课表文本/.ics 内容");
    }
  }

  const parsed = parseCoursesFromContent(textToParse, input.semesterName);
  if (parsed.items.length === 0) {
    throw new RequestError(
      "VALIDATION_ERROR",
      "未能从输入内容中识别出标准课程，请提供 .ics 日历内容或每行包含“周几 起止时间 课程名”的文本"
    );
  }

  const inserted = await writeForUser(ctx, async (tx) => {
    if (input.replaceExisting) {
      const removed = await tx.delete(courseSlots).where(eq(courseSlots.userId, ctx.userId)).returning();
      for (const row of removed) await audit(tx, ctx.userId, "course_slot", toCourse(row), null, "replace");
    }
    const rows = await tx
      .insert(courseSlots)
      .values(parsed.items.map((item) => ({ userId: ctx.userId, ...item })))
      .returning();
    const added = rows.map(toCourse);
    for (const row of added) await audit(tx, ctx.userId, "course_slot", null, row, "import");
    return added;
  });

  return {
    importedCount: inserted.length,
    courses: inserted,
    mode: fetchedFromUrl ? "parsed_url" : parsed.mode,
  };
}

export async function importCoursesFromImage(
  ctx: UserDb,
  raw: unknown
): Promise<ImportCoursesResult> {
  const input = ImportCourseImageSchema.parse(raw);
  const apiKey = process.env.AI_API_KEY?.trim();
  const baseUrl = process.env.AI_BASE_URL?.trim();
  const model = process.env.AI_MODEL?.trim() || "gpt-4o-mini";

  if (!apiKey || !baseUrl) {
    throw new RequestError(
      "AI_NOT_CONFIGURED",
      "尚未在 .env 配置 AI_BASE_URL 与 AI_API_KEY 视觉模型密钥；配置后即可全自动识图，现在也可直接把课表截图发给助手识别后粘贴导入。"
    );
  }

  const endpoint = `${baseUrl.replace(/\/$/, "")}/chat/completions`;
  const resp = await fetch(endpoint, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify({
      model,
      temperature: 0,
      messages: [
        {
          role: "user",
          content: [
            {
              type: "text",
              text: "请识别这张课表截图中的所有课程，每行按严格格式输出：周一 08:00-09:40 课程名称 (教室)。只输出课程行，不要额外解释。",
            },
            {
              type: "image_url",
              image_url: { url: input.imageDataUrl },
            },
          ],
        },
      ],
    }),
    signal: AbortSignal.timeout(25000),
  });

  if (!resp.ok) {
    throw new RequestError("BAD_REQUEST", `视觉识图模型调用失败 (HTTP ${resp.status})`);
  }

  const payload = (await resp.json()) as {
    choices?: Array<{ message?: { content?: string } }>;
  };
  const content = payload.choices?.[0]?.message?.content ?? "";
  const parsed = parseCoursesFromContent(content, input.semesterName);
  if (parsed.items.length === 0) {
    throw new RequestError("VALIDATION_ERROR", "未能从截图中识别出清晰课程时间，请换一张更清晰的课表截图");
  }

  const inserted = await writeForUser(ctx, async (tx) => {
    if (input.replaceExisting) {
      const removed = await tx.delete(courseSlots).where(eq(courseSlots.userId, ctx.userId)).returning();
      for (const row of removed) await audit(tx, ctx.userId, "course_slot", toCourse(row), null, "replace");
    }
    const rows = await tx
      .insert(courseSlots)
      .values(parsed.items.map((item) => ({ userId: ctx.userId, ...item })))
      .returning();
    const added = rows.map(toCourse);
    for (const row of added) await audit(tx, ctx.userId, "course_slot", null, row, "import");
    return added;
  });

  return {
    importedCount: inserted.length,
    courses: inserted,
    mode: "parsed_image",
  };
}
