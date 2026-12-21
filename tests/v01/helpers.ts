import { randomUUID } from "node:crypto";
import { and, eq, ne } from "drizzle-orm";
import { expect, vi } from "vitest";
import { z } from "zod";
import {
  ApiErrorPayloadSchema,
  GoalSchema,
  LearningDomainSchema,
  type ApiErrorCode,
  type GoalTreeNode,
} from "@shared/index";
import { getDb } from "@server/db/client";
import { auditLogs } from "@server/db/schema";
import * as domains from "@/app/api/domains/route";
import * as domain from "@/app/api/domains/[id]/route";
import * as goals from "@/app/api/goals/route";
import * as goal from "@/app/api/goals/[id]/route";
import * as profile from "@/app/api/profile/route";
import * as me from "@/app/api/auth/me/route";
import * as seed from "@/app/api/seed/demo/route";

export function localUser(id: string = randomUUID(), email = "test@learnos.local") {
  vi.stubEnv("AUTH_MODE", "local");
  vi.stubEnv("LOCAL_DEV_USER_ID", id);
  vi.stubEnv("LOCAL_DEV_USER_EMAIL", email);
  return id;
}

function request(path: string, method = "GET", body?: unknown) {
  return new Request("http://localhost/api/" + path, {
    method,
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

const route = (id: string) => ({ params: Promise.resolve({ id }) });

export const api = {
  me: (req = request("auth/me")) => me.GET(req),
  profile: () => profile.GET(request("profile")),
  updateProfile: (body: unknown) => profile.PATCH(request("profile", "PATCH", body)),
  domains: () => domains.GET(request("domains")),
  createDomain: (body: unknown) => domains.POST(request("domains", "POST", body)),
  updateDomain: (id: string, body: unknown) =>
    domain.PATCH(request("domains/" + id, "PATCH", body), route(id)),
  deleteDomain: (id: string) => domain.DELETE(request("domains/" + id, "DELETE"), route(id)),
  goals: (query = "") => goals.GET(request("goals" + query)),
  createGoal: (body: unknown) => goals.POST(request("goals", "POST", body)),
  updateGoal: (id: string, body: unknown) =>
    goal.PATCH(request("goals/" + id, "PATCH", body), route(id)),
  deleteGoal: (id: string) => goal.DELETE(request("goals/" + id, "DELETE"), route(id)),
  seed: () => seed.POST(request("seed/demo", "POST")),
};

const treeNode: z.ZodType<GoalTreeNode, z.ZodTypeDef, unknown> = z.lazy(() =>
  GoalSchema.extend({ children: z.array(treeNode) })
);
export const tree = z.array(treeNode);
export const deletion = z.object({ deletedId: z.string().uuid() });

export async function success<S extends z.ZodTypeAny>(
  response: Promise<Response>, schema: S, status = 200
): Promise<z.output<S>> {
  const res = await response;
  const json = await res.json();
  expect(res.status, JSON.stringify(json)).toBe(status);
  expect(res.headers.get("cache-control")).toContain("no-store");
  const data = schema.parse(json.data);
  expect(json).toStrictEqual({ ok: true, data });
  return data;
}

export async function failure(response: Promise<Response>, status: number, code: ApiErrorCode) {
  const res = await response;
  const json = await res.json();
  expect(res.status, JSON.stringify(json)).toBe(status);
  expect(json).toStrictEqual({ ok: false, error: ApiErrorPayloadSchema.parse(json.error) });
  expect(json.error.code).toBe(code);
  expect(json.error.message).toBeTruthy();
}

export const addDomain = (body: unknown = { name: "医学科研" }) =>
  success(api.createDomain(body), LearningDomainSchema, 201);
export const addGoal = (body: unknown) => success(api.createGoal(body), GoalSchema, 201);

export async function history(userId: string) {
  const db = await getDb();
  // V0.1 assertions concern business changes. Infrastructure records are checked by the Bridge tests.
  return db.select().from(auditLogs).where(and(eq(auditLogs.userId, userId),
    ne(auditLogs.action, "provision"), ne(auditLogs.entityType, "bridge_event"),
    ne(auditLogs.entityType, "bridge_receipt"))).orderBy(auditLogs.createdAt);
}
