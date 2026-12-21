"use client";

import React, { useEffect, useMemo, useState } from "react";
import { Plus, Trash2, X } from "lucide-react";
import { Portal } from "@/components/ui/portal";
import {
  GOAL_LEVEL_LABELS,
  GOAL_LEVELS,
  GOAL_STATUS_LABELS,
  GOAL_STATUSES,
  isValidGoalHierarchy,
  type GoalLevel,
  type GoalStatus,
  type GoalTreeNode,
  type LearningDomain,
} from "@shared/index";

interface GoalEditorDrawerProps {
  open: boolean;
  onClose: () => void;
  domains: LearningDomain[];
  allGoals: GoalTreeNode[];
  editingGoal: GoalTreeNode | null;
  presetParent: GoalTreeNode | null;
  defaultDomainId?: string;
  onSave: (payload: {
    id?: string;
    domainId: string;
    parentId: string | null;
    level: GoalLevel;
    title: string;
    expectedOutcome: string;
    acceptanceCriteria: string[];
    targetDate: string | null;
    progressPct: number;
    status: GoalStatus;
  }) => Promise<void>;
}

export function GoalEditorDrawer({
  open,
  onClose,
  domains,
  allGoals,
  editingGoal,
  presetParent,
  defaultDomainId,
  onSave,
}: GoalEditorDrawerProps) {
  const [domainId, setDomainId] = useState("");
  const [parentId, setParentId] = useState<string>("");
  const [level, setLevel] = useState<GoalLevel>("semester");
  const [title, setTitle] = useState("");
  const [expectedOutcome, setExpectedOutcome] = useState("");
  const [criteria, setCriteria] = useState<string[]>([]);
  const [newCriterion, setNewCriterion] = useState("");
  const [targetDate, setTargetDate] = useState("");
  const [progressPct, setProgressPct] = useState(0);
  const [status, setStatus] = useState<GoalStatus>("active");
  const [saving, setSaving] = useState(false);

  const selectedParent = useMemo(
    () => allGoals.find((g) => g.id === parentId) ?? null,
    [allGoals, parentId]
  );

  // Only levels strictly deeper than the selected parent are valid
  const allowedLevels = useMemo(() => {
    if (!selectedParent) return GOAL_LEVELS;
    return GOAL_LEVELS.filter((lv) => isValidGoalHierarchy(selectedParent.level, lv));
  }, [selectedParent]);

  // Valid parent candidates in the same domain
  const parentCandidates = useMemo(() => {
    return allGoals.filter((g) => {
      if (editingGoal && g.id === editingGoal.id) return false;
      if (domainId && g.domainId !== domainId) return false;
      return g.level !== "day";
    });
  }, [allGoals, domainId, editingGoal]);

  useEffect(() => {
    if (!open) return;
    if (editingGoal) {
      setDomainId(editingGoal.domainId);
      setParentId(editingGoal.parentId ?? "");
      setLevel(editingGoal.level);
      setTitle(editingGoal.title);
      setExpectedOutcome(editingGoal.expectedOutcome);
      setCriteria(editingGoal.acceptanceCriteria ?? []);
      setTargetDate(editingGoal.targetDate ?? "");
      setProgressPct(editingGoal.progressPct);
      setStatus(editingGoal.status);
    } else if (presetParent) {
      const nextValid =
        GOAL_LEVELS.find((lv) => isValidGoalHierarchy(presetParent.level, lv)) ?? "day";
      setDomainId(presetParent.domainId);
      setParentId(presetParent.id);
      setLevel(nextValid);
      setTitle("");
      setExpectedOutcome("");
      setCriteria([]);
      setTargetDate("");
      setProgressPct(0);
      setStatus("active");
    } else {
      setDomainId(defaultDomainId || domains[0]?.id || "");
      setParentId("");
      setLevel("semester");
      setTitle("");
      setExpectedOutcome("");
      setCriteria([]);
      setTargetDate("");
      setProgressPct(0);
      setStatus("active");
    }
    setNewCriterion("");
  }, [open, editingGoal, presetParent, defaultDomainId, domains]);

  // Auto-adjust level if parent changes and current level becomes invalid
  useEffect(() => {
    if (selectedParent && !isValidGoalHierarchy(selectedParent.level, level)) {
      const fallback = allowedLevels[0];
      if (fallback) setLevel(fallback);
    }
  }, [selectedParent, level, allowedLevels]);

  if (!open) return null;

  const addCriterion = () => {
    const trimmed = newCriterion.trim();
    if (!trimmed) return;
    setCriteria((prev) => [...prev, trimmed]);
    setNewCriterion("");
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !domainId) return;
    const finalCriteria = newCriterion.trim()
      ? [...criteria, newCriterion.trim()]
      : criteria;
    setSaving(true);
    try {
      await onSave({
        id: editingGoal?.id,
        domainId,
        parentId: parentId || null,
        level,
        title: title.trim(),
        expectedOutcome: expectedOutcome.trim(),
        acceptanceCriteria: finalCriteria,
        targetDate: targetDate || null,
        progressPct,
        status,
      });
      onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <Portal lockScroll>
      <div className="apple-backdrop-enter fixed inset-0 z-[100] flex justify-end bg-black/50 backdrop-blur-sm">
        <div
          role="dialog"
          aria-modal="true"
          aria-label="成长目标编辑器"
          className="apple-drawer-enter flex h-full w-full max-w-lg flex-col border-l border-border bg-card shadow-2xl"
        >
        <div className="flex items-center justify-between border-b border-border px-5 py-4">
          <div>
            <h2 className="text-base font-semibold">
              {editingGoal
                ? "编辑成长目标"
                : presetParent
                  ? "拆解下级子目标"
                  : "新建成长目标"}
            </h2>
            {presetParent && (
              <p className="mt-0.5 text-xs text-muted-foreground">
                上级目标：{presetParent.title}（{GOAL_LEVEL_LABELS[presetParent.level]}）
              </p>
            )}
          </div>
          <button
            onClick={onClose}
            className="rounded-md p-1.5 text-muted-foreground hover:bg-secondary"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="flex-1 space-y-4 overflow-y-auto px-5 py-4 text-sm">
          {/* Domain & Parent */}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-medium text-muted-foreground">
                所属学习方向 *
              </label>
              <select
                required
                value={domainId}
                onChange={(e) => {
                  setDomainId(e.target.value);
                  setParentId("");
                }}
                className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm"
              >
                {domains.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-muted-foreground">
                目标层级（7 级体系）*
              </label>
              <select
                required
                value={level}
                onChange={(e) => setLevel(e.target.value as GoalLevel)}
                className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm"
              >
                {allowedLevels.map((lv) => (
                  <option key={lv} value={lv}>
                    {GOAL_LEVEL_LABELS[lv]}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-muted-foreground">
              上级父目标（可选，自动校验父子层级合法性）
            </label>
            <select
              value={parentId}
              onChange={(e) => setParentId(e.target.value)}
              className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm"
            >
              <option value="">无上级（作为该方向顶层目标）</option>
              {parentCandidates.map((g) => (
                <option key={g.id} value={g.id}>
                  [{GOAL_LEVEL_LABELS[g.level]}] {g.title}
                </option>
              ))}
            </select>
          </div>

          {/* Title */}
          <div>
            <label className="mb-1 block text-xs font-medium text-muted-foreground">
              目标名称 *
            </label>
            <input
              type="text"
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="例如：本周掌握统计学多样本均数比较并完成实战题"
              className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm focus:border-primary focus:outline-none"
            />
          </div>

          {/* Expected Outcome */}
          <div>
            <label className="mb-1 block text-xs font-medium text-muted-foreground">
              预期成果（不能仅写耗时，要写清可交付结果）
            </label>
            <textarea
              rows={2}
              value={expectedOutcome}
              onChange={(e) => setExpectedOutcome(e.target.value)}
              placeholder="例如：形成 ANOVA 与非参数检验决策树，独立完成 12 道临床统计题"
              className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm focus:border-primary focus:outline-none"
            />
          </div>

          {/* Acceptance Criteria Checklist */}
          <div className="space-y-2">
            <label className="block text-xs font-medium text-muted-foreground">
              成果验收标准（用于学习监督与 AI 提问抽查）
            </label>
            <div className="flex gap-2">
              <input
                type="text"
                value={newCriterion}
                onChange={(e) => setNewCriterion(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    addCriterion();
                  }
                }}
                placeholder="输入一条具体可验收标准后按回车或点添加..."
                className="flex-1 rounded-lg border border-border bg-background px-3 py-1.5 text-xs focus:border-primary focus:outline-none"
              />
              <button
                type="button"
                onClick={addCriterion}
                className="inline-flex items-center gap-1 rounded-lg bg-secondary px-3 py-1.5 text-xs font-medium text-secondary-foreground hover:opacity-90"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>添加</span>
              </button>
            </div>
            {criteria.length > 0 && (
              <ul className="space-y-1.5">
                {criteria.map((c, idx) => (
                  <li
                    key={idx}
                    className="flex items-center justify-between gap-2 rounded-lg border border-border bg-background px-3 py-1.5 text-xs"
                  >
                    <span>
                      {idx + 1}. {c}
                    </span>
                    <button
                      type="button"
                      onClick={() => setCriteria((prev) => prev.filter((_, i) => i !== idx))}
                      className="text-muted-foreground hover:text-destructive"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>

          {/* Target Date & Status */}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-medium text-muted-foreground">
                目标完成日期
              </label>
              <input
                type="date"
                value={targetDate}
                onChange={(e) => setTargetDate(e.target.value)}
                className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-muted-foreground">
                当前状态
              </label>
              <select
                value={status}
                onChange={(e) => setStatus(e.target.value as GoalStatus)}
                className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm"
              >
                {GOAL_STATUSES.map((st) => (
                  <option key={st} value={st}>
                    {GOAL_STATUS_LABELS[st]}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Progress */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-xs">
              <span className="font-medium text-muted-foreground">当前进度</span>
              <span className="font-mono font-semibold tabular-nums text-primary">
                {progressPct}%
              </span>
            </div>
            <input
              type="range"
              min={0}
              max={100}
              step={5}
              value={progressPct}
              onChange={(e) => setProgressPct(Number(e.target.value))}
              className="w-full accent-teal-600"
            />
            <div className="flex justify-between gap-1.5">
              {[0, 25, 50, 75, 100].map((v) => (
                <button
                  type="button"
                  key={v}
                  onClick={() => setProgressPct(v)}
                  className="flex-1 rounded border border-border bg-background py-1 text-[11px] font-mono text-muted-foreground hover:bg-secondary"
                >
                  {v}%
                </button>
              ))}
            </div>
          </div>

          <div className="flex justify-end gap-2 border-t border-border pt-4">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-border px-4 py-2 text-xs font-medium text-muted-foreground hover:bg-secondary"
            >
              取消
            </button>
            <button
              type="submit"
              disabled={saving}
              className="rounded-lg bg-primary px-5 py-2 text-xs font-medium text-primary-foreground shadow-sm hover:opacity-95 disabled:opacity-50"
            >
              {saving ? "保存中..." : editingGoal ? "保存更新" : "确认创建目标"}
            </button>
          </div>
        </form>
      </div>
    </div>
    </Portal>
  );
}
