"use client";

import React, { useEffect, useState } from "react";
import { CheckCircle2, X } from "lucide-react";
import type { TaskRecord } from "@shared/index";
import { Portal } from "@/components/ui/portal";

interface CompleteEvidenceModalProps {
  task: TaskRecord | null;
  onClose: () => void;
  onConfirm: (payload: {
    task: TaskRecord;
    actualMinutes: number;
    evidenceNote: string;
  }) => Promise<void>;
}

export function CompleteEvidenceModal({
  task,
  onClose,
  onConfirm,
}: CompleteEvidenceModalProps) {
  const [actualMinutes, setActualMinutes] = useState<number | "">("");
  const [evidenceNote, setEvidenceNote] = useState("");
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!task) return;
    setActualMinutes(task.actualMinutes || "");
    setEvidenceNote(task.evidenceNote || "");
  }, [task]);

  if (!task) return null;

  const submit = async (skipNote: boolean) => {
    setSubmitting(true);
    try {
      const safeMin = Math.min(1440, Math.max(0, Math.round(actualMinutes || 0)));
      await onConfirm({
        task,
        actualMinutes: safeMin,
        evidenceNote: skipNote ? task.evidenceNote || "" : evidenceNote.trim(),
      });
      onClose();
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Portal lockScroll>
      <div
        className="apple-backdrop-enter fixed inset-0 z-[100] flex items-end justify-center bg-black/50 p-0 backdrop-blur-sm sm:items-center sm:p-4"
        onClick={() => !submitting && onClose()}
      >
        <div
          role="dialog"
          aria-modal="true"
          aria-label="任务成果验收"
          className="apple-modal-enter w-full min-w-0 max-w-md space-y-4 [overflow-wrap:anywhere] rounded-t-[26px] border border-border bg-card p-5 pb-[calc(1.5rem+env(safe-area-inset-bottom))] shadow-2xl sm:rounded-[24px] sm:pb-5"
          onClick={(e) => e.stopPropagation()}
        >
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <h3 className="text-sm font-semibold">成果验收完成</h3>
              <p className="mt-0.5 text-xs text-muted-foreground">{task.title}</p>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="关闭验收"
              className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-secondary/80 p-1.5 sm:h-8 sm:w-8 text-muted-foreground hover:bg-secondary"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          {task.acceptanceCriteria.length > 0 && (
            <div className="rounded-xl border border-border bg-background/70 p-3 text-xs">
              <div className="mb-1.5 font-medium text-muted-foreground">验收标准自查</div>
              <ul className="space-y-1">
                {task.acceptanceCriteria.map((c, idx) => (
                  <li key={idx} className="flex items-start gap-1.5 text-foreground/90">
                    <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-primary" />
                    <span className="min-w-0">{c}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}

          <form
            onSubmit={(e) => {
              e.preventDefault();
              void submit(false);
            }}
            className="space-y-3 text-xs"
          >
            <div>
              <label className="mb-1 block font-medium text-muted-foreground">
                实际用时（分钟，含已记录的专注时间）
              </label>
              <input
                type="number"
                min={0}
                max={1440}
                value={actualMinutes}
                placeholder="未计时可留空"
                onChange={(e) => setActualMinutes(e.target.value === "" ? "" : Number(e.target.value))}
                className="h-9 w-full rounded-xl border border-border bg-background px-3 font-mono text-sm focus:border-primary focus:outline-none"
              />
            </div>

            <div>
              <label className="mb-1 block font-medium text-muted-foreground">
                完成成果 / 复盘一句话（可选）
              </label>
              <textarea
                rows={2}
                autoFocus
                value={evidenceNote}
                onChange={(e) => setEvidenceNote(e.target.value)}
                placeholder="例如：完成方差分析 8 道题，整理了非参数检验对比表..."
                className="w-full rounded-xl border border-border bg-background p-2.5 text-xs focus:border-primary focus:outline-none"
              />
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
              <button
                type="button"
                disabled={submitting}
                onClick={() => void submit(true)}
                className="min-h-11 rounded-xl border border-border px-3 py-2 text-muted-foreground sm:min-h-9 hover:text-foreground"
              >
                跳过备注直接完成
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="inline-flex min-h-11 items-center gap-1 rounded-xl bg-primary px-4 py-2 font-medium sm:min-h-9 text-primary-foreground shadow-sm disabled:opacity-50"
              >
                <CheckCircle2 className="h-3.5 w-3.5" />
                <span>{submitting ? "保存中..." : "确认验收完成"}</span>
              </button>
            </div>
          </form>
        </div>
      </div>
    </Portal>
  );
}
