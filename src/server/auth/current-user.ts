import {
  createServerClient,
  parseCookieHeader,
  serializeCookieHeader,
  type CookieMethodsServer,
} from "@supabase/ssr";
import { AuthMeResponseSchema, type AuthMeResponse } from "@shared/index";
import { RequestError } from "@server/services/errors";

type Identity = Pick<AuthMeResponse, "authMode" | "user">;
const userSchema = AuthMeResponseSchema.shape.user;
const unauthorized = () => new RequestError("UNAUTHORIZED", "请先登录 LearnOS");

export async function currentUser(request: Request, headers: Headers): Promise<Identity> {
  const mode = process.env.AUTH_MODE?.trim() || "local";
  if (mode === "local") {
    const result = userSchema.safeParse({
      id: process.env.LOCAL_DEV_USER_ID?.trim().toLowerCase() || "00000000-0000-4000-8000-000000000001",
      email: process.env.LOCAL_DEV_USER_EMAIL?.trim() || "learner@learnos.local",
    });
    if (!result.success) throw new Error("Invalid local identity configuration");
    return { authMode: mode, user: result.data };
  }
  if (mode !== "supabase") throw new Error("Invalid AUTH_MODE");

  const cookie = request.headers.get("cookie");
  if (!cookie) throw unauthorized();
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key) throw new Error("Missing Supabase configuration");

  const jar = new Map(parseCookieHeader(cookie).map(({ name, value }) => [name, value ?? ""]));
  const cookies: CookieMethodsServer = {
    getAll: () => Array.from(jar, ([name, value]) => ({ name, value })),
    setAll(changes) {
      for (const { name, value, options } of changes) {
        jar.set(name, value);
        headers.append("Set-Cookie", serializeCookieHeader(name, value, options));
      }
    },
  };
  const supabase = createServerClient(url, key, { cookies });

  // Fast path: verify asymmetric ES256/RS256 JWT locally via Supabase JWKS (0 auth network roundtrips
  // once JWKS is cached in the warm server instance). Falls back to getUser() when the token is
  // near expiry, symmetric/opaque, or needs cookie refresh.
  if (typeof supabase.auth.getClaims === "function") {
    const { data: claimsData, error: claimsError } = await supabase.auth.getClaims();
    const claims = claimsData?.claims as
      | { sub?: string; email?: string; role?: string; exp?: number }
      | undefined;
    const headerAlg = claimsData?.header?.alg;
    const nowSec = Math.floor(Date.now() / 1000);
    if (
      !claimsError &&
      headerAlg &&
      headerAlg !== "HS256" &&
      claims?.role === "authenticated" &&
      typeof claims.exp === "number" &&
      claims.exp > nowSec + 60
    ) {
      const fastUser = userSchema.safeParse({ id: claims.sub, email: claims.email });
      if (fastUser.success) {
        return { authMode: mode, user: fastUser.data };
      }
    }
  }

  // Fallback / refresh path: verify with Supabase Auth server and propagate refreshed cookies.
  const { data, error } = await supabase.auth.getUser();
  const result = userSchema.safeParse(data.user);
  if (error || !result.success) throw unauthorized();
  return { authMode: mode, user: result.data };
}
