"use client";

import React, { useEffect, useState } from "react";
import type { ApiResponse } from "@shared/index";
import { clearPomodoroState } from "@/lib/focus-timer";
import { notifySessionChange } from "@/lib/session-change";
import { PwaInstallButton } from "@/components/layout/pwa-install-button";
import { LearnOSLogo } from "@/components/ui/learnos-logo";

interface AuthProxyData {
  localMode?: boolean;
  session?: boolean;
  needsEmailConfirmation?: boolean;
  user?: { id: string; email: string } | null;
}

export default function LoginPage() {
  const [mode, setMode] = useState<"signin" | "signup">("signin");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const authError = params.get("auth_error");
    if (!authError) return;
    setMessage(
      authError === "unavailable"
        ? "认证服务暂时不可用，请稍后重试。"
        : "验证链接已失效或已在其他设备使用，请重新登录或注册。"
    );
    params.delete("auth_error");
    const next = params.toString();
    window.history.replaceState(null, "", `${window.location.pathname}${next ? `?${next}` : ""}`);
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setMessage(null);
    setSubmitting(true);
    try {
      // Auth goes through our own origin so the browser never talks to supabase.co directly.
      const endpoint = mode === "signin" ? "/api/auth/login" : "/api/auth/signup";
      const res = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        cache: "no-store",
        body: JSON.stringify({ email: email.trim(), password }),
      });

      let body: ApiResponse<AuthProxyData> | null = null;
      try {
        body = (await res.json()) as ApiResponse<AuthProxyData>;
      } catch {
        body = null;
      }
      if (!body) {
        setMessage("服务端响应异常，请稍后重试。");
        return;
      }
      if (!body.ok) {
        setMessage(body.error.message || "操作失败，请稍后重试。");
        return;
      }
      if (!body.data.localMode && mode === "signup" && !body.data.session) {
        setMessage(body.data.needsEmailConfirmation
          ? "当前注册需要完成邮箱验证后才能登录。"
          : "未建立登录会话，请重试。");
        setMode("signin");
        return;
      }
      // Start with a fresh provider and fetch only this account's data.
      clearPomodoroState();
      notifySessionChange();
      window.location.replace("/");
    } catch {
      setMessage("网络异常，请检查网络后重试。");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="flex min-h-screen items-center justify-center px-4 py-12">
      <div className="apple-surface apple-modal-enter w-full max-w-sm space-y-6 rounded-[28px] p-7">
        <div className="flex flex-col items-center text-center">
          <LearnOSLogo size={52} className="rounded-2xl" />
          <h1 className="mt-3.5 text-xl font-semibold tracking-tight">LearnOS</h1>
          <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
            个人学习规划、番茄专注与跨端实时执行系统
          </p>
          <div className="mt-3 flex flex-wrap justify-center gap-1.5 text-[11px] font-medium text-muted-foreground">
            <span className="rounded-full bg-secondary/80 px-2.5 py-0.5">避课排期</span>
            <span className="rounded-full bg-secondary/80 px-2.5 py-0.5">番茄专注</span>
            <span className="rounded-full bg-secondary/80 px-2.5 py-0.5">跨端同步</span>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="space-y-3.5 text-sm">
          <div>
            <label htmlFor="account-email" className="mb-1 block text-xs text-muted-foreground">邮箱</label>
            <input
              id="account-email"
              type="email"
              required
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@example.com"
              className="h-10 w-full rounded-xl border border-border bg-background px-3 text-sm focus:border-primary focus:outline-none"
            />
          </div>

          <div>
            <label htmlFor="account-password" className="mb-1 block text-xs text-muted-foreground">
              {mode === "signup" ? "密码（至少 8 位）" : "密码"}
            </label>
            <input
              id="account-password"
              type="password"
              required
              minLength={mode === "signup" ? 8 : 1}
              autoComplete={mode === "signin" ? "current-password" : "new-password"}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="••••••••"
              className="h-10 w-full rounded-xl border border-border bg-background px-3 text-sm focus:border-primary focus:outline-none"
            />
          </div>

          {message && (
            <div className="rounded-xl border border-border bg-background px-3 py-2 text-xs text-foreground">
              {message}
            </div>
          )}

          <button
            type="submit"
            disabled={submitting}
            className="h-10 w-full rounded-xl bg-primary text-sm font-medium text-primary-foreground transition hover:opacity-95 disabled:opacity-50"
          >
            {submitting
              ? "处理中..."
              : mode === "signin"
                ? "登录 LearnOS"
                : "注册并登录"}
          </button>
        </form>

        <div className="flex flex-col items-center gap-3 text-center text-xs text-muted-foreground">
          {mode === "signin" ? (
            <button
              type="button"
              onClick={() => {
                setMode("signup");
                setMessage(null);
              }}
              className="hover:text-primary"
            >
              首次使用？点此创建个人账号
            </button>
          ) : (
            <button
              type="button"
              onClick={() => {
                setMode("signin");
                setMessage(null);
              }}
              className="hover:text-primary"
            >
              已有账号？返回登录
            </button>
          )}
          <PwaInstallButton className="w-full" />
        </div>
      </div>
    </div>
  );
}
