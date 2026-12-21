"use client";

import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { usePathname, useRouter } from "next/navigation";
import type {
  AuthMeResponse,
  CourseSlotRecord,
  CreateGoalInput,
  CreateLearningDomainInput,
  GoalTreeNode,
  LearningDomain,
  TaskRecord,
  UpdateGoalInput,
  UpdateLearningDomainInput,
  UpdateUserProfileInput,
  UserProfile,
} from "@shared/index";
import { learnOsApi, UnauthorizedApiError, type BackendMode } from "@/lib/api-client";
import { syncAndroidSystemBars } from "@/lib/android-bridge";
import { clearPomodoroState } from "@/lib/focus-timer";
import { resetProfileViewCache } from "@/lib/profile-cache";
import { notifySessionChange, watchSessionChange } from "@/lib/session-change";
import {
  DEFAULT_PALETTE,
  getThemeBarColor,
  isValidPalette,
  PALETTE_STORAGE_KEY,
  type LearnOSPalette,
} from "@/lib/theme-palettes";
import { flattenGoalTree } from "@/lib/utils";

const SWR_CACHE_KEY = "learnos_swr_v1";
const FX_STORAGE_KEY = "learnos_fx_enabled_v1";

function clearSwrCache() {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.removeItem(SWR_CACHE_KEY);
  } catch {
    // ignore
  }
}

export interface ToastItem {
  id: number;
  message: string;
  tone: "success" | "error" | "info";
}

export interface ThemeRippleOrigin {
  x?: number;
  y?: number;
}

interface LearnOSContextValue {
  loading: boolean;
  hydrated: boolean;
  error: string | null;
  backendMode: BackendMode;
  auth: AuthMeResponse | null;
  profile: UserProfile | null;
  domains: LearningDomain[];
  goalsTree: GoalTreeNode[];
  goalsFlat: GoalTreeNode[];
  courses: CourseSlotRecord[];
  tasks: TaskRecord[];
  setCourses: React.Dispatch<React.SetStateAction<CourseSlotRecord[]>>;
  setTasks: React.Dispatch<React.SetStateAction<TaskRecord[]>>;
  theme: "light" | "dark";
  palette: LearnOSPalette;
  fxEnabled: boolean;
  toasts: ToastItem[];
  toggleTheme: (origin?: ThemeRippleOrigin | React.MouseEvent) => void;
  setPalette: (palette: LearnOSPalette, origin?: ThemeRippleOrigin | React.MouseEvent) => void;
  toggleFx: () => void;
  signOut: () => Promise<void>;
  notify: (message: string, tone?: ToastItem["tone"]) => void;
  refreshAll: () => Promise<void>;
  updateProfile: (input: UpdateUserProfileInput) => Promise<void>;
  createDomain: (input: CreateLearningDomainInput) => Promise<void>;
  updateDomain: (id: string, input: UpdateLearningDomainInput) => Promise<void>;
  deleteDomain: (id: string) => Promise<void>;
  createGoal: (input: CreateGoalInput) => Promise<void>;
  updateGoal: (id: string, input: UpdateGoalInput) => Promise<void>;
  deleteGoal: (id: string) => Promise<void>;
  seedDemo: () => Promise<void>;
}

const LearnOSContext = createContext<LearnOSContextValue | null>(null);

export function LearnOSProvider({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const pathnameRef = useRef(pathname);
  pathnameRef.current = pathname;

  const [loading, setLoading] = useState(true);
  const [hydrated, setHydrated] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [backendMode, setBackendMode] = useState<BackendMode>("live");
  const [auth, setAuth] = useState<AuthMeResponse | null>(null);
  const [domains, setDomains] = useState<LearningDomain[]>([]);
  const [goalsTree, setGoalsTree] = useState<GoalTreeNode[]>([]);
  const [courses, setCourses] = useState<CourseSlotRecord[]>([]);
  const [tasks, setTasks] = useState<TaskRecord[]>([]);
  const [theme, setTheme] = useState<"light" | "dark">("light");
  const [palette, setPaletteState] = useState<LearnOSPalette>(DEFAULT_PALETTE);
  const [fxEnabled, setFxEnabled] = useState(true);
  const [toasts, setToasts] = useState<ToastItem[]>([]);

  const notify = useCallback((message: string, tone: ToastItem["tone"] = "success") => {
    const id = Date.now() + Math.floor(Math.random() * 1000);
    setToasts((prev) => [...prev, { id, message, tone }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 3000);
  }, []);

  const activeOwner = useRef<string | null>(null);

  // Discard responses superseded by local edits, sign-out or a newer refresh.
  const syncId = useRef(0);
  const localEditVersion = useRef(0);
  const quietUntil = useRef(0);
  const loadingRef = useRef(loading);
  loadingRef.current = loading;
  const clientTabId = useRef(
    `tab-${Math.random().toString(36).slice(2, 10)}-${Date.now()}`
  );
  const tabChannelRef = useRef<BroadcastChannel | null>(null);

  const broadcastSyncPing = useCallback(() => {
    const ping = { origin: clientTabId.current, ts: Date.now() };
    try {
      tabChannelRef.current?.postMessage(ping);
    } catch {
      // ignore closed channel
    }
  }, []);

  const markLocalEdit = useCallback(() => {
    localEditVersion.current++;
    quietUntil.current = Date.now() + 8000;
    broadcastSyncPing();
  }, [broadcastSyncPing]);

  const setCoursesTracked: React.Dispatch<React.SetStateAction<CourseSlotRecord[]>> = useCallback(
    (action) => {
      markLocalEdit();
      setCourses(action);
    },
    [markLocalEdit]
  );

  const setTasksTracked: React.Dispatch<React.SetStateAction<TaskRecord[]>> = useCallback(
    (action) => {
      markLocalEdit();
      setTasks(action);
    },
    [markLocalEdit]
  );

  const refreshAll = useCallback(async () => {
    const id = ++syncId.current;
    const editVersionBefore = localEditVersion.current;
    setLoading(true);
    setError(null);
    try {
      const res = await learnOsApi.bootstrap();
      if (
        id !== syncId.current ||
        (editVersionBefore !== localEditVersion.current && pathnameRef.current !== "/login")
      ) {
        return;
      }
      if (activeOwner.current && activeOwner.current !== res.auth.user.id) {
        resetProfileViewCache();
        clearPomodoroState();
        setToasts([]);
      }
      activeOwner.current = res.auth.user.id;
      setBackendMode(res.mode);
      setAuth(res.auth);
      setDomains(res.domains);
      setGoalsTree(res.goalsTree);
      setCourses(res.courses);
      setTasks(res.tasks);
      setHydrated(true);
      quietUntil.current = Date.now() + 8000;
    } catch (err) {
      if (id !== syncId.current) return;
      if (err instanceof UnauthorizedApiError) {
        clearSwrCache();
        clearPomodoroState();
        resetProfileViewCache();
        setAuth(null);
        setDomains([]);
        setGoalsTree([]);
        setCourses([]);
        setTasks([]);
        setHydrated(true);
        if (pathnameRef.current !== "/login" && pathnameRef.current !== "/mini") {
          router.replace("/login");
        }
      } else {
        setError(err instanceof Error ? err.message : "加载 LearnOS 数据失败");
      }
    } finally {
      if (id === syncId.current) setLoading(false);
    }
  }, [router]);

  const signOut = useCallback(async () => {
    syncId.current++;
    setLoading(false);
    clearSwrCache();
    clearPomodoroState();
    resetProfileViewCache();
    // Sign out through our own backend proxy so the browser never contacts supabase.co.
    try {
      await fetch("/api/auth/logout", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        cache: "no-store",
      });
    } catch {
      // Even if the network is down, clear local state and return to the login page.
    }
    notifySessionChange();
    setAuth(null);
    setDomains([]);
    setGoalsTree([]);
    setCourses([]);
    setTasks([]);
    router.replace("/login");
  }, [router]);

  useEffect(() => {
    if (!auth || backendMode !== "live" || pathname === "/login" || pathname === "/profile") return;
    const sync = () => {
      if (
        loadingRef.current ||
        document.hidden ||
        !navigator.onLine ||
        Date.now() < quietUntil.current ||
        document.querySelector('form:focus-within, [role="dialog"]') ||
        document.activeElement?.matches("input, textarea, [contenteditable=true]")
      ) {
        return;
      }
      quietUntil.current = Date.now() + 8000;
      void refreshAll();
    };
    // Without browser realtime, poll a bit more often so other devices show up quickly.
    const timer = window.setInterval(sync, 30000);
    document.addEventListener("visibilitychange", sync);
    window.addEventListener("online", sync);
    window.addEventListener("focus", sync);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", sync);
      window.removeEventListener("online", sync);
      window.removeEventListener("focus", sync);
    };
  }, [auth, backendMode, pathname, refreshAll]);

  // Same-browser multi-tab instant sync (BroadcastChannel only — no browser connection to supabase.co).
  // Cross-device sync is handled by the polling/focus/online refresh above.
  useEffect(() => {
    if (!auth?.user?.id || backendMode !== "live" || pathname === "/login") return;
    let debounceTimer: number | null = null;
    const scheduleRemoteRefresh = (origin?: unknown) => {
      if (origin === clientTabId.current) return;
      if (debounceTimer) window.clearTimeout(debounceTimer);
      debounceTimer = window.setTimeout(() => {
        if (
          loadingRef.current ||
          !navigator.onLine ||
          document.querySelector('form:focus-within, [role="dialog"]') ||
          document.activeElement?.matches("input, textarea, [contenteditable=true]")
        ) {
          return;
        }
        void refreshAll();
      }, 500);
    };

    let bc: BroadcastChannel | null = null;
    try {
      if (typeof BroadcastChannel !== "undefined") {
        bc = new BroadcastChannel("learnos-sync");
        bc.onmessage = (ev) => scheduleRemoteRefresh(ev.data?.origin);
        tabChannelRef.current = bc;
      }
    } catch {
      // ignore unsupported environments
    }

    return () => {
      if (debounceTimer) window.clearTimeout(debounceTimer);
      if (bc) {
        try {
          bc.close();
        } catch {
          // ignore
        }
        if (tabChannelRef.current === bc) tabChannelRef.current = null;
      }
    };
  }, [auth?.user?.id, backendMode, pathname, refreshAll]);

  useEffect(watchSessionChange, []);

  // Discard the old shared snapshot, which predates account isolation.
  // Render data only after bootstrap has verified this browser's current session.
  useEffect(() => {
    clearSwrCache();
    if (pathnameRef.current !== "/login" && pathnameRef.current !== "/mini") {
      void refreshAll();
    } else {
      setLoading(false);
    }
  }, [refreshAll]);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const applyAppearanceFromStorage = () => {
      const saved = window.localStorage.getItem("learnos_theme");
      const initial =
        saved === "dark" || saved === "light"
          ? saved
          : window.matchMedia("(prefers-color-scheme: dark)").matches
            ? "dark"
            : "light";
      setTheme(initial);
      document.documentElement.classList.toggle("dark", initial === "dark");

      const savedPalette = window.localStorage.getItem(PALETTE_STORAGE_KEY);
      const initialPalette = isValidPalette(savedPalette) ? savedPalette : DEFAULT_PALETTE;
      setPaletteState(initialPalette);
      document.documentElement.setAttribute("data-palette", initialPalette);

      const savedFx = window.localStorage.getItem(FX_STORAGE_KEY);
      const initialFx = savedFx !== "off";
      setFxEnabled(initialFx);
      document.documentElement.setAttribute("data-fx", initialFx ? "on" : "off");
    };

    applyAppearanceFromStorage();

    const onStorage = (ev: StorageEvent) => {
      if (
        ev.key === "learnos_theme" ||
        ev.key === PALETTE_STORAGE_KEY ||
        ev.key === FX_STORAGE_KEY
      ) {
        applyAppearanceFromStorage();
      }
    };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, []);

  // Sync PWA / browser titlebar & statusbar color dynamically without removing React-managed head nodes
  useEffect(() => {
    const color = getThemeBarColor(palette, theme);
    const existing = Array.from(document.querySelectorAll('meta[name="theme-color"]'));
    if (existing.length === 0) {
      const meta = document.createElement("meta");
      meta.setAttribute("name", "theme-color");
      meta.setAttribute("data-learnos-theme", "1");
      meta.setAttribute("content", color);
      document.head.appendChild(meta);
    } else {
      for (const el of existing) {
        el.setAttribute("content", color);
      }
    }
    syncAndroidSystemBars(color, theme === "dark");
  }, [palette, theme]);

  const runThemeRippleTransition = useCallback(
    (applyChange: () => void, origin?: ThemeRippleOrigin | React.MouseEvent) => {
      if (typeof document === "undefined" || typeof window === "undefined") {
        applyChange();
        return;
      }
      const reduced = window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches;
      const isMobileOrTouch =
        window.matchMedia?.("(max-width: 767px)")?.matches ||
        window.matchMedia?.("(pointer: coarse)")?.matches;
      const fxOff = document.documentElement.getAttribute("data-fx") === "off";
      const docWithVt = document as Document & {
        startViewTransition?: (cb: () => void) => { ready: Promise<void> };
      };
      // Skip full-screen View Transition clipPath bitmap animation on mobile/touch GPUs to keep Light/Dark switching instant
      if (reduced || fxOff || isMobileOrTouch || typeof docWithVt.startViewTransition !== "function") {
        applyChange();
        return;
      }

      let x = window.innerWidth * 0.14;
      let y = window.innerHeight * 0.92;
      if (origin) {
        if ("clientX" in origin && typeof origin.clientX === "number" && origin.clientX > 0) {
          x = origin.clientX;
          y = origin.clientY;
        } else if ("x" in origin && typeof origin.x === "number") {
          x = origin.x;
          y = origin.y ?? y;
        }
      }

      const maxRadius = Math.hypot(
        Math.max(x, window.innerWidth - x),
        Math.max(y, window.innerHeight - y)
      );

      try {
        const vt = docWithVt.startViewTransition(() => {
          applyChange();
        });
        void vt.ready
          .then(() => {
            document.documentElement.animate(
              {
                clipPath: [
                  `circle(0px at ${x}px ${y}px)`,
                  `circle(${maxRadius}px at ${x}px ${y}px)`,
                ],
              },
              {
                duration: 460,
                easing: "cubic-bezier(0.22, 1, 0.36, 1)",
                pseudoElement: "::view-transition-new(root)",
              }
            );
          })
          .catch(() => {
            // graceful fallback
          });
      } catch {
        applyChange();
      }
    },
    []
  );

  const setPalette = useCallback(
    (next: LearnOSPalette, origin?: ThemeRippleOrigin | React.MouseEvent) => {
      runThemeRippleTransition(() => {
        setPaletteState(next);
        document.documentElement.setAttribute("data-palette", next);
        try {
          window.localStorage.setItem(PALETTE_STORAGE_KEY, next);
        } catch {
          // ignore
        }
      }, origin);
    },
    [runThemeRippleTransition]
  );

  const toggleTheme = useCallback(
    (origin?: ThemeRippleOrigin | React.MouseEvent) => {
      runThemeRippleTransition(() => {
        setTheme((prev) => {
          const next = prev === "dark" ? "light" : "dark";
          document.documentElement.classList.toggle("dark", next === "dark");
          try {
            window.localStorage.setItem("learnos_theme", next);
          } catch {
            // ignore
          }
          return next;
        });
      }, origin);
    },
    [runThemeRippleTransition]
  );

  const toggleFx = useCallback(() => {
    setFxEnabled((prev) => {
      const next = !prev;
      document.documentElement.setAttribute("data-fx", next ? "on" : "off");
      try {
        window.localStorage.setItem(FX_STORAGE_KEY, next ? "on" : "off");
      } catch {
        // ignore
      }
      return next;
    });
  }, []);

  const updateProfile = useCallback(
    async (input: UpdateUserProfileInput) => {
      markLocalEdit();
      const updated = await learnOsApi.updateProfile(backendMode, input);
      setAuth((prev) => (prev ? { ...prev, profile: updated } : prev));
      notify("个人档案与监督偏好已保存");
    },
    [backendMode, markLocalEdit, notify]
  );

  const createDomain = useCallback(
    async (input: CreateLearningDomainInput) => {
      markLocalEdit();
      await learnOsApi.createDomain(backendMode, input);
      const nextDomains = await learnOsApi.listDomains(backendMode);
      setDomains(nextDomains);
      notify(`已新增学习方向「${input.name}」`);
    },
    [backendMode, markLocalEdit, notify]
  );

  const updateDomain = useCallback(
    async (id: string, input: UpdateLearningDomainInput) => {
      markLocalEdit();
      await learnOsApi.updateDomain(backendMode, id, input);
      const nextDomains = await learnOsApi.listDomains(backendMode);
      setDomains(nextDomains);
      notify("学习方向已更新");
    },
    [backendMode, markLocalEdit, notify]
  );

  const deleteDomain = useCallback(
    async (id: string) => {
      markLocalEdit();
      await learnOsApi.deleteDomain(backendMode, id);
      setDomains((prev) => prev.filter((d) => d.id !== id));
      notify("学习方向已删除");
    },
    [backendMode, markLocalEdit, notify]
  );

  const createGoal = useCallback(
    async (input: CreateGoalInput) => {
      markLocalEdit();
      await learnOsApi.createGoal(backendMode, input);
      const nextGoals = await learnOsApi.listGoalsTree(backendMode);
      setGoalsTree(nextGoals);
      notify(`已创建目标「${input.title}」`);
    },
    [backendMode, markLocalEdit, notify]
  );

  const updateGoal = useCallback(
    async (id: string, input: UpdateGoalInput) => {
      markLocalEdit();
      await learnOsApi.updateGoal(backendMode, id, input);
      const nextGoals = await learnOsApi.listGoalsTree(backendMode);
      setGoalsTree(nextGoals);
      notify("目标已更新");
    },
    [backendMode, markLocalEdit, notify]
  );

  const deleteGoal = useCallback(
    async (id: string) => {
      markLocalEdit();
      await learnOsApi.deleteGoal(backendMode, id);
      const nextGoals = await learnOsApi.listGoalsTree(backendMode);
      setGoalsTree(nextGoals);
      notify("目标已删除");
    },
    [backendMode, markLocalEdit, notify]
  );

  const seedDemo = useCallback(async () => {
    const res = await learnOsApi.seedDemo(backendMode);
    await refreshAll();
    notify(`已载入示例成长体系（${res.domainsCount} 个学习方向、${res.goalsCount} 个层级目标）`);
  }, [backendMode, notify, refreshAll]);

  const goalsFlat = useMemo(() => flattenGoalTree(goalsTree), [goalsTree]);

  const value = useMemo<LearnOSContextValue>(
    () => ({
      loading,
      hydrated,
      error,
      backendMode,
      auth,
      profile: auth?.profile ?? null,
      domains,
      goalsTree,
      goalsFlat,
      courses,
      tasks,
      setCourses: setCoursesTracked,
      setTasks: setTasksTracked,
      theme,
      palette,
      fxEnabled,
      toasts,
      toggleTheme,
      setPalette,
      toggleFx,
      signOut,
      notify,
      refreshAll,
      updateProfile,
      createDomain,
      updateDomain,
      deleteDomain,
      createGoal,
      updateGoal,
      deleteGoal,
      seedDemo,
    }),
    [
      loading,
      hydrated,
      error,
      backendMode,
      auth,
      domains,
      goalsTree,
      goalsFlat,
      courses,
      tasks,
      setCoursesTracked,
      setTasksTracked,
      theme,
      palette,
      fxEnabled,
      toasts,
      toggleTheme,
      setPalette,
      toggleFx,
      signOut,
      notify,
      refreshAll,
      updateProfile,
      createDomain,
      updateDomain,
      deleteDomain,
      createGoal,
      updateGoal,
      deleteGoal,
      seedDemo,
    ]
  );

  return <LearnOSContext.Provider value={value}>{children}</LearnOSContext.Provider>;
}

export function useLearnOS() {
  const ctx = useContext(LearnOSContext);
  if (!ctx) throw new Error("useLearnOS must be used within LearnOSProvider");
  return ctx;
}
