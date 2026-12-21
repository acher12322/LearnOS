import { afterEach, describe, expect, it, vi } from "vitest";
import { POST as loginPOST } from "@/app/api/auth/login/route";
import { POST as signupPOST } from "@/app/api/auth/signup/route";
import { GET as callbackGET } from "@/app/api/auth/callback/route";
import { POST as logoutPOST } from "@/app/api/auth/logout/route";
import { mapAuthError } from "@server/auth/auth-errors";
import {
  buildClearedAuthCookies,
  isSameOriginRequest,
} from "@server/auth/supabase-route";

const SUPABASE_URL = "https://example.supabase.co";
const SUPABASE_KEY = crypto.randomUUID();

function jsonRequest(url: string, body: unknown, headers: Record<string, string> = {}) {
  return new Request(url, {
    method: "POST",
    headers: { "Content-Type": "application/json", ...headers },
    body: JSON.stringify(body),
  });
}

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("auth proxy routes", () => {
  it("returns localMode without touching Supabase when AUTH_MODE is local", async () => {
    vi.stubEnv("AUTH_MODE", "local");
    const res = await loginPOST(
      jsonRequest("https://learnz.cc.cd/api/auth/login", {
        email: "learner@learnos.local",
        password: crypto.randomUUID(),
      })
    );
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true, data: { localMode: true } });
  });

  it("validates login payload before calling Supabase", async () => {
    vi.stubEnv("AUTH_MODE", "supabase");
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", SUPABASE_URL);
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY", SUPABASE_KEY);

    const res = await loginPOST(
      jsonRequest("https://learnz.cc.cd/api/auth/login", { email: "not-an-email", password: "" })
    );
    expect(res.status).toBe(400);
    const body = await res.json();
    expect(body.ok).toBe(false);
    expect(body.error.code).toBe("VALIDATION_ERROR");
  });

  it("enforces the 8-character password rule on signup", async () => {
    vi.stubEnv("AUTH_MODE", "supabase");
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", SUPABASE_URL);
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY", SUPABASE_KEY);

    const res = await signupPOST(
      jsonRequest("https://learnz.cc.cd/api/auth/signup", {
        email: "new@example.com",
        password: "short",
      })
    );
    expect(res.status).toBe(400);
    const body = await res.json();
    expect(body.error.message).toBe("密码至少需要 8 位");
  });

  it("rejects cross-origin auth POSTs", async () => {
    vi.stubEnv("AUTH_MODE", "local");
    const res = await loginPOST(
      jsonRequest(
        "https://learnz.cc.cd/api/auth/login",
        { email: "a@b.com", password: crypto.randomUUID() },
        { Origin: "https://evil.example" }
      )
    );
    expect(res.status).toBe(403);
  });

  it("proxies sign-in on the server and sets Supabase-compatible cookies", async () => {
    vi.stubEnv("AUTH_MODE", "supabase");
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", SUPABASE_URL);
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY", SUPABASE_KEY);

    const now = Math.floor(Date.now() / 1000);
    const session = {
      access_token: crypto.randomUUID(),
      token_type: "bearer",
      expires_in: 3600,
      expires_at: now + 3600,
      refresh_token: "refresh-token-1",
      user: {
        id: "11111111-1111-4111-8111-111111111111",
        aud: "authenticated",
        role: "authenticated",
        email: "learner@example.com",
        app_metadata: {},
        user_metadata: {},
        created_at: new Date().toISOString(),
      },
    };
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
      expect(url).toContain(`${SUPABASE_URL}/auth/v1/token?grant_type=password`);
      return new Response(JSON.stringify(session), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    });
    vi.stubGlobal("fetch", fetchMock);

    const res = await loginPOST(
      jsonRequest("https://learnz.cc.cd/api/auth/login", {
        email: "Learner@Example.com",
        password: crypto.randomUUID(),
      })
    );
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.ok).toBe(true);
    expect(body.data.user).toEqual({
      id: session.user.id,
      email: "learner@example.com",
    });

    const setCookie = res.headers.get("set-cookie") ?? "";
    expect(setCookie).toContain("sb-example-auth-token=base64-");
    expect(setCookie.toLowerCase()).toContain("path=/");
    expect(setCookie.toLowerCase()).toContain("samesite=lax");
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("maps Supabase errors to friendly Chinese messages", async () => {
    expect(mapAuthError({ message: "Invalid login credentials" })).toBe("邮箱或密码错误，请重新输入");
    expect(mapAuthError({ message: "Email not confirmed" })).toContain("验证");
    expect(mapAuthError({ message: "User already registered" })).toContain("已注册");
    expect(mapAuthError({ message: "fetch failed" })).toContain("暂时不可用");
    expect(mapAuthError({ message: "something unexpected" })).toBe("登录服务暂时不可用，请稍后重试");
  });
});

describe("signup session and production redirects", () => {
  const credentials = { email: "new@example.com", password: crypto.randomUUID() };
  const user = { id: "11111111-1111-4111-8111-111111111111", email: credentials.email };

  async function signup(mode: string, sessionIssued: boolean) {
    vi.stubEnv("AUTH_MODE", "supabase");
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", SUPABASE_URL);
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY", SUPABASE_KEY);
    vi.stubEnv("AUTH_SITE_URL", "https://learnz.cc.cd/");
    vi.stubEnv("AUTH_EMAIL_CONFIRMATION", mode);
    const session = {
      access_token: crypto.randomUUID(),
      token_type: "bearer",
      expires_in: 3600,
      refresh_token: "refresh-test",
      user,
    };
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = new URL(input instanceof Request ? input.url : input);
      expect(url.origin + url.pathname).toBe(SUPABASE_URL + "/auth/v1/signup");
      expect(url.searchParams.get("redirect_to")).toBe("https://learnz.cc.cd/api/auth/callback");
      return Response.json(sessionIssued ? session : user);
    });
    vi.stubGlobal("fetch", fetchMock);
    const response = await signupPOST(jsonRequest("http://localhost:3000/api/auth/signup", credentials));
    expect(fetchMock).toHaveBeenCalledTimes(1);
    return response;
  }

  it("returns a real session cookie on signup without another password exchange", async () => {
    const response = await signup("off", true);
    expect(response.status).toBe(200);
    expect(response.headers.get("set-cookie")).toContain("sb-example-auth-token=base64-");
    expect(response.headers.get("cache-control")).toContain("no-store");
    expect(await response.json()).toEqual({
      ok: true, data: { localMode: false, session: true, needsEmailConfirmation: false, user },
    });
  });

  it.each(["on", "auto"])("supports confirmation in %s mode", async (mode) => {
    const response = await signup(mode, false);
    expect(response.status).toBe(200);
    expect(response.headers.get("set-cookie")).toContain("code-verifier");
    expect((await response.json()).data).toMatchObject({ session: false, needsEmailConfirmation: true });
  });

  it.each([["off", false, 409], ["on", true, 503]] as const)(
    "does not issue cookies when the provider disagrees with %s mode",
    async (mode, sessionIssued, status) => {
      const response = await signup(mode, sessionIssued);
      expect(response.status).toBe(status);
      expect(response.headers.has("set-cookie")).toBe(false);
      expect((await response.json()).ok).toBe(false);
    }
  );

  it("redirects expired callbacks back to the configured public login page", async () => {
    vi.stubEnv("AUTH_MODE", "supabase");
    vi.stubEnv("AUTH_SITE_URL", "https://learnz.cc.cd");
    const res = await callbackGET(new Request("http://localhost:3000/api/auth/callback?error=expired"));
    expect(res.headers.get("location")).toBe("https://learnz.cc.cd/login?auth_error=expired");
  });
});

describe("logout cookie cleanup", () => {
  it("clears Supabase auth cookies even when the revoke request cannot reach Supabase", async () => {
    vi.stubEnv("AUTH_MODE", "local");
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "");
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY", "");

    const res = await logoutPOST(
      new Request("https://learnz.cc.cd/api/auth/logout", {
        method: "POST",
        headers: { cookie: "sb-example-auth-token=abc; sb-example-auth-token.0=def; theme=dark" },
      })
    );
    expect(res.status).toBe(200);
    const setCookie = res.headers.get("set-cookie") ?? "";
    expect(setCookie).toContain("sb-example-auth-token=");
    expect(setCookie).toContain("sb-example-auth-token.0=");
    expect(setCookie.toLowerCase()).toContain("max-age=0");
    expect(setCookie).not.toContain("theme=");
  });

  it("only lists auth cookies in buildClearedAuthCookies", () => {
    const cleared = buildClearedAuthCookies(
      new Request("https://learnz.cc.cd/", {
        headers: { cookie: "sb-abc-auth-token=x; sb-abc-auth-token-code-verifier=y; learnos_theme=dark" },
      })
    );
    expect(cleared.map((c) => c.name).sort()).toEqual([
      "sb-abc-auth-token",
      "sb-abc-auth-token-code-verifier",
    ]);
  });
});

describe("same-origin guard", () => {
  it("accepts matching Origin and requests without Origin", () => {
    expect(isSameOriginRequest(new Request("https://learnz.cc.cd/api/auth/login"))).toBe(true);
    expect(
      isSameOriginRequest(
        new Request("https://learnz.cc.cd/api/auth/login", { headers: { origin: "https://learnz.cc.cd" } })
      )
    ).toBe(true);
    expect(
      isSameOriginRequest(
        new Request("https://learnz.cc.cd/api/auth/login", { headers: { origin: "https://evil.example" } })
      )
    ).toBe(false);
  });
});
