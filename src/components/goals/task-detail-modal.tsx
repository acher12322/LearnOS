"use client";

import React, { useState } from "react";
import { Calendar, CheckCircle2, Edit3, Plus, Trash2, X } from "lucide-react";
import {
  GOAL_LEVEL_LABELS,
  GOAL_STATUS_LABELS,
  type GoalTreeNode,
  type LearningDomain,
} from "@shared/index";
import {
  cn,
  DOMAIN_COLOR_STYLES,
  GOAL_LEVEL_BADGE_STYLES,
  GOAL_STATUS_BADGE_STYLES,
} from "@/lib/utils";
import { DAILY_CATEGORY_STYLES, parseTaskCategory } from "@/lib/task-category";
import { Portal } from "@/components/ui/portal";

interface TaskDetailModalProps {
  goal: GoalTreeNode | null;
  domain?: LearningDomain;
  onClose: () => void;
  onUpdateProgress: (id: string, progressPct: number, done: boolean) => Promise<void>;
  onEdit: (goal: GoalTreeNode) => void;
  onAddSubGoal?: (goal: GoalTreeNode) => void;
  onDelete: (id: string) => Promise<void>;
}

export function TaskDetailModal({
  goal,
  domain,
  onClose,
  onUpdateProgress,
  onEdit,
  onAddSubGoal,
  onDelete,
}: TaskDetailModalProps) {
  const [busy, setBusy] = useState(false);

  if (!goal) return null;

  const dStyle = domain
    ? DOMAIN_COLOR_STYLES[domain.colorToken]
    : DOMAIN_COLOR_STYLES.slate;
  const { category, cleanOutcome } = parseTaskCategory(goal, domain?.name);
  const catStyle = DAILY_CATEGORY_STYLES[category];

  const handleSetProgress = async (pct: number) => {
    setBusy(true);
    try {
      await onUpdateProgress(goal.id, pct, pct >= 100);
    } finally {
      setBusy(false);
    }
  };

  const handleDelete = async () => {
    setBusy(true);
    try {
      await onDelete(goal.id);
      onClose();
    } finally {
      setBusy(false);
    }
  };

  return (
    <Portal lockScroll>
      <div
        className="apple-backdrop-enter fixed inset-0 z-[100] flex items-end justify-center bg-black/50 p-0 backdrop-blur-sm sm:items-center sm:p-4"
        onClick={onClose}
      >
        <div
          role="dialog"
          aria-modal="true"
          aria-label="目标详情"
          className="apple-modal-enter max-h-[88dvh] w-full max-w-lg overflow-y-auto rounded-t-[26px] border border-border bg-card p-5 pb-[calc(1.25rem+env(safe-area-inset-bottom))] shadow-2xl sm:rounded-[24px] sm:pb-5"
          onClick={(e) => e.stopPropagation()}
        >
        {/* Top Metadata */}
        <div className="flex items-start justify-between gap-3">
          <div className="flex flex-wrap items-center gap-1.5">
            <span
              className={cn(
                "rounded border px-2 py-0.5 text-[11px] font-medium",
                catStyle.badge
              )}
            >
              {category}
            </span>
            <span
              className={cn(
                "rounded border px-2 py-0.5 text-[11px] font-medium",
                GOAL_LEVEL_BADGE_STYLES[goal.level]
              )}
            >
              {GOAL_LEVEL_LABELS[goal.level]}
            </span>
            {domain && goal.level !== "day" && (
              <span className="inline-flex items-center gap-1 rounded border border-border bg-background px-2 py-0.5 text-[11px]">
                <span className={cn("h-2 w-2 rounded-full", dStyle.dot)} />
                <span>{domain.name}</span>
              </span>
            )}
            <span
              className={cn(
                "rounded border px-2 py-0.5 text-[11px]",
                GOAL_STATUS_BADGE_STYLES[goal.status]
              )}
            >
              {GOAL_STATUS_LABELS[goal.status]}
            </span>
          </div>
          <button
            onClick={onClose}
            className="rounded-md p-1 text-muted-foreground hover:bg-secondary"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Title & Date */}
        <div className="mt-3 space-y-1.5">
          <h2 className="text-base font-semibold leading-snug sm:text-lg">{goal.title}</h2>
          {goal.targetDate && (
            <div className="inline-flex items-center gap-1.5 text-xs text-muted-foreground">
              <Calendar className="h-3.5 w-3.5" />
              <span className="font-mono">日期：{goal.targetDate}</span>
            </div>
          )}
        </div>

        {/* Expected Outcome */}
        {cleanOutcome && (
          <div className="mt-4 rounded-xl bg-background p-3 text-xs leading-relaxed">
            <div className="mb-1 font-medium text-muted-foreground">预期成果</div>
            <div>{cleanOutcome}</div>
          </div>
        )}

        {/* Acceptance Criteria */}
        <div className="mt-3 rounded-xl border border-border bg-background/60 p-3 text-xs">
          <div className="mb-1.5 font-medium text-muted-foreground">
            成果验收标准（{goal.acceptanceCriteria.length} 项）
          </div>
          {goal.acceptanceCriteria.length > 0 ? (
            <ul className="space-y-1.5">
              {goal.acceptanceCriteria.map((c, idx) => (
                <li key={idx} className="flex items-start gap-2 text-foreground/90">
                  <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-primary" />
                  <span>{c}</span>
                </li>
              ))}
            </ul>
          ) : (
            <div className="text-muted-foreground">暂无验收标准，可点下方「编辑」补充。</div>
          )}
        </div>

        {/* Quick Progress Bar */}
        <div className="mt-4 space-y-2">
          <div className="flex items-center justify-between text-xs">
            <span className="text-muted-foreground">推进进度</span>
            <span className="font-mono font-semibold text-primary">{goal.progressPct}%</span>
          </div>
          <div className="h-2 w-full overflow-hidden rounded-full bg-secondary">
            <div
              className="h-full rounded-full bg-primary transition-all"
              style={{ width: `${goal.progressPct}%` }}
            />
          </div>
          <div className="grid grid-cols-5 gap-1.5">
            {[0, 25, 50, 75, 100].map((v) => (
              <button
                key={v}
                disabled={busy}
                onClick={() => void handleSetProgress(v)}
                className={cn(
                  "rounded-lg border py-1 font-mono text-xs transition",
                  goal.progressPct === v
                    ? "border-primary bg-accent font-semibold text-accent-foreground"
                    : "border-border bg-background text-muted-foreground hover:bg-secondary"
                )}
              >
                {v === 100 ? "完成" : `${v}%`}
              </button>
            ))}
          </div>
        </div>

        {/* Footer Actions */}
        <div className="mt-5 flex flex-wrap items-center justify-between gap-2 border-t border-border pt-3.5">
          <button
            disabled={busy}
            onClick={() => void handleDelete()}
            className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs text-muted-foreground hover:bg-destructive/10 hover:text-destructive"
          >
            <Trash2 className="h-3.5 w-3.5" />
            <span>删除</span>
          </button>

          <div className="flex items-center gap-2">
            {onAddSubGoal && goal.level !== "day" && (
              <button
                onClick={() => {
                  onClose();
                  onAddSubGoal(goal);
                }}
                className="inline-flex items-center gap-1 rounded-lg border border-border bg-background px-3 py-1.5 text-xs font-medium hover:bg-secondary"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>拆解子任务</span>
              </button>
            )}
            <button
              onClick={() => {
                onClose();
                onEdit(goal);
              }}
              className="inline-flex items-center gap-1 rounded-lg bg-primary px-3.5 py-1.5 text-xs font-medium text-primary-foreground"
            >
              <Edit3 className="h-3.5 w-3.5" />
              <span>编辑详情</span>
            </button>
          </div>
        </div>
      </div>
    </div>
    </Portal>
  );
}
