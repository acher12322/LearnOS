"use client";

import {
  CreateGoalSchema,
  CreateLearningDomainSchema,
  DEFAULT_PRD_DOMAINS,
  UpdateGoalSchema,
  UpdateLearningDomainSchema,
  UpdateUserProfileSchema,
  isValidGoalHierarchy,
  type AuthMeResponse,
  type CreateGoalInput,
  type CreateLearningDomainInput,
  type Goal,
  type GoalTreeNode,
  type LearningDomain,
  type SeedDemoResponse,
  type UpdateGoalInput,
  type UpdateLearningDomainInput,
  type UpdateUserProfileInput,
  type UserProfile,
} from "@shared/index";

const STORAGE_KEY = "learnos_v01_preview_state_v1";
const DEMO_USER_ID = "00000000-0000-4000-8000-000000000001";
const DEMO_EMAIL = "learner@learnos.local";

interface PreviewDbState {
  profile: UserProfile;
  domains: LearningDomain[];
  goals: Goal[];
}

function nowIso(): string {
  return new Date().toISOString();
}

function genUuid(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === "x" ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

function createInitialState(): PreviewDbState {
  const ts = nowIso();
  const profile: UserProfile = {
    id: DEMO_USER_ID,
    email: DEMO_EMAIL,
    displayName: "示例学习者",
    bio: "用于体验本地预览的虚构资料",
    careerPaths: [],
    weekdayAvailableMinutes: 210,
    weekendAvailableMinutes: 360,
    focusDefaultMinutes: 45,
    supervisionConfig: {
      dailyConfirmTime: "08:30",
      eveningReviewTime: "22:00",
      deferWarningThreshold: 2,
      deferHardReviewThreshold: 3,
      requireEvidenceForCompletion: true,
    },
    createdAt: ts,
    updatedAt: ts,
  };

  const domainIds = [
    "00000000-0000-4000-8000-000000000101",
    "00000000-0000-4000-8000-000000000102",
    "00000000-0000-4000-8000-000000000103",
    "00000000-0000-4000-8000-000000000104",
    "00000000-0000-4000-8000-000000000105",
    "00000000-0000-4000-8000-000000000106",
  ];

  const domains: LearningDomain[] = DEFAULT_PRD_DOMAINS.map((d, i) => ({
    id: domainIds[i],
    userId: DEMO_USER_ID,
    name: d.name,
    description: d.description,
    priority: d.priority,
    colorToken: d.colorToken,
    isActive: true,
    sortOrder: i,
    createdAt: ts,
    updatedAt: ts,
  }));

  const goals: Goal[] = [{
    id: "00000000-0000-4000-8000-000000000201",
    userId: DEMO_USER_ID,
    domainId: domains[0].id,
    parentId: null,
    level: "week",
    title: "示例目标 · 完成读书分享",
    expectedOutcome: "写一页读书笔记并向同学分享",
    acceptanceCriteria: ["用自己的话总结三个要点"],
    targetDate: null,
    progressPct: 0,
    linkedProjectId: null,
    status: "active",
    createdAt: ts,
    updatedAt: ts,
  }];

  return { profile, domains, goals };
}

function loadState(): PreviewDbState {
  if (typeof window === "undefined") {
    return createInitialState();
  }
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      const init = createInitialState();
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(init));
      return init;
    }
    return JSON.parse(raw) as PreviewDbState;
  } catch {
    return createInitialState();
  }
}

function saveState(next: PreviewDbState): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  } catch {
    // Ignore storage quota errors in preview mode
  }
}

export function buildGoalTree(goals: Goal[]): GoalTreeNode[] {
  const map = new Map<string, GoalTreeNode>();
  for (const g of goals) {
    map.set(g.id, { ...g, children: [] });
  }
  const roots: GoalTreeNode[] = [];
  for (const node of map.values()) {
    if (node.parentId && map.has(node.parentId)) {
      map.get(node.parentId)!.children.push(node);
    } else {
      roots.push(node);
    }
  }
  return roots;
}

export const previewStore = {
  getAuthMe(): AuthMeResponse {
    const s = loadState();
    return {
      authMode: "local",
      user: { id: s.profile.id, email: s.profile.email },
      profile: s.profile,
    };
  },

  getProfile(): UserProfile {
    return loadState().profile;
  },

  updateProfile(input: UpdateUserProfileInput): UserProfile {
    const parsed = UpdateUserProfileSchema.parse(input);
    const s = loadState();
    const updated: UserProfile = {
      ...s.profile,
      ...parsed,
      supervisionConfig: {
        ...s.profile.supervisionConfig,
        ...(parsed.supervisionConfig ?? {}),
      },
      updatedAt: nowIso(),
    };
    saveState({ ...s, profile: updated });
    return updated;
  },

  getDomains(): LearningDomain[] {
    const s = loadState();
    return [...s.domains].sort((a, b) => b.priority - a.priority || a.sortOrder - b.sortOrder);
  },

  createDomain(input: CreateLearningDomainInput): LearningDomain {
    const parsed = CreateLearningDomainSchema.parse(input);
    const s = loadState();
    const ts = nowIso();
    const domain: LearningDomain = {
      id: genUuid(),
      userId: s.profile.id,
      name: parsed.name,
      description: parsed.description ?? "",
      priority: parsed.priority ?? 3,
      colorToken: parsed.colorToken ?? "teal",
      isActive: true,
      sortOrder: parsed.sortOrder ?? s.domains.length,
      createdAt: ts,
      updatedAt: ts,
    };
    saveState({ ...s, domains: [...s.domains, domain] });
    return domain;
  },

  updateDomain(id: string, input: UpdateLearningDomainInput): LearningDomain {
    const parsed = UpdateLearningDomainSchema.parse(input);
    const s = loadState();
    const idx = s.domains.findIndex((d) => d.id === id);
    if (idx === -1) throw new Error("学习方向不存在");
    const updated: LearningDomain = {
      ...s.domains[idx],
      ...parsed,
      updatedAt: nowIso(),
    };
    const nextDomains = [...s.domains];
    nextDomains[idx] = updated;
    saveState({ ...s, domains: nextDomains });
    return updated;
  },

  deleteDomain(id: string): { deletedId: string } {
    const s = loadState();
    const hasGoals = s.goals.some((g) => g.domainId === id);
    if (hasGoals) {
      throw new Error("该学习方向下仍有关联目标，请先转移/删除目标或仅将其设为暂停");
    }
    saveState({ ...s, domains: s.domains.filter((d) => d.id !== id) });
    return { deletedId: id };
  },

  getGoals(tree = true): GoalTreeNode[] | Goal[] {
    const s = loadState();
    return tree ? buildGoalTree(s.goals) : s.goals;
  },

  createGoal(input: CreateGoalInput): Goal {
    const parsed = CreateGoalSchema.parse(input);
    const s = loadState();
    if (parsed.parentId) {
      const parent = s.goals.find((g) => g.id === parsed.parentId);
      if (!parent) throw new Error("父目标不存在");
      if (!isValidGoalHierarchy(parent.level, parsed.level)) {
        throw new Error("子目标层级必须严格低于父目标层级");
      }
    }
    const ts = nowIso();
    const goal: Goal = {
      id: genUuid(),
      userId: s.profile.id,
      domainId: parsed.domainId,
      parentId: parsed.parentId ?? null,
      level: parsed.level,
      title: parsed.title,
      expectedOutcome: parsed.expectedOutcome ?? "",
      acceptanceCriteria: parsed.acceptanceCriteria ?? [],
      targetDate: parsed.targetDate ?? null,
      progressPct: parsed.progressPct ?? 0,
      linkedProjectId: parsed.linkedProjectId ?? null,
      status: parsed.status ?? "active",
      createdAt: ts,
      updatedAt: ts,
    };
    saveState({ ...s, goals: [...s.goals, goal] });
    return goal;
  },

  updateGoal(id: string, input: UpdateGoalInput): Goal {
    const parsed = UpdateGoalSchema.parse(input);
    const s = loadState();
    const idx = s.goals.findIndex((g) => g.id === id);
    if (idx === -1) throw new Error("目标不存在");
    const current = s.goals[idx];
    const nextLevel = parsed.level ?? current.level;
    const nextParentId = parsed.parentId !== undefined ? parsed.parentId : current.parentId;
    if (nextParentId) {
      if (nextParentId === id) throw new Error("目标不能将自己设为父目标");
      const parent = s.goals.find((g) => g.id === nextParentId);
      if (!parent) throw new Error("父目标不存在");
      if (!isValidGoalHierarchy(parent.level, nextLevel)) {
        throw new Error("子目标层级必须严格低于父目标层级");
      }
    }
    const updated: Goal = {
      ...current,
      ...parsed,
      updatedAt: nowIso(),
    };
    const nextGoals = [...s.goals];
    nextGoals[idx] = updated;
    saveState({ ...s, goals: nextGoals });
    return updated;
  },

  deleteGoal(id: string): { deletedId: string } {
    const s = loadState();
    const hasChildren = s.goals.some((g) => g.parentId === id);
    if (hasChildren) {
      throw new Error("该目标下存在子目标，请先删除或重新挂接子目标");
    }
    saveState({ ...s, goals: s.goals.filter((g) => g.id !== id) });
    return { deletedId: id };
  },

  seedDemo(): SeedDemoResponse {
    const fresh = createInitialState();
    saveState(fresh);
    return {
      domainsCount: fresh.domains.length,
      goalsCount: fresh.goals.length,
      alreadySeeded: false,
    };
  },
};
