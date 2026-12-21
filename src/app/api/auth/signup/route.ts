import { z } from "zod";
import { errorResponse, okResponse } from "@shared/index";
import { mapAuthError } from "@server/auth/auth-errors";
import {
  applyCookies,
  createSupabaseRequestClient,
  emailConfirmationMode,
  getAuthMode,
  getRequestOrigin,
  isSameOriginRequest,
  privateJsonHeaders,
} from "@server/auth/supabase-route";

const SignupPayloadSchema = z.object({
  email: z.string().trim().email("请输入有效的邮箱地址"),
  password: z
    .string()
    .min(8, "密码至少需要 8 位")
    .max(72, "密码长度不能超过 72 位"),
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
  const parsed = SignupPayloadSchema.safeParse(payload);
  if (!parsed.success) {
    return Response.json(
      errorResponse("VALIDATION_ERROR", parsed.error.issues[0]?.message ?? "请输入有效的邮箱和密码"),
      { status: 400, headers }
    );
  }

  const email = parsed.data.email.toLowerCase();
  try {
    const { data, error } = await client.supabase.auth.signUp({
      email,
      password: parsed.data.password,
      options: {
        // Email confirmation links land on our own callback route, which exchanges
        // the code for a session and writes the auth cookies on this domain.
        emailRedirectTo: `${getRequestOrigin(request)}/api/auth/callback`,
      },
    });
    if (error || !data.user) {
      return Response.json(errorResponse("BAD_REQUEST", mapAuthError(error)), {
        status: 400,
        headers,
      });
    }
    const flow = emailConfirmationMode();
    if (!data.session && flow === "off") {
      return Response.json(errorResponse("BAD_REQUEST", "注册后未能自动登录，请尝试登录或联系管理员确认账号状态。"), {
        status: 409, headers,
      });
    }
    if (data.session && flow === "on") {
      return Response.json(errorResponse("INTERNAL_ERROR", "注册设置尚未同步，请联系管理员。"), {
        status: 503, headers,
      });
    }
    applyCookies(headers, client.getCookies());
    return Response.json(
      okResponse({
        localMode: false as const,
        session: Boolean(data.session),
        needsEmailConfirmation: !data.session,
        user: data.user.email ? { id: data.user.id, email: data.user.email } : null,
      }),
      { headers }
    );
  } catch (error) {
    console.error("LearnOS auth signup failed", error instanceof Error ? error.name : "Unknown");
    return Response.json(errorResponse("INTERNAL_ERROR", mapAuthError(error)), {
      status: 503,
      headers,
    });
  }
}
