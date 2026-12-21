import { z } from "zod";
import { UpdateCourseSlotSchema, CreateCourseSlotSchema } from "@shared/index";
import { getDayOfWeek } from "@server/engines/scheduler.engine";
import { isoDay } from "./agent-time";
import { createCourse, updateCourse } from "./courses";
import type { UserDb } from "./write";

// Both REST and MCP accept the short Bridge names as well as the canonical
// CourseSlot fields. Validate the normalized record again in the domain service.
const fields = UpdateCourseSlotSchema.extend({
  title: z.string().trim().min(1).max(120).optional(),
  kind: CreateCourseSlotSchema.shape.slotKind.optional(),
  date: isoDay.nullable().optional(),
  specificDate: isoDay.nullable().optional(),
}).strict();
export const newBlock = fields.extend({
  startTime: CreateCourseSlotSchema.shape.startTime,
  endTime: CreateCourseSlotSchema.shape.endTime,
}).refine((r) => Boolean(r.title ?? r.courseName), "请填写 title 或 courseName")
  .refine((r) => Boolean(r.specificDate ?? r.date ?? r.dayOfWeek), "请填写 date 或 dayOfWeek");
export const blockPatch = fields.refine((r) => Object.keys(r).length > 0, "请选择要修改的字段");
function normalize({ title, kind, date, ...record }: z.infer<typeof fields>) {
  if (title && !record.courseName) record.courseName = title;
  if (kind && !record.slotKind) record.slotKind = kind;
  if (date !== undefined && record.specificDate === undefined) record.specificDate = date;
  if (record.specificDate && record.dayOfWeek === undefined) {
    record.dayOfWeek = getDayOfWeek(record.specificDate);
  }
  return record;
}

export function createBlock(ctx: UserDb, raw: unknown) {
  return createCourse(ctx, normalize(newBlock.parse(raw)));
}
export function updateBlock(ctx: UserDb, id: string, raw: unknown) {
  return updateCourse(ctx, id, normalize(blockPatch.parse(raw)));
}
