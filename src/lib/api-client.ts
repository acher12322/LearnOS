"use client";

import type {
  ApiResponse,
  AuthMeResponse,
  CourseSlotRecord,
  CreateGoalInput,
  CreateLearningDomainInput,
  Goal,
  GoalTreeNode,
  LearningDomain,
  SeedDemoResponse,
  TaskRecord,
  UpdateGoalInput,
  UpdateLearningDomainInput,
  UpdateUserProfileInput,
  UserProfile,
} from "@shared/index";
import { previewStore } from "./demo-store";

export type BackendMode = "live" | "preview";

class ApiNotReadyError extends Error {
  constructor() {
    super("API_NOT_READY");
  }
}

export class UnauthorizedApiError extends Error {
  constructor(message = "请先登录 LearnOS") {
    super(message);
  }
}

async function fetchContract<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    ...init,
    headers: {
      "Content-Type": "application/json",
      ...(init?.headers ?? {}),
    },
    cache: "no-store",
  });

  // 404 with non-JSON body means the backend route handler is not created yet
  const contentType = res.headers.get("content-type") ?? "";
  if (res.status === 404 && !contentType.includes("application/json")) {
    throw new ApiNotReadyError();
  }

  let body: ApiResponse<T>;
  try {
    body = (await res.json()) as ApiResponse<T>;
  } catch {
    if (res.status === 404) throw new ApiNotReadyError();
    throw new Error(`服务端响应异常 (${res.status})`);
  }

  if (!body.ok) {
    if (res.status === 401 || body.error?.code === "UNAUTHORIZED") {
      throw new UnauthorizedApiError(body.error?.message);
    }
    throw new Error(body.error?.message || `请求失败 (${res.status})`);
  }
  return body.data;
}

export const learnOsApi = {
  async bootstrap(): Promise<{
    mode: BackendMode;
    auth: AuthMeResponse;
    domains: LearningDomain[];
    goalsTree: GoalTreeNode[];
    courses: CourseSlotRecord[];
    tasks: TaskRecord[];
  }> {
    try {
      const data = await fetchContract<{
        auth: AuthMeResponse;
        domains: LearningDomain[];
        goalsTree: GoalTreeNode[];
        courses: CourseSlotRecord[];
        tasks: TaskRecord[];
      }>("/api/bootstrap");
      return { mode: "live", ...data };
    } catch (err) {
      if (err instanceof ApiNotReadyError) {
        return {
          mode: "preview",
          auth: previewStore.getAuthMe(),
          domains: previewStore.getDomains(),
          goalsTree: previewStore.getGoals(true) as GoalTreeNode[],
          courses: [],
          tasks: [],
        };
      }
      throw err;
    }
  },

  async updateProfile(mode: BackendMode, input: UpdateUserProfileInput): Promise<UserProfile> {
    if (mode === "preview") return previewStore.updateProfile(input);
    return fetchContract<UserProfile>("/api/profile", {
      method: "PATCH",
      body: JSON.stringify(input),
    });
  },

  async listDomains(mode: BackendMode): Promise<LearningDomain[]> {
    if (mode === "preview") return previewStore.getDomains();
    return fetchContract<LearningDomain[]>("/api/domains");
  },

  async createDomain(mode: BackendMode, input: CreateLearningDomainInput): Promise<LearningDomain> {
    if (mode === "preview") return previewStore.createDomain(input);
    return fetchContract<LearningDomain>("/api/domains", {
      method: "POST",
      body: JSON.stringify(input),
    });
  },

  async updateDomain(
    mode: BackendMode,
    id: string,
    input: UpdateLearningDomainInput
  ): Promise<LearningDomain> {
    if (mode === "preview") return previewStore.updateDomain(id, input);
    return fetchContract<LearningDomain>(`/api/domains/${id}`, {
      method: "PATCH",
      body: JSON.stringify(input),
    });
  },

  async deleteDomain(mode: BackendMode, id: string): Promise<{ deletedId: string }> {
    if (mode === "preview") return previewStore.deleteDomain(id);
    return fetchContract<{ deletedId: string }>(`/api/domains/${id}`, {
      method: "DELETE",
    });
  },

  async listGoalsTree(mode: BackendMode): Promise<GoalTreeNode[]> {
    if (mode === "preview") return previewStore.getGoals(true) as GoalTreeNode[];
    return fetchContract<GoalTreeNode[]>("/api/goals?tree=true");
  },

  async createGoal(mode: BackendMode, input: CreateGoalInput): Promise<Goal> {
    if (mode === "preview") return previewStore.createGoal(input);
    return fetchContract<Goal>("/api/goals", {
      method: "POST",
      body: JSON.stringify(input),
    });
  },

  async updateGoal(mode: BackendMode, id: string, input: UpdateGoalInput): Promise<Goal> {
    if (mode === "preview") return previewStore.updateGoal(id, input);
    return fetchContract<Goal>(`/api/goals/${id}`, {
      method: "PATCH",
      body: JSON.stringify(input),
    });
  },

  async deleteGoal(mode: BackendMode, id: string): Promise<{ deletedId: string }> {
    if (mode === "preview") return previewStore.deleteGoal(id);
    return fetchContract<{ deletedId: string }>(`/api/goals/${id}`, {
      method: "DELETE",
    });
  },

  async seedDemo(mode: BackendMode): Promise<SeedDemoResponse> {
    if (mode === "preview") return previewStore.seedDemo();
    return fetchContract<SeedDemoResponse>("/api/seed/demo", {
      method: "POST",
    });
  },
};
