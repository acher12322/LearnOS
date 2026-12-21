import { errorResponse, okResponse } from "@shared/index";
import {
  applyCookies,
  buildClearedAuthCookies,
  createSupabaseRequestClient,
  isSameOriginRequest,
  privateJsonHeaders,
} from "@server/auth/supabase-route";

export async function POST(request: Request) {
  const headers = privateJsonHeaders();
  if (!isSameOriginRequest(request)) {
    return Response.json(errorResponse("FORBIDDEN", "请求来源不受信任"), { status: 403, headers });
  }

  let revokedNames: Set<string> | undefined;
  const client = createSupabaseRequestClient(request);
  if (client) {
    try {
      // Revoke the refresh token on Supabase; failures (offline/blocked) must not
      // keep the browser signed in locally.
      await client.supabase.auth.signOut();
      const cookies = client.getCookies();
      applyCookies(headers, cookies);
      revokedNames = new Set(cookies.map((c) => c.name));
    } catch (error) {
      console.error("LearnOS auth logout failed", error instanceof Error ? error.name : "Unknown");
    }
  }

  applyCookies(headers, buildClearedAuthCookies(request, revokedNames));
  return Response.json(okResponse({ signedOut: true }), { headers });
}
