import { createServerClient, type CookieMethodsServer } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";

export async function middleware(request: NextRequest) {
  if ((process.env.AUTH_MODE?.trim() || "local") !== "supabase") {
    return NextResponse.next();
  }

  // Skip Supabase work completely if the visitor has no Supabase auth cookie yet
  const allCookies = request.cookies.getAll();
  const hasSupabaseCookie = allCookies.some((c) => c.name.includes("-auth-token"));
  if (!hasSupabaseCookie) {
    return NextResponse.next();
  }

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key) {
    return NextResponse.next();
  }

  let response = NextResponse.next({ request });

  const cookies: CookieMethodsServer = {
    getAll() {
      return request.cookies.getAll();
    },
    setAll(cookiesToSet) {
      for (const { name, value } of cookiesToSet) {
        request.cookies.set(name, value);
      }
      response = NextResponse.next({ request });
      for (const { name, value, options } of cookiesToSet) {
        response.cookies.set(name, value, options);
      }
    },
  };

  const supabase = createServerClient(url, key, { cookies });

  // Fast local JWKS check first: only hit remote Auth server when token is missing/near expiry
  if (typeof supabase.auth.getClaims === "function") {
    const { data: claimsData, error } = await supabase.auth.getClaims();
    const exp = (claimsData?.claims as { exp?: number } | undefined)?.exp;
    const nowSec = Math.floor(Date.now() / 1000);
    if (!error && typeof exp === "number" && exp > nowSec + 120) {
      return response;
    }
  }

  await supabase.auth.getUser();
  return response;
}

export const config = {
  matcher: [
    // Never run page middleware on /api/* (API routes verify auth once in currentUser)
    "/((?!api/|_next/static|_next/image|favicon.ico|manifest.json|sw.js|icon-.*\\.png|apple-touch-icon\\.png).*)",
  ],
};
