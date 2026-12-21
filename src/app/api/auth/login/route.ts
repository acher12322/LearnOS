import { z } from "zod";
import { errorResponse, okResponse } from "@shared/index";
import { mapAuthError } from "@server/auth/auth-errors";
import {
  applyCookies,
  createSupabaseRequestClient,
  getAuthMode,
  isSameOriginRequest,
  privateJsonHeaders,
} from "@server/auth/supabase-route";

const LoginPayloadSchema = z.object({
  email: z.string().trim().email("请输入有效的邮箱地址"),
  password: z.string().min(1, "请输入密码"),
});

export async function POST(request: Request) {
  const headers = privateJsonHeaders();
  if (!isSameOriginRequest(request)) {
    return Response.json(errorResponse("FORBIDDEN", "请求来源不受信任"), { status: 403, headers });
  }
  if (getAuthMode() !== "supabase") {
    return Response.json(okResponse({ localMode: true as const }), { headers });
  }
  const client = createSupabaseRequestClient(request);
  if (!client) {
    return Response.json(errorResponse("INTERNAL_ERROR", "服务端尚未配置 Supabase 认证"), {
      status: 500,
      headers,
    });
  }

  let payload: unknown;
  try {
    payload = await request.json();
  } catch {
    return Response.json(errorResponse("VALIDATION_ERROR", "请求体必须是有效的 JSON"), {
      status: 400,
      headers,
    });
  }
  const parsed = LoginPayloadSchema.safeParse(payload);
  if (!parsed.success) {
    return Response.json(
      errorResponse("VALIDATION_ERROR", parsed.error.issues[0]?.message ?? "请输入有效的邮箱和密码"),
      { status: 400, headers }
    );
  }

  try {
    const { data, error } = await client.supabase.auth.signInWithPassword({
      email: parsed.data.email.toLowerCase(),
      password: parsed.data.password,
    });
    if (error || !data.session || !data.user) {
      return Response.json(errorResponse("UNAUTHORIZED", mapAuthError(error)), {
        status: 401,
        headers,
      });
    }
    applyCookies(headers, client.getCookies());
    return Response.json(
      okResponse({
        localMode: false as const,
        user: { id: data.user.id, email: data.user.email ?? parsed.data.email },
      }),
      { headers }
    );
  } catch (error) {
    console.error("LearnOS auth login failed", error instanceof Error ? error.name : "Unknown");
    return Response.json(errorResponse("INTERNAL_ERROR", mapAuthError(error)), {
      status: 503,
      headers,
    });
  }
}
