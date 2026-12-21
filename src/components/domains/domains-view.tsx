"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import {
  ArrowUpRight,
  Edit3,
  PauseCircle,
  PlayCircle,
  Plus,
  Star,
  Trash2,
  X,
} from "lucide-react";
import {
  DOMAIN_COLORS,
  type DomainColor,
  type LearningDomain,
} from "@shared/index";
import { useLearnOS } from "@/components/providers/learnos-provider";
import { Portal } from "@/components/ui/portal";
import { cn, DOMAIN_COLOR_STYLES } from "@/lib/utils";

interface DomainFormState {
  name: string;
  description: string;
  priority: number;
  colorToken: DomainColor;
}

const EMPTY_FORM: DomainFormState = {
  name: "",
  description: "",
  priority: 4,
  colorToken: "teal",
};

export function DomainsView() {
  const { domains, goalsFlat, createDomain, updateDomain, deleteDomain, notify, loading } =
    useLearnOS();

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<LearningDomain | null>(null);
  const [form, setForm] = useState<DomainFormState>(EMPTY_FORM);
  const [submitting, setSubmitting] = useState(false);

  const statsByDomain = useMemo(() => {
    const map = new Map<string, { total: number; avgProgress: number }>();
    for (const d of domains) {
      const list = goalsFlat.filter((g) => g.domainId === d.id);
      const avg = list.length
        ? Math.round(list.reduce((acc, g) => acc + g.progressPct, 0) / list.length)
        : 0;
      map.set(d.id, { total: list.length, avgProgress: avg });
    }
    return map;
  }, [domains, goalsFlat]);

  const openCreate = () => {
    setEditing(null);
    setForm(EMPTY_FORM);
    setModalOpen(true);
  };

  const openEdit = (d: LearningDomain) => {
    setEditing(d);
    setForm({
      name: d.name,
      description: d.description,
      priority: d.priority,
      colorToken: d.colorToken,
    });
    setModalOpen(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.name.trim()) {
      notify("请填写学习方向名称", "error");
      return;
    }
    setSubmitting(true);
    try {
      if (editing) {
        await updateDomain(editing.id, {
          name: form.name.trim(),
          description: form.description.trim(),
          priority: form.priority,
          colorToken: form.colorToken,
        });
      } else {
        await createDomain({
          name: form.name.trim(),
          description: form.description.trim(),
          priority: form.priority,
          colorToken: form.colorToken,
        });
      }
      setModalOpen(false);
    } catch (err) {
      notify(err instanceof Error ? err.message : "保存失败", "error");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* Clean Header */}
      <div className="flex items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold tracking-tight">学习方向</h1>
          <p className="mt-0.5 text-xs text-muted-foreground">
            多领域并行管理，点击星级可随时调整当前阶段优先级。
          </p>
        </div>
        <button
          onClick={openCreate}
          className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg bg-primary px-3.5 py-2 text-xs font-medium text-primary-foreground transition hover:opacity-95"
        >
          <Plus className="h-3.5 w-3.5" />
          <span>新增方向</span>
        </button>
      </div>

      {/* Lightweight Card Grid */}
      {loading && !domains.length ? (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {[1, 2, 3].map((n) => (
            <div key={n} className="h-32 animate-pulse rounded-xl border border-border bg-card" />
          ))}
        </div>
      ) : domains.length === 0 ? (
        <div className="rounded-xl border border-dashed border-border bg-card p-10 text-center text-xs text-muted-foreground">
          暂无学习方向，点击右上角新增一个方向。
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-3">
          {domains.map((d) => {
            const style = DOMAIN_COLOR_STYLES[d.colorToken] ?? DOMAIN_COLOR_STYLES.teal;
            const st = statsByDomain.get(d.id) ?? { total: 0, avgProgress: 0 };
            return (
              <div
                key={d.id}
                className={cn(
                  "group flex flex-col justify-between rounded-xl border border-border bg-card p-4 transition hover:border-primary/35",
                  !d.isActive && "opacity-60"
                )}
              >
                <div className="space-y-2.5">
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex min-w-0 items-center gap-2">
                      <span className={cn("h-2.5 w-2.5 shrink-0 rounded-full", style.dot)} />
                      <h2 className="truncate text-sm font-semibold">{d.name}</h2>
                      {!d.isActive && (
                        <span className="shrink-0 rounded bg-secondary px-1.5 py-0.5 text-[10px] text-muted-foreground">
                          暂停
                        </span>
                      )}
                    </div>

                    <div className="flex shrink-0 items-center gap-0.5 opacity-80 transition group-hover:opacity-100">
                      <button
                        onClick={() => openEdit(d)}
                        title="编辑"
                        className="rounded p-1 text-muted-foreground hover:bg-secondary hover:text-foreground"
                      >
                        <Edit3 className="h-3.5 w-3.5" />
                      </button>
                      <button
                        onClick={() =>
                          void updateDomain(d.id, { isActive: !d.isActive }).catch((err) =>
                            notify(err instanceof Error ? err.message : "操作失败", "error")
                          )
                        }
                        title={d.isActive ? "暂停" : "启用"}
                        className="rounded p-1 text-muted-foreground hover:bg-secondary hover:text-foreground"
                      >
                        {d.isActive ? (
                          <PauseCircle className="h-3.5 w-3.5" />
                        ) : (
                          <PlayCircle className="h-3.5 w-3.5" />
                        )}
                      </button>
                      <button
                        onClick={() =>
                          void deleteDomain(d.id).catch((err) =>
                            notify(err instanceof Error ? err.message : "删除失败", "error")
                          )
                        }
                        title="删除"
                        className="rounded p-1 text-muted-foreground hover:text-destructive"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>

                  {d.description && (
                    <p className="line-clamp-1 text-xs text-muted-foreground">{d.description}</p>
                  )}

                  {/* Compact Priority Stars */}
                  <div className="flex items-center gap-0.5">
                    {[1, 2, 3, 4, 5].map((star) => (
                      <button
                        key={star}
                        onClick={() =>
                          void updateDomain(d.id, { priority: star }).catch((err) =>
                            notify(err instanceof Error ? err.message : "更新失败", "error")
                          )
                        }
                        title={`优先级 ${star}`}
                        className="p-0.5"
                      >
                        <Star
                          className={cn(
                            "h-3 w-3",
                            star <= d.priority
                              ? "fill-amber-400 text-amber-500"
                              : "text-muted-foreground/25"
                          )}
                        />
                      </button>
                    ))}
                  </div>
                </div>

                {/* Clean Bottom Progress & Link */}
                <div className="mt-4 space-y-2">
                  <div className="h-1 w-full overflow-hidden rounded-full bg-secondary">
                    <div
                      className={cn("h-full rounded-full transition-all", style.dot)}
                      style={{ width: `${st.avgProgress}%` }}
                    />
                  </div>
                  <div className="flex items-center justify-between text-xs text-muted-foreground">
                    <span className="font-mono tabular-nums">
                      {st.total} 目标 · {st.avgProgress}%
                    </span>
                    <Link
                      href={`/goals?domain=${d.id}`}
                      className="inline-flex items-center gap-0.5 font-medium text-foreground hover:text-primary"
                    >
                      <span>目标树</span>
                      <ArrowUpRight className="h-3.5 w-3.5" />
                    </Link>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Modal */}
      {modalOpen && (
        <Portal lockScroll>
          <div className="apple-backdrop-enter fixed inset-0 z-[100] flex items-end justify-center bg-black/50 p-0 backdrop-blur-sm sm:items-center sm:p-4">
            <div className="apple-modal-enter w-full max-w-md rounded-t-[26px] border border-border bg-card p-5 shadow-2xl sm:rounded-[24px]">
            <div className="flex items-center justify-between pb-3">
              <h3 className="text-sm font-semibold">
                {editing ? "编辑学习方向" : "新增学习方向"}
              </h3>
              <button
                onClick={() => setModalOpen(false)}
                className="rounded p-1 text-muted-foreground hover:bg-secondary"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleSubmit} className="space-y-3.5 text-sm">
              <div>
                <label className="mb-1 block text-xs text-muted-foreground">方向名称 *</label>
                <input
                  type="text"
                  required
                  value={form.name}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                  placeholder="例如：医学基础与临床能力"
                  className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm focus:border-primary focus:outline-none"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs text-muted-foreground">一句话说明</label>
                <input
                  type="text"
                  value={form.description}
                  onChange={(e) => setForm({ ...form, description: e.target.value })}
                  placeholder="简述核心课程或能力范围"
                  className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm focus:border-primary focus:outline-none"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs text-muted-foreground">
                  优先级：{form.priority} / 5
                </label>
                <input
                  type="range"
                  min={1}
                  max={5}
                  value={form.priority}
                  onChange={(e) => setForm({ ...form, priority: Number(e.target.value) })}
                  className="w-full accent-teal-600"
                />
              </div>

              <div>
                <label className="mb-1.5 block text-xs text-muted-foreground">颜色标记</label>
                <div className="flex flex-wrap gap-2">
                  {DOMAIN_COLORS.map((color) => {
                    const st = DOMAIN_COLOR_STYLES[color];
                    const selected = form.colorToken === color;
                    return (
                      <button
                        type="button"
                        key={color}
                        onClick={() => setForm({ ...form, colorToken: color })}
                        className={cn(
                          "flex h-7 w-7 items-center justify-center rounded-full border transition",
                          selected ? "border-foreground scale-110" : "border-border"
                        )}
                        title={st.label}
                      >
                        <span className={cn("h-4 w-4 rounded-full", st.dot)} />
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="rounded-lg border border-border px-3.5 py-1.5 text-xs text-muted-foreground hover:bg-secondary"
                >
                  取消
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="rounded-lg bg-primary px-4 py-1.5 text-xs font-medium text-primary-foreground disabled:opacity-50"
                >
                  {submitting ? "保存中..." : "保存"}
                </button>
              </div>
            </form>
          </div>
        </div>
        </Portal>
      )}
    </div>
  );
}
