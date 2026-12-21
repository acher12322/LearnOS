"use client";

import { useCallback, useEffect } from "react";
import { useLearnOS } from "@/components/providers/learnos-provider";
import {
  completePomodoroSession, readPomodoroState, subscribePomodoroState, writePomodoroState,
  type PomodoroState,
} from "@/lib/focus-timer";
import { v02Api } from "@/lib/v02-api";

type RecordInput = { taskId: string; startedAt: number; minutes: number };
const prefix = (owner: string) => `learnos:focus:${owner}:`;
const pendingKey = (owner: string, input: RecordInput) => prefix(owner) + input.startedAt;

// The mini window, a reloaded tab and the main timer may observe the same
// finish. The server deduplicates it even if a successful response was lost.
function useSaveFocus() {
  const { auth, setTasks, notify } = useLearnOS();
  const owner = auth?.user?.id;
  const save = useCallback(async (input: RecordInput, retry = false) => {
    const { taskId, startedAt, minutes } = input;
    const key = owner && pendingKey(owner, input);
    let queued = false;
    if (key) {
      try {
        localStorage.setItem(key, JSON.stringify({ taskId, startedAt, minutes }));
        queued = true;
      } catch { /* Recording still works without local storage. */ }
    }
    try {
      const updated = await v02Api.recordFocus(taskId, { startedAt, minutes });
      if (key) {
        try { localStorage.removeItem(key); } catch { /* Safe to retry. */ }
      }
      setTasks((rows) => rows.map((row) => row.id === taskId && row.updatedAt <= updated.updatedAt ? updated : row));
      notify(`已同步「${updated.title}」的专注时长`);
      return true;
    } catch {
      if (!retry) notify(queued ? "专注时长待同步，联网或重新打开时会重试" : "专注时长未能保存，请手动补记", "error");
      return false;
    }
  }, [owner, notify, setTasks]);
  return { owner, save };
}

export function useFocusLog() {
  const { save } = useSaveFocus();
  return useCallback((state: PomodoroState, minutes: number) => {
    if (!state.taskId || state.phase !== "focus" || minutes < 1) return Promise.resolve(false);
    return save({
      taskId: state.taskId, minutes,
      startedAt: state.startedAt ?? state.targetEndAt ?? Date.now(),
    });
  }, [save]);
}

// Keep recording when the user returns to the calendar or another screen
// without a mounted clock. Give the visible clock priority for its own chime.
export function useFocusRecovery(enabled: boolean) {
  const { owner, save } = useSaveFocus();
  useEffect(() => {
    if (!enabled || !owner) return;
    const retry = () => {
      try {
        for (const key of Object.keys(localStorage).filter((k) => k.startsWith(prefix(owner)))) {
          try {
            const entry: RecordInput = JSON.parse(localStorage.getItem(key) ?? "null");
            if (entry && typeof entry.taskId === "string" && Number.isSafeInteger(entry.startedAt)
              && Number.isSafeInteger(entry.minutes) && key === pendingKey(owner, entry)) void save(entry, true);
          } catch { /* Skip invalid local records. */ }
        }
      } catch { /* Private browsing may disable storage. */ }
    };
    let timer: number | undefined;
    const watch = () => {
      window.clearTimeout(timer);
      const state = readPomodoroState();
      if (state.status !== "running" || !state.targetEndAt) return;
      const remaining = state.targetEndAt + 1200 - Date.now();
      if (remaining > 0) {
        timer = window.setTimeout(watch, Math.min(remaining, 2_147_483_646));
        return;
      }
      if (state.phase === "focus" && state.taskId) {
        void save({ taskId: state.taskId, startedAt: state.startedAt ?? state.targetEndAt,
          minutes: Math.max(1, Math.round(state.durationSeconds / 60)) });
      }
      writePomodoroState(completePomodoroSession(state));
    };
    const unsubscribe = subscribePomodoroState(watch);
    window.addEventListener("online", retry);
    window.addEventListener("pageshow", watch);
    document.addEventListener("visibilitychange", watch);
    retry();
    watch();
    return () => {
      unsubscribe();
      window.clearTimeout(timer);
      window.removeEventListener("online", retry);
      window.removeEventListener("pageshow", watch);
      document.removeEventListener("visibilitychange", watch);
    };
  }, [enabled, owner, save]);
}
