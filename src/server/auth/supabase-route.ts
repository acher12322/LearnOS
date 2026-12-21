import {
  createServerClient,
  parseCookieHeader,
  serializeCookieHeader,
  type CookieMethodsServer,
  type CookieOptions,
} from "@supabase/ssr";

export type LearnOSAuthMode = "local" | "supabase";

export interface PendingCookie {
  name: string;
  value: string;
  options: CookieOptions;
}

export interface SupabaseAuthConfig {
  url: string;
  key: string;
}

export function getAuthMode(): LearnOSAuthMode {
  return process.env.AUTH_MODE?.trim() === "supabase" ? "supabase" : "local";
}

export function getSupabaseAuthConfig(): SupabaseAuthConfig | null {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY?.trim();
  if (!url || !key) return null;
  return { url, key };
}

/**
 * Supabase client for Route Handlers. It reads the incoming cookie header and
 * records every cookie Supabase asks to write/refresh, so the route can attach
 * them to the response exactly like @supabase/ssr expects (same names, chunking
 * and options as the middleware and API auth verification).
 */
export function createSupabaseRequestClient(request: Request) {
  const config = getSupabaseAuthConfig();
  if (!config) return null;

  const jar = new Map(
    parseCookieHeader(request.headers.get("cookie") ?? "").map(({ name, value }) => [name, value ?? ""])
  );
  const pending = new Map<string, PendingCookie>();

  const cookies: CookieMethodsServer = {
    getAll: () => Array.from(jar, ([name, value]) => ({ name, value })),
    setAll: (changes) => {
      for (const change of changes) {
        jar.set(change.name, change.value);
        pending.set(change.name, {
          name: change.name,
          value: change.value,
          options: change.options ?? {},
        });
      }
    },
  };

  const supabase = createServerClient(config.url, config.key, { cookies });

  return {
    supabase,
    getCookies: () => Array.from(pending.values()),
  };
}

export function applyCookies(headers: Headers, cookies: PendingCookie[]) {
  for (const { name, value, options } of cookies) {
    headers.append("Set-Cookie", serializeCookieHeader(name, value, options));
  }
}

/** Cookies that must be dropped even when the Supabase revoke call fails (offline/slow network). */
export function buildClearedAuthCookies(request: Request, skipNames?: Set<string>): PendingCookie[] {
  const names = new Set<string>();
  for (const { name } of parseCookieHeader(request.headers.get("cookie") ?? "")) {
    if (name.includes("-auth-token") && !skipNames?.has(name)) {
      names.add(name);
    }
  }
  return Array.from(names).map((name) => ({
    name,
    value: "",
    options: { path: "/", maxAge: 0, expires: new Date(0), sameSite: "lax" },
  }));
}

/** Public origin of the current request, e.g. https://learnz.cc.cd */
export function getRequestOrigin(request: Request): string {
  const configured = process.env.AUTH_SITE_URL?.trim();
  if (configured) return new URL(configured).origin;
  return new URL(request.url).origin;
}

// Supabase controls session issuance. This switch selects the expected flow,
// and can never substitute for a session or confirm a user.
export function emailConfirmationMode(): "on" | "off" | "auto" {
  const setting = process.env.AUTH_EMAIL_CONFIRMATION?.trim().toLowerCase();
  return setting === "on" || setting === "off" ? setting : "auto";
}

/** Reject cross-site POSTs so a third-party page cannot sign the visitor into another account. */
export function isSameOriginRequest(request: Request): boolean {
  const origin = request.headers.get("origin");
  if (!origin) return true;
  try {
    return new URL(origin).host === new URL(request.url).host;
  } catch {
    return false;
  }
}

export function privateJsonHeaders(): Headers {
  return new Headers({ "Cache-Control": "private, no-store" });
}

export function redirectWithCookies(location: string, cookies: PendingCookie[]): Response {
  const headers = new Headers({
    Location: location,
    "Cache-Control": "no-store",
  });
  applyCookies(headers, cookies);
  return new Response(null, { status: 302, headers });
}
