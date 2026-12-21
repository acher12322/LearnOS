"use client";

import type {
  ApiResponse,
  BridgeConfig,
  BridgeIngestInput,
  BridgeIngestResponse,
  BridgeNotifyInput,
  BridgeNotifyResponse,
  BridgeNowResponse,
  BridgeRemindersResponse,
  CourseSlotRecord,
  CreateCourseSlotInput,
  CreateSkillCardInput,
  CreateTaskInput,
  DailyScheduleResponse,
  GenerateSkillInput,
  GenerateSkillResponse,
  ImportCourseImageInput,
  ImportCoursesResult,
  ImportCourseUrlInput,
  RotateBridgeTokenResponse,
  SkillCard,
  TaskRecord,
  UpdateBridgeConfigInput,
  UpdateSkillCardInput,
  UpdateTaskInput,
} from "@shared/index";

async function callApi<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    ...init,
    headers: {
      "Content-Type": "application/json",
      ...(init?.headers ?? {}),
    },
    cache: "no-store",
  });
  const body = (await res.json()) as ApiResponse<T>;
  if (!body.ok) {
    throw new Error(body.error?.message || `请求失败 (${res.status})`);
  }
  return body.data;
}

export type DeletedTask = Pick<TaskRecord, "id" | "title" | "plannedDate"> & {
  deletedAt: string;
  restoreUntil: string;
};
export type WebhookStatus = { enabled: boolean; url: string; since: string | null };
export type WebhookSettings = { enabled: true; url: string; signingKey: string; retryPending: boolean }
  | { enabled: false };

export const v02Api = {
  // Courses
  listCourses: () => callApi<CourseSlotRecord[]>("/api/courses"),
  createCourse: (input: CreateCourseSlotInput) =>
    callApi<CourseSlotRecord>("/api/courses", {
      method: "POST",
      body: JSON.stringify(input),
    }),
  deleteCourse: (id: string) =>
    callApi<{ deletedId: string }>(`/api/courses/${id}`, { method: "DELETE" }),
  clearCourses: () =>
    callApi<{ deletedCount: number }>("/api/courses", { method: "DELETE" }),
  importCoursesUrl: (input: ImportCourseUrlInput) =>
    callApi<ImportCoursesResult>("/api/courses/import-url", {
      method: "POST",
      body: JSON.stringify(input),
    }),
  importCoursesImage: (input: ImportCourseImageInput) =>
    callApi<ImportCoursesResult>("/api/courses/import-image", {
      method: "POST",
      body: JSON.stringify(input),
    }),

  // Tasks & Smart Daily Schedule
  listTasks: (date?: string) =>
    callApi<TaskRecord[]>(date ? `/api/tasks?date=${encodeURIComponent(date)}` : "/api/tasks"),
  createTask: (input: CreateTaskInput) =>
    callApi<TaskRecord>("/api/tasks", {
      method: "POST",
      body: JSON.stringify(input),
    }),
  updateTask: (id: string, input: UpdateTaskInput) =>
    callApi<TaskRecord>(`/api/tasks/${id}`, {
      method: "PATCH",
      body: JSON.stringify(input),
    }),
  recordFocus: (id: string, input: { startedAt: number; minutes: number }) =>
    callApi<TaskRecord>(`/api/tasks/${encodeURIComponent(id)}/focus`, {
      method: "POST",
      body: JSON.stringify(input),
    }),
  deleteTask: (id: string) =>
    callApi<{ deletedId: string }>(`/api/tasks/${id}`, { method: "DELETE" }),
  reorderTasks: (date: string, orderedTaskIds: string[]) =>
    callApi<DailyScheduleResponse>("/api/tasks/reorder", {
      method: "POST",
      body: JSON.stringify({ date, orderedTaskIds }),
    }),
  getDailySchedule: (date: string) =>
    callApi<DailyScheduleResponse>(`/api/schedule/daily?date=${encodeURIComponent(date)}`),

  // Personal Agent Bidirectional Bridge (小豆 / Muse)
  getBridgeConfig: () => callApi<BridgeConfig>("/api/bridge/config"),
  webhook: () => callApi<WebhookStatus>("/api/bridge/webhook"),
  setWebhook: (settings: WebhookSettings) => callApi<WebhookStatus>("/api/bridge/webhook", {
    method: "PATCH", body: JSON.stringify(settings),
  }),
  listDeletedTasks: () => callApi<{ tasks: DeletedTask[] }>("/api/bridge/tasks/deleted"),
  restoreTask: (id: string) => callApi<{ task: TaskRecord }>(`/api/bridge/tasks/${id}/restore`, { method: "POST" }),
  updateBridgeConfig: (input: UpdateBridgeConfigInput) =>
    callApi<BridgeConfig>("/api/bridge/config", {
      method: "PATCH",
      body: JSON.stringify(input),
    }),
  rotateBridgeToken: () =>
    callApi<RotateBridgeTokenResponse>("/api/bridge/token/rotate", {
      method: "POST",
    }),
  bridgeIngest: (input: BridgeIngestInput) =>
    callApi<BridgeIngestResponse>("/api/bridge/ingest", {
      method: "POST",
      body: JSON.stringify(input),
    }),
  bridgeNow: (date?: string) =>
    callApi<BridgeNowResponse>(
      date ? `/api/bridge/now?date=${encodeURIComponent(date)}` : "/api/bridge/now"
    ),
  getBridgeReminders: (date: string) =>
    callApi<BridgeRemindersResponse>(
      `/api/bridge/reminders?date=${encodeURIComponent(date)}&format=json`
    ),
  dispatchBridgeNotify: (input: BridgeNotifyInput) =>
    callApi<BridgeNotifyResponse>("/api/bridge/notify", {
      method: "POST",
      body: JSON.stringify(input),
    }),

  // Lightweight Skill Auto-Summary
  listSkills: () => callApi<SkillCard[]>("/api/skills"),
  generateSkill: (input: GenerateSkillInput) =>
    callApi<GenerateSkillResponse>("/api/skills/generate", {
      method: "POST",
      body: JSON.stringify(input),
    }),
  createSkill: (input: CreateSkillCardInput) =>
    callApi<SkillCard>("/api/skills", {
      method: "POST",
      body: JSON.stringify(input),
    }),
  updateSkill: (id: string, input: UpdateSkillCardInput) =>
    callApi<SkillCard>(`/api/skills/${id}`, {
      method: "PATCH",
      body: JSON.stringify(input),
    }),
  deleteSkill: (id: string) =>
    callApi<{ deletedId: string }>(`/api/skills/${id}`, { method: "DELETE" }),
};
