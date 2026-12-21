"use client";

import React, { useMemo, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import Link from "next/link";
import {
  AlertTriangle,
  ArrowDown,
  ArrowRight,
  ArrowUp,
  BookOpen,
  Bot,
  CalendarPlus,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Clock,
  Copy,
  Image as ImageIcon,
  Link2,
  MoonStar,
  Plus,
  Sparkles,
  Timer,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import {
  SCHEDULE_BLOCK_KINDS,
  SCHEDULE_BLOCK_KIND_LABELS,
  type ScheduleBlockKind,
  type ScheduledTaskBlock,
  type TaskEnergyLevel,
  type TaskRecord,
} from "@shared/index";
import { PlanSummary } from "./plan-summary";
import { DAILY_TASK_CATEGORIES } from "@/lib/task-category";
import {
  formatMinutesHHMM,
  getNowBlockProgressPct,
  timelineSlot,
} from "./timeline-slot";
import { buildDailySchedule, toMinutes } from "@server/engines/scheduler.engine";
import { useLearnOS } from "@/components/providers/learnos-provider";
import {
  PomodoroTimer,
  type FocusStartRequest,
} from "@/components/focus/pomodoro-timer";
import { CompleteEvidenceModal } from "@/components/focus/complete-evidence-modal";
import { LiquidSegmentedControl } from "@/components/ui/liquid-pill";
import { Portal } from "@/components/ui/portal";
import { useBatchIngest } from "@/lib/use-batch-ingest";
import { v02Api } from "@/lib/v02-api";
import { cn, DOMAIN_COLOR_STYLES, formatMinutesToHours } from "@/lib/utils";
import { slotTime } from "@/lib/plan-capacity";
import {
  formatChineseDate,
  getCurrentWeekDays,
  getTodayIso,
  shiftIsoDate,
} from "@/lib/calendar";
import { emitPetEvent } from "@/lib/pet-events";
import { unlockClockAudio } from "@/lib/clock-audio";
import {
  computeWeeklyExecutionStats,
  getAttentionTasks,
} from "@/lib/task-stats";

const WEEKDAY_NAMES = ["", "周一", "周二", "周三", "周四", "周五", "周六", "周日"];

const SAMPLE_COURSES_TEXT = [
  "周二 09:00-10:00 示例课 写作入门 (示例教室A)",
  "周四 15:00-16:00 示例课 读书交流 (示例教室B)",
].join("\n");

export function OverviewView({ onStandbyChange }: { onStandbyChange?: (open: boolean) => void }) {
  const {
    notify,
    courses: allCourses,
    domains,
    goalsFlat,
    profile,
    tasks: allTasks,
    setCourses,
    setTasks,
    hydrated,
    loading: loadingSched,
  } = useLearnOS();

  const todayIso = useMemo(() => getTodayIso(), []);
  const query = useSearchParams();
  const requested = query.get("date") ?? "";
  const initial = /^\d{4}-\d{2}-\d{2}$/.test(requested) && shiftIsoDate(requested, 0) === requested ? requested : todayIso;
  const [selectedDate, setSelectedDate] = useState(initial);
  const focusTask = query.get("task");
  const quickInputRef = useRef<HTMLInputElement | null>(null);
  const pomodoroRef = useRef<HTMLDivElement | null>(null);
  const [nowMinutes, setNowMinutes] = useState<number>(0);
  const [avoidPastSlots, setAvoidPastSlots] = useState(true);
  const [taskFilter, setTaskFilter] = useState<"all" | "todo" | "done" | "parallel">("all");
  const [focusRequest, setFocusRequest] = useState<FocusStartRequest | null>(null);
  const [evidenceTask, setEvidenceTask] = useState<TaskRecord | null>(null);
  const [attentionModalOpen, setAttentionModalOpen] = useState(false);
  const [reviewDismissed, setReviewDismissed] = useState(false);
  const [reviewForcedOpen, setReviewForcedOpen] = useState(false);

  React.useEffect(() => {
    const updateClock = () => {
      const now = new Date();
      setNowMinutes(now.getHours() * 60 + now.getMinutes());
    };
    updateClock();
    const timer = window.setInterval(updateClock, 60000);
    return () => clearInterval(timer);
  }, []);

  React.useEffect(() => { setSelectedDate(initial); }, [initial]);
  React.useEffect(() => {
    if (focusTask && hydrated && selectedDate === initial)
      document.getElementById("task-" + focusTask)?.scrollIntoView({block:"center"});
  }, [focusTask, hydrated, selectedDate, initial]);

  // Desktop keyboard shortcuts: '/' focuses quick task input, Left/Right switches date
  React.useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (document.querySelector('[role="dialog"]')) return;
      const active = document.activeElement;
      if (
        active &&
        (active.tagName === "INPUT" ||
          active.tagName === "TEXTAREA" ||
          active.tagName === "SELECT" ||
          (active as HTMLElement).isContentEditable)
      ) {
        return;
      }
      if (e.key === "/") {
        e.preventDefault();
        quickInputRef.current?.focus();
      } else if (e.key === "ArrowLeft") {
        e.preventDefault();
        setSelectedDate((d) => shiftIsoDate(d, -1));
      } else if (e.key === "ArrowRight") {
        e.preventDefault();
        setSelectedDate((d) => shiftIsoDate(d, 1));
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  const dayLabel = selectedDate === todayIso ? "今天" : formatChineseDate(selectedDate).split(" · ")[0];

  const domainMap = useMemo(() => new Map(domains.map((d) => [d.id, d])), [domains]);
  const goalDomainMap = useMemo(() => new Map(goalsFlat.map((g) => [g.id, g.domainId])), [goalsFlat]);
  const activeGoals = useMemo(
    () => goalsFlat.filter((g) => g.status !== "completed" && g.status !== "archived"),
    [goalsFlat]
  );

  // Instant 0.1ms deterministic local schedule computation (respecting current time on today if enabled)
  const schedule = useMemo(
    () =>
      buildDailySchedule(
        selectedDate,
        allTasks,
        allCourses,
        selectedDate === todayIso
          ? { nowMinutes, avoidPastSlots }
          : undefined
      ),
    [selectedDate, todayIso, allTasks, allCourses, nowMinutes, avoidPastSlots]
  );

  const weekTaskCounts = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const t of allTasks) {
      if (t.status !== "dropped") {
        counts[t.plannedDate] = (counts[t.plannedDate] ?? 0) + 1;
      }
    }
    return counts;
  }, [allTasks]);

  // Course modal state
  const [courseModalOpen, setCourseModalOpen] = useState(false);
  const [courseTab, setCourseTab] = useState<"url" | "image" | "manual">("url");
  const [courseUrlInput, setCourseUrlInput] = useState("");
  const [courseImagePreview, setCourseImagePreview] = useState<string | null>(null);
  const [courseImageName, setCourseImageName] = useState("");
  const [parsingCourse, setParsingCourse] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [newCourseDay, setNewCourseDay] = useState(1);
  const [newCourseKind, setNewCourseKind] = useState<ScheduleBlockKind>("course");
  const [newCourseSpecificDate, setNewCourseSpecificDate] = useState("");
  const [newCourseStart, setNewCourseStart] = useState("10:00");
  const [newCourseEnd, setNewCourseEnd] = useState("11:40");
  const [newCourseName, setNewCourseName] = useState("");

  // Quick Task Input state
  const [taskCategory, setTaskCategory] = useState("");
  const [newParallel, setNewParallel] = useState(false);
  const [taskTitle, setTaskTitle] = useState("");
  const [taskDuration, setTaskDuration] = useState<number>(60);
  const [taskEnergy, setTaskEnergy] = useState<TaskEnergyLevel>("deep");
  const [taskFixedStart, setTaskFixedStart] = useState("");
  const [taskDomainId, setTaskDomainId] = useState("");
  const [taskGoalId, setTaskGoalId] = useState("");
  const [taskCriterion, setTaskCriterion] = useState("");
  const [showMoreOptions, setShowMoreOptions] = useState(false);
  const [batchOpen, setBatchOpen] = useState(false);
  const [batchText, setBatchText] = useState("");
  const [submitting, setSubmitting] = useState(false);

  // Task Detail Modal state
  const [activeTask, setActiveTask] = useState<ScheduledTaskBlock | null>(null);
  const [editTitle, setEditTitle] = useState("");
  const [editDate, setEditDate] = useState("");
  const [editDuration, setEditDuration] = useState(60);
  const [editActualMinutes, setEditActualMinutes] = useState(0);
  const [editEnergy, setEditEnergy] = useState<TaskEnergyLevel>("deep");
  const [editPinned, setEditPinned] = useState("");
  const [editDomainId, setEditDomainId] = useState("");
  const [editGoalId, setEditGoalId] = useState("");
  const [editIsParallel, setEditIsParallel] = useState(false);
  const [editParallelWith, setEditParallelWith] = useState("");
  const [editIsPlanLocked, setEditIsPlanLocked] = useState(false);
  const [editEvidenceNote, setEditEvidenceNote] = useState("");
  const [editCriteriaText, setEditCriteriaText] = useState("");

  const weekDays = useMemo(() => getCurrentWeekDays(selectedDate), [selectedDate]);

  const openTaskModal = (block: ScheduledTaskBlock) => {
    setActiveTask(block);
    setEditTitle(block.task.title);
    setEditDate(block.task.plannedDate);
    setEditDuration(block.task.estimatedMinutes);
    setEditActualMinutes(block.task.actualMinutes);
    setEditEnergy(block.task.energyLevel);
    setEditPinned(block.task.pinnedStartTime ?? "");
    setEditDomainId(block.task.domainId ?? "");
    setEditGoalId(block.task.goalId ?? "");
    setEditIsParallel(Boolean(block.task.isParallel));
    setEditParallelWith(block.task.parallelWith ?? "");
    setEditIsPlanLocked(Boolean(block.task.isPlanLocked));
    setEditEvidenceNote(block.task.evidenceNote ?? "");
    setEditCriteriaText(block.task.acceptanceCriteria.join("\n"));
  };

  const handleSingleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!taskTitle.trim()) return;
    setSubmitting(true);
    try {
      const created = await v02Api.createTask({
        title: taskTitle.trim(),
        tags: taskCategory ? [taskCategory] : [],
        isParallel: newParallel,
        plannedDate: selectedDate,
        estimatedMinutes: taskDuration,
        energyLevel: taskEnergy,
        pinnedStartTime: taskFixedStart || null,
        acceptanceCriteria: taskCriterion.trim() ? [taskCriterion.trim()] : [],
        taskType: taskEnergy === "deep" ? "output" : "review",
        priority: 2,
        domainId: taskDomainId || null,
        goalId: taskGoalId || null,
        deadlineAt: null,
        status: "draft",
        source: "user",
      });
      setTaskTitle("");
      setTaskFilter("all");
      setTaskCategory("");
      setNewParallel(false);
      setTaskCriterion("");
      setTaskFixedStart("");
      setTasks((prev) => [...prev, created]);
      notify("已智能编排进课表空档时段");
    } catch (err) {
      notify(err instanceof Error ? err.message : "添加任务失败", "error");
    } finally {
      setSubmitting(false);
    }
  };

  const batchIngest = useBatchIngest();
  const handleBatchSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!batchText.trim()) return;
    setSubmitting(true);
    try {
      const res = await batchIngest({
        date: selectedDate,
        sourceAgent: "快速粘贴编排",
        rawText: batchText.trim(),
      });
      setBatchText("");
      setBatchOpen(false);
      notify(`已自动编排 ${res.createdCount} 项任务`);
    } catch (err) {
      notify(err instanceof Error ? err.message : "批量编排失败", "error");
    } finally {
      setSubmitting(false);
    }
  };

  const commitToggleDone = async (
    task: TaskRecord,
    nextStatus: "verified" | "draft",
    extra?: { actualMinutes?: number; evidenceNote?: string }
  ) => {
    const prevTask = task;
    setTasks((prev) =>
      prev.map((t) =>
        t.id === task.id
          ? {
              ...t,
              status: nextStatus,
              ...(extra?.actualMinutes !== undefined ? { actualMinutes: extra.actualMinutes } : {}),
              ...(extra?.evidenceNote !== undefined ? { evidenceNote: extra.evidenceNote } : {}),
            }
          : t
      )
    );
    try {
      const updated = await v02Api.updateTask(task.id, {
        status: nextStatus,
        ...(extra?.actualMinutes !== undefined ? { actualMinutes: extra.actualMinutes } : {}),
        ...(extra?.evidenceNote !== undefined ? { evidenceNote: extra.evidenceNote } : {}),
      });
      setTasks((prev) => prev.map((t) => (t.id === task.id ? updated : t)));
      if (nextStatus === "verified") emitPetEvent("celebrate", task.title);
    } catch (err) {
      setTasks((prev) => prev.map((t) => (t.id === task.id ? prevTask : t)));
      notify(err instanceof Error ? err.message : "状态更新失败", "error");
    }
  };

  const toggleDone = async (e: React.MouseEvent, task: TaskRecord) => {
    e.stopPropagation();
    if (task.status === "verified") {
      await commitToggleDone(task, "draft");
      return;
    }
    if (profile?.supervisionConfig?.requireEvidenceForCompletion) {
      setEvidenceTask(task);
      return;
    }
    await commitToggleDone(task, "verified");
  };

  const handleRescheduleTask = async (taskId: string, targetDate: string) => {
    const prevTasks = allTasks;
    setTasks((prev) =>
      prev.map((t) =>
        t.id === taskId ? { ...t, plannedDate: targetDate, pinnedStartTime: null } : t
      )
    );
    try {
      const updated = await v02Api.updateTask(taskId, {
        plannedDate: targetDate,
        pinnedStartTime: null,
      });
      setTasks((prev) => prev.map((t) => (t.id === taskId ? updated : t)));
      notify(`已改期至 ${targetDate}`);
    } catch (err) {
      setTasks(prevTasks);
      notify(err instanceof Error ? err.message : "改期失败", "error");
    }
  };

  const handleDropTask = async (taskId: string) => {
    const prevTasks = allTasks;
    setTasks((prev) =>
      prev.map((t) => (t.id === taskId ? { ...t, status: "dropped" } : t))
    );
    try {
      const updated = await v02Api.updateTask(taskId, { status: "dropped" });
      setTasks((prev) => prev.map((t) => (t.id === taskId ? updated : t)));
      notify("已标记放弃");
    } catch (err) {
      setTasks(prevTasks);
      notify(err instanceof Error ? err.message : "操作失败", "error");
    }
  };

  const handleMoveTask = async (index: number, direction: -1 | 1) => {
    const list = [...schedule.scheduledTasks];
    const targetIdx = index + direction;
    if (targetIdx < 0 || targetIdx >= list.length) return;
    const [moved] = list.splice(index, 1);
    list.splice(targetIdx, 0, moved);
    const orderedIds = list.map((s) => s.task.id);
    const orderMap = new Map(orderedIds.map((id, i) => [id, i]));
    const prevTasks = allTasks;
    // Instant 0ms optimistic reorder
    setTasks((prev) =>
      prev.map((t) => (orderMap.has(t.id) ? { ...t, sortOrder: orderMap.get(t.id)! } : t))
    );
    try {
      await v02Api.reorderTasks(selectedDate, orderedIds);
      notify("已重排执行顺序与时间块");
    } catch (err) {
      setTasks(prevTasks);
      notify(err instanceof Error ? err.message : "排序失败", "error");
    }
  };

  const handleDeferToTomorrow = async (taskId: string) => {
    const tomorrow = shiftIsoDate(selectedDate, 1);
    const prevTasks = allTasks;
    setTasks((prev) =>
      prev.map((t) =>
        t.id === taskId ? { ...t, plannedDate: tomorrow, pinnedStartTime: null } : t
      )
    );
    try {
      const updated = await v02Api.updateTask(taskId, {
        plannedDate: tomorrow,
        pinnedStartTime: null,
      });
      setTasks((prev) => prev.map((t) => (t.id === taskId ? updated : t)));
      notify(`已顺延至 ${tomorrow} 并自动腾出当天空档`);
    } catch (err) {
      setTasks(prevTasks);
      notify(err instanceof Error ? err.message : "顺延失败", "error");
    }
  };

  const handleSaveTaskEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeTask || !editTitle.trim()) return;
    try {
      const criteria = editCriteriaText
        .split(/\n+/)
        .map((s) => s.trim())
        .filter(Boolean);
      const dateChanged =
        /^\d{4}-\d{2}-\d{2}$/.test(editDate) && editDate !== activeTask.task.plannedDate;
      const updated = await v02Api.updateTask(activeTask.task.id, {
        title: editTitle.trim(),
        ...(dateChanged ? { plannedDate: editDate } : {}),
        estimatedMinutes: editDuration,
        actualMinutes: Math.min(1440, Math.max(0, Math.round(editActualMinutes || 0))),
        energyLevel: editEnergy,
        pinnedStartTime: editPinned || null,
        domainId: editDomainId || null,
        goalId: editGoalId || null,
        isParallel: editIsParallel,
        parallelWith: editIsParallel ? editParallelWith.trim() || null : null,
        isPlanLocked: editIsPlanLocked,
        evidenceNote: editEvidenceNote.trim(),
        acceptanceCriteria: criteria,
      });
      setTasks((prev) => prev.map((t) => (t.id === updated.id ? updated : t)));
      setActiveTask(null);
      notify("任务已更新并重新编排");
    } catch (err) {
      notify(err instanceof Error ? err.message : "保存失败", "error");
    }
  };

  const handleDeleteTask = async (taskId: string) => {
    const prevTasks = allTasks;
    setActiveTask(null);
    setTasks((prev) => prev.filter((t) => t.id !== taskId));
    try {
      await v02Api.deleteTask(taskId);
      notify("任务已删除");
    } catch (err) {
      setTasks(prevTasks);
      notify(err instanceof Error ? err.message : "删除失败", "error");
    }
  };

  // Course import handlers (live PostgreSQL!)
  const handleCourseUrlImport = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!courseUrlInput.trim()) return;
    setParsingCourse(true);
    try {
      const res = await v02Api.importCoursesUrl({
        urlOrText: courseUrlInput.trim(),
        semesterName: "当前学期",
        replaceExisting: false,
      });
      setCourseUrlInput("");
      setCourses((prev) => [...prev, ...res.courses]);
      notify(`已从${res.mode === "parsed_url" ? "链接" : res.mode === "parsed_ics" ? ".ics 日历" : "文本"}导入 ${res.importedCount} 节课程`);
    } catch (err) {
      notify(err instanceof Error ? err.message : "课表读取失败", "error");
    } finally {
      setParsingCourse(false);
    }
  };

  const handleCourseImageChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setCourseImageName(file.name);
    const reader = new FileReader();
    reader.onload = () => {
      setCourseImagePreview(typeof reader.result === "string" ? reader.result : null);
    };
    reader.readAsDataURL(file);
  };

  const handleCourseImageRecognize = async () => {
    if (!courseImagePreview) return;
    setParsingCourse(true);
    try {
      const res = await v02Api.importCoursesImage({
        imageDataUrl: courseImagePreview,
        fileName: courseImageName,
        semesterName: "当前学期",
        replaceExisting: false,
      });
      setCourseImagePreview(null);
      setCourseImageName("");
      setCourses((prev) => [...prev, ...res.courses]);
      notify(`已识别并导入 ${res.importedCount} 节课程`);
    } catch (err) {
      notify(err instanceof Error ? err.message : "截图识别失败", "error");
    } finally {
      setParsingCourse(false);
    }
  };

  const handleAddCourse = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newCourseName.trim()) return;
    try {
      const created = await v02Api.createCourse({
        courseName: newCourseName.trim(),
        slotKind: newCourseKind,
        specificDate: newCourseSpecificDate || null,
        dayOfWeek: newCourseDay,
        startTime: newCourseStart,
        endTime: newCourseEnd,
        semesterName: "当前学期",
        weekParity: "all",
        startWeek: 1,
        endWeek: 20,
        location: "",
      });
      setNewCourseName("");
      setNewCourseSpecificDate("");
      setCourses((prev) => [...prev, created]);
      notify(`${SCHEDULE_BLOCK_KIND_LABELS[newCourseKind]}已保存`);
    } catch (err) {
      notify(err instanceof Error ? err.message : "添加课程失败", "error");
    }
  };

  const handleLoadSampleCourses = async () => {
    setParsingCourse(true);
    try {
      const res = await v02Api.importCoursesUrl({
        urlOrText: SAMPLE_COURSES_TEXT,
        semesterName: "当前学期",
        replaceExisting: true,
      });
      setCourses(res.courses);
      notify(`已导入 ${res.importedCount} 节示例课表`);
    } catch (err) {
      notify(err instanceof Error ? err.message : "导入失败", "error");
    } finally {
      setParsingCourse(false);
    }
  };

  const scheduledTasks = schedule?.scheduledTasks ?? [];
  const nextTaskId = scheduledTasks.find(({ task }) => task.status !== "verified")?.task.id;
  React.useEffect(() => { setTaskFilter("all"); }, [selectedDate]);
  const filteredScheduledTasks = useMemo(() => {
    if (taskFilter === "parallel") return scheduledTasks.filter((s) => s.task.isParallel);
    if (taskFilter === "todo") return scheduledTasks.filter((s) => s.task.status !== "verified");
    if (taskFilter === "done") return scheduledTasks.filter((s) => s.task.status === "verified");
    return scheduledTasks;
  }, [scheduledTasks, taskFilter]);
  const nowClockText = useMemo(() => {
    if (nowMinutes <= 0) return "";
    const hh = String(Math.floor(nowMinutes / 60)).padStart(2, "0");
    const mm = String(nowMinutes % 60).padStart(2, "0");
    return `${hh}:${mm}`;
  }, [nowMinutes]);
  const weeklyStats = useMemo(
    () => computeWeeklyExecutionStats(allTasks, weekDays, todayIso),
    [allTasks, weekDays, todayIso]
  );
  const attention = useMemo(
    () => getAttentionTasks(allTasks, todayIso),
    [allTasks, todayIso]
  );
  const doneCount = scheduledTasks.filter((t) => t.task.status === "verified").length;
  const overloadMinutes = schedule?.summary.overloadMinutes ?? 0;
  const completionPct =
    scheduledTasks.length > 0 ? Math.round((doneCount / scheduledTasks.length) * 100) : 0;

  const eveningReviewMinutes = toMinutes(profile?.supervisionConfig?.eveningReviewTime ?? "22:00");
  const showEveningReview =
    reviewForcedOpen ||
    (selectedDate === todayIso &&
      !reviewDismissed &&
      nowMinutes >= eveningReviewMinutes &&
      scheduledTasks.length > 0);
  const unfinishedToday = useMemo(
    () => scheduledTasks.filter((s) => s.task.status !== "verified").map((s) => s.task),
    [scheduledTasks]
  );
  const todayStudiedMinutes = useMemo(
    () => scheduledTasks.reduce((sum, s) => sum + s.task.actualMinutes, 0),
    [scheduledTasks]
  );

  const handleDeferAllUnfinished = async () => {
    const nextDate = shiftIsoDate(selectedDate, 1);
    const movable = unfinishedToday.filter((t) => !t.isPlanLocked);
    if (movable.length === 0) {
      notify("没有可顺延的未锁定任务", "info");
      return;
    }
    for (const t of movable) {
      await handleRescheduleTask(t.id, nextDate);
    }
    notify(`已将 ${movable.length} 项未完成任务顺延至 ${nextDate}`);
  };

  const handleCopyEveningReview = async () => {
    const lines = [
      `【LearnOS ${selectedDate} 晚间复盘】`,
      `- 完成进度：${doneCount}/${scheduledTasks.length}（${completionPct}%），有效学习 ${formatMinutesToHours(todayStudiedMinutes)}`,
      ...(scheduledTasks.length
        ? [
            `- 已完成：${scheduledTasks.filter((s) => s.task.status === "verified").map((s) => s.task.title + (s.task.evidenceNote ? `（${s.task.evidenceNote}）` : "")).join("；") || "无"}`,
            `- 未完成：${unfinishedToday.map((t) => t.title).join("；") || "全部完成 🎉"}`,
          ]
        : ["- 今日暂无排入任务"]),
      `- 请小豆 / Muse 根据以上情况帮我复盘并微调明日排期。`,
    ].join("\n");
    try {
      await navigator.clipboard.writeText(lines);
      notify("已复制晚间复盘摘要");
    } catch {
      notify("复制失败", "error");
    }
  };

  return (
    <div className="desktop-plan space-y-4">
      <div className="plan-heading flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5">
          <div>
            <div className="flex items-baseline gap-2">
              <h1 className="text-[22px] font-semibold tracking-tight sm:text-2xl">
                {selectedDate === todayIso ? "今日排期" : formatChineseDate(selectedDate)}
              </h1>
              {selectedDate === todayIso && (
                <span className="text-xs font-medium text-muted-foreground">
                  {formatChineseDate(todayIso)}
                </span>
              )}
            </div>
          </div>

          <div className="apple-surface inline-flex items-center rounded-full p-0.5">
            <button
              type="button"
              onClick={() => setSelectedDate((d) => shiftIsoDate(d, -1))}
              className="rounded-full p-1.5 text-muted-foreground hover:bg-secondary hover:text-foreground"
              title="前一天"
            >
              <ChevronLeft className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={() =>
                setSelectedDate(
                  selectedDate === todayIso ? shiftIsoDate(todayIso, 1) : todayIso
                )
              }
              className={cn(
                "rounded-full px-2.5 py-1 text-[12px] font-medium transition",
                selectedDate !== todayIso
                  ? "bg-primary/10 text-primary"
                  : "text-muted-foreground hover:bg-secondary hover:text-foreground"
              )}
            >
              {selectedDate !== todayIso ? "回今天" : "排明天"}
            </button>
            <button
              type="button"
              onClick={() => setSelectedDate((d) => shiftIsoDate(d, 1))}
              className="rounded-full p-1.5 text-muted-foreground hover:bg-secondary hover:text-foreground"
              title="后一天"
            >
              <ChevronRight className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => {
              setReviewDismissed(false);
              setReviewForcedOpen((v) => !v);
            }}
            className="apple-surface learnos-capsule inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full px-3 py-2 text-xs font-medium text-muted-foreground hover:border-primary/40 hover:text-foreground"
            title="打开当日复盘与一键顺延"
          >
            <MoonStar className="h-3.5 w-3.5 text-primary" />
            <span>复盘</span>
          </button>
          <button
            type="button"
            onClick={() => setCourseModalOpen(true)}
            className="apple-surface learnos-capsule inline-flex shrink-0 items-center gap-2 whitespace-nowrap rounded-full px-3.5 py-2 text-xs font-medium text-foreground hover:border-primary/40"
          >
            <span className="flex h-5 w-5 items-center justify-center rounded-full bg-primary/10 text-primary">
              <BookOpen className="h-3 w-3" />
            </span>
            <span>课表</span>
            <span className="rounded-full bg-secondary px-1.5 py-0.5 font-mono text-[12px] text-muted-foreground">
              {schedule?.courses.length ?? 0} 项
            </span>
          </button>
        </div>
      </div>

      {/* 2. iOS Calendar-Style 7-Day Selector Strip with Liquid Spring Gliding Pod */}
      <div className="apple-surface plan-week apple-stagger-1 relative isolate grid grid-cols-7 gap-1 rounded-[22px] p-2">
        {(() => {
          const activeDayIdx = weekDays.findIndex((wd) => wd.iso === selectedDate);
          if (activeDayIdx < 0) return null;
          return (
            <span
              aria-hidden="true"
              className="liquid-indicator-spring pointer-events-none absolute bottom-2 top-2 left-2 z-0 rounded-2xl border border-primary/20 bg-primary/[0.08] shadow-[inset_0_1px_0_rgba(255,255,255,0.65),0_8px_20px_-10px_hsl(var(--primary)/0.45)] dark:bg-primary/15 dark:shadow-[inset_0_1px_0_rgba(255,255,255,0.12)]"
              style={{
                width: "calc((100% - 16px - 24px) / 7)",
                transform: `translate3d(calc(${activeDayIdx} * (100% + 4px)), 0, 0)`,
              }}
            />
          );
        })()}
        {weekDays.map((wd) => {
          const active = wd.iso === selectedDate;
          const isToday = wd.iso === todayIso;
          const count = weekTaskCounts[wd.iso] ?? 0;
          const dayNum = wd.iso.slice(8).replace(/^0/, "");
          const shortWeek = wd.weekdayLabel.replace(/^周/, "");
          return (
            <button
              key={wd.iso}
              type="button"
              aria-pressed={active}
              aria-label={`${wd.iso}，${count} 项任务`}
              onClick={() => setSelectedDate(wd.iso)}
              className={cn(
                "relative z-10 flex min-h-11 items-center justify-center gap-2 rounded-2xl py-1 transition-colors duration-200",
                !active && "hover:bg-secondary/50"
              )}
            >
              <span
                className={cn(
                  "text-[12px] font-medium transition-colors",
                  active ? "text-primary" : "text-muted-foreground"
                )}
              >
                周{shortWeek}
              </span>
              <span
                className={cn(
                  "flex h-8 w-8 items-center justify-center rounded-full font-mono text-[13px] font-semibold transition-all duration-300",
                  active
                    ? "scale-105 bg-primary text-primary-foreground shadow-[0_6px_16px_-4px_hsl(var(--primary)/0.65)]"
                    : isToday
                      ? "bg-accent text-primary ring-1 ring-primary/30"
                      : "text-foreground"
                )}
              >
                {dayNum}
              </span>
              <span className="flex h-2 items-center justify-center">
                {count > 0 ? (
                  <span
                    className={cn(
                      "h-1.5 w-1.5 rounded-full transition-transform",
                      active ? "scale-110 bg-primary" : "bg-primary/50"
                    )}
                  />
                ) : (
                  <span className="h-1 w-1 rounded-full bg-transparent" />
                )}
              </span>
            </button>
          );
        })}
      </div>

      <PlanSummary schedule={schedule} profile={profile} parallelOnly={taskFilter === "parallel"}
        onParallel={() => setTaskFilter((v) => v === "parallel" ? "all" : "parallel")} />

      {/* Expandable Luxury Pomodoro Studio Deck */}
      <div ref={pomodoroRef} className="apple-stagger-2 scroll-mt-16">
        <PomodoroTimer
          onStandbyChange={onStandbyChange}
          variant="expandable"
          defaultExpanded={query.get("focus") === "open"}
          tasks={allTasks.filter((t) => t.status !== "dropped")}
          defaultFocusMinutes={profile?.focusDefaultMinutes ?? 25}
          startRequest={focusRequest}
          onMarkTaskDone={(t) => {
            if (profile?.supervisionConfig?.requireEvidenceForCompletion) {
              setEvidenceTask(t);
            } else {
              void commitToggleDone(t, "verified");
            }
          }}
        />
      </div>

      {/* Evening Review Banner */}
      {showEveningReview && (
        <section className="apple-view-enter rounded-2xl border border-primary/35 bg-accent/45 p-4 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <MoonStar className="h-4 w-4 text-primary" />
              <strong className="text-sm font-semibold text-foreground">
                {dayLabel}晚间复盘
              </strong>
              <span className="rounded-full bg-card px-2 py-0.5 font-mono text-muted-foreground">
                完成 {doneCount}/{scheduledTasks.length}（{completionPct}%） · 学习{" "}
                {formatMinutesToHours(todayStudiedMinutes)}
              </span>
            </div>
            <button
              type="button"
              onClick={() => {
                setReviewDismissed(true);
                setReviewForcedOpen(false);
              }}
              aria-label="收起晚间复盘"
              className="rounded-md p-1 text-muted-foreground hover:bg-card hover:text-foreground"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
          <p className="mt-2 text-muted-foreground">
            {unfinishedToday.length > 0
              ? `还有 ${unfinishedToday.length} 项未完成任务（${unfinishedToday.slice(0, 2).map((t) => t.title).join("、")}${unfinishedToday.length > 2 ? " 等" : ""}），可一键顺延至次日。`
              : `${dayLabel}所有排期任务已全部完成。`}
          </p>
          <div className="mt-2.5 flex flex-wrap items-center gap-2">
            {unfinishedToday.length > 0 && (
              <button
                type="button"
                onClick={() => void handleDeferAllUnfinished()}
                className="inline-flex items-center gap-1 rounded-xl bg-primary px-3 py-1.5 font-medium text-primary-foreground shadow-sm"
              >
                <ArrowRight className="h-3.5 w-3.5" />
                <span>未完成一键顺延至次日</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => void handleCopyEveningReview()}
              className="inline-flex items-center gap-1 rounded-xl border border-border bg-card px-3 py-1.5 font-medium text-foreground hover:border-primary/40"
            >
              <Copy className="h-3.5 w-3.5 text-primary" />
              <span>复制复盘</span>
            </button>
          </div>
        </section>
      )}

      {/* Overload Warning Strip (only appears if overloaded) */}
      {overloadMinutes > 0 && schedule && (
        <div className="rounded-2xl border border-amber-500/35 bg-amber-500/10 p-4 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 font-semibold text-amber-700 dark:text-amber-300">
              <AlertTriangle className="h-4 w-4" />
              <span>{dayLabel}有 {overloadMinutes} 分钟未找到合适的连续时段</span>
            </span>
            <span className="text-muted-foreground">系统不会擅自修改，可一键顺延：</span>
          </div>
          <div className="mt-2.5 flex flex-wrap gap-2">
            {schedule.overloadSuggestions.map((sug) => (
              <button
                key={sug.taskId}
                type="button"
                onClick={() => void handleDeferToTomorrow(sug.taskId)}
                className="inline-flex items-center gap-1 rounded-full border border-amber-500/30 bg-card px-3 py-1.5 text-xs font-medium text-foreground shadow-sm hover:border-primary"
              >
                <span>顺延「{sug.title}」到次日</span>
                <ArrowRight className="h-3 w-3 text-primary" />
              </button>
            ))}
          </div>
        </div>
      )}

      {/* 3. Main Focus Grid */}
      <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-12">
        {/* LEFT (7 cols): Pure 1, 2, 3, 4 Smart-Scheduled Task List */}
        <section className="task-panel apple-surface apple-stagger-3 flex min-w-0 flex-col overflow-hidden rounded-[22px] lg:col-span-7">
          <header className="flex flex-wrap items-center justify-between gap-2 border-b border-border/60 px-4 py-3">
            <div className="flex items-center gap-2">
              <h2 className="text-base font-semibold tracking-tight">{selectedDate === todayIso ? "今日" : dayLabel}任务</h2>
              <span className="text-sm tabular-nums text-muted-foreground">{filteredScheduledTasks.length}</span>
            </div>
            {scheduledTasks.length > 0 && (
              <LiquidSegmentedControl
                ariaLabel="筛选任务" value={taskFilter} onChange={setTaskFilter}
                options={[
                  { value: "all", label: "全部" }, { value: "todo", label: "待办" },
                  { value: "parallel", label: "并行" }, { value: "done", label: "已完成" },
                ]}
                itemClassName="min-h-8 px-3 text-xs"
              />
            )}
            <Link href="/profile" title="连接设置" aria-label="连接设置"
              className="inline-flex items-center gap-1 rounded-full px-2 py-1 text-xs text-muted-foreground hover:bg-accent hover:text-primary max-xl:hidden">
              <Link2 className="h-4 w-4" />连接设置
            </Link>
          </header>

          <div className="divide-y divide-border/60">
            {loadingSched && !hydrated ? (
              <div className="p-10 text-center text-xs text-muted-foreground">正在同步云端排期...</div>
            ) : filteredScheduledTasks.length > 0 ? (
              filteredScheduledTasks.map((item) => {
                const idx = scheduledTasks.findIndex((s) => s.task.id === item.task.id);
                const t = item.task;
                const isDone = t.status === "verified";
                const resolvedDomainId = t.domainId ?? (t.goalId ? goalDomainMap.get(t.goalId) ?? null : null);
                const taskDomain = resolvedDomainId ? domainMap.get(resolvedDomainId) : undefined;
                const domainStyle = taskDomain
                  ? DOMAIN_COLOR_STYLES[taskDomain.colorToken] ?? DOMAIN_COLOR_STYLES.teal
                  : null;
                const qualityLabel =
                  item.matchQuality === "parallel"
                    ? "并行副线"
                    : item.matchQuality === "ideal_deep"
                      ? "整块深度"
                      : item.matchQuality === "ideal_light"
                        ? "碎片空档"
                        : item.matchQuality === "overflow"
                          ? "已超负荷"
                          : item.matchQuality === "pinned"
                            ? "指定时段"
                            : "空档排入";

                return (
                  <div
                    key={t.id} id={"task-" + t.id} style={focusTask === t.id ? {outline:"2px solid hsl(var(--primary))",outlineOffset:"-2px"} : undefined}
                    onClick={() => openTaskModal(item)} data-parallel={t.isParallel} data-next={t.id === nextTaskId}
                    className="plan-task apple-card-press group flex min-w-0 cursor-pointer items-center gap-3 px-4 py-3.5 hover:bg-secondary/35"
                  >
                    <button
                      type="button"
                      onClick={(e) => void toggleDone(e, t)}
                      aria-pressed={isDone} aria-label={(isDone ? "取消完成 " : "完成任务 ") + t.title}
                      className={cn(
                        "flex h-6 w-6 shrink-0 items-center justify-center rounded-full border font-mono text-xs font-semibold transition",
                        isDone
                          ? "apple-pop border-primary bg-primary text-primary-foreground"
                          : "border-border bg-background text-foreground hover:border-primary hover:text-primary"
                      )}
                    >
                      {isDone ? <CheckCircle2 className="h-3.5 w-3.5" /> : item.order}
                    </button>

                    <button type="button" className="min-w-0 flex-1 text-left" aria-label={`编辑任务 ${t.title}`}>
                      <span className={cn("block text-[15px] font-semibold leading-snug [overflow-wrap:anywhere]",
                        isDone && "font-medium text-muted-foreground line-through")}>{t.title}</span>
                      <span className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
                        <span className="font-medium tabular-nums">{slotTime(item)}</span>
                        <span className={cn("rounded-md px-1.5 py-0.5",
                          t.isParallel ? "bg-primary/10 font-medium text-primary" :
                            item.matchQuality === "overflow" ? "bg-amber-500/15 text-amber-700 dark:text-amber-300" : "bg-secondary/75")}>
                          {t.isParallel ? "并行" : qualityLabel} · {t.estimatedMinutes} 分钟
                        </span>
                        {t.actualMinutes > 0 && <span>实记 {t.actualMinutes} 分钟</span>}
                        {t.isPlanLocked && <span>已锁定</span>}
                        {t.source === "agent_bridge" && <span title="通过外部助手添加" className="inline-flex"><Bot size={13} aria-label="通过外部助手添加" /></span>}
                        {taskDomain && domainStyle && <span className="inline-flex min-w-0 items-center gap-1">
                          <span className={cn("h-1.5 w-1.5 shrink-0 rounded-full", domainStyle.dot)} />
                          <span className="truncate">{taskDomain.name}</span>
                        </span>}
                      </span>
                      {t.acceptanceCriteria[0] && <span className="mt-1 block truncate text-xs text-muted-foreground">验收要求　{t.acceptanceCriteria[0]}</span>}
                    </button>

                    {/* Focus + Quick Reorder (mobile & desktop) + Assigned Slot Pill */}
                    <div className="flex shrink-0 items-center gap-1.5">
                      {!isDone && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            unlockClockAudio();
                            setFocusRequest({
                              taskId: t.id,
                              taskTitle: t.title,
                              minutes: Math.min(60, Math.max(15, profile?.focusDefaultMinutes ?? 25)),
                              nonce: Date.now(),
                            });
                            pomodoroRef.current?.scrollIntoView({
                              behavior: "smooth",
                              block: "nearest",
                            });
                          }}
                          title="开始番茄专注"
                          aria-label={`专注 ${t.title}`}
                          className="rounded-lg border border-border/80 bg-background p-1.5 text-muted-foreground transition hover:border-primary/50 hover:text-primary"
                        >
                          <Timer className="h-3.5 w-3.5" />
                        </button>
                      )}
                      <div className="plan-sort flex flex-col items-center gap-0.5 sm:opacity-0 sm:transition sm:focus-within:opacity-100 sm:group-hover:opacity-100">
                        <button
                          type="button"
                          disabled={idx === 0}
                          onClick={(e) => {
                            e.stopPropagation();
                            void handleMoveTask(idx, -1);
                          }}
                          title="上移重排"
                          aria-label="上移重排"
                          className="rounded-md p-1 text-muted-foreground hover:bg-secondary hover:text-foreground disabled:opacity-25"
                        >
                          <ArrowUp className="h-3 w-3" />
                        </button>
                        <button
                          type="button"
                          disabled={idx === scheduledTasks.length - 1}
                          onClick={(e) => {
                            e.stopPropagation();
                            void handleMoveTask(idx, 1);
                          }}
                          title="下移重排"
                          aria-label="下移重排"
                          className="rounded-md p-1 text-muted-foreground hover:bg-secondary hover:text-foreground disabled:opacity-25"
                        >
                          <ArrowDown className="h-3 w-3" />
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })
            ) : scheduledTasks.length > 0 ? (
              <div className="px-6 py-10 text-center">
                <p className="text-sm font-medium text-foreground/85">
                  {taskFilter === "todo" ? "所有排期任务都已完成 🎉" : "当前筛选下暂无任务"}
                </p>
                <button
                  type="button"
                  onClick={() => setTaskFilter("all")}
                  className="mt-2 rounded-full border border-border bg-card px-3 py-1 text-xs font-medium text-primary hover:border-primary/40"
                >
                  查看全部任务
                </button>
              </div>
            ) : (
              <div className="px-6 py-12 text-center">
                <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-accent/80 text-primary">
                  <Sparkles className="h-5 w-5" />
                </div>
                <p className="text-sm font-semibold text-foreground/85">{dayLabel}还没有安排任务</p>
                <p className="mt-1 text-xs text-muted-foreground">
                  在下方输入任务（按 <kbd className="rounded border border-border bg-card px-1 py-0.5 font-mono text-[10px]">/</kbd> 快速聚焦），系统会自动避课排入最佳空档
                </p>
                <div className="mt-4 flex flex-wrap justify-center gap-1.5">
                  {[
                    { title: "复习重点章节笔记", duration: 45, energy: "deep" as const },
                    { title: "整理错题与薄弱点", duration: 30, energy: "light" as const },
                    { title: "刷题与代码实操练习", duration: 60, energy: "deep" as const },
                  ].map((tpl) => (
                    <button
                      key={tpl.title}
                      type="button"
                      onClick={() => {
                        setTaskTitle(tpl.title);
                        setTaskDuration(tpl.duration);
                        setTaskEnergy(tpl.energy);
                        quickInputRef.current?.focus();
                      }}
                      className="rounded-full border border-border/80 bg-card/90 px-3 py-1 text-[11px] font-medium text-muted-foreground transition hover:border-primary/45 hover:text-primary"
                    >
                      + {tpl.title} · {tpl.duration}m
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* Single-Line Quick Add Footer */}
          <div className="mt-auto border-t border-border/60 bg-background/40 p-4">
            {!batchOpen ? (
              <form onSubmit={handleSingleSubmit} className="space-y-2.5">
                <div className="flex items-center gap-2">
                  <input
                    ref={quickInputRef}
                    type="text"
                    required
                    value={taskTitle}
                    onChange={(e) => setTaskTitle(e.target.value)}
                    placeholder="输入任务，自动避课排入空档...（按 / 快捷聚焦）"
                    className="h-10 min-w-0 flex-1 rounded-xl border border-border/80 bg-card px-3.5 text-sm shadow-sm focus:border-primary focus:outline-none"
                  />
                  <button
                    type="submit"
                    disabled={submitting}
                    className="learnos-hero-pill inline-flex h-10 shrink-0 items-center gap-1 whitespace-nowrap rounded-xl px-4 text-xs font-semibold text-primary-foreground hover:opacity-95 disabled:opacity-50"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    <span>加入</span>
                  </button>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 text-[12px] text-muted-foreground">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <LiquidSegmentedControl
                      ariaLabel="快速选择任务时长"
                      value={taskDuration}
                      onChange={(m) => setTaskDuration(m)}
                      options={[
                        { value: 25, label: "25m" },
                        { value: 45, label: "45m" },
                        { value: 60, label: "60m" },
                        { value: 90, label: "90m" },
                      ]}
                      className="rounded-xl p-0.5"
                      indicatorClassName="rounded-lg"
                      itemClassName="rounded-lg px-2 py-0.5 font-mono text-[11px]"
                    />
                    <button
                      type="button"
                      onClick={() => setTaskEnergy((v) => (v === "deep" ? "light" : "deep"))}
                      className="learnos-capsule rounded-xl bg-secondary/75 px-2.5 py-1 text-[11px] font-medium text-muted-foreground hover:text-foreground"
                      title="点击切换深度整块 / 轻量碎片"
                    >
                      {taskEnergy === "deep" ? "深度" : "轻量"}
                    </button>
                    <button
                      type="button"
                      onClick={() => setShowMoreOptions((v) => !v)}
                      className="inline-flex items-center gap-0.5 rounded-lg px-1.5 py-0.5 text-[11px] hover:bg-secondary/70 hover:text-foreground"
                    >
                      <ChevronDown
                        className={cn("h-3 w-3 transition", showMoreOptions && "rotate-180")}
                      />
                      <span>{taskFixedStart ? `${taskFixedStart}起` : "更多"}</span>
                    </button>
                  </div>
                  <button
                    type="button"
                    onClick={() => setBatchOpen(true)}
                    className="inline-flex items-center gap-1 font-medium text-primary hover:underline"
                  >
                    <Sparkles className="h-3 w-3" />
                    <span>批量排期</span>
                  </button>
                </div>

                {showMoreOptions && (
                  <div className="space-y-2 pt-1 text-xs">
                    <div className="grid grid-cols-2 gap-2">
                      <select aria-label="任务类别" value={taskCategory} onChange={(e) => setTaskCategory(e.target.value)}
                        className="h-9 rounded-xl border border-border bg-card px-2.5 text-xs">
                        <option value="">不指定类别</option>
                        {DAILY_TASK_CATEGORIES.map((label) => <option key={label} value={label}>{label}</option>)}
                      </select>
                      <label className="inline-flex cursor-pointer items-center gap-2">
                        <input type="checkbox" className="h-4 w-4 accent-primary" checked={newParallel}
                          onChange={(e) => setNewParallel(e.target.checked)} /> 并行任务
                      </label>
                      <select
                        value={taskEnergy}
                        onChange={(e) => setTaskEnergy(e.target.value as TaskEnergyLevel)}
                        className="h-9 rounded-xl border border-border bg-card px-2.5 text-xs"
                      >
                        <option value="deep">深度整块（大空档）</option>
                        <option value="light">轻量碎片（小空隙）</option>
                      </select>
                      <select
                        value={taskDuration}
                        onChange={(e) => setTaskDuration(Number(e.target.value))}
                        className="h-9 rounded-xl border border-border bg-card px-2.5 text-xs"
                      >
                        <option value={25}>25 分钟（1 番茄）</option>
                        <option value={30}>30 分钟</option>
                        <option value={45}>45 分钟</option>
                        <option value={60}>60 分钟</option>
                        <option value={90}>90 分钟</option>
                        <option value={120}>120 分钟</option>
                      </select>
                      <input
                        type="time"
                        value={taskFixedStart}
                        onChange={(e) => setTaskFixedStart(e.target.value)}
                        className="h-9 rounded-xl border border-border bg-card px-2.5 text-xs"
                        title="留空则自动排进空档"
                      />
                      <input
                        type="text"
                        value={taskCriterion}
                        onChange={(e) => setTaskCriterion(e.target.value)}
                        placeholder="验收标准（可选）"
                        className="h-9 rounded-xl border border-border bg-card px-2.5 text-xs"
                      />
                    </div>
                    {(domains.length > 0 || activeGoals.length > 0) && (
                      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                        <select
                          aria-label="所属学习方向"
                          value={taskDomainId}
                          onChange={(e) => {
                            setTaskDomainId(e.target.value);
                            setTaskGoalId("");
                          }}
                          className="h-9 rounded-xl border border-border bg-card px-2.5 text-xs"
                        >
                          <option value="">所属方向：不限</option>
                          {domains.map((d) => (
                            <option key={d.id} value={d.id}>
                              方向：{d.name}
                            </option>
                          ))}
                        </select>
                        <select
                          aria-label="关联成长目标"
                          value={taskGoalId}
                          onChange={(e) => setTaskGoalId(e.target.value)}
                          className="h-9 rounded-xl border border-border bg-card px-2.5 text-xs"
                        >
                          <option value="">关联目标：无</option>
                          {activeGoals
                            .filter((g) => !taskDomainId || g.domainId === taskDomainId)
                            .map((g) => (
                              <option key={g.id} value={g.id}>
                                目标：{g.title}
                              </option>
                            ))}
                        </select>
                      </div>
                    )}
                  </div>
                )}
              </form>
            ) : (
              <form onSubmit={handleBatchSubmit} className="space-y-2.5">
                <textarea
                  rows={3}
                  autoFocus
                  value={batchText}
                  onChange={(e) => setBatchText(e.target.value)}
                  placeholder={`每行一条（可选写 任务 | 60m | 验收标准）：\n深度复习方差分析推导 | 90m | 完成 6 道统计题\n背 30 个医学词根 | 30m`}
                  className="w-full rounded-xl border border-border bg-card px-3.5 py-2.5 text-xs focus:border-primary focus:outline-none"
                />
                <div className="flex justify-end gap-2 text-xs">
                  <button
                    type="button"
                    onClick={() => setBatchOpen(false)}
                    className="rounded-xl border border-border bg-card px-3.5 py-1.5 text-muted-foreground"
                  >
                    取消
                  </button>
                  <button
                    type="submit"
                    disabled={submitting}
                    className="rounded-xl bg-primary px-4 py-1.5 font-medium text-primary-foreground shadow-sm"
                  >
                    自动编排到{dayLabel}
                  </button>
                </div>
              </form>
            )}
          </div>
        </section>

        {/* RIGHT (5 cols): Visual Course-Excluded Time Rail */}
        <section className="schedule-panel apple-surface apple-stagger-4 rounded-[22px] p-5 lg:col-span-5">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
            <h2 className="flex items-center gap-2 text-[15px] font-semibold tracking-tight">
              <Clock className="h-4 w-4 text-primary" />
              <span>时间分布</span>
              {selectedDate === todayIso && nowClockText && (
                <span className="inline-flex items-center gap-1 rounded-full bg-secondary/80 px-2 py-0.5 font-mono text-[11px] font-medium text-muted-foreground">
                  <span className="h-1.5 w-1.5 rounded-full bg-primary" />
                  <span>{nowClockText}</span>
                </span>
              )}
            </h2>
            <div className="flex flex-wrap items-center gap-1.5 text-[12px] text-muted-foreground">
              {selectedDate === todayIso && nowMinutes > 8 * 60 && nowMinutes < 22 * 60 && (
                <button
                  type="button"
                  onClick={() => setAvoidPastSlots((v) => !v)}
                  className={cn(
                    "rounded-full border px-2 py-0.5 text-[11px] font-medium transition",
                    avoidPastSlots
                      ? "border-primary/40 bg-primary/10 text-primary"
                      : "border-border bg-background text-muted-foreground"
                  )}
                  title="开启后，今天未完成任务自动从当前时间往后排"
                >
                  {avoidPastSlots ? "从现在起排" : "全天排期"}
                </button>
              )}
              <span
                title="全天空闲时段：按当日课表与午晚休排除后计算的所有未占用空档"
                className="rounded-full bg-accent px-2.5 py-0.5 font-medium text-accent-foreground"
              >
                全天空闲时段{" "}
                <strong className="font-mono">
                  {formatMinutesToHours(schedule?.summary.remainingFreeMinutes ?? 0)}
                </strong>
              </span>
              <a
                href={`/api/bridge/reminders?date=${selectedDate}&format=ics`}
                title="导出当日 .ics 日历提醒"
                className="rounded-lg p-1.5 text-muted-foreground hover:bg-secondary hover:text-primary"
              >
                <CalendarPlus className="h-3.5 w-3.5" />
              </a>
            </div>
          </div>

          <div className="space-y-3">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-xl bg-secondary/50 px-3 py-1.5 text-xs text-muted-foreground">
              <span>本周完成 <b className="font-semibold text-foreground">{weeklyStats.weekVerified}/{weeklyStats.weekTotal}</b></span>
              <span>累计 {formatMinutesToHours(weeklyStats.totalStudiedMinutes)}（含估算）</span>
              <button type="button" onClick={() => setAttentionModalOpen(true)}
                className="ml-auto inline-flex min-h-8 items-center gap-1 text-primary hover:underline">
                逾期与延期 {attention.combined.length} <ArrowRight size={13} />
              </button>
            </div>

            {/* Structured-style Visual Timeline Rail */}
            <div className="relative space-y-2 pl-3 before:pointer-events-none before:absolute before:bottom-3 before:left-[5px] before:top-3 before:w-[1.5px] before:bg-gradient-to-b before:from-border/40 before:via-border before:to-border/40">
              {(schedule?.timelineBlocks ?? []).map((blk) => {
                const liveNow = selectedDate === todayIso && nowMinutes > 0 ? nowMinutes : undefined;
                const slot = timelineSlot(blk, liveNow);
                const nowPct = getNowBlockProgressPct(blk, liveNow);
                const nowBeam =
                  nowPct !== null && liveNow !== undefined ? (
                    <div
                      aria-label={`当前时间 ${formatMinutesHHMM(liveNow)}`}
                      className="now-laser-line pointer-events-none absolute inset-x-1 z-20 flex items-center"
                      style={{ top: `${nowPct}%` }}
                    >
                      <span className="now-laser-badge">NOW {formatMinutesHHMM(liveNow)}</span>
                      <span className="now-laser-dot" />
                      <span className="now-laser-beam" />
                    </div>
                  ) : null;
                if (blk.kind === "course") {
                  const isCommute = blk.slotKind === "commute";
                  return (
                    <div key={blk.id} className="relative" {...slot}>
                      {nowBeam}
                      <span
                        className={cn(
                          "absolute -left-[11px] top-1/2 h-2 w-2 -translate-y-1/2 rounded-full ring-2 ring-card",
                          isCommute ? "bg-sky-400" : "bg-slate-400"
                        )}
                      />
                      <div className="flex items-center gap-3 rounded-2xl border border-border/60 bg-secondary/55 px-3.5 py-2.5 text-xs">
                        <div className="w-11 shrink-0 font-mono text-[12px] leading-tight text-muted-foreground">
                          <div>{blk.startTime}</div>
                          <div className="opacity-65">{blk.endTime}</div>
                        </div>
                        <div
                          className={cn(
                            "h-7 w-1 shrink-0 rounded-full",
                            isCommute ? "bg-sky-400/80" : "bg-slate-400/75"
                          )}
                        />
                        <div className="min-w-0 flex-1">
                          <div className="truncate font-medium text-foreground/85">
                            {blk.courseName}
                          </div>
                          <div className="text-[12px] text-muted-foreground">
                            {SCHEDULE_BLOCK_KIND_LABELS[blk.slotKind ?? "course"]}
                            {blk.location ? ` · ${blk.location}` : ""}
                          </div>
                        </div>
                      </div>
                    </div>
                  );
                }

                if (blk.kind === "task") {
                  const s = blk.scheduled;
                  const isDone = s.task.status === "verified";
                  return (
                    <div key={blk.id} className="relative" {...slot}>
                      {nowBeam}
                      <span
                        className={cn(
                          "absolute -left-[11px] top-1/2 h-2.5 w-2.5 -translate-y-1/2 rounded-full ring-2 ring-card",
                          s.matchQuality === "overflow"
                            ? "bg-amber-500"
                            : isDone
                              ? "bg-emerald-500"
                              : s.task.isParallel
                                ? "bg-indigo-500"
                                : "bg-primary"
                        )}
                      />
                      <button
                        type="button"
                        onClick={() => openTaskModal(s)}
                        className={cn(
                          "apple-card-press flex w-full items-center gap-3 rounded-2xl border px-3.5 py-2.5 text-left text-xs transition",
                          s.matchQuality === "overflow"
                            ? "border-amber-500/35 bg-amber-500/10"
                            : s.task.isParallel
                              ? "border-indigo-500/25 bg-indigo-500/[0.06] hover:border-indigo-500/50"
                              : "border-primary/25 bg-accent/55 hover:border-primary/60"
                        )}
                      >
                        <div className="w-11 shrink-0 font-mono text-[12px] font-semibold leading-tight text-primary">
                          {s.matchQuality === "overflow" ? "待重排" : <>
                            <div>{blk.startTime}</div>
                            <div className="opacity-65">{blk.endTime}</div>
                          </>}
                        </div>
                        <div
                          className={cn(
                            "h-7 w-1 shrink-0 rounded-full",
                            s.matchQuality === "overflow"
                              ? "bg-amber-500"
                              : isDone
                                ? "bg-emerald-500"
                                : s.task.isParallel
                                  ? "bg-indigo-500"
                                  : "learnos-bar-grad-v"
                          )}
                        />
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-1.5">
                            <span
                              className={cn(
                                "flex h-4 w-4 shrink-0 items-center justify-center rounded-full font-mono text-[11px] font-semibold text-primary-foreground",
                                isDone ? "bg-emerald-500" : "bg-primary"
                              )}
                            >
                              {s.order}
                            </span>
                            <span
                              className={cn(
                                "truncate font-semibold text-foreground",
                                isDone && "line-through text-muted-foreground"
                              )}
                            >
                              {s.task.title}
                            </span>
                          </div>
                          <div className="mt-0.5 text-[12px] text-muted-foreground">
                            {s.task.estimatedMinutes} 分钟 ·{" "}
                            {s.task.isParallel
                              ? `并行副线${s.task.parallelWith ? `（配 ${s.task.parallelWith}）` : ""}`
                              : s.task.energyLevel === "deep"
                                ? "深度"
                                : "轻量"}
                          </div>
                        </div>
                      </button>
                    </div>
                  );
                }

                return (
                  <div key={blk.id} className="relative" {...slot}>
                    {nowBeam}
                    <span className="absolute -left-[10px] top-1/2 h-1.5 w-1.5 -translate-y-1/2 rounded-full border border-border bg-card" />
                    <button
                      type="button"
                      onClick={() => {
                        setBatchOpen(false);
                        setShowMoreOptions(true);
                        setTaskFixedStart(blk.startTime);
                        notify(`已选中空闲时段 ${blk.startTime}`);
                      }}
                      className="flex w-full items-center gap-3 rounded-2xl border border-dashed border-border/85 bg-card/45 px-3.5 py-2 text-left text-xs text-muted-foreground transition hover:border-primary/50 hover:bg-accent/30 hover:text-primary"
                    >
                      <span className="w-11 shrink-0 font-mono text-[12px]">
                        {blk.startTime}
                      </span>
                      <span className="flex-1 text-[12px]">
                        空档 {blk.minutes} 分钟
                      </span>
                      <span className="text-[12px] font-medium opacity-75">+ 排入</span>
                    </button>
                  </div>
                );
              })}
            </div>
          </div>
        </section>
      </div>

      {/* ==================== LIVE COURSE SHEET / MODAL (PORTAL) ==================== */}
      {courseModalOpen && (
        <Portal lockScroll>
          <div
            className="apple-backdrop-enter fixed inset-0 z-[100] flex items-end justify-center bg-black/50 p-0 backdrop-blur-sm sm:items-center sm:p-5"
            onClick={() => setCourseModalOpen(false)}
          >
            <div
              role="dialog"
              aria-modal="true"
              aria-label="每周固定课表"
              className="apple-modal-enter flex max-h-[88dvh] w-full flex-col overflow-hidden rounded-t-[26px] border border-border bg-card shadow-2xl sm:max-h-[84dvh] sm:max-w-xl sm:rounded-[24px]"
              onClick={(e) => e.stopPropagation()}
            >
              {/* Mobile Drag Pill */}
              <div className="flex justify-center pt-2.5 sm:hidden">
                <div className="h-1 w-10 rounded-full bg-border" />
              </div>

              {/* Sticky Modal Header */}
              <div className="flex items-start justify-between gap-3 border-b border-border/70 px-5 pb-3.5 pt-3 sm:pt-5">
                <div>
                  <div className="flex items-center gap-2">
                    <h3 className="text-[16px] font-semibold tracking-tight">每周固定课表</h3>
                    <span className="rounded-full bg-accent px-2 py-0.5 font-mono text-[12px] font-medium text-accent-foreground">
                      共 {allCourses.length} 节
                    </span>
                  </div>
                  <p className="mt-0.5 text-xs text-muted-foreground">
                    录入后自动排除上课时间，任务只排进空档时段。
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setCourseModalOpen(false)}
                  className="rounded-full bg-secondary/80 p-1.5 text-muted-foreground hover:bg-secondary hover:text-foreground"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              {/* Scrollable Body */}
              <div className="flex-1 space-y-4 overflow-y-auto overscroll-contain px-5 py-4 pb-[calc(1.25rem+env(safe-area-inset-bottom))]">
                {/* Apple Segmented Control */}
                <div className="grid w-full grid-cols-3 gap-1 rounded-xl bg-secondary/80 p-1 text-xs">
                  <button
                    type="button"
                    onClick={() => setCourseTab("url")}
                    className={cn(
                      "inline-flex items-center justify-center gap-1 whitespace-nowrap rounded-lg px-2 py-2 font-medium transition",
                      courseTab === "url"
                        ? "bg-card text-foreground shadow-sm"
                        : "text-muted-foreground hover:text-foreground"
                    )}
                  >
                    <Link2 className="h-3.5 w-3.5 shrink-0" />
                    <span>链接/文本</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setCourseTab("image")}
                    className={cn(
                      "inline-flex items-center justify-center gap-1 whitespace-nowrap rounded-lg px-2 py-2 font-medium transition",
                      courseTab === "image"
                        ? "bg-card text-foreground shadow-sm"
                        : "text-muted-foreground hover:text-foreground"
                    )}
                  >
                    <ImageIcon className="h-3.5 w-3.5 shrink-0" />
                    <span>截图识别</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setCourseTab("manual")}
                    className={cn(
                      "inline-flex items-center justify-center whitespace-nowrap rounded-lg px-2 py-2 font-medium transition",
                      courseTab === "manual"
                        ? "bg-card text-foreground shadow-sm"
                        : "text-muted-foreground hover:text-foreground"
                    )}
                  >
                    手动添加
                  </button>
                </div>

                {courseTab === "url" && (
                  <form onSubmit={handleCourseUrlImport} className="space-y-2.5 text-xs">
                    <textarea
                      rows={3}
                      value={courseUrlInput}
                      onChange={(e) => setCourseUrlInput(e.target.value)}
                      placeholder={`粘贴公开 .ics 课表链接（https://...）或直接粘贴多行课表：\n周二 09:00-10:00 写作入门 (示例教室A)\n周四 15:00-16:00 单周 读书交流`}
                      className="w-full rounded-xl border border-border bg-background p-3 text-xs leading-relaxed focus:border-primary focus:outline-none"
                    />
                    <div className="flex justify-end">
                      <button
                        type="submit"
                        disabled={parsingCourse}
                        className="h-9 rounded-xl bg-primary px-4 font-medium text-primary-foreground shadow-sm disabled:opacity-50"
                      >
                        {parsingCourse ? "解析中..." : "读取并保存课表"}
                      </button>
                    </div>
                  </form>
                )}

                {courseTab === "image" && (
                  <div className="space-y-2.5 text-xs">
                    <input
                      ref={fileInputRef}
                      type="file"
                      accept="image/*"
                      onChange={handleCourseImageChange}
                      className="hidden"
                    />
                    {!courseImagePreview ? (
                      <button
                        type="button"
                        onClick={() => fileInputRef.current?.click()}
                        className="flex w-full flex-col items-center justify-center gap-2 rounded-2xl border border-dashed border-border bg-background/60 py-7 text-muted-foreground transition hover:border-primary/50 hover:text-primary"
                      >
                        <Upload className="h-5 w-5" />
                        <span className="font-medium text-foreground">点击上传课表截图（PNG / JPG）</span>
                        <span className="text-[12px] opacity-75">
                          配置视觉模型密钥后自动识图入库
                        </span>
                      </button>
                    ) : (
                      <div className="space-y-2.5 rounded-2xl border border-border bg-background p-3">
                        <div className="flex items-center justify-between">
                          <span className="truncate font-medium">{courseImageName}</span>
                          <button
                            type="button"
                            onClick={() => {
                              setCourseImagePreview(null);
                              setCourseImageName("");
                            }}
                            className="text-muted-foreground hover:text-destructive"
                          >
                            重选
                          </button>
                        </div>
                        <img
                          src={courseImagePreview}
                          alt="课表截图预览"
                          className="max-h-40 w-full rounded-xl object-contain"
                        />
                        <div className="flex justify-end">
                          <button
                            type="button"
                            disabled={parsingCourse}
                            onClick={() => void handleCourseImageRecognize()}
                            className="h-9 rounded-xl bg-primary px-4 font-medium text-primary-foreground disabled:opacity-50"
                          >
                            {parsingCourse ? "识别中..." : "开始识别课表"}
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                )}

                {courseTab === "manual" && (
                  <form
                    onSubmit={handleAddCourse}
                    className="grid grid-cols-2 gap-2.5 rounded-2xl bg-secondary/45 p-3 text-xs sm:grid-cols-12"
                  >
                    <select
                      value={newCourseKind}
                      onChange={(e) => setNewCourseKind(e.target.value as ScheduleBlockKind)}
                      className="h-9 rounded-xl border border-border bg-card px-2.5 sm:col-span-3"
                    >
                      {SCHEDULE_BLOCK_KINDS.map((k) => (
                        <option key={k} value={k}>
                          {SCHEDULE_BLOCK_KIND_LABELS[k]}
                        </option>
                      ))}
                    </select>
                    <select
                      value={newCourseDay}
                      onChange={(e) => setNewCourseDay(Number(e.target.value))}
                      className="h-9 rounded-xl border border-border bg-card px-2.5 sm:col-span-3"
                    >
                      {[1, 2, 3, 4, 5, 6, 7].map((d) => (
                        <option key={d} value={d}>
                          {WEEKDAY_NAMES[d]}
                        </option>
                      ))}
                    </select>
                    <input
                      type="time"
                      value={newCourseStart}
                      onChange={(e) => setNewCourseStart(e.target.value)}
                      className="h-9 rounded-xl border border-border bg-card px-2.5 sm:col-span-3"
                    />
                    <input
                      type="time"
                      value={newCourseEnd}
                      onChange={(e) => setNewCourseEnd(e.target.value)}
                      className="h-9 rounded-xl border border-border bg-card px-2.5 sm:col-span-3"
                    />
                    <input
                      type="text"
                      required
                      value={newCourseName}
                      onChange={(e) => setNewCourseName(e.target.value)}
                      placeholder="名称（如：写作入门 / 13:30通勤 / 导师约谈）"
                      className="col-span-2 h-9 rounded-xl border border-border bg-card px-3 sm:col-span-6"
                    />
                    <input
                      type="date"
                      value={newCourseSpecificDate}
                      onChange={(e) => setNewCourseSpecificDate(e.target.value)}
                      title="留空=每周循环；填日期=仅当日单次行程"
                      className="h-9 rounded-xl border border-border bg-card px-2.5 sm:col-span-3"
                    />
                    <button
                      type="submit"
                      className="h-9 rounded-xl bg-primary font-medium text-primary-foreground shadow-sm sm:col-span-3"
                    >
                      添加占用
                    </button>
                  </form>
                )}

                {/* Existing Course List */}
                <div className="space-y-2 border-t border-border/70 pt-3.5 text-xs">
                  <div className="flex items-center justify-between text-[12px] font-medium text-muted-foreground">
                    <span>已保存课程（{allCourses.length} 节）</span>
                    {allCourses.length === 0 ? (
                      <button
                        type="button"
                        disabled={parsingCourse}
                        onClick={() => void handleLoadSampleCourses()}
                        className="rounded-md bg-accent px-2 py-1 text-[12px] font-medium text-primary hover:opacity-90"
                      >
                        载入示例课表
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={async () => {
                          const prev = allCourses;
                          setCourses([]);
                          try {
                            await v02Api.clearCourses();
                            notify("已清空课表");
                          } catch {
                            setCourses(prev);
                            notify("清空失败", "error");
                          }
                        }}
                        className="rounded-md px-2 py-0.5 text-[12px] text-muted-foreground hover:bg-destructive/10 hover:text-destructive"
                      >
                        清空全部
                      </button>
                    )}
                  </div>

                  {allCourses.length > 0 ? (
                    <div className="space-y-2">
                      {allCourses.map((c) => (
                        <div
                          key={c.id}
                          className="flex items-center justify-between gap-2.5 rounded-2xl border border-border/75 bg-background/70 px-3.5 py-2.5"
                        >
                          <div className="flex min-w-0 flex-1 items-center gap-2.5">
                            <span className="shrink-0 rounded-lg bg-primary/10 px-2 py-1 font-medium text-primary">
                              {c.specificDate ? c.specificDate.slice(5) : WEEKDAY_NAMES[c.dayOfWeek]}
                            </span>
                            <div className="min-w-0">
                              <div className="flex items-center gap-1.5">
                                <span className="truncate font-medium text-foreground">
                                  {c.courseName}
                                </span>
                                {c.slotKind && c.slotKind !== "course" && (
                                  <span className="shrink-0 rounded-full bg-secondary px-1.5 py-0.5 text-[12px] text-muted-foreground">
                                    {SCHEDULE_BLOCK_KIND_LABELS[c.slotKind]}
                                  </span>
                                )}
                                {c.weekParity !== "all" && (
                                  <span className="shrink-0 rounded-full bg-accent px-1.5 py-0.5 text-[12px] text-accent-foreground">
                                    {c.weekParity === "odd" ? "单周" : "双周"}
                                  </span>
                                )}
                              </div>
                              <div className="mt-0.5 font-mono text-[12px] text-muted-foreground">
                                {c.startTime}–{c.endTime}
                                {c.location ? ` · ${c.location}` : ""}
                              </div>
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={async () => {
                              const prev = allCourses;
                              setCourses((list) => list.filter((x) => x.id !== c.id));
                              try {
                                await v02Api.deleteCourse(c.id);
                              } catch {
                                setCourses(prev);
                                notify("删除失败", "error");
                              }
                            }}
                            title="删除课程"
                            className="shrink-0 rounded-lg p-1.5 text-muted-foreground hover:bg-destructive/10 hover:text-destructive"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <div className="rounded-2xl bg-secondary/45 px-4 py-8 text-center text-muted-foreground">
                      <p className="font-medium text-foreground/80">当前课表为空</p>
                      <p className="mt-1 text-[12px]">
                        可在上方粘贴课表、手动添加，或点「载入示例课表」体验自动避课排期
                      </p>
                    </div>
                  )}
                </div>
              </div>
            </div>
          </div>
        </Portal>
      )}

      {/* ==================== TASK DETAIL & EDIT SHEET / MODAL (PORTAL) ==================== */}
      {activeTask && (
        <Portal lockScroll>
          <div
            className="apple-backdrop-enter fixed inset-0 z-[100] flex items-end justify-center bg-black/50 p-0 backdrop-blur-sm sm:items-center sm:p-5"
            onClick={() => setActiveTask(null)}
          >
            <div
              role="dialog"
              aria-modal="true"
              aria-label="任务详情与编辑"
              className="apple-modal-enter w-full max-w-md rounded-t-[26px] border border-border bg-card p-5 pb-[calc(1.5rem+env(safe-area-inset-bottom))] shadow-2xl sm:rounded-[24px] sm:pb-5"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-border sm:hidden" />
              <div className="flex items-center justify-between border-b border-border/70 pb-3">
                <div className="flex items-center gap-2">
                  <span className="flex h-6 w-6 items-center justify-center rounded-full bg-primary font-mono text-xs font-semibold text-primary-foreground">
                    {activeTask.order}
                  </span>
                  <span className="rounded-lg bg-secondary px-2 py-0.5 font-mono text-xs text-muted-foreground">
                    {slotTime(activeTask)}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setActiveTask(null)}
                  className="rounded-full bg-secondary/80 p-1.5 text-muted-foreground hover:bg-secondary"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <form onSubmit={handleSaveTaskEdit} className="mt-4 space-y-3.5 text-xs">
                <div>
                  <label className="mb-1.5 block font-medium text-muted-foreground">任务名称</label>
                  <input
                    type="text"
                    required
                    value={editTitle}
                    onChange={(e) => setEditTitle(e.target.value)}
                    className="h-10 w-full rounded-xl border border-border bg-background px-3.5 text-sm focus:border-primary focus:outline-none"
                  />
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="mb-1.5 block font-medium text-muted-foreground">计划日期</label>
                    <input
                      type="date"
                      value={editDate}
                      onChange={(e) => setEditDate(e.target.value)}
                      className="h-9 w-full rounded-xl border border-border bg-background px-2.5"
                    />
                  </div>
                  <div>
                    <label className="mb-1.5 block font-medium text-muted-foreground">编排类型</label>
                    <select
                      value={editEnergy}
                      onChange={(e) => setEditEnergy(e.target.value as TaskEnergyLevel)}
                      className="h-9 w-full rounded-xl border border-border bg-background px-2"
                    >
                      <option value="deep">深度整块</option>
                      <option value="light">轻量碎片</option>
                    </select>
                  </div>
                  <div>
                    <label className="mb-1.5 block font-medium text-muted-foreground">预计耗时</label>
                    <select
                      value={editDuration}
                      onChange={(e) => setEditDuration(Number(e.target.value))}
                      className="h-9 w-full rounded-xl border border-border bg-background px-2"
                    >
                      {![25, 30, 45, 60, 90, 120].includes(editDuration) && (
                        <option value={editDuration}>{editDuration} 分钟</option>
                      )}
                      <option value={25}>25 分钟</option>
                      <option value={30}>30 分钟</option>
                      <option value={45}>45 分钟</option>
                      <option value={60}>60 分钟</option>
                      <option value={90}>90 分钟</option>
                      <option value={120}>120 分钟</option>
                    </select>
                  </div>
                  <div>
                    <label className="mb-1.5 block font-medium text-muted-foreground">实际已学（分钟）</label>
                    <input
                      type="number"
                      min={0}
                      max={1440}
                      value={editActualMinutes}
                      onChange={(e) => setEditActualMinutes(Number(e.target.value))}
                      className="h-9 w-full rounded-xl border border-border bg-background px-2.5 font-mono"
                    />
                  </div>
                  <div>
                    <label className="mb-1.5 block font-medium text-muted-foreground">锁定开始</label>
                    <input
                      type="time"
                      value={editPinned}
                      onChange={(e) => setEditPinned(e.target.value)}
                      className="h-9 w-full rounded-xl border border-border bg-background px-2"
                    />
                  </div>
                  <div>
                    <label className="mb-1.5 block font-medium text-muted-foreground">所属方向</label>
                    <select
                      value={editDomainId}
                      onChange={(e) => {
                        setEditDomainId(e.target.value);
                        setEditGoalId("");
                      }}
                      className="h-9 w-full rounded-xl border border-border bg-background px-2"
                    >
                      <option value="">不限</option>
                      {domains.map((d) => (
                        <option key={d.id} value={d.id}>
                          {d.name}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                {activeGoals.length > 0 && (
                  <div>
                    <label className="mb-1.5 block font-medium text-muted-foreground">关联成长目标</label>
                    <select
                      value={editGoalId}
                      onChange={(e) => setEditGoalId(e.target.value)}
                      className="h-9 w-full rounded-xl border border-border bg-background px-2.5"
                    >
                      <option value="">无关联目标</option>
                      {activeGoals
                        .filter((g) => !editDomainId || g.domainId === editDomainId)
                        .map((g) => (
                          <option key={g.id} value={g.id}>
                            {g.title}
                          </option>
                        ))}
                    </select>
                  </div>
                )}

                <div className="grid grid-cols-2 gap-2.5 rounded-xl bg-secondary/45 p-3">
                  <label className="flex cursor-pointer items-center gap-2 text-xs">
                    <input
                      type="checkbox"
                      checked={editIsParallel}
                      onChange={(e) => setEditIsParallel(e.target.checked)}
                      className="h-4 w-4 rounded accent-teal-600"
                    />
                    <span>并行副线（不扣主线容量）</span>
                  </label>
                  <label className="flex cursor-pointer items-center gap-2 text-xs">
                    <input
                      type="checkbox"
                      checked={editIsPlanLocked}
                      onChange={(e) => setEditIsPlanLocked(e.target.checked)}
                      className="h-4 w-4 rounded accent-teal-600"
                    />
                    <span>锁定计划（防 AI 误改）</span>
                  </label>
                  {editIsParallel && (
                    <input
                      type="text"
                      value={editParallelWith}
                      onChange={(e) => setEditParallelWith(e.target.value)}
                      placeholder="关联并行主任务名称（可选）"
                      className="col-span-2 h-8 rounded-lg border border-border bg-card px-2.5 text-xs"
                    />
                  )}
                </div>

                <div>
                  <label className="mb-1.5 block font-medium text-muted-foreground">验收标准（每行一条）</label>
                  <textarea
                    rows={2}
                    value={editCriteriaText}
                    onChange={(e) => setEditCriteriaText(e.target.value)}
                    placeholder="完成的具体验收要求..."
                    className="w-full rounded-xl border border-border bg-background p-2.5 text-xs focus:border-primary focus:outline-none"
                  />
                </div>

                <div>
                  <label className="mb-1.5 block font-medium text-muted-foreground">完成证据 / 复盘备注</label>
                  <input
                    type="text"
                    value={editEvidenceNote}
                    onChange={(e) => setEditEvidenceNote(e.target.value)}
                    placeholder="记录完成成果、自查结论或薄弱点..."
                    className="h-9 w-full rounded-xl border border-border bg-background px-3 text-xs focus:border-primary focus:outline-none"
                  />
                </div>

                <div className="flex items-center justify-between border-t border-border/70 pt-3.5">
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => void handleDeleteTask(activeTask.task.id)}
                      className="inline-flex items-center gap-1 rounded-xl px-2.5 py-2 text-muted-foreground hover:bg-destructive/10 hover:text-destructive"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      <span>删除</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        const id = activeTask.task.id;
                        setActiveTask(null);
                        void handleDeferToTomorrow(id);
                      }}
                      className="rounded-xl border border-border px-3 py-2 text-muted-foreground hover:text-foreground"
                    >
                      顺延至次日
                    </button>
                  </div>
                  <button
                    type="submit"
                    className="rounded-xl bg-primary px-4 py-2 font-medium text-primary-foreground shadow-sm"
                  >
                    保存重排
                  </button>
                </div>
              </form>
            </div>
          </div>
        </Portal>
      )}

      {/* ==================== OVERDUE & DEFERRED ATTENTION MODAL ==================== */}
      {attentionModalOpen && (
        <Portal lockScroll>
          <div
            className="apple-backdrop-enter fixed inset-0 z-[100] flex items-end justify-center bg-black/50 p-0 backdrop-blur-sm sm:items-center sm:p-5"
            onClick={() => setAttentionModalOpen(false)}
          >
            <div
              role="dialog"
              aria-modal="true"
              aria-label="逾期与延期任务清理"
              className="apple-modal-enter flex max-h-[85dvh] w-full max-w-lg flex-col overflow-hidden rounded-t-[26px] border border-border bg-card shadow-2xl sm:rounded-[24px]"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-center justify-between border-b border-border/70 px-5 py-4">
                <div>
                  <h3 className="text-sm font-semibold">逾期与延期任务清理</h3>
                  <p className="mt-0.5 text-xs text-muted-foreground">
                    共 {attention.combined.length} 项待处理（逾期 {attention.overdueTasks.length} · 延期{" "}
                    {attention.deferredTasks.length}）
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  {attention.overdueTasks.length > 0 && (
                    <button
                      type="button"
                      onClick={async () => {
                        const movable = attention.overdueTasks.filter((t) => !t.isPlanLocked);
                        for (const t of movable) {
                          await handleRescheduleTask(t.id, todayIso);
                        }
                        notify(`已将 ${movable.length} 项逾期任务挪到今天`);
                      }}
                      className="rounded-lg bg-primary px-2.5 py-1.5 text-xs font-medium text-primary-foreground"
                    >
                      全部逾期挪到今天
                    </button>
                  )}
                  <button
                    type="button"
                    aria-label="关闭弹窗"
                    onClick={() => setAttentionModalOpen(false)}
                    className="rounded-full bg-secondary/80 p-1.5 text-muted-foreground hover:bg-secondary"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>
              </div>

              <div className="flex-1 space-y-2 overflow-y-auto p-5 text-xs">
                {attention.combined.length === 0 ? (
                  <div className="rounded-2xl bg-secondary/45 py-10 text-center text-muted-foreground">
                    目前没有逾期或延期未完成任务，执行节奏非常稳！
                  </div>
                ) : (
                  attention.combined.map(({ task, isOverdue, isDeferred }) => (
                    <div
                      key={task.id}
                      className="space-y-2 rounded-xl border border-border bg-background/70 p-3"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="font-medium text-foreground">{task.title}</div>
                          <div className="mt-0.5 flex flex-wrap items-center gap-1.5 font-mono text-[11px] text-muted-foreground">
                            <span>计划：{task.plannedDate}</span>
                            <span>· {task.estimatedMinutes}m</span>
                            {isOverdue && (
                              <span className="rounded bg-amber-500/15 px-1.5 py-0.5 text-amber-700 dark:text-amber-300">
                                已逾期
                              </span>
                            )}
                            {isDeferred && (
                              <span className="rounded bg-secondary px-1.5 py-0.5 text-foreground/80">
                                延期 {Math.max(1, task.deferCount)} 次
                              </span>
                            )}
                          </div>
                        </div>
                      </div>
                      <div className="flex flex-wrap items-center gap-1.5">
                        {task.plannedDate !== todayIso && !task.isPlanLocked && (
                          <button
                            type="button"
                            onClick={() => void handleRescheduleTask(task.id, todayIso)}
                            className="rounded-lg bg-primary px-2.5 py-1 font-medium text-primary-foreground"
                          >
                            挪到今天
                          </button>
                        )}
                        {!task.isPlanLocked && (
                          <button
                            type="button"
                            onClick={() =>
                              void handleRescheduleTask(task.id, shiftIsoDate(todayIso, 1))
                            }
                            className="rounded-lg border border-border bg-card px-2.5 py-1 text-foreground hover:border-primary/40"
                          >
                            挪到明天
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() =>
                            void commitToggleDone(task, "verified")
                          }
                          className="rounded-lg border border-border bg-card px-2.5 py-1 text-primary hover:bg-accent"
                        >
                          标为完成
                        </button>
                        {!task.isPlanLocked && (
                          <button
                            type="button"
                            onClick={() => void handleDropTask(task.id)}
                            className="ml-auto rounded-lg px-2 py-1 text-muted-foreground hover:bg-destructive/10 hover:text-destructive"
                          >
                            放弃
                          </button>
                        )}
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>
        </Portal>
      )}

      {/* ==================== EVIDENCE COMPLETION MODAL ==================== */}
      <CompleteEvidenceModal
        task={evidenceTask}
        onClose={() => setEvidenceTask(null)}
        onConfirm={async ({ task, actualMinutes, evidenceNote }) => {
          await commitToggleDone(task, "verified", { actualMinutes, evidenceNote });
          notify("任务已验收完成");
        }}
      />
    </div>
  );
}
