"use client";

import React, { useEffect, useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import {
  Calendar as CalendarIcon,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Edit3,
  ListTree,
  Plus,
  Search,
  Trash2,
} from "lucide-react";
import {
  GOAL_LEVEL_LABELS,
  GOAL_LEVELS,
  GOAL_STATUS_LABELS,
  GOAL_STATUSES,
  type GoalLevel,
  type GoalStatus,
  type GoalTreeNode,
} from "@shared/index";
import { useLearnOS } from "@/components/providers/learnos-provider";
import { CalendarDrilldownView } from "./calendar-drilldown-view";
import { GoalEditorDrawer } from "./goal-editor-drawer";
import { cn, DOMAIN_COLOR_STYLES, GOAL_LEVEL_BADGE_STYLES } from "@/lib/utils";

export function GoalsTreeView() {
  const [viewMode, setViewMode] = useState<"calendar" | "outline">("calendar");

  if (viewMode === "calendar") {
    return <CalendarDrilldownView onSwitchToOutline={() => setViewMode("outline")} />;
  }

  return <OutlineGoalsView onSwitchToCalendar={() => setViewMode("calendar")} />;
}

function OutlineGoalsView({ onSwitchToCalendar }: { onSwitchToCalendar: () => void }) {
  const searchParams = useSearchParams();
  const { domains, goalsTree, goalsFlat, createGoal, updateGoal, deleteGoal, notify } =
    useLearnOS();

  const [domainFilter, setDomainFilter] = useState<string>("all");
  const [levelFilter, setLevelFilter] = useState<GoalLevel | "all">("all");
  const [statusFilter, setStatusFilter] = useState<GoalStatus | "all">("all");
  const [query, setQuery] = useState("");
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>({});
  const [expandedDetail, setExpandedDetail] = useState<Record<string, boolean>>({});

  const [drawerOpen, setDrawerOpen] = useState(false);
  const [editingGoal, setEditingGoal] = useState<GoalTreeNode | null>(null);
  const [presetParent, setPresetParent] = useState<GoalTreeNode | null>(null);

  useEffect(() => {
    const d = searchParams.get("domain");
    if (d) setDomainFilter(d);
  }, [searchParams]);

  const domainMap = useMemo(() => new Map(domains.map((d) => [d.id, d])), [domains]);

  const matchesGoal = (g: GoalTreeNode): boolean => {
    if (domainFilter !== "all" && g.domainId !== domainFilter) return false;
    if (levelFilter !== "all" && g.level !== levelFilter) return false;
    if (statusFilter !== "all" && g.status !== statusFilter) return false;
    if (query.trim()) {
      const q = query.trim().toLowerCase();
      return (
        g.title.toLowerCase().includes(q) ||
        g.expectedOutcome.toLowerCase().includes(q) ||
        g.acceptanceCriteria.some((c) => c.toLowerCase().includes(q))
      );
    }
    return true;
  };

  const filteredTree = useMemo(() => {
    const filterNodes = (nodes: GoalTreeNode[]): GoalTreeNode[] => {
      const out: GoalTreeNode[] = [];
      for (const n of nodes) {
        const nextChildren = filterNodes(n.children ?? []);
        if (matchesGoal(n) || nextChildren.length > 0) {
          out.push({ ...n, children: nextChildren });
        }
      }
      return out;
    };
    return filterNodes(goalsTree);
  }, [goalsTree, domainFilter, levelFilter, statusFilter, query]);

  const handleSave = async (payload: {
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
  }) => {
    try {
      if (payload.id) {
        const { id, ...rest } = payload;
        await updateGoal(id, rest);
      } else {
        const { id: _unused, ...rest } = payload;
        await createGoal({ ...rest, linkedProjectId: null });
      }
    } catch (err) {
      notify(err instanceof Error ? err.message : "保存失败", "error");
      throw err;
    }
  };

  const renderRow = (node: GoalTreeNode, depth = 0): React.ReactNode => {
    const domain = domainMap.get(node.domainId);
    const domainStyle = domain
      ? DOMAIN_COLOR_STYLES[domain.colorToken]
      : DOMAIN_COLOR_STYLES.slate;
    const hasChildren = node.children && node.children.length > 0;
    const isCollapsed = !!collapsed[node.id];
    const showDetail = !!expandedDetail[node.id];
    const hasDetail = !!node.expectedOutcome || node.acceptanceCriteria.length > 0;

    return (
      <React.Fragment key={node.id}>
        <div
          className="group border-b border-border last:border-b-0 transition hover:bg-secondary/30"
          style={{ paddingLeft: `${12 + Math.min(depth * 22, 88)}px` }}
        >
          <div className="flex flex-col gap-2 py-3 pr-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex min-w-0 flex-1 items-start gap-2">
              {hasChildren ? (
                <button
                  onClick={() =>
                    setCollapsed((prev) => ({ ...prev, [node.id]: !prev[node.id] }))
                  }
                  className="mt-0.5 rounded p-0.5 text-muted-foreground hover:bg-secondary"
                >
                  {isCollapsed ? (
                    <ChevronRight className="h-3.5 w-3.5" />
                  ) : (
                    <ChevronDown className="h-3.5 w-3.5" />
                  )}
                </button>
              ) : (
                <span className="mt-1 inline-block h-3.5 w-4 shrink-0 text-center text-[10px] text-muted-foreground/40">
                  •
                </span>
              )}

              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span
                    className={cn(
                      "rounded border px-1.5 py-0.5 text-[10px] font-medium",
                      GOAL_LEVEL_BADGE_STYLES[node.level]
                    )}
                  >
                    {GOAL_LEVEL_LABELS[node.level]}
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      hasDetail &&
                      setExpandedDetail((prev) => ({ ...prev, [node.id]: !prev[node.id] }))
                    }
                    className={cn(
                      "text-left text-sm font-medium",
                      hasDetail && "hover:text-primary"
                    )}
                  >
                    {node.title}
                  </button>
                </div>

                <div className="mt-1 flex flex-wrap items-center gap-2.5 text-[11px] text-muted-foreground">
                  {domain && (
                    <span className="inline-flex items-center gap-1">
                      <span className={cn("h-1.5 w-1.5 rounded-full", domainStyle.dot)} />
                      <span>{domain.name}</span>
                    </span>
                  )}
                  {node.targetDate && <span className="font-mono">{node.targetDate}</span>}
                  {node.acceptanceCriteria.length > 0 && (
                    <button
                      type="button"
                      onClick={() =>
                        setExpandedDetail((prev) => ({ ...prev, [node.id]: !prev[node.id] }))
                      }
                      className="inline-flex items-center gap-1 text-primary/90 hover:underline"
                    >
                      <CheckCircle2 className="h-3 w-3" />
                      <span>
                        {showDetail
                          ? "收起验收标准"
                          : `验收标准 (${node.acceptanceCriteria.length})`}
                      </span>
                    </button>
                  )}
                </div>
              </div>
            </div>

            <div className="flex shrink-0 items-center gap-3 pl-6 sm:pl-0">
              <div className="flex items-center gap-2">
                <div className="h-1.5 w-16 overflow-hidden rounded-full bg-secondary">
                  <div
                    className="h-full rounded-full bg-primary"
                    style={{ width: `${node.progressPct}%` }}
                  />
                </div>
                <span className="w-8 text-right font-mono text-xs tabular-nums text-muted-foreground">
                  {node.progressPct}%
                </span>
              </div>

              <div className="flex items-center gap-1">
                {node.level !== "day" && (
                  <button
                    onClick={() => {
                      setEditingGoal(null);
                      setPresetParent(node);
                      setDrawerOpen(true);
                    }}
                    className="rounded-md border border-border bg-background px-2 py-1 text-[11px] text-muted-foreground hover:border-primary/40 hover:text-primary"
                  >
                    + 子目标
                  </button>
                )}
                <button
                  onClick={() => {
                    setEditingGoal(node);
                    setPresetParent(null);
                    setDrawerOpen(true);
                  }}
                  className="rounded p-1 text-muted-foreground hover:bg-secondary hover:text-foreground"
                >
                  <Edit3 className="h-3.5 w-3.5" />
                </button>
                <button
                  onClick={() =>
                    void deleteGoal(node.id).catch((err) =>
                      notify(err instanceof Error ? err.message : "删除失败", "error")
                    )
                  }
                  className="rounded p-1 text-muted-foreground hover:text-destructive"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          </div>

          {showDetail && hasDetail && (
            <div className="mb-3 ml-6 mr-3 space-y-1.5 rounded-lg bg-background/80 p-3 text-xs">
              {node.expectedOutcome && (
                <div className="text-muted-foreground">
                  <span className="font-medium text-foreground">预期成果：</span>
                  {node.expectedOutcome}
                </div>
              )}
              {node.acceptanceCriteria.length > 0 && (
                <ul className="space-y-1 pt-0.5">
                  {node.acceptanceCriteria.map((c, idx) => (
                    <li key={idx} className="flex items-start gap-1.5 text-foreground/90">
                      <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-primary" />
                      <span>{c}</span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}
        </div>

        {hasChildren && !isCollapsed && node.children.map((child) => renderRow(child, depth + 1))}
      </React.Fragment>
    );
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold tracking-tight">成长目标大纲</h1>
          <p className="mt-0.5 text-xs text-muted-foreground">
            7 级父子拆解视图，也可切换回日历钻取视图。
          </p>
        </div>

        <div className="flex items-center gap-2">
          <div className="flex items-center rounded-lg border border-border bg-card p-0.5 text-xs">
            <button
              onClick={onSwitchToCalendar}
              className="inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-muted-foreground hover:text-foreground"
            >
              <CalendarIcon className="h-3.5 w-3.5" />
              <span>日历钻取</span>
            </button>
            <span className="inline-flex items-center gap-1 rounded-md bg-accent px-2.5 py-1 font-medium text-accent-foreground">
              <ListTree className="h-3.5 w-3.5" />
              <span>大纲树</span>
            </span>
          </div>

          <button
            onClick={() => {
              setEditingGoal(null);
              setPresetParent(null);
              setDrawerOpen(true);
            }}
            className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg bg-primary px-3.5 py-1.5 text-xs font-medium text-primary-foreground"
          >
            <Plus className="h-3.5 w-3.5" />
            <span>新建目标</span>
          </button>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <div className="relative min-w-[180px] flex-1 sm:max-w-xs">
          <Search className="pointer-events-none absolute left-2.5 top-2 h-3.5 w-3.5 text-muted-foreground" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="搜索目标或验收标准..."
            className="w-full rounded-lg border border-border bg-card py-1.5 pl-8 pr-3 text-xs focus:border-primary focus:outline-none"
          />
        </div>

        <select
          value={domainFilter}
          onChange={(e) => setDomainFilter(e.target.value)}
          className="rounded-lg border border-border bg-card px-2.5 py-1.5 text-xs"
        >
          <option value="all">全部方向</option>
          {domains.map((d) => (
            <option key={d.id} value={d.id}>
              {d.name}
            </option>
          ))}
        </select>

        <select
          value={levelFilter}
          onChange={(e) => setLevelFilter(e.target.value as GoalLevel | "all")}
          className="rounded-lg border border-border bg-card px-2.5 py-1.5 text-xs"
        >
          <option value="all">全部层级</option>
          {GOAL_LEVELS.map((lv) => (
            <option key={lv} value={lv}>
              {GOAL_LEVEL_LABELS[lv]}
            </option>
          ))}
        </select>

        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value as GoalStatus | "all")}
          className="rounded-lg border border-border bg-card px-2.5 py-1.5 text-xs"
        >
          <option value="all">全部状态</option>
          {GOAL_STATUSES.map((st) => (
            <option key={st} value={st}>
              {GOAL_STATUS_LABELS[st]}
            </option>
          ))}
        </select>
      </div>

      <div className="overflow-hidden rounded-xl border border-border bg-card">
        {filteredTree.length > 0 ? (
          filteredTree.map((n) => renderRow(n, 0))
        ) : (
          <div className="p-10 text-center text-xs text-muted-foreground">
            当前筛选下暂无目标。
          </div>
        )}
      </div>

      <GoalEditorDrawer
        open={drawerOpen}
        onClose={() => setDrawerOpen(false)}
        domains={domains}
        allGoals={goalsFlat}
        editingGoal={editingGoal}
        presetParent={presetParent}
        defaultDomainId={domainFilter !== "all" ? domainFilter : undefined}
        onSave={handleSave}
      />
    </div>
  );
}
