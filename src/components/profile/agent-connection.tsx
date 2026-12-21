"use client";

import { useEffect, useState } from "react";
import { ArrowUpRight, Check, ChevronDown, Copy, History, Link2, RotateCcw, ShieldCheck } from "lucide-react";
import { useLearnOS } from "@/components/providers/learnos-provider";
import { v02Api, type DeletedTask, type WebhookSettings, type WebhookStatus } from "@/lib/v02-api";

function Endpoint({ label, url }: { label: string; url: string }) {
  const { notify } = useLearnOS();
  const [copied, setCopied] = useState(false);
  async function copy() {
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch { notify("无法使用剪贴板，请长按地址复制", "error"); }
  }
  return (
    <div className="min-w-0 space-y-1.5">
      <div className="text-xs font-medium text-muted-foreground">{label}</div>
      <div className="flex min-w-0 items-center gap-2 rounded-xl border border-border bg-background/70 pl-3">
        <code className="min-w-0 flex-1 select-all break-all py-2 text-xs leading-relaxed">{url}</code>
        <button type="button" aria-label={`复制${label}`} title="复制地址" onClick={() => void copy()}
          className="grid h-11 w-11 shrink-0 place-items-center rounded-xl text-primary hover:bg-primary/10">
          {copied ? <Check size={17} /> : <Copy size={16} />}
        </button>
      </div>
    </div>
  );
}

export function AgentConnection({ origin }: { origin: string }) {
  const { notify } = useLearnOS();
  const [hook, setHook] = useState<WebhookStatus | null>(null);
  const [error, setError] = useState(false);
  const [busy, setBusy] = useState(false);
  const [url, setUrl] = useState("");
  const [retryPending, setRetryPending] = useState(false);
  useEffect(() => {
    let live = true;
    v02Api.webhook().then((value) => {
      if (live) { setHook(value); setUrl(value.url); setError(false); }
    }).catch(() => { if (live) setError(true); });
    return () => { live = false; };
  }, []);
  async function configure(input: WebhookSettings) {
    setBusy(true);
    try {
      const saved = await v02Api.setWebhook(input);
      setHook(saved);
      setUrl(saved.url);
      setRetryPending(false);
      notify(saved.enabled ? "签名回调已启用" : "已关闭回调，事件仍可补拉");
    } catch (err) { notify(err instanceof Error ? err.message : "保存失败", "error"); }
    finally { setBusy(false); }
  }
  async function sendSchedule() {
    setBusy(true);
    try {
      const response = await v02Api.dispatchBridgeNotify({ event: "schedule_ready" });
      notify(response.message, response.delivered ? "success" : "error");
    } catch (err) { notify(err instanceof Error ? err.message : "回调失败", "error"); }
    finally { setBusy(false); }
  }

  return (
    <section className="apple-surface min-w-0 space-y-4 rounded-[22px] p-4 sm:p-5" aria-label="Agent 接入">
      <div className="flex flex-wrap items-center gap-2">
        <span className="grid h-9 w-9 place-items-center rounded-xl bg-primary/10 text-primary"><Link2 size={18} /></span>
        <h2 className="text-base font-semibold">Agent 接入</h2>
        <span className="rounded-full bg-primary/10 px-2.5 py-1 text-xs font-medium text-primary">
          {error ? "配置读取失败" : !hook ? "正在读取" : hook.enabled ? "补拉与签名回调" : "事件补拉"}
        </span>
        <a href="/api/bridge/docs" target="_blank" rel="noreferrer"
          className="ml-auto inline-flex min-h-11 items-center gap-1 text-xs font-medium text-primary hover:underline">
          接口文档 <ArrowUpRight size={14} />
        </a>
      </div>
      <div className="grid min-w-0 gap-3 lg:grid-cols-2">
        <Endpoint label="MCP 地址" url={origin + "/api/bridge/mcp"} />
        <Endpoint label="事件地址" url={origin + "/api/bridge/events"} />
      </div>
      <p className="text-[13px] leading-relaxed text-muted-foreground">
        将 MCP 地址和现有 Bearer 凭证分别填入 Muse。建议每 30 秒读取 events，处理后保存 nextCursor。由 Muse 决定何时提醒你。
      </p>
      <details className="group border-t border-border/70 pt-2">
        <summary className="flex min-h-11 cursor-pointer list-none items-center gap-2 text-sm font-medium">
          <ShieldCheck size={16} className="text-primary" />签名回调
          <span className="text-xs font-normal text-muted-foreground">{hook?.enabled ? "已启用" : "按需启用"}</span>
          <ChevronDown className="ml-auto transition-transform group-open:rotate-180" size={16} />
        </summary>
        <form autoComplete="off" className="mt-2 space-y-3 text-[13px]" onSubmit={(event) => {
          event.preventDefault();
          const input = event.currentTarget.elements.namedItem("signingKey") as HTMLInputElement;
          const signingKey = input.value;
          input.value = "";
          void configure({ enabled: true, url: url.trim(), signingKey, retryPending });
        }}>
          <p className="leading-relaxed text-muted-foreground">
            仅在 Muse 有接收服务时开启。任务和日程变更会发送到此地址。密钥只写入一次，修改时需重新填写。
          </p>
          <div className="grid gap-3 lg:grid-cols-2">
            <label className="grid min-w-0 gap-1.5">接收地址
              <input type="url" autoComplete="off" required maxLength={500} value={url} onChange={(e) => setUrl(e.target.value)}
                className="h-11 min-w-0 rounded-xl border border-border bg-background px-3" placeholder="公网 HTTPS 地址，不含密钥" />
            </label>
            <label className="grid min-w-0 gap-1.5">签名密钥
              <input name="signingKey" type="password" autoComplete="new-password" required minLength={32} maxLength={256}
                className="h-11 min-w-0 rounded-xl border border-border bg-background px-3" placeholder="至少 32 个字符，与 Bridge Token 分开" />
            </label>
          </div>
          {hook?.enabled && <label className="flex min-h-11 items-center gap-2">
            <input type="checkbox" checked={retryPending} onChange={(e) => setRetryPending(e.target.checked)} />
            向新地址补发此前未送达的事件
          </label>}
          <div className="flex flex-wrap gap-2">
            <button type="submit" disabled={busy || !hook} className="min-h-11 rounded-xl bg-primary px-4 font-medium text-primary-foreground disabled:opacity-60">
              {hook?.enabled ? "更新签名回调" : "启用签名回调"}
            </button>
            {hook?.enabled && <>
              <button type="button" disabled={busy || hook.url !== url} onClick={() => void sendSchedule()}
                className="min-h-11 rounded-xl border border-border px-4 disabled:opacity-50">发今日排期给 Agent</button>
              <button type="button" disabled={busy} onClick={(e) => { e.currentTarget.form?.reset(); void configure({ enabled: false }); }}
                className="min-h-11 rounded-xl border border-border px-4 text-destructive">关闭回调</button>
            </>}
          </div>
        </form>
      </details>
    </section>
  );
}

export function TaskTrash() {
  const { setTasks, notify } = useLearnOS();
  const [deleted, setDeleted] = useState<DeletedTask[]>([]);
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState("");
  const [failed, setFailed] = useState(false);
  async function refresh() {
    setLoading(true);
    try { setDeleted((await v02Api.listDeletedTasks()).tasks); setFailed(false); }
    catch { setFailed(true); }
    finally { setLoading(false); }
  }
  async function restore(id: string) {
    setBusy(id);
    try {
      const { task } = await v02Api.restoreTask(id);
      setTasks((rows) => [...rows.filter((t) => t.id !== task.id), task]);
      setDeleted((rows) => rows.filter((t) => t.id !== task.id));
      notify(`已恢复到 ${task.plannedDate} 的排期`);
    } catch (err) {
      notify(err instanceof Error ? err.message : "恢复失败", "error");
      void refresh();
    } finally { setBusy(""); }
  }
  return (
    <details className="apple-surface group rounded-2xl px-4 py-2" onToggle={(e) => {
      if (e.currentTarget.open && !busy) void refresh();
    }}>
      <summary className="flex min-h-11 cursor-pointer list-none items-center gap-2 text-sm font-semibold">
        <History size={17} className="text-primary" />任务回收站
        <span className="text-xs font-normal text-muted-foreground">30 天内可恢复</span>
        <ChevronDown className="ml-auto transition-transform group-open:rotate-180" size={16} />
      </summary>
      <div className="max-h-80 divide-y divide-border overflow-auto border-t border-border/70 text-sm">
        {loading || failed || !deleted.length ? (
          <p className="py-4 text-muted-foreground">{loading ? "正在读取…" : failed ? "读取失败，请重新展开" : "暂无可恢复的任务"}</p>
        ) : deleted.map((row) => (
          <div key={row.id} className="flex items-center justify-between gap-3 py-3">
            <div className="min-w-0">
              <p className="font-medium [overflow-wrap:anywhere]">{row.title}</p>
              <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
                原排期 {row.plannedDate} · 可恢复至 {new Date(row.restoreUntil).toLocaleString("zh-CN", { hour12: false })}
              </p>
            </div>
            <button type="button" disabled={Boolean(busy)} onClick={() => void restore(row.id)}
              className="inline-flex min-h-11 shrink-0 items-center gap-1 rounded-xl bg-primary/10 px-3 font-medium text-primary">
              <RotateCcw size={15} />{busy === row.id ? "恢复中…" : "恢复"}
            </button>
          </div>
        ))}
      </div>
    </details>
  );
}
