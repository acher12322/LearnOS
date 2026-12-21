import {
  createSupabaseRequestClient,
  getAuthMode,
  getRequestOrigin,
  redirectWithCookies,
} from "@server/auth/supabase-route";

const EMAIL_OTP_TYPES = ["signup", "invite", "magiclink", "recovery", "email_change", "email"] as const;
type EmailOtpType = (typeof EMAIL_OTP_TYPES)[number];

function isEmailOtpType(value: string | null): value is EmailOtpType {
  return value !== null && (EMAIL_OTP_TYPES as readonly string[]).includes(value);
}

/**
 * Landing point for Supabase email-confirmation / magic links.
 * Supports both the PKCE `?code=` flow (used by @supabase/ssr) and `?token_hash=&type=`.
 */
export async function GET(request: Request) {
  const url = new URL(request.url);
  const origin = getRequestOrigin(request);

  if (getAuthMode() !== "supabase") {
    return redirectWithCookies(`${origin}/`, []);
  }

  const loginError = (reason: string) =>
    redirectWithCookies(`${origin}/login?auth_error=${reason}`, []);

  if (url.searchParams.get("error") || url.searchParams.get("error_description")) {
    return loginError("expired");
  }

  const client = createSupabaseRequestClient(request);
  if (!client) return loginError("unavailable");

  const code = url.searchParams.get("code");
  const tokenHash = url.searchParams.get("token_hash");
  const type = url.searchParams.get("type");

  try {
    if (code) {
      const { error } = await client.supabase.auth.exchangeCodeForSession(code);
      if (!error) return redirectWithCookies(`${origin}/`, client.getCookies());
    } else if (tokenHash && isEmailOtpType(type)) {
      const { error } = await client.supabase.auth.verifyOtp({ token_hash: tokenHash, type });
      if (!error) return redirectWithCookies(`${origin}/`, client.getCookies());
    }
  } catch (error) {
    console.error("LearnOS auth callback failed", error instanceof Error ? error.name : "Unknown");
  }

  // Drop verifier cookies left over from a failed attempt.
  return redirectWithCookies(`${origin}/login?auth_error=expired`, client.getCookies());
}
