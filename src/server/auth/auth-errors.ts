/**
 * Translate Supabase Auth errors (English, sent to the browser) into concise
 * Chinese messages that make sense on the LearnOS login card.
 */
const AUTH_ERROR_RULES: Array<[RegExp, string]> = [
  [/invalid login credentials/i, "邮箱或密码错误，请重新输入"],
  [/email not confirmed/i, "账号尚未完成验证，请联系管理员确认账号状态"],
  [/user already registered|already been registered|already exists/i, "该邮箱已注册，请直接登录"],
  [/password should be at least|password is too short|weak_password/i, "密码长度至少需要 8 位"],
  [/unable to validate email address|invalid email|email address.*invalid/i, "邮箱格式不正确，请检查后重试"],
  [/signups not allowed|signup.*disabled/i, "当前站点暂未开放注册"],
  [/over_email_send_rate_limit|email rate limit|rate limit|too many requests/i, "操作过于频繁，请稍后再试"],
  [/failed to fetch|fetch failed|network|timeout|timed out|econn|socket/i, "认证服务暂时不可用，请检查网络后重试"],
];

export function mapAuthError(error: unknown): string {
  const message =
    error instanceof Error
      ? error.message
      : typeof error === "string"
        ? error
        : (error as { message?: string } | null)?.message ?? "";
  for (const [pattern, friendly] of AUTH_ERROR_RULES) {
    if (pattern.test(message)) return friendly;
  }
  return "登录服务暂时不可用，请稍后重试";
}
