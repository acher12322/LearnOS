import { ZodError } from "zod";
import { errorResponse, okResponse, type AuthMeResponse } from "@shared/index";
import { currentUser } from "./auth/current-user";
import { getDb } from "./db/client";
import { resolveUserIdByBridgeToken } from "./services/bridge";
import { RequestError } from "./services/errors";
import { ensureProfile } from "./services/profile";
import type { UserDb } from "./services/write";
import { checkInput, digest } from "./services/journal";

export type IdContext = { params: Promise<{ id: string }> };
type ApiContext = UserDb & { auth: AuthMeResponse };

export async function readJson(request: Request): Promise<unknown> {
  try {
    const value: unknown = await request.json();
    checkInput(value);
    return value;
  } catch (error) {
    if (error instanceof RequestError) throw error;
    throw new RequestError("VALIDATION_ERROR", "请求体必须是有效的 JSON");
  }
}

export function handleApiError(error: unknown, headers: Headers): Response {
  if (error instanceof ZodError) {
    const body = errorResponse("VALIDATION_ERROR", "请求参数校验失败", error.issues);
    return Response.json(body, { status: 400, headers });
  }
  if (error instanceof RequestError) {
    return Response.json(errorResponse(error.code, error.message), {
      status: error.status,
      headers,
    });
  }
  const code = error instanceof Error && "code" in error ? error.code : undefined;
  if (code === "23503" || code === "23505") {
    return Response.json(errorResponse("CONFLICT", "记录重复或仍有关联数据"), {
      status: 409,
      headers,
    });
  }
  if (code === "22003" || code === "22008" || code === "22021") {
    return Response.json(errorResponse("VALIDATION_ERROR", "字段超出允许范围"), {
      status: 400,
      headers,
    });
  }
  console.error("LearnOS API error", error instanceof Error ? error.name : "Unknown", code);
  return Response.json(errorResponse("INTERNAL_ERROR", "服务器暂时无法处理请求"), {
    status: 500,
    headers,
  });
}

export async function api<T>(
  request: Request,
  handle: (ctx: ApiContext) => T | Promise<T>,
  status: 200 | 201 = 200
): Promise<Response> {
  const headers = new Headers({ "Cache-Control": "private, no-store" });
  try {
    const identity = await currentUser(request, headers);
    const db = await getDb();
    const profile = await ensureProfile(db, identity.user);
    const data = await handle({ db, userId: profile.id, auth: { ...identity, profile } });
    return Response.json(okResponse(data), { status, headers });
  } catch (error) {
    return handleApiError(error, headers);
  }
}

export async function requireBridgeToken(request: Request, channel: "mcp" | "bridge"): Promise<UserDb> {
  const token = request.headers.get("authorization")?.match(/^Bearer\s+([^\s]+)$/i)?.[1];
  if (!token || token.length > 512) throw new RequestError("UNAUTHORIZED", "请使用 Bridge Bearer Token");
  const db = await getDb();
  const userId = await resolveUserIdByBridgeToken(db, token);
  if (!userId) throw new RequestError("UNAUTHORIZED", "无效的 Personal Agent Bridge Token");
  // bridge_configs.user_id is a foreign key to user_profiles.
  return { db, userId, operator: channel + ":" + digest(token).slice(0, 12) };
}

export async function resolveBridgeRequest(request: Request, headers: Headers): Promise<UserDb> {
  if (request.headers.has("authorization")) return requireBridgeToken(request, "bridge");
  const identity = await currentUser(request, headers);
  const db = await getDb();
  const profile = await ensureProfile(db, identity.user);
  return { db, userId: profile.id };
}

/**
 * Dual-auth API wrapper for Personal Agent Bridge endpoints:
 * Accepts `Authorization: Bearer <bridge-token>` OR falls back to normal browser session.
 */
export async function bridgeApi<T>(
  request: Request,
  handle: (ctx: UserDb) => T | Promise<T>,
  status: 200 | 201 = 200
): Promise<Response> {
  const headers = new Headers({ "Cache-Control": "private, no-store" });
  try {
    const ctx = await resolveBridgeRequest(request, headers);
    const data = await handle(ctx);
    return Response.json(okResponse(data), { status, headers });
  } catch (error) {
    return handleApiError(error, headers);
  }
}
