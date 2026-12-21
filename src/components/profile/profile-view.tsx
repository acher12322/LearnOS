"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  ArrowDownToLine,
  BellRing,
  Check,
  Copy,
  Download,
  KeyRound,
  LogOut,
  PictureInPicture2,
  Plus,
  RefreshCw,
  Save,
  Send,
  Smartphone,
  Sparkles,
  Trash2,
} from "lucide-react";
import type {
  BridgeConfig,
  BridgeRemindersResponse,
  CareerPath,
  SkillCard,
} from "@shared/index";
import { useLearnOS } from "@/components/providers/learnos-provider";
import { triggerAndroidUpdateCheck } from "@/components/layout/android-update-banner";
import {
  getAndroidAppVersion,
  hasAndroidOverlayPermission,
  isAndroidNativeApp,
  requestAndroidOverlayPermission,
} from "@/lib/android-bridge";
import {
  ANDROID_LATEST_FALLBACK,
  fetchLatestAndroidRelease,
  type AndroidReleaseInfo,
} from "@/lib/android-release";
import { AgentConnection, TaskTrash } from "./agent-connection";
import { useBatchIngest } from "@/lib/use-batch-ingest";
import { v02Api } from "@/lib/v02-api";
import { profileSecondaryCache } from "@/lib/profile-cache";
import { cn } from "@/lib/utils";
import { getTodayIso, shiftIsoDate } from "@/lib/calendar";

const AGENT_PRESETS = ["Muse", "小豆", "豆包", "快捷指令"] as const;

export function ProfileView() {
  const {
    auth,
    signOut,
    profile,
    domains,
    goalsFlat,
    courses,
    tasks,
    updateProfile,
    notify,
  } = useLearnOS();
  const [sectionTab, setSectionTab] = useState<"bridge" | "skills">("bridge");

  // Profile state
  const [displayName, setDisplayName] = useState("");
  const [weekdayHours, setWeekdayHours] = useState(3.5);
  const [weekendHours, setWeekendHours] = useState(6);
  const [focusDefaultMinutes, setFocusDefaultMinutes] = useState(25);
  const [eveningReviewTime, setEveningReviewTime] = useState("22:00");
  const [requireEvidence, setRequireEvidence] = useState(true);
  const [careerPaths, setCareerPaths] = useState<CareerPath[]>([]);
  const [newPath, setNewPath] = useState("");
  const [savingProfile, setSavingProfile] = useState(false);

  // Live V0.2 Bridge state (warm-hydrated from memory cache for 0ms tab switches)
  const [bridgeConfig, setBridgeConfig] = useState<BridgeConfig | null>(
    profileSecondaryCache.bridgeConfig
  );
  const [agentName, setAgentName] = useState(
    profileSecondaryCache.bridgeConfig?.agentName ?? "小豆 / Muse"
  );
  const [notifyBefore, setNotifyBefore] = useState(
    profileSecondaryCache.bridgeConfig?.notifyBeforeMinutes ?? 10
  );
  const [freshToken, setFreshToken] = useState<string | null>(null);
  const [reminders, setReminders] = useState<BridgeRemindersResponse | null>(
    profileSecondaryCache.reminders
  );
  const [ingestDate, setIngestDate] = useState(() => shiftIsoDate(getTodayIso(), 1));
  const [ingestText, setIngestText] = useState("");
  const [lastVoiceSummary, setLastVoiceSummary] = useState<string | null>(null);
  const [busyBridge, setBusyBridge] = useState(false);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  // Live V0.2 Skill Auto-Summary state
  const [skills, setSkills] = useState<SkillCard[]>(profileSecondaryCache.skills ?? []);
  const [skillTitleHint, setSkillTitleHint] = useState("");
  const [skillDomainTag, setSkillDomainTag] = useState("医学科研与学习");
  const [skillNotes, setSkillNotes] = useState("");
  const [generatedDraft, setGeneratedDraft] = useState<{
    name: string;
    slug: string;
    version: string;
    domainTag: string;
    triggerScenario: string;
    coreSteps: string[];
    pitfalls: string[];
    acceptanceChecklist: string[];
    markdownContent: string;
    sourceSummary: string;
  } | null>(null);
  const [generatingSkill, setGeneratingSkill] = useState(false);

  const todayIso = useMemo(() => getTodayIso(), []);

  const loadV02Data = useCallback(async () => {
    try {
      const [cfg, rem, skillList] = await Promise.all([
        v02Api.getBridgeConfig(),
        v02Api.getBridgeReminders(todayIso),
        v02Api.listSkills(),
      ]);
      profileSecondaryCache.bridgeConfig = cfg;
      profileSecondaryCache.reminders = rem;
      profileSecondaryCache.skills = skillList;
      setBridgeConfig(cfg);
      setAgentName(cfg.agentName);
      setNotifyBefore(cfg.notifyBeforeMinutes);
      setReminders(rem);
      setSkills(skillList);
    } catch {
      // keep silent on initial load if offline
    }
  }, [todayIso]);

  useEffect(() => {
    void loadV02Data();
  }, [loadV02Data]);

  useEffect(() => {
    if (!profile) return;
    setDisplayName(profile.displayName);
    setWeekdayHours(+(profile.weekdayAvailableMinutes / 60).toFixed(1));
    setWeekendHours(+(profile.weekendAvailableMinutes / 60).toFixed(1));
    setFocusDefaultMinutes(profile.focusDefaultMinutes ?? 25);
    setEveningReviewTime(profile.supervisionConfig.eveningReviewTime);
    setRequireEvidence(profile.supervisionConfig.requireEvidenceForCompletion);
    setCareerPaths(profile.careerPaths ?? []);
  }, [profile]);

  const copyText = async (key: string, text: string, label: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      notify(label);
      setTimeout(() => setCopiedKey(null), 1800);
    } catch {
      notify("复制失败", "error");
    }
  };

  const [origin, setOrigin] = useState("https://learnz.cc.cd");
  const [inAndroidApp, setInAndroidApp] = useState(false);
  const [androidVer, setAndroidVer] = useState<string | null>(null);
  const [overlayGranted, setOverlayGranted] = useState(false);
  const [androidRelease, setAndroidRelease] = useState<AndroidReleaseInfo>(ANDROID_LATEST_FALLBACK);

  useEffect(() => {
    setOrigin(window.location.origin);
    void fetchLatestAndroidRelease().then(setAndroidRelease);
    if (isAndroidNativeApp()) {
      setInAndroidApp(true);
      setAndroidVer(getAndroidAppVersion());
      const syncOverlay = () => setOverlayGranted(hasAndroidOverlayPermission());
      syncOverlay();
      window.addEventListener("focus", syncOverlay);
      return () => window.removeEventListener("focus", syncOverlay);
    }
  }, []);

  const agentContextText = useMemo(() => {
    const activeDomains = domains
      .filter((d) => d.isActive)
      .map((d) => d.name)
      .join("、");
    const courseLines = courses
      .slice(0, 8)
      .map((c) => `周${["", "一", "二", "三", "四", "五", "六", "日"][c.dayOfWeek]} ${c.startTime}-${c.endTime} ${c.courseName}`)
      .join("；");

    return [
      `发给 ${agentName} 的 LearnOS 接入说明`,
      `${displayName || "学习者"} 工作日可用 ${weekdayHours} 小时，周末 ${weekendHours} 小时。`,
      `当前方向为 ${activeDomains || "综合成长"}。`,
      `固定安排包括 ${courseLines || "暂无"}。请以 context 的最新数据为准。`,
      `使用 Streamable HTTP 连接 ${origin}/api/bridge/mcp，凭证从 Agent 密钥管理器读取。不要把 Token 放入消息、URL 或工具参数。`,
      "先用 context 读取排期。调用 ingest 写任务时指定 idempotencyKey，重试沿用同一键。锁定的排期需本人先解锁。",
      "每 30 秒拉取 events，按 id 去重。完成处理后保存 nextCursor，下轮作为 since 传回。hasMore 为真时立即继续。",
      "通知由你负责。用 stats 读取近 7 或 30 天原始统计，在审计报告中解释。skill_submit 仅提交草稿。",
      `无法使用 MCP 时可用 Bearer 鉴权调用 REST，接口清单见 ${origin}/api/bridge/docs。`,
    ].join("\n");
  }, [agentName, displayName, weekdayHours, weekendHours, domains, courses, origin]);

  const handleSaveBridgeConfig = async (overrideName?: string) => {
    setBusyBridge(true);
    try {
      const updated = await v02Api.updateBridgeConfig({
        agentName: overrideName ?? agentName,
        notifyBeforeMinutes: notifyBefore,
      });
      profileSecondaryCache.bridgeConfig = updated;
      setBridgeConfig(updated);
      setAgentName(updated.agentName);
      notify("Agent 连接配置已保存");
    } catch (err) {
      notify(err instanceof Error ? err.message : "保存失败", "error");
    } finally {
      setBusyBridge(false);
    }
  };

  const handleRotateToken = async () => {
    if (!bridgeConfig || (bridgeConfig.hasToken && !window.confirm("重置后，原来连接的 Agent 需要换用新 Token。确定重置吗？"))) return;
    setBusyBridge(true);
    try {
      const res = await v02Api.rotateBridgeToken();
      setFreshToken(res.token);
      const updated = { ...bridgeConfig, hasToken: true, tokenPreview: res.tokenPreview };
      profileSecondaryCache.bridgeConfig = updated;
      setBridgeConfig(updated);
      notify("已生成新的专属 Bridge Token（请及时复制保存）");
    } catch (err) {
      notify(err instanceof Error ? err.message : "生成 Token 失败", "error");
    } finally {
      setBusyBridge(false);
    }
  };

  const batchIngest = useBatchIngest();
  const handleIngest = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!ingestText.trim()) return;
    setBusyBridge(true);
    try {
      const res = await batchIngest({
        date: ingestDate,
        sourceAgent: agentName,
        rawText: ingestText.trim(),
      });
      setIngestText("");
      setLastVoiceSummary(res.voiceSummary);
      notify(`已自动排入 ${res.createdCount} 项任务到 ${ingestDate}`);
    } catch (err) {
      notify(err instanceof Error ? err.message : "传入失败", "error");
    } finally {
      setBusyBridge(false);
    }
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!displayName.trim()) return;
    setSavingProfile(true);
    try {
      await updateProfile({
        displayName: displayName.trim(),
        careerPaths,
        weekdayAvailableMinutes: Math.round(weekdayHours * 60),
        weekendAvailableMinutes: Math.round(weekendHours * 60),
        focusDefaultMinutes: Math.min(180, Math.max(10, Math.round(focusDefaultMinutes || 25))),
        supervisionConfig: {
          eveningReviewTime,
          requireEvidenceForCompletion: requireEvidence,
        },
      });
    } catch (err) {
      notify(err instanceof Error ? err.message : "保存失败", "error");
    } finally {
      setSavingProfile(false);
    }
  };

  // Skill Auto-Summary Handlers
  const handleGenerateSkill = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!skillNotes.trim()) return;
    setGeneratingSkill(true);
    try {
      const res = await v02Api.generateSkill({
        titleHint: skillTitleHint.trim(),
        domainTag: skillDomainTag.trim() || "通用",
        sourceNotes: skillNotes.trim(),
        includeRecentCompletedTasks: true,
      });
      setGeneratedDraft(res.draft);
      notify("已自动提炼 Skill 草案与 SKILL.md");
    } catch (err) {
      notify(err instanceof Error ? err.message : "生成失败", "error");
    } finally {
      setGeneratingSkill(false);
    }
  };

  const handleSaveGeneratedSkill = async () => {
    if (!generatedDraft) return;
    try {
      await v02Api.createSkill({ ...generatedDraft, status: "active" });
      setGeneratedDraft(null);
      setSkillNotes("");
      setSkillTitleHint("");
      const next = await v02Api.listSkills();
      setSkills(next);
      notify("Skill 已保存到个人知识方法库");
    } catch (err) {
      notify(err instanceof Error ? err.message : "保存 Skill 失败", "error");
    }
  };

  const downloadFile = (filename: string, content: string, mime: string) => {
    const blob = new Blob([content], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
  };

  const downloadMarkdown = (filename: string, content: string) => {
    downloadFile(filename, content, "text/markdown;charset=utf-8");
  };

  const handleExportJsonBackup = () => {
    const payload = {
      exportedAt: new Date().toISOString(),
      version: "learnos-backup-v1",
      profile,
      domains,
      goals: goalsFlat,
      courses,
      tasks,
      skills,
    };
    downloadFile(
      `learnos-backup-${todayIso}.json`,
      JSON.stringify(payload, null, 2),
      "application/json;charset=utf-8"
    );
    notify("已导出 LearnOS 完整 JSON 备份");
  };

  const handleExportMarkdownBackup = () => {
    const activeTasks = tasks
      .filter((t) => t.status !== "dropped")
      .sort((a, b) => a.plannedDate.localeCompare(b.plannedDate) || a.sortOrder - b.sortOrder);
    const md = [
      `# LearnOS 学习档案备份（${todayIso}）`,
      ``,
      `- 称呼：${profile?.displayName ?? displayName}`,
      `- 工作日预算：${weekdayHours} 小时 · 周末预算：${weekendHours} 小时 · 默认番茄钟：${focusDefaultMinutes} 分钟`,
      `- 学习方向：${domains.map((d) => d.name).join("、") || "暂无"}`,
      ``,
      `## 固定课表与行程（${courses.length} 条）`,
      ...(courses.length
        ? courses.map(
            (c) =>
              `- 周${["", "一", "二", "三", "四", "五", "六", "日"][c.dayOfWeek]} ${c.startTime}-${c.endTime} ${c.courseName}${c.location ? ` (${c.location})` : ""}`
          )
        : ["- 暂无"]),
      ``,
      `## 执行任务清单（${activeTasks.length} 项）`,
      ...(activeTasks.length
        ? activeTasks.map(
            (t) =>
              `- [${t.status === "verified" ? "x" : " "}] ${t.plannedDate} · ${t.title}（预估 ${t.estimatedMinutes}m${t.actualMinutes > 0 ? ` / 实记 ${t.actualMinutes}m` : ""}）${t.evidenceNote ? ` — ${t.evidenceNote}` : ""}`
          )
        : ["- 暂无"]),
    ].join("\n");
    downloadMarkdown(`learnos-summary-${todayIso}.md`, md);
    notify("已导出 Markdown 学习摘要");
  };

  const reminderPreviewText = useMemo(() => {
    if (!reminders) return "正在加载提醒表...";
    return reminders.reminders
      .map((r) => `${r.triggerTime}  ${r.title}`)
      .join("\n");
  }, [reminders]);

  return (
    <div className="profile-page space-y-5">
      {/* Header + Sub-Tab Switch */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold tracking-tight">连接与档案</h1>
          <p className="mt-0.5 text-xs text-muted-foreground">
            管理 Muse 的接入方式、个人排期和 Skill 草稿。
          </p>
        </div>

        <div className="flex items-center gap-1 rounded-lg border border-border bg-card p-1 text-xs">
          <button
            type="button"
            onClick={() => setSectionTab("bridge")}
            className={cn(
              "rounded-md px-3 py-1.5 font-medium transition",
              sectionTab === "bridge"
                ? "bg-accent text-accent-foreground"
                : "text-muted-foreground hover:text-foreground"
            )}
          >
            Agent 连接与档案
          </button>
          <button
            type="button"
            onClick={() => setSectionTab("skills")}
            className={cn(
              "inline-flex items-center gap-1 rounded-md px-3 py-1.5 font-medium transition",
              sectionTab === "skills"
                ? "bg-accent text-accent-foreground"
                : "text-muted-foreground hover:text-foreground"
            )}
          >
            <Sparkles className="h-3.5 w-3.5" />
            <span>Skill 自动总结 ({skills.length})</span>
          </button>
        </div>
      </div>

      {sectionTab === "bridge" ? (
        <div className="space-y-5">
          <AgentConnection origin={origin} />
          <section className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-border bg-card px-4 py-3 text-xs">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-muted-foreground">常用 Agent</span>
              {AGENT_PRESETS.map((preset) => (
                <button
                  key={preset}
                  type="button" disabled={busyBridge || !bridgeConfig}
                  onClick={() => void handleSaveBridgeConfig(preset)}
                  className={cn(
                    "rounded-full border px-2.5 py-0.5 transition",
                    agentName === preset
                      ? "border-primary bg-accent font-medium text-accent-foreground"
                      : "border-border bg-background text-muted-foreground hover:text-foreground"
                  )}
                >
                  {preset}
                </button>
              ))}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {bridgeConfig?.tokenPreview && (
                <span className="rounded bg-background px-2 py-1 font-mono text-[11px] text-muted-foreground">
                  {bridgeConfig.tokenPreview}
                </span>
              )}
              <button
                type="button"
                disabled={busyBridge || !bridgeConfig}
                onClick={() => void handleRotateToken()}
                className="inline-flex items-center gap-1 rounded-lg border border-border bg-background px-2.5 py-1 font-medium hover:border-primary/40 hover:text-primary"
              >
                <KeyRound className="h-3.5 w-3.5 text-primary" />
                <span>{bridgeConfig?.hasToken ? "重置直连 Token" : "生成直连 Token"}</span>
              </button>
            </div>
          </section>

          {/* Freshly generated Bearer Token Banner (shown once) */}
          {freshToken && (
            <div className="apple-view-enter flex flex-wrap items-center justify-between gap-2 rounded-xl border border-primary/40 bg-accent/60 px-4 py-2.5 text-xs">
              <div className="min-w-0">
                <span className="font-semibold text-primary">新 Token 仅显示一次</span>
                <code className="ml-2 break-all font-mono text-foreground">{freshToken}</code>
              </div>
              <button
                type="button"
                onClick={() =>
                  void copyText(
                    "tok",
                    `Authorization: Bearer ${freshToken}`,
                    "已复制 Bearer Header，可直接填入小豆/Muse/快捷指令"
                  )
                }
                className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-primary px-3 py-1 font-medium text-primary-foreground"
              >
                {copiedKey === "tok" ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
                <span>复制 Header</span>
              </button>
              <button type="button" className="min-h-11 px-2 text-muted-foreground" onClick={() => setFreshToken(null)}>收起并清除</button>
            </div>
          )}

          <TaskTrash />
          <div className="grid grid-cols-1 gap-4 xl:grid-cols-3">
            {/* Step 1: Outbound Context */}
            <section className="flex flex-col justify-between space-y-3 rounded-2xl border border-border bg-card p-4">
              <div className="space-y-2">
                <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-primary">
                  <Send className="h-3.5 w-3.5" />
                  <span>同步排期给 {agentName}</span>
                </span>
                <p className="text-xs text-muted-foreground">
                  接入说明包含可用时长和课表，不包含凭证。请仅发给你信任的 Agent。
                </p>
                <pre className="max-h-36 overflow-y-auto whitespace-pre-wrap rounded-lg bg-background p-2.5 font-sans text-[11px] leading-relaxed text-muted-foreground">
                  {agentContextText}
                </pre>
              </div>
              <button
                type="button"
                onClick={() => void copyText("ctx", agentContextText, `已复制 ${agentName} 接入说明`)}
                className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg border border-border bg-background py-2 text-xs font-medium hover:border-primary/40 hover:text-primary"
              >
                {copiedKey === "ctx" ? <Check className="h-3.5 w-3.5 text-primary" /> : <Copy className="h-3.5 w-3.5" />}
                <span>复制接入说明</span>
              </button>
            </section>

            {/* Step 2: Live Inbound Bridge Ingest */}
            <section className="flex flex-col justify-between space-y-3 rounded-2xl border border-border bg-card p-4">
              <form onSubmit={handleIngest} className="flex h-full flex-col justify-between space-y-3">
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-primary">
                      <ArrowDownToLine className="h-3.5 w-3.5" />
                      <span>批量导入</span>
                    </span>
                    <input
                      type="date"
                      value={ingestDate}
                      onChange={(e) => setIngestDate(e.target.value)}
                      className="rounded border border-border bg-background px-1.5 py-0.5 font-mono text-[11px]"
                    />
                  </div>
                  <p className="text-xs text-muted-foreground">
                    每行一项，支持任务名、时长和验收标准。
                  </p>
                  <textarea
                    rows={4}
                    value={ingestText}
                    onChange={(e) => setIngestText(e.target.value)}
                    placeholder={`深度推导多因素方差分析 | 90m | 完成 6 道题\n背 30 个医学词根 | 30m`}
                    className="w-full rounded-lg border border-border bg-background p-2.5 text-xs focus:border-primary focus:outline-none"
                  />
                  {lastVoiceSummary && (
                    <div className="rounded-lg bg-accent/60 p-2 text-[11px] leading-relaxed text-accent-foreground">
                      {lastVoiceSummary}
                    </div>
                  )}
                </div>
                <button
                  type="submit"
                  disabled={busyBridge}
                  className="inline-flex w-full items-center justify-center rounded-lg bg-primary py-2 text-xs font-medium text-primary-foreground hover:opacity-95 disabled:opacity-50"
                >
                  {busyBridge ? "编排中..." : "导入并排期"}
                </button>
              </form>
            </section>

            {/* Step 3: Live Outbound Webhook & .ics Reminder Export */}
            <section className="flex flex-col justify-between space-y-3 rounded-2xl border border-border bg-card p-4">
              <div className="space-y-2.5">
                <div className="flex items-center justify-between">
                  <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-primary">
                    <BellRing className="h-3.5 w-3.5" />
                    <span>提醒清单</span>
                  </span>
                  <select
                    value={notifyBefore}
                    onChange={(e) => setNotifyBefore(Number(e.target.value))}
                    className="rounded border border-border bg-background px-1.5 py-0.5 text-[11px]"
                  >
                    <option value={5}>提前 5m</option>
                    <option value={10}>提前 10m</option>
                    <option value={15}>提前 15m</option>
                  </select>
                </div>

                <p className="text-xs leading-relaxed text-muted-foreground">Muse 可通过 reminders 工具读取清单，再决定何时提醒你。</p>
                <pre className="max-h-24 overflow-y-auto whitespace-pre-wrap rounded-lg bg-background p-2.5 font-sans text-[11px] leading-relaxed text-muted-foreground">
                  {reminderPreviewText}
                </pre>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  disabled={busyBridge}
                  onClick={() => void handleSaveBridgeConfig()}
                  className="rounded-lg bg-primary py-2 text-xs font-medium text-primary-foreground hover:opacity-95 disabled:opacity-50"
                >
                  保存提前量
                </button>
                <a
                  href={`/api/bridge/reminders?date=${todayIso}&format=ics`}
                  className="inline-flex items-center justify-center gap-1 rounded-lg border border-border bg-background py-2 text-xs font-medium hover:border-primary/40 hover:text-primary"
                >
                  <Download className="h-3.5 w-3.5" />
                  <span>下载 .ics</span>
                </a>
              </div>
            </section>
          </div>

          {/* Compact Personal Profile */}
          <form
            onSubmit={handleSaveProfile}
            className="apple-surface space-y-4 rounded-[22px] p-5"
          >
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold">个人档案与节奏</h2>
              <button
                type="submit"
                disabled={savingProfile}
                className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg bg-primary px-3.5 py-1.5 text-xs font-medium text-primary-foreground disabled:opacity-50"
              >
                <Save className="h-3.5 w-3.5" />
                <span>{savingProfile ? "保存中" : "保存"}</span>
              </button>
            </div>

            <div className="grid grid-cols-2 gap-3 text-xs sm:grid-cols-5">
              <div>
                <label className="mb-1 block text-muted-foreground">称呼</label>
                <input
                  type="text"
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  className="h-9 w-full rounded-lg border border-border bg-background px-3 text-sm"
                />
              </div>
              <div>
                <label className="mb-1 block text-muted-foreground">工作日可用（小时）</label>
                <input
                  type="number"
                  step="0.5"
                  min={1}
                  max={12}
                  value={weekdayHours}
                  onChange={(e) => setWeekdayHours(Number(e.target.value))}
                  className="h-9 w-full rounded-lg border border-border bg-background px-3 font-mono text-sm"
                />
              </div>
              <div>
                <label className="mb-1 block text-muted-foreground">周末可用（小时）</label>
                <input
                  type="number"
                  step="0.5"
                  min={1}
                  max={14}
                  value={weekendHours}
                  onChange={(e) => setWeekendHours(Number(e.target.value))}
                  className="h-9 w-full rounded-lg border border-border bg-background px-3 font-mono text-sm"
                />
              </div>
              <div>
                <label className="mb-1 block text-muted-foreground">默认番茄钟（分钟）</label>
                <input
                  type="number"
                  step="5"
                  min={10}
                  max={180}
                  value={focusDefaultMinutes}
                  onChange={(e) => setFocusDefaultMinutes(Number(e.target.value))}
                  className="h-9 w-full rounded-lg border border-border bg-background px-3 font-mono text-sm"
                />
              </div>
              <div>
                <label className="mb-1 block text-muted-foreground">晚间复盘时间</label>
                <input
                  type="time"
                  value={eveningReviewTime}
                  onChange={(e) => setEveningReviewTime(e.target.value)}
                  className="h-9 w-full rounded-lg border border-border bg-background px-3 text-sm"
                />
              </div>
            </div>

            <div className="space-y-2 border-t border-border pt-3 text-xs">
              <div className="flex items-center justify-between">
                <span className="text-muted-foreground">长期多路径方向（不设单一终点）</span>
                <label className="flex cursor-pointer items-center gap-1.5 text-muted-foreground">
                  <input
                    type="checkbox"
                    checked={requireEvidence}
                    onChange={(e) => setRequireEvidence(e.target.checked)}
                    className="h-3.5 w-3.5 accent-teal-600"
                  />
                  <span>完成需成果验收</span>
                </label>
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                {careerPaths.map((p) => (
                  <span
                    key={p.id}
                    className="inline-flex items-center gap-1.5 rounded-full border border-border bg-background px-3 py-1 text-xs"
                  >
                    <span>{p.name}</span>
                    <button
                      type="button"
                      onClick={() => setCareerPaths((prev) => prev.filter((x) => x.id !== p.id))}
                      className="text-muted-foreground hover:text-destructive"
                    >
                      <Trash2 className="h-3 w-3" />
                    </button>
                  </span>
                ))}
                <div className="inline-flex items-center gap-1">
                  <input
                    type="text"
                    value={newPath}
                    onChange={(e) => setNewPath(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        e.preventDefault();
                        if (newPath.trim()) {
                          setCareerPaths((prev) => [
                            ...prev,
                            {
                              id: `p-${Date.now()}`,
                              name: newPath.trim(),
                              horizon: "长期",
                              priority: 4,
                              notes: "",
                            },
                          ]);
                          setNewPath("");
                        }
                      }
                    }}
                    placeholder="+ 新路径回车添加"
                    className="h-7 w-36 rounded-full border border-dashed border-border bg-background px-2.5 text-xs focus:border-primary focus:outline-none"
                  />
                  {newPath.trim() && (
                    <button
                      type="button"
                      onClick={() => {
                        setCareerPaths((prev) => [
                          ...prev,
                          {
                            id: `p-${Date.now()}`,
                            name: newPath.trim(),
                            horizon: "长期",
                            priority: 4,
                            notes: "",
                          },
                        ]);
                        setNewPath("");
                      }}
                      className="rounded-full bg-secondary p-1 text-foreground"
                    >
                      <Plus className="h-3 w-3" />
                    </button>
                  )}
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border pt-3 text-xs">
              <span className="text-muted-foreground">
                数据便携备份（本地导出，随时可存档或迁移）
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleExportMarkdownBackup}
                  className="inline-flex items-center gap-1 rounded-lg border border-border bg-background px-3 py-1.5 font-medium text-foreground hover:border-primary/40"
                >
                  <Download className="h-3.5 w-3.5 text-primary" />
                  <span>导出 Markdown</span>
                </button>
                <button
                  type="button"
                  onClick={handleExportJsonBackup}
                  className="inline-flex items-center gap-1 rounded-lg border border-border bg-background px-3 py-1.5 font-medium text-foreground hover:border-primary/40"
                >
                  <Download className="h-3.5 w-3.5 text-primary" />
                  <span>导出 JSON 备份</span>
                </button>
              </div>
            </div>
          </form>
        </div>
      ) : (
        /* ==================== LIGHTWEIGHT SKILL AUTO-SUMMARY GENERATOR ==================== */
        <div className="apple-view-enter space-y-5">
          <form
            onSubmit={handleGenerateSkill}
            className="apple-surface space-y-3 rounded-[22px] p-5 text-xs"
          >
            <div>
              <h2 className="text-sm font-semibold">自动提炼个人 Skill 与 SKILL.md</h2>
              <p className="mt-0.5 text-muted-foreground">
                输入你刚总结的学习方法、科研步骤或对 AI 的调优经验，系统结合近期已完成任务的验收标准自动生成标准 SKILL.md，可直接导出给 Antigravity / Codex / 小豆使用。
              </p>
            </div>

            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              <input
                type="text"
                value={skillTitleHint}
                onChange={(e) => setSkillTitleHint(e.target.value)}
                placeholder="Skill 名称（可选，如：临床统计方法选择流）"
                className="h-9 rounded-lg border border-border bg-background px-3 text-sm"
              />
              <input
                type="text"
                value={skillDomainTag}
                onChange={(e) => setSkillDomainTag(e.target.value)}
                placeholder="领域标签（如：医学科研 / AI 工程）"
                className="h-9 rounded-lg border border-border bg-background px-3 text-sm"
              />
            </div>

            <textarea
              rows={4}
              required
              value={skillNotes}
              onChange={(e) => setSkillNotes(e.target.value)}
              placeholder={`输入你的经验要点、步骤和避坑点（用句号或换行分隔）：\n先检查数据是否满足正态性与方差齐性。\n避免方差不齐时直接套用标准单因素方差分析。\n确保用 R 脚本复现结果并独立写出三句临床结论。`}
              className="w-full rounded-xl border border-border bg-background p-3 text-xs leading-relaxed focus:border-primary focus:outline-none sm:text-sm"
            />

            <div className="flex justify-end">
              <button
                type="submit"
                disabled={generatingSkill}
                className="inline-flex items-center gap-1.5 rounded-lg bg-primary px-4 py-2 text-xs font-medium text-primary-foreground disabled:opacity-50"
              >
                <Sparkles className="h-3.5 w-3.5" />
                <span>{generatingSkill ? "提炼中..." : "自动生成 Skill 与 SKILL.md"}</span>
              </button>
            </div>
          </form>

          {/* Generated Draft Preview */}
          {generatedDraft && (
            <section className="apple-view-enter space-y-3 rounded-2xl border border-primary/40 bg-card p-5 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <span className="text-sm font-semibold text-primary">
                    草案预览：{generatedDraft.name}
                  </span>
                  <span className="ml-2 font-mono text-muted-foreground">
                    {generatedDraft.slug}/SKILL.md
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      void copyText("skill-md", generatedDraft.markdownContent, "已复制 SKILL.md")
                    }
                    className="rounded-lg border border-border bg-background px-3 py-1.5 hover:bg-secondary"
                  >
                    复制 SKILL.md
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      downloadMarkdown(`${generatedDraft.slug}-SKILL.md`, generatedDraft.markdownContent)
                    }
                    className="rounded-lg border border-border bg-background px-3 py-1.5 hover:bg-secondary"
                  >
                    下载 .md
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleSaveGeneratedSkill()}
                    className="rounded-lg bg-primary px-3.5 py-1.5 font-medium text-primary-foreground"
                  >
                    保存到库
                  </button>
                </div>
              </div>

              <pre className="max-h-72 overflow-y-auto whitespace-pre-wrap rounded-xl border border-border bg-background p-3.5 font-mono text-[11px] leading-relaxed">
                {generatedDraft.markdownContent}
              </pre>
            </section>
          )}

          {/* Saved Skills List */}
          <section className="space-y-2.5">
            <h3 className="text-xs font-semibold text-muted-foreground">
              已沉淀的个人 Skill（{skills.length}）
            </h3>
            {skills.length > 0 ? (
              <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                {skills.map((s) => (
                  <div
                    key={s.id}
                    className="apple-card-press flex flex-col justify-between rounded-xl border border-border bg-card p-4 text-xs"
                  >
                    <div className="space-y-1.5">
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <div className="flex items-center gap-1.5">
                            <span className="text-sm font-semibold">{s.name}</span>
                            <span
                              className={cn(
                                "rounded-full px-2 py-0.5 text-[10px] font-medium",
                                s.status === "draft"
                                  ? "bg-amber-500/15 text-amber-700 dark:text-amber-300"
                                  : s.status === "active"
                                    ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300"
                                    : "bg-secondary text-muted-foreground"
                              )}
                            >
                              {s.status === "draft"
                                ? "草稿待确认"
                                : s.status === "active"
                                  ? "已激活"
                                  : s.status === "archived"
                                    ? "已归档"
                                    : "已废弃"}
                            </span>
                          </div>
                          <div className="mt-0.5 font-mono text-[11px] text-muted-foreground">
                            {s.domainTag} · {s.version}
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={async () => {
                            await v02Api.deleteSkill(s.id);
                            setSkills((prev) => prev.filter((x) => x.id !== s.id));
                            notify("Skill 已删除");
                          }}
                          className="rounded p-1 text-muted-foreground hover:text-destructive"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                      <p className="line-clamp-2 text-muted-foreground">{s.triggerScenario}</p>
                    </div>

                    <div className="mt-3 flex items-center justify-end gap-2 border-t border-border pt-2.5">
                      {s.status === "draft" && (
                        <button
                          type="button"
                          onClick={async () => {
                            const updated = await v02Api.updateSkill(s.id, { status: "active" });
                            setSkills((prev) => prev.map((x) => (x.id === s.id ? updated : x)));
                            notify(`已激活 Skill「${s.name}」`);
                          }}
                          className="mr-auto inline-flex items-center gap-1 rounded-md bg-primary px-2.5 py-1 font-medium text-primary-foreground"
                        >
                          <Check className="h-3 w-3" />
                          <span>确认激活</span>
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() =>
                          void copyText(`sk-${s.id}`, s.markdownContent, `已复制 ${s.name} 的 SKILL.md`)
                        }
                        className="inline-flex items-center gap-1 rounded-md border border-border bg-background px-2.5 py-1 hover:text-primary"
                      >
                        <Copy className="h-3 w-3" />
                        <span>复制</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => downloadMarkdown(`${s.slug}-SKILL.md`, s.markdownContent)}
                        className="inline-flex items-center gap-1 rounded-md border border-border bg-background px-2.5 py-1 hover:text-primary"
                      >
                        <Download className="h-3 w-3" />
                        <span>导出 .md</span>
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <div className="rounded-xl border border-dashed border-border bg-card/60 p-8 text-center text-xs text-muted-foreground">
                还没有沉淀 Skill，在上方输入几句经验总结即可一键生成标准 SKILL.md。
              </div>
            )}
          </section>
        </div>
      )}

      {/* Official Android App Download & In-App Update Card */}
      <section className="apple-surface flex flex-wrap items-center justify-between gap-3 rounded-2xl px-4 py-3.5 text-xs">
        <div className="flex min-w-0 items-center gap-3">
          <span className="learnos-hero-pill flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-primary-foreground">
            <Smartphone className="h-4 w-4" />
          </span>
          <div className="min-w-0">
            <div className="font-semibold text-foreground">
              {inAndroidApp
                ? `LearnOS 安卓客户端 v${androidVer ?? androidRelease.versionName}`
                : `LearnOS 安卓原生 App (最新 v${androidRelease.versionName})`}
            </div>
            <div className="mt-0.5 text-[11px] text-muted-foreground">
              {inAndroidApp
                ? "支持检查更新、一键升级，以及退到后台弹出悬浮番茄小窗"
                : `${androidRelease.sizeLabel} · 后台悬浮番茄小窗 · 锁屏实时倒计时 · 支持 App 内检查更新`}
            </div>
          </div>
        </div>

        <div className="flex shrink-0 flex-wrap items-center gap-2">
          {inAndroidApp ? (
            <>
              <button
                type="button"
                onClick={() => requestAndroidOverlayPermission()}
                className={cn(
                  "inline-flex items-center gap-1 rounded-xl border px-3 py-1.5 font-medium transition",
                  overlayGranted
                    ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"
                    : "border-border bg-secondary/70 text-foreground hover:border-primary/40"
                )}
              >
                <PictureInPicture2 className="h-3.5 w-3.5" />
                <span>{overlayGranted ? "悬浮窗已开启" : "开启悬浮窗"}</span>
              </button>
              <button
                type="button"
                onClick={() => triggerAndroidUpdateCheck()}
                className="learnos-hero-pill inline-flex items-center gap-1 rounded-xl px-3.5 py-1.5 font-semibold text-primary-foreground"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                <span>检查更新</span>
              </button>
            </>
          ) : (
            <a
              href={androidRelease.apkUrl}
              download={`LearnOS-v${androidRelease.versionName}.apk`}
              className="learnos-hero-pill inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 font-semibold text-primary-foreground"
            >
              <Download className="h-3.5 w-3.5" />
              <span>下载最新安卓 APK</span>
            </a>
          )}
        </div>
      </section>

      {/* Mobile Account Action Card */}
      {auth?.authMode === "supabase" && (
        <section className="apple-surface flex items-center justify-between rounded-2xl px-4 py-3 text-xs md:hidden">
          <div className="min-w-0">
            <div className="font-medium text-foreground">当前登录账号</div>
            <div className="truncate text-muted-foreground">{auth.user.email}</div>
          </div>
          <button
            type="button"
            onClick={() => void signOut()}
            className="inline-flex shrink-0 items-center gap-1 rounded-xl border border-destructive/30 bg-destructive/10 px-3 py-1.5 font-semibold text-destructive"
          >
            <LogOut className="h-3.5 w-3.5" />
            <span>退出登录</span>
          </button>
        </section>
      )}
    </div>
  );
}
