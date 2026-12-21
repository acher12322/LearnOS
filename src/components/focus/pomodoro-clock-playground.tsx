"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  ChevronDown,
  Flame,
  Heart,
  Music,
  SlidersHorizontal,
  Sparkles,
  Volume2,
  VolumeX,
} from "lucide-react";
import { LiquidSegmentedControl } from "@/components/ui/liquid-pill";
import type { PomodoroPhase, PomodoroStatus } from "@/lib/focus-timer";
import {
  AMBIENT_NOISE_LABELS,
  AMBIENT_NOISE_ORDER,
  AMBIENT_NOISE_SHORT,
  notifyClockAudioPrefsChanged,
  playClockTickTock,
  registerMainClockAudioHost,
  stopClockAmbientSound,
  subscribeClockAudioPrefs,
  syncClockAmbientSound,
  unlockClockAudio,
  type AmbientNoiseMode,
} from "@/lib/clock-audio";
import {
  buildClockFurnitureLayers,
  buildMiniFightCloudLayers,
  buildMiniPetFrameLayers,
  drawPixelLayers,
  getSpeciesPalette,
  PET_SPECIES_META,
  SPECIES_ORDER,
  type PetMood,
  type PetSpecies,
} from "@/lib/pet-sprites";
import { cn } from "@/lib/utils";

const CLOCK_PREFS_KEY = "learnos_pomo_clock_v2";
const SIDEBAR_PET_PREFS_KEY = "learnos_clawd_pet_v1";
const COUNT_CHOICES = [0, 1, 2, 3, 4, 6] as const;

type DramaMode = "lively" | "calm";
type HandKind = "minute" | "hour";
type ActorPhase =
  | "drop_in"
  | "roam"
  | "hop"
  | "chase_hand"
  | "hop_to_climb"
  | "climb_hand"
  | "peak_cheer"
  | "hop_to_hand"
  | "slide_hand"
  | "walk_to_desk"
  | "work_laptop"
  | "walk_to_tea"
  | "drink_coffee"
  | "drink_water"
  | "bring_coffee"
  | "angry"
  | "fighting"
  | "cry"
  | "comfort_walk"
  | "makeup"
  | "sleep";

interface ClockPetActor {
  id: string;
  species: PetSpecies;
  x: number;
  y: number;
  z: number;
  vz: number;
  vx: number;
  vy: number;
  sx: number; // elastic squash/stretch X
  sy: number; // elastic squash/stretch Y
  tiltRad: number; // dynamic body tilt (sliding on hand / sprinting)
  targetX: number | null;
  targetY: number | null;
  facing: 1 | -1;
  phase: ActorPhase;
  phaseUntil: number;
  nextDecisionAt: number;
  socialCooldownUntil: number;
  partnerId: string | null;
  pendingHops: number;
  dropDelayUntil: number;
  visible: boolean;
  // Clock-hand slide state
  slideHand: HandKind;
  slideStartT: number;
  slideEndT: number;
  slideProgress: number;
  hopStartX: number;
  hopStartY: number;
  hopStartAt: number;
  hopDuration: number;
  nextTrailAt: number;
}

interface ActiveFight {
  id: string;
  petAId: string;
  petBId: string;
  speciesA: PetSpecies;
  speciesB: PetSpecies;
  x: number;
  y: number;
  endsAt: number;
}

interface FloatingFx {
  x: number;
  y: number;
  kind: "heart" | "spark" | "dust";
  bornAt: number;
  duration: number;
}

interface PomodoroClockPlaygroundProps {
  status: PomodoroStatus;
  phase: PomodoroPhase;
  progressPct: number;
  size?: number;
  countdownText?: string;
  /** Force deep obsidian dial (e.g. inside dark StandBy fullscreen overlay) */
  darkCanvasOverride?: boolean;
  /** Start with pet/audio controls tucked behind a single clean chip */
  compactControls?: boolean;
  onStatusLineChange?: (line: string) => void;
}

const GRAVITY = 540;

function readPreferredPrimarySpecies(): PetSpecies {
  if (typeof window === "undefined") return "clawd";
  try {
    const raw = window.localStorage.getItem(SIDEBAR_PET_PREFS_KEY);
    if (!raw) return "clawd";
    const parsed = JSON.parse(raw) as { species?: PetSpecies };
    if (parsed.species && SPECIES_ORDER.includes(parsed.species)) {
      return parsed.species;
    }
  } catch {
    // ignore
  }
  return "clawd";
}

function getOrderedSquad(count: number): PetSpecies[] {
  const primary = readPreferredPrimarySpecies();
  const ordered = [primary, ...SPECIES_ORDER.filter((s) => s !== primary)];
  return ordered.slice(0, Math.max(0, Math.min(ordered.length, count)));
}

function mapActorToSpriteMood(actor: ClockPetActor, status: PomodoroStatus): PetMood {
  if (actor.phase === "sleep") return "sleep";
  if (actor.phase === "angry") return "angry";
  if (actor.phase === "cry") return "cry";
  if (actor.phase === "makeup") return "happy";
  if (actor.phase === "work_laptop") return "work";
  if (actor.phase === "drink_coffee" || actor.phase === "bring_coffee") return "coffee";
  if (actor.phase === "drink_water") return "water";
  if (actor.phase === "climb_hand") return "climb";
  if (actor.phase === "peak_cheer") return "celebrate";
  if (actor.phase === "slide_hand") return "slide";
  if (
    actor.phase === "drop_in" ||
    actor.phase === "hop" ||
    actor.phase === "hop_to_hand" ||
    actor.phase === "hop_to_climb" ||
    actor.z > 3
  ) {
    return "hop";
  }
  if (status === "paused") return "idle";
  if (
    actor.phase === "chase_hand" ||
    actor.phase === "comfort_walk" ||
    actor.phase === "walk_to_desk" ||
    actor.phase === "walk_to_tea" ||
    (actor.phase === "roam" && actor.targetX !== null)
  ) {
    return "walk";
  }
  return "idle";
}

export function PomodoroClockPlayground({
  status,
  phase,
  progressPct,
  size = 232,
  countdownText,
  darkCanvasOverride = false,
  compactControls = true,
  onStatusLineChange,
}: PomodoroClockPlaygroundProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  const [hydrated, setHydrated] = useState(false);
  const [petCount, setPetCount] = useState<number>(4);
  const [dramaMode, setDramaMode] = useState<DramaMode>("lively");
  const [tickEnabled, setTickEnabled] = useState<boolean>(true);
  const [ambientMode, setAmbientMode] = useState<AmbientNoiseMode>("off");
  const [controlsOpen, setControlsOpen] = useState<boolean>(!compactControls);

  const statusRef = useRef(status);
  statusRef.current = status;
  const phaseRef = useRef(phase);
  phaseRef.current = phase;
  const progressRef = useRef(progressPct);
  progressRef.current = progressPct;
  const countdownTextRef = useRef(countdownText);
  countdownTextRef.current = countdownText;
  const darkOverrideRef = useRef(darkCanvasOverride);
  darkOverrideRef.current = darkCanvasOverride;
  const dramaRef = useRef(dramaMode);
  dramaRef.current = dramaMode;
  const tickEnabledRef = useRef<boolean>(tickEnabled);
  tickEnabledRef.current = tickEnabled;

  const actorsRef = useRef<ClockPetActor[]>([]);
  const fightsRef = useRef<ActiveFight[]>([]);
  const fxRef = useRef<FloatingFx[]>([]);
  const pixelTickRef = useRef(0);
  const lastSecRef = useRef<number>(-1);
  const secSpringStartRef = useRef<number>(0);
  const demoCycleRef = useRef<number>(0);

  // Live clock hand angles shared with click/demo triggers
  const handAnglesRef = useRef({ hrAngle: -Math.PI / 3, minAngle: -Math.PI / 6, secAngle: 0 });

  // Cozy miniature furniture nestled cleanly inside the lower terrarium floor
  const deskPos = { x: -size * 0.175, y: size * 0.185 };
  const teaPos = { x: size * 0.185, y: size * 0.185 };

  const updateCaption = useCallback(
    (text: string) => {
      onStatusLineChange?.(text);
    },
    [onStatusLineChange]
  );

  // Hydrate persisted clock playground preferences
  useEffect(() => {
    try {
      const raw = window.localStorage.getItem(CLOCK_PREFS_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as Partial<{
          petCount: number;
          dramaMode: DramaMode;
          tickEnabled: boolean;
          ambientMode: AmbientNoiseMode;
          tickSound: boolean;
        }>;
        if (typeof parsed.petCount === "number" && parsed.petCount >= 0 && parsed.petCount <= 6) {
          setPetCount(parsed.petCount);
        }
        if (parsed.dramaMode === "lively" || parsed.dramaMode === "calm") {
          setDramaMode(parsed.dramaMode);
        }
        if (typeof parsed.tickEnabled === "boolean") {
          setTickEnabled(parsed.tickEnabled);
        } else if (typeof parsed.tickSound === "boolean") {
          setTickEnabled(parsed.tickSound);
        }
        if (parsed.ambientMode && AMBIENT_NOISE_ORDER.includes(parsed.ambientMode)) {
          setAmbientMode(parsed.ambientMode);
        }
      }
    } catch {
      // ignore
    }
    setHydrated(true);
  }, []);

  useEffect(() => {
    if (!hydrated) return;
    try {
      window.localStorage.setItem(
        CLOCK_PREFS_KEY,
        JSON.stringify({ petCount, dramaMode, tickEnabled, ambientMode })
      );
    } catch {
      // ignore
    }
    notifyClockAudioPrefsChanged({ tickEnabled, ambientMode });
  }, [hydrated, petCount, dramaMode, tickEnabled, ambientMode]);

  // Listen to audio toggles coming from the floating Mini Companion Window
  useEffect(() => {
    const syncFromExternal = (prefs: { tickEnabled: boolean; ambientMode: AmbientNoiseMode }) => {
      setTickEnabled((prev) => (prev === prefs.tickEnabled ? prev : prefs.tickEnabled));
      setAmbientMode((prev) => (prev === prefs.ambientMode ? prev : prefs.ambientMode));
    };
    const unsub = subscribeClockAudioPrefs(syncFromExternal);
    const onStorage = (ev: StorageEvent) => {
      if (ev.key !== CLOCK_PREFS_KEY || !ev.newValue) return;
      try {
        const parsed = JSON.parse(ev.newValue) as Partial<{
          tickEnabled: boolean;
          ambientMode: AmbientNoiseMode;
        }>;
        if (typeof parsed.tickEnabled === "boolean") {
          setTickEnabled(parsed.tickEnabled);
        }
        if (parsed.ambientMode && AMBIENT_NOISE_ORDER.includes(parsed.ambientMode)) {
          setAmbientMode(parsed.ambientMode);
        }
      } catch {
        // ignore
      }
    };
    window.addEventListener("storage", onStorage);
    return () => {
      unsub();
      window.removeEventListener("storage", onStorage);
    };
  }, []);

  // Register as active main-window audio host so Document PiP won't double-tick
  useEffect(() => {
    if (!hydrated || status !== "running") return;
    return registerMainClockAudioHost();
  }, [hydrated, status]);

  // Keep subtle natural white noise (layered quietly below the clock tick) synced with running state
  useEffect(() => {
    if (!hydrated) return;
    syncClockAmbientSound(ambientMode, status === "running");
    return () => {
      stopClockAmbientSound();
    };
  }, [hydrated, ambientMode, status]);

  // Helper: initiate a smooth clock-hand downhill slide for a pet!
  const triggerHandSlideFor = useCallback(
    (actor: ClockPetActor, ts: number) => {
      const dialR = size * 0.45;
      const { minAngle, hrAngle } = handAnglesRef.current;
      // Pick whichever hand gives the nicest downward slide slope (prefer minute hand for longer slide)
      const minDrop = Math.abs(Math.sin(minAngle)) * 0.68;
      const hrDrop = Math.abs(Math.sin(hrAngle)) * 0.48;
      const hand: HandKind = minDrop >= hrDrop * 0.85 ? "minute" : "hour";
      const ang = hand === "minute" ? minAngle : hrAngle;
      const handLen = dialR * (hand === "minute" ? 0.66 : 0.47);
      const tipY = Math.sin(ang) * handLen;

      // Always slide DOWNHILL (higher screen point -> lower screen point)
      const startT = tipY < 0 ? 0.84 : 0.16;
      const endT = tipY < 0 ? 0.14 : 0.84;

      actor.slideHand = hand;
      actor.slideStartT = startT;
      actor.slideEndT = endT;
      actor.slideProgress = 0;
      actor.hopStartX = actor.x;
      actor.hopStartY = actor.y;
      actor.hopStartAt = ts;
      actor.hopDuration = 440;
      actor.phase = "hop_to_hand";
      actor.targetX = null;
      actor.targetY = null;
      actor.sx = 0.86;
      actor.sy = 1.18;
      actor.nextDecisionAt = ts + 2600;
      const name = PET_SPECIES_META[actor.species].shortName;
      updateCaption(`${name} 跳上指针「咻——」地滑下来啦 🎢✨`);
    },
    [size, updateCaption]
  );

  // Helper: initiate climbing UP the hour hand -> cheering at the peak -> sliding all the way down!
  const triggerHandClimbFor = useCallback(
    (actor: ClockPetActor, ts: number, preferHand: HandKind = "hour") => {
      const dialR = size * 0.45;
      const { minAngle, hrAngle } = handAnglesRef.current;
      const hand: HandKind = preferHand;
      const ang = hand === "minute" ? minAngle : hrAngle;
      const handLen = dialR * (hand === "minute" ? 0.66 : 0.47);
      const tipY = Math.sin(ang) * handLen;

      // Climb UPHILL: start from the lower screen end -> climb to the higher screen end!
      const lowT = tipY < 0 ? 0.14 : 0.86;
      const highT = tipY < 0 ? 0.88 : 0.14;

      actor.slideHand = hand;
      actor.slideStartT = lowT;
      actor.slideEndT = highT;
      actor.slideProgress = 0;
      actor.hopStartX = actor.x;
      actor.hopStartY = actor.y;
      actor.hopStartAt = ts;
      actor.hopDuration = 380;
      actor.phase = "hop_to_climb";
      actor.targetX = null;
      actor.targetY = null;
      actor.sx = 0.88;
      actor.sy = 1.15;
      actor.nextDecisionAt = ts + 4200;
      const name = PET_SPECIES_META[actor.species].shortName;
      updateCaption(`${name} 正抓着${hand === "hour" ? "时针" : "分针"}努力往上攀爬 🧗💦`);
    },
    [size, updateCaption]
  );

  // Spawn or adjust pets inside the circular clock dial
  useEffect(() => {
    if (!hydrated) return;
    const now = performance.now();
    const squad = getOrderedSquad(petCount);
    const playR = size * 0.34;

    const existingBySpecies = new Map(actorsRef.current.map((a) => [a.species, a]));
    const nextActors: ClockPetActor[] = [];

    squad.forEach((sp, idx) => {
      const prev = existingBySpecies.get(sp);
      if (prev) {
        nextActors.push(prev);
        return;
      }
      // Spawn gracefully in the lower terrarium meadow so upper countdown digits remain 100% unobstructed
      const spread = squad.length === 1 ? 0 : (idx / (squad.length - 1) - 0.5) * 2;
      const landX = spread * playR * 0.72;
      const landY = Math.min(
        playR * 0.78,
        Math.max(size * 0.12, size * 0.16 + (idx % 2 === 0 ? 10 : -2))
      );
      nextActors.push({
        id: `clock-${sp}`,
        species: sp,
        x: landX,
        y: landY,
        z: 96 + idx * 14,
        vz: 40,
        vx: 0,
        vy: 0,
        sx: 0.9,
        sy: 1.12,
        tiltRad: 0,
        targetX: null,
        targetY: null,
        facing: landX >= 0 ? -1 : 1,
        phase: "drop_in",
        phaseUntil: now + 1200 + idx * 170,
        nextDecisionAt: now + 1400 + idx * 380,
        socialCooldownUntil: now + 3400 + idx * 420,
        partnerId: null,
        pendingHops: 1,
        dropDelayUntil: now + idx * 160,
        visible: idx === 0,
        slideHand: "minute",
        slideStartT: 0.82,
        slideEndT: 0.14,
        slideProgress: 0,
        hopStartX: 0,
        hopStartY: 0,
        hopStartAt: 0,
        hopDuration: 420,
        nextTrailAt: 0,
      });
    });

    const activeIds = new Set(nextActors.map((a) => a.id));
    fightsRef.current = fightsRef.current.filter(
      (f) => activeIds.has(f.petAId) && activeIds.has(f.petBId)
    );
    actorsRef.current = nextActors;

    if (petCount === 0) {
      updateCaption("极简纯钟表模式 · 指针滴答陪你静心专注");
    } else if (phaseRef.current !== "focus") {
      updateCaption(`休息时间 ☕ ${petCount} 只桌宠正在表盘里喝茶打盹`);
    } else {
      updateCaption(`${petCount} 只桌宠跳进表盘啦！会滑指针、敲电脑、喝咖啡 ✨`);
    }
  }, [hydrated, petCount, size, updateCaption]);

  // Switch between break-snooze/tea and focus-play cleanly
  useEffect(() => {
    const now = performance.now();
    if (phase !== "focus") {
      fightsRef.current = [];
      actorsRef.current.forEach((a, idx) => {
        if (a.phase !== "drop_in") {
          a.phase = idx === 0 ? "drink_coffee" : "sleep";
          a.phaseUntil = now + 999999;
          a.targetX = null;
          a.targetY = null;
          a.partnerId = null;
        }
      });
      if (petCount > 0) updateCaption(`休息时间 ☕ 桌宠们在表盘里喝咖啡打盹 zZz`);
    } else {
      for (const a of actorsRef.current) {
        if (a.phase === "sleep") {
          a.phase = "hop";
          a.vz = 155;
          a.sx = 0.86;
          a.sy = 1.16;
          a.nextDecisionAt = now + 900 + Math.random() * 1400;
        }
      }
      if (petCount > 0) updateCaption(`${petCount} 只桌宠在表盘里陪你滴答专注 ✨`);
    }
  }, [phase, petCount, updateCaption]);

  // Main 60fps clock + fluid Obsidian Prism squash/stretch + hand-slide + anthropomorphic scenes loop
  useEffect(() => {
    if (!hydrated) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const reducedMotion =
      typeof window !== "undefined" &&
      window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches;

    let rafId = 0;
    let lastTs = performance.now();
    let lastPixelTickTs = lastTs;
    let frameCounter = 0;

    let themeColors = {
      dark: false,
      pomoStart: "#2563eb",
      pomoEnd: "#6d6cf2",
      auraA: "rgba(56, 114, 240, 0.14)",
      auraB: "rgba(116, 108, 240, 0.11)",
      fg: "#0f172a",
      muted: "rgba(71, 85, 105, 0.52)",
      border: "rgba(148, 163, 184, 0.28)",
      bgHsl: "220 26% 94.4%",
      cardHsl: "0 0% 100%",
    };

    const syncThemeColors = () => {
      const root = document.documentElement;
      const cs = getComputedStyle(root);
      const dark = darkOverrideRef.current || root.classList.contains("dark");
      themeColors = {
        dark,
        pomoStart: cs.getPropertyValue("--pomo-start").trim() || (dark ? "#5eead4" : "#2563eb"),
        pomoEnd: cs.getPropertyValue("--pomo-end").trim() || (dark ? "#818cf8" : "#6d6cf2"),
        auraA: cs.getPropertyValue("--aura-a").trim() || "rgba(56, 114, 240, 0.14)",
        auraB: cs.getPropertyValue("--aura-b").trim() || "rgba(116, 108, 240, 0.11)",
        fg: dark ? "#f8fafc" : "#111827",
        muted: dark ? "rgba(203, 213, 225, 0.56)" : "rgba(71, 85, 105, 0.56)",
        border: dark ? "rgba(255, 255, 255, 0.12)" : "rgba(15, 23, 42, 0.1)",
        bgHsl: cs.getPropertyValue("--background").trim() || "220 26% 94.4%",
        cardHsl: cs.getPropertyValue("--card").trim() || "0 0% 100%",
      };
    };
    syncThemeColors();

    // Re-read CSS tokens instantaneously when user switches palette or light/dark theme
    const themeObserver =
      typeof MutationObserver !== "undefined"
        ? new MutationObserver(() => syncThemeColors())
        : null;
    themeObserver?.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ["class", "data-palette"],
    });

    const cx = size / 2;
    const cy = size / 2;
    const dialR = size * 0.45;
    const playR = size * 0.35;
    const pxUnit = size >= 225 ? 2 : 1.75;

    const clampToCircle = (x: number, y: number, maxR: number) => {
      const d = Math.hypot(x, y);
      if (d <= maxR) return { x, y };
      const k = maxR / d;
      return { x: x * k, y: y * k };
    };

    const getHandPoint = (hand: HandKind, tRatio: number, minA: number, hrA: number) => {
      const ang = hand === "minute" ? minA : hrA;
      const len = dialR * (hand === "minute" ? 0.66 : 0.47);
      return {
        x: Math.cos(ang) * len * tRatio,
        y: Math.sin(ang) * len * tRatio,
        angle: ang,
      };
    };

    const step = (ts: number) => {
      const dt = Math.min(0.05, Math.max(0.001, (ts - lastTs) / 1000));
      lastTs = ts;
      frameCounter += 1;
      if (frameCounter % 20 === 0) syncThemeColors();

      if (ts - lastPixelTickTs >= 110) {
        pixelTickRef.current += 1;
        lastPixelTickTs = ts;
      }
      const pTick = pixelTickRef.current;

      const curStatus = statusRef.current;
      const curPhase = phaseRef.current;
      const isRunning = curStatus === "running";
      const isFocus = curPhase === "focus";

      // 1. Real wall-clock hands + authentic mechanical escapement tick-tock
      const nowDate = new Date();
      const sec = nowDate.getSeconds();
      const min = nowDate.getMinutes();
      const hr = nowDate.getHours() % 12;

      if (isRunning && sec !== lastSecRef.current) {
        lastSecRef.current = sec;
        secSpringStartRef.current = ts;
        if (tickEnabledRef.current) {
          playClockTickTock(sec % 2 === 0);
        }
      }

      const secElapsed = Math.max(0, (ts - secSpringStartRef.current) / 1000);
      const springBounce =
        isRunning && !reducedMotion && secElapsed < 0.35
          ? Math.exp(-secElapsed * 14) * Math.sin(secElapsed * 38) * 0.055
          : 0;
      const secAngle = (sec / 60) * Math.PI * 2 - Math.PI / 2 + springBounce;
      const minAngle = ((min + sec / 60) / 60) * Math.PI * 2 - Math.PI / 2;
      const hrAngle = ((hr + min / 60) / 12) * Math.PI * 2 - Math.PI / 2;
      handAnglesRef.current = { hrAngle, minAngle, secAngle };

      const secTipX = Math.cos(secAngle) * (dialR * 0.72);
      const secTipY = Math.sin(secAngle) * (dialR * 0.72);

      // 2. Active fights -> pop open into crying + comforting
      const actors = actorsRef.current;
      const actorById = new Map(actors.map((a) => [a.id, a]));

      if (fightsRef.current.length > 0) {
        const remainingFights: ActiveFight[] = [];
        for (const fight of fightsRef.current) {
          if (ts >= fight.endsAt) {
            const a = actorById.get(fight.petAId);
            const b = actorById.get(fight.petBId);
            if (a && b) {
              const [crier, comforter] = Math.random() < 0.5 ? [a, b] : [b, a];
              const pushAngle = Math.random() * Math.PI * 2;
              const p1 = clampToCircle(
                fight.x + Math.cos(pushAngle) * 19,
                fight.y + Math.sin(pushAngle) * 14,
                playR
              );
              const p2 = clampToCircle(
                fight.x - Math.cos(pushAngle) * 20,
                fight.y - Math.sin(pushAngle) * 14,
                playR
              );

              crier.x = p1.x;
              crier.y = p1.y;
              crier.z = 8;
              crier.vz = 115;
              crier.sx = 1.18;
              crier.sy = 0.84;
              crier.phase = "cry";
              crier.phaseUntil = ts + 2700;
              crier.partnerId = comforter.id;
              crier.socialCooldownUntil = ts + 10000;
              crier.targetX = null;
              crier.targetY = null;

              comforter.x = p2.x;
              comforter.y = p2.y;
              comforter.z = 10;
              comforter.vz = 135;
              comforter.phase = "comfort_walk";
              comforter.phaseUntil = ts + 2700;
              comforter.partnerId = crier.id;
              comforter.socialCooldownUntil = ts + 10000;
              comforter.nextDecisionAt = ts + 900;

              updateCaption(`${PET_SPECIES_META[crier.species].name} 打输委屈哭哭中 💧 点一下安慰`);
            }
          } else {
            fight.x += Math.sin(ts * 0.024) * 16 * dt;
            fight.y += Math.cos(ts * 0.02) * 12 * dt;
            const c = clampToCircle(fight.x, fight.y, playR * 0.78);
            fight.x = c.x;
            fight.y = c.y;
            remainingFights.push(fight);
          }
        }
        fightsRef.current = remainingFights;
      }

      // Track whether any pet is currently working at the laptop desk (so desk screen animates faster!)
      let isDeskOccupied = false;

      // 3. Update every pet's fluid physics, hand sliding & anthropomorphic behaviors
      const springBack = 1 - Math.exp(-13 * dt);
      for (const a of actors) {
        if (!a.visible) {
          if (ts >= a.dropDelayUntil) {
            a.visible = true;
          } else {
            continue;
          }
        }
        if (a.phase === "fighting") continue;

        // Smooth elastic spring return to (1, 1, 0)
        a.sx += (1 - a.sx) * springBack;
        a.sy += (1 - a.sy) * springBack;
        if (a.phase !== "slide_hand" && a.phase !== "climb_hand") {
          const desiredTilt = a.targetX !== null ? a.facing * 0.06 : 0;
          a.tiltRad += (desiredTilt - a.tiltRad) * springBack;
        }

        // Carry residual launch momentum (e.g. launching off the clock hand!)
        if (Math.abs(a.vx) > 0.5 || Math.abs(a.vy) > 0.5) {
          const next = clampToCircle(a.x + a.vx * dt, a.y + a.vy * dt, playR);
          a.x = next.x;
          a.y = next.y;
          const damp = Math.exp(-4.5 * dt);
          a.vx *= damp;
          a.vy *= damp;
        }

        // === SPECIAL FLUID PHASE 0: Hop to bottom of hour/minute hand -> CLIMB UPHILL -> Peak Cheer -> Slide Down! ===
        if (a.phase === "hop_to_climb") {
          const pt = getHandPoint(a.slideHand, a.slideStartT, minAngle, hrAngle);
          const p = Math.min(1, (ts - a.hopStartAt) / a.hopDuration);
          const ease = 1 - Math.pow(1 - p, 2);
          a.x = a.hopStartX + (pt.x - a.hopStartX) * ease;
          a.y = a.hopStartY + (pt.y - a.hopStartY) * ease;
          a.z = Math.sin(p * Math.PI) * 18;
          a.facing = pt.x >= a.hopStartX ? 1 : -1;
          if (p >= 1) {
            a.phase = "climb_hand";
            a.slideProgress = 0;
            a.z = 2;
            a.sx = 1.12;
            a.sy = 0.88;
          }
          continue;
        }

        if (a.phase === "climb_hand") {
          // Rhythmic grab-and-pull uphill climb cadence!
          const pullPulse = Math.max(0, Math.sin(ts * 0.018));
          const climbSpeed = 0.44 + pullPulse * 0.34;
          a.slideProgress = Math.min(1, a.slideProgress + climbSpeed * dt);
          const curT = a.slideStartT + (a.slideEndT - a.slideStartT) * a.slideProgress;
          const pt = getHandPoint(a.slideHand, curT, minAngle, hrAngle);
          a.x = pt.x;
          a.y = pt.y;
          a.z = 2 + pullPulse * 1.5;

          const dirSign = a.slideEndT > a.slideStartT ? 1 : -1;
          const moveDx = Math.cos(pt.angle) * dirSign;
          const moveDy = Math.sin(pt.angle) * dirSign;
          a.facing = moveDx >= 0 ? 1 : -1;
          const rawSlope = Math.atan2(moveDy, Math.abs(moveDx) + 0.3);
          const climbWiggle = Math.sin(ts * 0.024) * 0.08;
          a.tiltRad = Math.max(-0.55, Math.min(0.55, rawSlope * a.facing + climbWiggle));

          if (a.slideProgress >= 1) {
            // Reached the peak! Brief celebratory cheer before sliding back down!
            a.phase = "peak_cheer";
            a.phaseUntil = ts + 420;
            a.sx = 0.86;
            a.sy = 1.18;
            fxRef.current.push({
              x: a.x,
              y: a.y - 12,
              kind: "spark",
              bornAt: ts,
              duration: 750,
            });
            const name = PET_SPECIES_META[a.species].shortName;
            updateCaption(`${name} 爬上${a.slideHand === "hour" ? "时针" : "分针"}顶点啦！准备下滑 🧗🎢`);
          }
          continue;
        }

        if (a.phase === "peak_cheer") {
          const pt = getHandPoint(a.slideHand, a.slideEndT, minAngle, hrAngle);
          a.x = pt.x;
          a.y = pt.y;
          a.z = 3 + Math.abs(Math.sin(ts * 0.02)) * 4;
          if (ts >= a.phaseUntil) {
            // Flip endpoints and WHOOSH slide all the way down the hand!
            const oldHigh = a.slideEndT;
            const oldLow = a.slideStartT;
            a.slideStartT = oldHigh;
            a.slideEndT = oldLow;
            a.slideProgress = 0;
            a.phase = "slide_hand";
            a.sx = 1.14;
            a.sy = 0.86;
          }
          continue;
        }

        // === SPECIAL FLUID PHASE A: Leaping up onto a clock hand ===
        if (a.phase === "hop_to_hand") {
          const pt = getHandPoint(a.slideHand, a.slideStartT, minAngle, hrAngle);
          const p = Math.min(1, (ts - a.hopStartAt) / a.hopDuration);
          const ease = 1 - Math.pow(1 - p, 2);
          a.x = a.hopStartX + (pt.x - a.hopStartX) * ease;
          a.y = a.hopStartY + (pt.y - a.hopStartY) * ease;
          a.z = Math.sin(p * Math.PI) * 28;
          a.facing = pt.x >= a.hopStartX ? 1 : -1;
          if (p >= 1) {
            a.phase = "slide_hand";
            a.slideProgress = 0;
            a.z = 2;
            a.sx = 1.15;
            a.sy = 0.86;
          }
          continue;
        }

        // === SPECIAL FLUID PHASE B: Sliding smoothly down the angled clock hand! ===
        if (a.phase === "slide_hand") {
          // Smooth downhill acceleration along the hand
          const speed = 1.15 + a.slideProgress * 1.45;
          a.slideProgress = Math.min(1, a.slideProgress + speed * dt);
          const curT = a.slideStartT + (a.slideEndT - a.slideStartT) * a.slideProgress;
          const pt = getHandPoint(a.slideHand, curT, minAngle, hrAngle);
          const prevX = a.x;
          a.x = pt.x;
          a.y = pt.y;
          a.z = 3;

          const dirSign = a.slideEndT > a.slideStartT ? 1 : -1;
          const moveDx = Math.cos(pt.angle) * dirSign;
          const moveDy = Math.sin(pt.angle) * dirSign;
          a.facing = moveDx >= 0 ? 1 : -1;

          // Physical slide tilt aligned with the hand slope
          const rawSlope = Math.atan2(moveDy, Math.abs(moveDx) + 0.25);
          a.tiltRad = Math.max(-0.55, Math.min(0.55, rawSlope * a.facing));

          // Sparkling dust trail while sliding!
          if (ts >= a.nextTrailAt) {
            a.nextTrailAt = ts + 75;
            fxRef.current.push({
              x: prevX,
              y: a.y - 3,
              kind: a.slideProgress > 0.6 ? "spark" : "dust",
              bornAt: ts,
              duration: 520,
            });
          }

          if (a.slideProgress >= 1) {
            // Launch smoothly off the lower tip with forward glide & bouncy landing!
            a.phase = "hop";
            a.vz = 142;
            a.vx = moveDx * 62;
            a.vy = moveDy * 34;
            a.sx = 0.86;
            a.sy = 1.18;
            a.pendingHops = 0;
            a.nextDecisionAt = ts + 1800 + Math.random() * 1400;
            fxRef.current.push({
              x: a.x,
              y: a.y - 10,
              kind: "spark",
              bornAt: ts,
              duration: 750,
            });
          }
          continue;
        }

        // Standard vertical jump physics with Obsidian Prism elastic squash landing!
        if (a.z > 0 || a.vz > 0) {
          a.z += a.vz * dt;
          a.vz -= GRAVITY * dt;
          if (a.z <= 0) {
            a.z = 0;
            // Juicy landing squash
            a.sx = 1.22;
            a.sy = 0.8;
            if (a.pendingHops > 0) {
              a.pendingHops -= 1;
              a.vz = 132 + Math.random() * 26;
              a.sx = 0.88;
              a.sy = 1.16;
            } else {
              a.vz = 0;
              if (a.phase === "drop_in") {
                a.phase = isFocus ? "roam" : "sleep";
                a.nextDecisionAt = ts + 650 + Math.random() * 1300;
              } else if (a.phase === "hop" && a.targetX === null) {
                a.phase = isFocus ? "roam" : "sleep";
              }
            }
          }
        }

        // === ANTHROPOMORPHIC SCENES ===
        if (a.phase === "walk_to_desk") {
          isDeskOccupied = true;
          const goalX = deskPos.x + 2;
          const goalY = deskPos.y + 11;
          const dx = goalX - a.x;
          const dy = goalY - a.y;
          const dist = Math.hypot(dx, dy);
          if (dist <= 4) {
            a.x = goalX;
            a.y = goalY;
            a.facing = 1;
            a.phase = "work_laptop";
            a.phaseUntil = ts + 4200 + Math.random() * 2000;
            a.targetX = null;
            a.targetY = null;
            const n = PET_SPECIES_META[a.species].shortName;
            updateCaption(`${n} 坐到小桌前疯狂敲代码打工中 💻⚡`);
          } else {
            a.facing = dx >= 0 ? 1 : -1;
            const spd = 48;
            a.x += (dx / dist) * Math.min(dist, spd * dt);
            a.y += (dy / dist) * Math.min(dist, spd * dt);
          }
          continue;
        }

        if (a.phase === "work_laptop") {
          isDeskOccupied = true;
          a.facing = 1;
          if (ts >= a.phaseUntil) {
            a.phase = "hop";
            a.vz = 145;
            a.sx = 0.86;
            a.sy = 1.16;
            a.nextDecisionAt = ts + 1400 + Math.random() * 1600;
            fxRef.current.push({ x: a.x, y: a.y - 16, kind: "spark", bornAt: ts, duration: 950 });
          }
          continue;
        }

        if (a.phase === "walk_to_tea") {
          const goalX = teaPos.x - 10;
          const goalY = teaPos.y + 8;
          const dx = goalX - a.x;
          const dy = goalY - a.y;
          const dist = Math.hypot(dx, dy);
          if (dist <= 4) {
            a.x = goalX;
            a.y = goalY;
            a.facing = 1;
            const wantCoffee = Math.random() < 0.55;
            a.phase = wantCoffee ? "drink_coffee" : "drink_water";
            a.phaseUntil = ts + 3200 + Math.random() * 1600;
            a.targetX = null;
            a.targetY = null;
            const n = PET_SPECIES_META[a.species].shortName;
            updateCaption(
              wantCoffee
                ? `${n} 在茶几旁悠闲喝热咖啡续命中 ☕`
                : `${n} 吨吨喝水中 💧 也提醒你喝口水哦`
            );
          } else {
            a.facing = dx >= 0 ? 1 : -1;
            const spd = 44;
            a.x += (dx / dist) * Math.min(dist, spd * dt);
            a.y += (dy / dist) * Math.min(dist, spd * dt);
          }
          continue;
        }

        if (a.phase === "drink_coffee" || a.phase === "drink_water") {
          if (isFocus && ts >= a.phaseUntil) {
            a.phase = "roam";
            a.nextDecisionAt = ts + 1200 + Math.random() * 1600;
          }
          continue;
        }

        // Multi-pet co-working vignette: Pet B brings hot coffee to Pet A working at the laptop!
        if (a.phase === "bring_coffee") {
          const worker = a.partnerId ? actorById.get(a.partnerId) : null;
          if (!worker || (worker.phase !== "work_laptop" && worker.phase !== "walk_to_desk")) {
            a.phase = "drink_coffee";
            a.phaseUntil = ts + 1800;
            a.partnerId = null;
            continue;
          }
          const goalX = worker.x + 17;
          const goalY = worker.y + 2;
          const dx = goalX - a.x;
          const dy = goalY - a.y;
          const dist = Math.hypot(dx, dy);
          if (dist <= 4) {
            a.facing = -1;
            a.phase = "makeup";
            a.phaseUntil = ts + 1800;
            a.vz = 125;
            a.partnerId = null;
            fxRef.current.push(
              { x: (a.x + worker.x) / 2, y: worker.y - 16, kind: "heart", bornAt: ts, duration: 1400 },
              { x: worker.x, y: worker.y - 20, kind: "spark", bornAt: ts + 120, duration: 1200 }
            );
            const nA = PET_SPECIES_META[a.species].shortName;
            const nW = PET_SPECIES_META[worker.species].shortName;
            updateCaption(`${nA} 给肝代码的 ${nW} 递上热咖啡 ☕❤️`);
          } else {
            a.facing = dx >= 0 ? 1 : -1;
            const spd = 46;
            a.x += (dx / dist) * Math.min(dist, spd * dt);
            a.y += (dy / dist) * Math.min(dist, spd * dt);
          }
          continue;
        }

        // Social phases (angry -> fight -> cry -> comfort -> makeup)
        if (a.phase === "angry") {
          const partner = a.partnerId ? actorById.get(a.partnerId) : null;
          if (partner) a.facing = partner.x >= a.x ? 1 : -1;
          if (ts >= a.phaseUntil) {
            if (
              partner &&
              partner.phase === "angry" &&
              partner.partnerId === a.id &&
              fightsRef.current.length === 0 &&
              dramaRef.current === "lively" &&
              Math.random() < 0.72
            ) {
              const fx = (a.x + partner.x) / 2;
              const fy = (a.y + partner.y) / 2;
              a.phase = "fighting";
              partner.phase = "fighting";
              fightsRef.current.push({
                id: `fight-${ts}-${a.id}`,
                petAId: a.id,
                petBId: partner.id,
                speciesA: a.species,
                speciesB: partner.species,
                x: fx,
                y: fy,
                endsAt: ts + 1850,
              });
              const nA = PET_SPECIES_META[a.species].shortName;
              const nB = PET_SPECIES_META[partner.species].shortName;
              updateCaption(`${nA} 和 ${nB} 扭打成小烟团啦 💨 点表盘劝架！`);
            } else {
              a.phase = "hop";
              a.vz = 140;
              a.partnerId = null;
              a.socialCooldownUntil = ts + 7500;
              a.nextDecisionAt = ts + 1000;
              if (partner && partner.partnerId === a.id) {
                partner.phase = "roam";
                partner.partnerId = null;
                partner.socialCooldownUntil = ts + 7500;
              }
            }
          }
          continue;
        }

        if (a.phase === "cry") {
          if (ts >= a.phaseUntil) {
            a.phase = "makeup";
            a.phaseUntil = ts + 1500;
            a.vz = 135;
            fxRef.current.push({ x: a.x, y: a.y - 14, kind: "heart", bornAt: ts, duration: 1300 });
          }
          continue;
        }

        if (a.phase === "comfort_walk") {
          const target = a.partnerId ? actorById.get(a.partnerId) : null;
          if (!target || target.phase !== "cry") {
            a.phase = "makeup";
            a.phaseUntil = ts + 1400;
            a.partnerId = null;
            continue;
          }
          if (ts >= a.nextDecisionAt) {
            const side = a.x >= target.x ? 1 : -1;
            const goalX = target.x + side * 16;
            const goalY = target.y;
            const dx = goalX - a.x;
            const dy = goalY - a.y;
            const dist = Math.hypot(dx, dy);
            if (dist > 4) {
              const spd = 48;
              a.facing = dx >= 0 ? 1 : -1;
              a.x += (dx / dist) * Math.min(dist, spd * dt);
              a.y += (dy / dist) * Math.min(dist, spd * dt);
            } else {
              a.phase = "makeup";
              a.phaseUntil = ts + 1600;
              a.vz = 132;
              target.phase = "makeup";
              target.phaseUntil = ts + 1600;
              target.vz = 142;
              a.partnerId = null;
              target.partnerId = null;
              fxRef.current.push(
                { x: (a.x + target.x) / 2, y: a.y - 16, kind: "heart", bornAt: ts, duration: 1500 },
                { x: target.x, y: target.y - 20, kind: "heart", bornAt: ts + 140, duration: 1400 }
              );
              const nA = PET_SPECIES_META[a.species].shortName;
              const nB = PET_SPECIES_META[target.species].shortName;
              updateCaption(`${nA} 哄好了 ${nB}，贴贴和好啦 ❤️`);
            }
          }
          continue;
        }

        if (a.phase === "makeup") {
          if (ts >= a.phaseUntil) {
            a.phase = isFocus ? "roam" : "sleep";
            a.nextDecisionAt = ts + 900 + Math.random() * 1400;
          }
          continue;
        }

        if (a.phase === "sleep" || !isRunning || reducedMotion) {
          continue;
        }

        // Horizontal roaming inside circular watch arena
        if (a.targetX !== null && a.targetY !== null) {
          const dx = a.targetX - a.x;
          const dy = a.targetY - a.y;
          const dist = Math.hypot(dx, dy);
          const speed = a.phase === "chase_hand" ? 58 : 42;
          if (dist <= speed * dt + 1.5) {
            a.x = a.targetX;
            a.y = a.targetY;
            a.targetX = null;
            a.targetY = null;
            a.phase = "roam";
            a.nextDecisionAt = ts + 900 + Math.random() * 1700;
          } else {
            a.facing = dx >= 0 ? 1 : -1;
            const next = clampToCircle(
              a.x + (dx / dist) * speed * dt,
              a.y + (dy / dist) * speed * dt,
              playR
            );
            a.x = next.x;
            a.y = next.y;
          }
        }

        // Playfully dodge the sweeping second-hand tip!
        if (a.z === 0 && a.phase === "roam") {
          const handDist = Math.hypot(secTipX - a.x, secTipY - a.y);
          if (handDist < 20 && Math.random() < 0.09) {
            a.vz = 158;
            a.sx = 0.86;
            a.sy = 1.18;
            a.phase = "hop";
            a.facing = secTipX >= a.x ? 1 : -1;
          }
        }

        // Autonomous Rich Behavior Brain: slide hand, work at laptop, drink coffee/water, co-work, roam, hop!
        if (ts >= a.nextDecisionAt && a.z === 0) {
          const activeWorker = actors.find((x) => x.id !== a.id && x.phase === "work_laptop");
          const anySliding = actors.some(
            (x) =>
              x.phase === "hop_to_hand" ||
              x.phase === "slide_hand" ||
              x.phase === "hop_to_climb" ||
              x.phase === "climb_hand" ||
              x.phase === "peak_cheer"
          );
          const anyAtDesk = actors.some(
            (x) => x.phase === "walk_to_desk" || x.phase === "work_laptop"
          );
          const anyAtTea = actors.some(
            (x) => x.phase === "walk_to_tea" || x.phase === "drink_coffee" || x.phase === "drink_water"
          );

          const roll = Math.random();
          if (!anySliding && roll < 0.14) {
            // Climb UP the hour hand -> cheer at peak -> slide all the way down!
            triggerHandClimbFor(a, ts, "hour");
          } else if (!anySliding && roll < 0.26) {
            // Leap straight onto the minute hand and slide smoothly down!
            triggerHandSlideFor(a, ts);
          } else if (!anyAtDesk && roll < 0.4) {
            // Go work furiously at the pixel laptop desk!
            a.phase = "walk_to_desk";
            a.nextDecisionAt = ts + 4500;
          } else if (activeWorker && roll < 0.5) {
            // Co-working buddy brings hot coffee to the pet coding at the desk!
            a.phase = "bring_coffee";
            a.partnerId = activeWorker.id;
            a.nextDecisionAt = ts + 4000;
          } else if (!anyAtTea && roll < 0.62) {
            // Stroll to tea table for coffee or refreshing water!
            a.phase = "walk_to_tea";
            a.nextDecisionAt = ts + 3800;
          } else if (roll < 0.8) {
            // Roam freely across the cozy lower terrarium floor (keeping upper countdown digits unobstructed!)
            if (countdownTextRef.current) {
              const targetY = dialR * (0.14 + Math.random() * 0.52);
              const maxChordX = Math.sqrt(Math.max(64, playR * playR - targetY * targetY));
              a.targetX = (Math.random() * 2 - 1) * maxChordX * 0.86;
              a.targetY = targetY;
            } else {
              const ang = Math.random() * Math.PI * 2;
              const rad = Math.sqrt(Math.random()) * playR;
              a.targetX = Math.cos(ang) * rad;
              a.targetY = Math.sin(ang) * rad;
            }
            a.phase = "roam";
            a.nextDecisionAt = ts + 2000 + Math.random() * 1900;
          } else if (roll < 0.92) {
            // Playful spring jump (single or double hop)
            a.vz = 152 + Math.random() * 28;
            a.sx = 0.85;
            a.sy = 1.18;
            a.pendingHops = Math.random() < 0.45 ? 1 : 0;
            a.phase = "hop";
            a.nextDecisionAt = ts + 1700 + Math.random() * 1700;
          } else {
            // Chase the ticking second-hand tip (bounded below digits when digits are shown)
            const rawY = countdownTextRef.current ? Math.max(dialR * 0.14, secTipY * 0.76) : secTipY * 0.78;
            const target = clampToCircle(secTipX * 0.78, rawY, playR);
            a.targetX = target.x;
            a.targetY = target.y;
            a.phase = "chase_hand";
            a.vz = 122;
            a.nextDecisionAt = ts + 1500 + Math.random() * 1400;
          }
        }
      }

      // 4. Pairwise bump detection -> playful anger/scuffle!
      if (isRunning && isFocus && dramaRef.current === "lively" && actors.length >= 2) {
        const busyDramaCount =
          fightsRef.current.length +
          actors.filter((a) => a.phase === "angry" || a.phase === "cry").length;
        if (busyDramaCount === 0) {
          outer: for (let i = 0; i < actors.length; i++) {
            const a = actors[i];
            if (!a.visible || a.phase !== "roam" || ts < a.socialCooldownUntil) continue;
            for (let j = i + 1; j < actors.length; j++) {
              const b = actors[j];
              if (!b.visible || b.phase !== "roam" || ts < b.socialCooldownUntil) continue;
              const dist = Math.hypot(a.x - b.x, a.y - b.y);
              if (dist < 20) {
                if (Math.random() < 0.45) {
                  a.phase = "angry";
                  b.phase = "angry";
                  a.phaseUntil = ts + 1100;
                  b.phaseUntil = ts + 1100;
                  a.partnerId = b.id;
                  b.partnerId = a.id;
                  a.targetX = null;
                  a.targetY = null;
                  b.targetX = null;
                  b.targetY = null;
                  a.facing = b.x >= a.x ? 1 : -1;
                  b.facing = a.x >= b.x ? 1 : -1;
                  const nA = PET_SPECIES_META[a.species].shortName;
                  const nB = PET_SPECIES_META[b.species].shortName;
                  updateCaption(`${nA} 撞到了 ${nB}，双双气鼓鼓 💢`);
                } else {
                  a.vz = 140;
                  b.vz = 140;
                  a.sx = 0.86;
                  a.sy = 1.16;
                  b.sx = 0.86;
                  b.sy = 1.16;
                  a.socialCooldownUntil = ts + 5500;
                  b.socialCooldownUntil = ts + 5500;
                  fxRef.current.push({
                    x: (a.x + b.x) / 2,
                    y: (a.y + b.y) / 2 - 14,
                    kind: "heart",
                    bornAt: ts,
                    duration: 1200,
                  });
                }
                break outer;
              }
            }
          }
        }
      }

      // ======================================================================
      // 5. Render Crisp HiDPI Clock Face + Furniture + Hands + Mini Pets + FX
      // ======================================================================
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      if (
        canvas.width !== Math.round(size * dpr) ||
        canvas.height !== Math.round(size * dpr)
      ) {
        canvas.width = Math.round(size * dpr);
        canvas.height = Math.round(size * dpr);
      }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, size, size);

      const useDarkDial = themeColors.dark;
      const dialStartColor = isFocus ? themeColors.pomoStart : "#10b981";
      const dialEndColor = isFocus ? themeColors.pomoEnd : "#38bdf8";

      ctx.save();
      ctx.beginPath();
      ctx.arc(cx, cy, dialR, 0, Math.PI * 2);

      // Theme-Harmonized Precision Chronometer Dome (Porcelain Satin in Light, Velvet Obsidian in Dark)
      const baseGrad = ctx.createRadialGradient(
        cx - dialR * 0.22,
        cy - dialR * 0.3,
        dialR * 0.08,
        cx,
        cy,
        dialR
      );
      if (useDarkDial) {
        if (darkOverrideRef.current) {
          baseGrad.addColorStop(0, "#151e31");
          baseGrad.addColorStop(0.58, "#0b101d");
          baseGrad.addColorStop(1, "#060912");
        } else {
          baseGrad.addColorStop(0, `hsl(${themeColors.cardHsl})`);
          baseGrad.addColorStop(0.62, `hsl(${themeColors.bgHsl})`);
          baseGrad.addColorStop(1, "rgba(4, 6, 12, 0.96)");
        }
      } else {
        baseGrad.addColorStop(0, "#ffffff");
        baseGrad.addColorStop(0.68, `hsl(${themeColors.cardHsl})`);
        baseGrad.addColorStop(1, `hsl(${themeColors.bgHsl})`);
      }
      ctx.fillStyle = baseGrad;
      ctx.fill();

      // Subtle Theme Ambient Wash + Curved Sapphire Glass Specular + Cozy Lower Terrarium Floor
      ctx.save();
      ctx.beginPath();
      ctx.arc(cx, cy, dialR - 1.5, 0, Math.PI * 2);
      ctx.clip();

      // Upper ambient theme tint
      const topAura = ctx.createRadialGradient(
        cx,
        cy - dialR * 0.52,
        dialR * 0.05,
        cx,
        cy - dialR * 0.3,
        dialR * 0.92
      );
      topAura.addColorStop(0, themeColors.auraA);
      topAura.addColorStop(1, "rgba(0, 0, 0, 0)");
      ctx.fillStyle = topAura;
      ctx.fillRect(cx - dialR, cy - dialR, dialR * 2, dialR * 2);

      // Curved glass dome specular crescent highlight
      const domeGlare = ctx.createRadialGradient(
        cx - dialR * 0.44,
        cy - dialR * 0.5,
        dialR * 0.04,
        cx - dialR * 0.26,
        cy - dialR * 0.32,
        dialR * 0.85
      );
      if (useDarkDial) {
        domeGlare.addColorStop(0, "rgba(255, 255, 255, 0.14)");
        domeGlare.addColorStop(0.45, "rgba(255, 255, 255, 0.03)");
        domeGlare.addColorStop(1, "rgba(0, 0, 0, 0)");
      } else {
        domeGlare.addColorStop(0, "rgba(255, 255, 255, 0.92)");
        domeGlare.addColorStop(0.5, "rgba(255, 255, 255, 0.18)");
        domeGlare.addColorStop(1, "rgba(255, 255, 255, 0)");
      }
      ctx.fillStyle = domeGlare;
      ctx.fillRect(cx - dialR, cy - dialR, dialR * 2, dialR * 2);

      // Subtle sculpted lower terrarium floor stage (grounds the desk, tea table & pixel pets!)
      if (actors.length > 0) {
        const floorY = cy + dialR * 0.22;
        const floorGrad = ctx.createLinearGradient(cx, floorY - 8, cx, cy + dialR);
        if (useDarkDial) {
          floorGrad.addColorStop(0, "rgba(255, 255, 255, 0.045)");
          floorGrad.addColorStop(0.35, themeColors.auraB);
          floorGrad.addColorStop(1, "rgba(5, 9, 18, 0.55)");
        } else {
          floorGrad.addColorStop(0, themeColors.auraB);
          floorGrad.addColorStop(0.55, `hsl(${themeColors.bgHsl} / 0.88)`);
          floorGrad.addColorStop(1, `hsl(${themeColors.bgHsl})`);
        }
        ctx.beginPath();
        ctx.ellipse(cx, cy + dialR * 0.82, dialR * 1.04, dialR * 0.64, 0, Math.PI, Math.PI * 2);
        ctx.lineTo(cx + dialR, cy + dialR);
        ctx.lineTo(cx - dialR, cy + dialR);
        ctx.closePath();
        ctx.fillStyle = floorGrad;
        ctx.fill();

        // Whisper-delicate horizon highlight curve
        ctx.beginPath();
        ctx.ellipse(cx, cy + dialR * 0.82, dialR * 1.04, dialR * 0.64, 0, Math.PI * 1.12, Math.PI * 1.88);
        ctx.strokeStyle = useDarkDial ? "rgba(255, 255, 255, 0.08)" : "rgba(15, 23, 42, 0.07)";
        ctx.lineWidth = 1;
        ctx.stroke();
      }
      ctx.restore();

      // Subtle inner chapter ring track
      ctx.lineWidth = 3.5;
      ctx.strokeStyle = useDarkDial ? "rgba(255, 255, 255, 0.1)" : "rgba(15, 23, 42, 0.075)";
      ctx.stroke();

      // Theme-Harmonized Luminous Progress Arc
      const pct = Math.max(0, Math.min(100, progressRef.current));
      const displayPct = pct > 0 ? pct : curStatus === "idle" ? 16 : 0;
      if (displayPct > 0) {
        const arcGrad = ctx.createLinearGradient(cx - dialR, cy - dialR, cx + dialR, cy + dialR);
        arcGrad.addColorStop(0, dialStartColor);
        arcGrad.addColorStop(1, dialEndColor);
        ctx.save();
        ctx.beginPath();
        ctx.arc(cx, cy, dialR - 1, -Math.PI / 2, -Math.PI / 2 + (displayPct / 100) * Math.PI * 2);
        ctx.strokeStyle = arcGrad;
        ctx.lineWidth = pct > 0 ? 4.8 : 2.8;
        ctx.lineCap = "round";
        ctx.shadowColor = dialStartColor;
        ctx.shadowBlur = useDarkDial ? (pct > 0 ? 12 : 6) : pct > 0 ? 6 : 2;
        ctx.globalAlpha = pct > 0 ? 0.96 : 0.48;
        ctx.stroke();
        ctx.restore();
      }

      // 60 Precision Radial Horology Chronograph Ticks (lit in active theme's pomoStart -> pomoEnd)
      const activeTickLimit = Math.round((displayPct / 100) * 60);
      for (let i = 0; i < 60; i++) {
        const ang = (i / 60) * Math.PI * 2 - Math.PI / 2;
        const isHour = i % 5 === 0;
        const isQuarter = i % 15 === 0;
        const isLit = i <= activeTickLimit && pct > 0;
        const rOuter = dialR - 6.5;
        const rInner = isQuarter ? dialR - 14.5 : isHour ? dialR - 12 : dialR - 9.5;
        ctx.beginPath();
        ctx.moveTo(cx + Math.cos(ang) * rInner, cy + Math.sin(ang) * rInner);
        ctx.lineTo(cx + Math.cos(ang) * rOuter, cy + Math.sin(ang) * rOuter);
        ctx.strokeStyle = isLit
          ? i < 30
            ? dialStartColor
            : dialEndColor
          : useDarkDial
            ? isQuarter
              ? "rgba(241, 245, 249, 0.56)"
              : isHour
                ? "rgba(148, 163, 184, 0.36)"
                : "rgba(148, 163, 184, 0.16)"
            : isQuarter
              ? "rgba(15, 23, 42, 0.44)"
              : isHour
                ? "rgba(15, 23, 42, 0.24)"
                : "rgba(15, 23, 42, 0.11)";
        ctx.lineWidth = isQuarter ? 2 : isHour ? 1.35 : 0.85;
        ctx.lineCap = "round";
        ctx.stroke();
      }

      // Refined Analog Hour & Minute Hands (translucent rails for pets to climb & slide)
      ctx.save();
      ctx.globalAlpha = countdownTextRef.current ? (useDarkDial ? 0.22 : 0.18) : useDarkDial ? 0.55 : 0.46;
      ctx.lineCap = "round";
      ctx.strokeStyle = useDarkDial ? "#cbd5e1" : "#334155";
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.lineTo(cx + Math.cos(hrAngle) * (dialR * 0.45), cy + Math.sin(hrAngle) * (dialR * 0.45));
      ctx.lineWidth = 3.8;
      ctx.stroke();

      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.lineTo(cx + Math.cos(minAngle) * (dialR * 0.64), cy + Math.sin(minAngle) * (dialR * 0.64));
      ctx.lineWidth = 2.6;
      ctx.stroke();
      ctx.restore();

      // Subtle drifting atmospheric dust motes inside the dome
      if (useDarkDial) {
        ctx.save();
        for (let m = 0; m < 5; m++) {
          const phaseM = ts * 0.0011 + m * 1.5;
          const mx = cx + Math.sin(phaseM * 0.85 + m) * (dialR * 0.52);
          const my = cy + Math.cos(phaseM * 0.68 + m * 2) * (dialR * 0.46);
          const alphaM = 0.14 + 0.2 * (0.5 + 0.5 * Math.sin(phaseM * 2));
          ctx.fillStyle = m % 2 === 0 ? dialStartColor : dialEndColor;
          ctx.globalAlpha = alphaM;
          ctx.beginPath();
          ctx.arc(mx, my, 1.35, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
      }

      // Clip furniture, pets & FX cleanly inside glass dial
      ctx.save();
      ctx.beginPath();
      ctx.arc(cx, cy, dialR - 6, 0, Math.PI * 2);
      ctx.clip();
      ctx.imageSmoothingEnabled = false;

      // Render cozy pixel anthropomorphic furniture when pets are enabled
      if (actors.length > 0) {
        const deskArt = buildClockFurnitureLayers("desk", pTick, isDeskOccupied);
        ctx.save();
        ctx.translate(Math.round(cx + deskPos.x), Math.round(cy + deskPos.y));
        drawPixelLayers(ctx, deskArt.layers, deskArt.palette, -4, -6, pxUnit);
        ctx.restore();

        const teaArt = buildClockFurnitureLayers("tea_table", pTick, false);
        ctx.save();
        ctx.translate(Math.round(cx + teaPos.x), Math.round(cy + teaPos.y));
        drawPixelLayers(ctx, teaArt.layers, teaArt.palette, -3, -4, pxUnit);
        ctx.restore();
      }

      // Depth-sorted mini pets (pets climbing/sliding on hands render cleanly on top!)
      const renderQueue = actors
        .filter((a) => a.visible && a.phase !== "fighting")
        .sort((a, b) => {
          const onHand = (p: ActorPhase) =>
            p === "slide_hand" ||
            p === "hop_to_hand" ||
            p === "climb_hand" ||
            p === "hop_to_climb" ||
            p === "peak_cheer"
              ? 1
              : 0;
          return onHand(a.phase) - onHand(b.phase) || a.y - b.y;
        });

      for (const a of renderQueue) {
        const screenX = cx + a.x;
        const screenY = cy + a.y;

        if (a.phase !== "slide_hand" && a.phase !== "climb_hand" && a.phase !== "peak_cheer") {
          const shScale = Math.max(0.35, 1 - a.z / 55);
          ctx.save();
          ctx.fillStyle = useDarkDial ? "rgba(0,0,0,0.46)" : "rgba(15,23,42,0.16)";
          ctx.beginPath();
          ctx.ellipse(screenX, screenY + 1.5, 8.2 * shScale, 2.3 * shScale, 0, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        }

        const spriteMood = mapActorToSpriteMood(a, curStatus);
        const layers = buildMiniPetFrameLayers({
          species: a.species,
          mood: spriteMood,
          tick: pTick,
          airborne:
            a.z > 2 ||
            a.phase === "slide_hand" ||
            a.phase === "climb_hand" ||
            a.phase === "peak_cheer",
        });
        const pal = getSpeciesPalette(a.species);

        ctx.save();
        ctx.translate(Math.round(screenX), Math.round(screenY - a.z));
        if (a.tiltRad) ctx.rotate(a.tiltRad);
        ctx.scale(a.facing * a.sx, a.sy);
        drawPixelLayers(ctx, layers, pal, -6, -6, pxUnit);
        ctx.restore();
      }

      // Render miniature cartoon brawl clouds
      for (const fight of fightsRef.current) {
        const accA = PET_SPECIES_META[fight.speciesA].accentHex;
        const accB = PET_SPECIES_META[fight.speciesB].accentHex;
        const { layers, palette } = buildMiniFightCloudLayers(pTick, accA, accB);
        const bounceY = Math.abs(Math.sin(ts * 0.018)) * 5;
        ctx.save();
        ctx.translate(Math.round(cx + fight.x), Math.round(cy + fight.y - bounceY));
        drawPixelLayers(ctx, layers, palette, -5, -6, pxUnit * 1.1);
        ctx.restore();
      }

      // Render pixel hearts, sparks & slide dust trails
      fxRef.current = fxRef.current.filter((fx) => ts - fx.bornAt < fx.duration);
      for (const fx of fxRef.current) {
        const progress = (ts - fx.bornAt) / fx.duration;
        const fy = cy + fx.y - progress * (fx.kind === "dust" ? 6 : 18);
        ctx.save();
        ctx.globalAlpha = Math.max(0, 1 - progress * progress);
        ctx.translate(Math.round(cx + fx.x), Math.round(fy));
        const fxLayer =
          fx.kind === "heart"
            ? [{ ox: -1, oy: -1, rows: ["r.r", "rrr", ".r."] }]
            : fx.kind === "spark"
              ? [{ ox: -1, oy: -1, rows: [".y.", "yyy", ".y."] }]
              : [{ ox: 0, oy: 0, rows: ["dd"] }];
        drawPixelLayers(
          ctx,
          fxLayer,
          { r: "#FF4D6D", y: "#FBBF24", d: dialStartColor },
          0,
          0,
          pxUnit
        );
        ctx.restore();
      }

      ctx.restore(); // end dial clip

      // Crisp Ticking Second Hand + Center Jewel Pin (theme-colored!)
      ctx.save();
      ctx.globalAlpha = countdownTextRef.current ? 0.42 : 0.9;
      ctx.strokeStyle = dialStartColor;
      ctx.lineWidth = 1.35;
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.moveTo(cx - Math.cos(secAngle) * 9, cy - Math.sin(secAngle) * 9);
      ctx.lineTo(
        cx + Math.cos(secAngle) * (dialR * 0.76),
        cy + Math.sin(secAngle) * (dialR * 0.76)
      );
      ctx.stroke();

      ctx.beginPath();
      ctx.arc(cx, cy, 3, 0, Math.PI * 2);
      ctx.fillStyle = dialStartColor;
      ctx.fill();
      ctx.beginPath();
      ctx.arc(cx, cy, 1.2, 0, Math.PI * 2);
      ctx.fillStyle = useDarkDial ? "#ffffff" : "#f8fafc";
      ctx.fill();
      ctx.restore();

      // Crystal-Clear Upper-Center Chronograph Readout (100% Unobstructed Safe Zone!)
      if (countdownTextRef.current) {
        const textY = cy - dialR * 0.24;
        ctx.save();
        // Whisper-soft frost halo behind digits so even a passing sliding pet never harms legibility
        const plateGrad = ctx.createRadialGradient(cx, textY, 4, cx, textY, dialR * 0.56);
        if (useDarkDial) {
          plateGrad.addColorStop(0, "rgba(10, 15, 28, 0.72)");
          plateGrad.addColorStop(0.68, "rgba(10, 15, 28, 0.28)");
          plateGrad.addColorStop(1, "rgba(10, 15, 28, 0)");
        } else {
          plateGrad.addColorStop(0, "rgba(255, 255, 255, 0.86)");
          plateGrad.addColorStop(0.7, "rgba(255, 255, 255, 0.36)");
          plateGrad.addColorStop(1, "rgba(255, 255, 255, 0)");
        }
        ctx.fillStyle = plateGrad;
        ctx.beginPath();
        ctx.ellipse(cx, textY, dialR * 0.56, dialR * 0.26, 0, 0, Math.PI * 2);
        ctx.fill();

        // Micro chronograph phase caption above digits
        const subFontPx = Math.max(9, Math.round(size * 0.044));
        ctx.font = `600 ${subFontPx}px -apple-system, BlinkMacSystemFont, "SF Pro Text", "Segoe UI", sans-serif`;
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillStyle = isFocus ? dialStartColor : "#10b981";
        ctx.globalAlpha = 0.9;
        const microLabel =
          curStatus === "running"
            ? isFocus
              ? "DEEP FOCUS"
              : "REST & BREATHE"
            : curStatus === "paused"
              ? "PAUSED"
              : isFocus
                ? "READY"
                : "BREAK";
        ctx.fillText(microLabel, cx, textY - dialR * 0.2);

        // Crisp Tabular Countdown Numerals
        const fontPx = Math.round(size * 0.19);
        ctx.globalAlpha = 1;
        ctx.font = `600 ${fontPx}px -apple-system, BlinkMacSystemFont, "SF Pro Display", "Segoe UI", sans-serif`;
        ctx.shadowColor = useDarkDial ? dialStartColor : "rgba(15, 23, 42, 0.08)";
        ctx.shadowBlur = useDarkDial ? 12 : 4;
        ctx.fillStyle = useDarkDial ? "#f8fafc" : "#0f172a";
        ctx.fillText(countdownTextRef.current, cx, textY + dialR * 0.04);
        ctx.restore();
      }

      ctx.restore();

      rafId = window.requestAnimationFrame(step);
    };

    rafId = window.requestAnimationFrame(step);
    return () => {
      window.cancelAnimationFrame(rafId);
      themeObserver?.disconnect();
    };
  }, [
    hydrated,
    size,
    deskPos.x,
    deskPos.y,
    teaPos.x,
    teaPos.y,
    triggerHandClimbFor,
    triggerHandSlideFor,
    updateCaption,
  ]);

  // Direct click interaction on clock face (unlocks audio too!)
  const handleCanvasClick = (e: React.MouseEvent<HTMLCanvasElement>) => {
    unlockClockAudio();
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    // The glass case is responsive. Map pointer coordinates to the simulation.
    const clickX = ((e.clientX - rect.left) / rect.width - 0.5) * size;
    const clickY = ((e.clientY - rect.top) / rect.height - 0.5) * size;
    const now = performance.now();

    // 1. Click active fight cloud -> break up fight with hearts!
    for (let i = 0; i < fightsRef.current.length; i++) {
      const f = fightsRef.current[i];
      if (Math.hypot(clickX - f.x, clickY - f.y) < 34) {
        fightsRef.current.splice(i, 1);
        for (const id of [f.petAId, f.petBId]) {
          const actor = actorsRef.current.find((a) => a.id === id);
          if (actor) {
            actor.phase = "makeup";
            actor.phaseUntil = now + 1600;
            actor.vz = 155;
            actor.sx = 0.86;
            actor.sy = 1.18;
            actor.partnerId = null;
            actor.socialCooldownUntil = now + 9000;
            actor.x = f.x + (id === f.petAId ? -16 : 16);
            actor.y = f.y;
          }
        }
        fxRef.current.push(
          { x: f.x - 10, y: f.y - 16, kind: "heart", bornAt: now, duration: 1500 },
          { x: f.x + 10, y: f.y - 22, kind: "heart", bornAt: now + 120, duration: 1500 }
        );
        updateCaption("劝架成功！桌宠们抱抱和好啦 ❤️");
        return;
      }
    }

    // 2. Click pixel laptop desk -> send a free pet to code furiously!
    if (actorsRef.current.length > 0 && Math.hypot(clickX - deskPos.x, clickY - deskPos.y) < 22) {
      const free = actorsRef.current.find((a) => a.visible && a.phase === "roam");
      if (free) {
        free.phase = "walk_to_desk";
        free.nextDecisionAt = now + 4500;
        updateCaption(`${PET_SPECIES_META[free.species].shortName} 冲向电脑桌开始打工 💻`);
        return;
      }
    }

    // 3. Click tea/coffee side table -> invite a pet over for coffee or water!
    if (actorsRef.current.length > 0 && Math.hypot(clickX - teaPos.x, clickY - teaPos.y) < 22) {
      const free = actorsRef.current.find((a) => a.visible && a.phase === "roam");
      if (free) {
        free.phase = "walk_to_tea";
        free.nextDecisionAt = now + 3800;
        updateCaption(`${PET_SPECIES_META[free.species].shortName} 跑去茶几倒咖啡喝水啦 ☕💧`);
        return;
      }
    }

    // 4. Click nearest visible pet -> comfort / make slide / double-hop!
    let nearest: ClockPetActor | null = null;
    let bestDist = 28;
    for (const a of actorsRef.current) {
      if (!a.visible || a.phase === "fighting") continue;
      const d = Math.hypot(clickX - a.x, clickY - (a.y - a.z - 6));
      if (d < bestDist) {
        bestDist = d;
        nearest = a;
      }
    }

    if (nearest) {
      const name = PET_SPECIES_META[nearest.species].name;
      if (nearest.phase === "cry" || nearest.phase === "angry") {
        const wasCry = nearest.phase === "cry";
        nearest.phase = "makeup";
        nearest.phaseUntil = now + 1600;
        nearest.vz = 155;
        nearest.sx = 0.85;
        nearest.sy = 1.18;
        nearest.partnerId = null;
        nearest.socialCooldownUntil = now + 8000;
        fxRef.current.push({ x: nearest.x, y: nearest.y - 18, kind: "heart", bornAt: now, duration: 1500 });
        updateCaption(wasCry ? `摸摸 ${name}，不哭啦 ❤️` : `安抚了气鼓鼓的 ${name} ❤️`);
      } else {
        nearest.vz = 172;
        nearest.sx = 0.84;
        nearest.sy = 1.2;
        nearest.pendingHops = 1;
        nearest.phase = "hop";
        fxRef.current.push({ x: nearest.x, y: nearest.y - 18, kind: "heart", bornAt: now, duration: 1300 });
        updateCaption(`${name} 弹性连跳两下！✨`);
      }
    } else if (actorsRef.current.length > 0) {
      // Tap upper dial -> send a pet sliding down the clock hand!
      const free = actorsRef.current.find((a) => a.visible && a.phase === "roam");
      if (free && clickY < 8) {
        triggerHandSlideFor(free, now);
      } else {
        for (const a of actorsRef.current) {
          if (a.visible && (a.phase === "roam" || a.phase === "sleep")) {
            a.vz = 135 + Math.random() * 40;
            a.sx = 0.86;
            a.sy = 1.16;
            a.phase = "hop";
          }
        }
        fxRef.current.push({ x: clickX, y: clickY, kind: "spark", bornAt: now, duration: 900 });
        updateCaption("桌宠们集体弹性蹦迪 ✨");
      }
    }
  };

  // Cycle fun interactive vignette showcases on button click ("✨ 互动")
  const handleTriggerVignette = () => {
    unlockClockAudio();
    const now = performance.now();
    const visible = actorsRef.current.filter((a) => a.visible && a.phase !== "fighting");
    if (visible.length === 0) return;

    const mode = demoCycleRef.current % 5;
    demoCycleRef.current += 1;

    if (mode === 0) {
      // 1. Climb UP the hour hand -> cheer at peak -> slide all the way down!
      triggerHandClimbFor(visible[0], now, "hour");
    } else if (mode === 1) {
      // 2. Direct smooth downhill slide on the minute hand!
      triggerHandSlideFor(visible[0], now);
    } else if (mode === 2) {
      // 3. Frantic coding + buddy coffee delivery!
      const worker = visible[0];
      worker.x = deskPos.x + 2;
      worker.y = deskPos.y + 11;
      worker.facing = 1;
      worker.phase = "work_laptop";
      worker.phaseUntil = now + 5200;
      worker.targetX = null;
      worker.targetY = null;
      if (visible.length >= 2) {
        const helper = visible[1];
        helper.phase = "bring_coffee";
        helper.partnerId = worker.id;
        helper.nextDecisionAt = now + 4500;
        updateCaption(
          `${PET_SPECIES_META[worker.species].shortName} 疯狂肝代码中 💻 ${PET_SPECIES_META[helper.species].shortName} 端来热咖啡 ☕`
        );
      } else {
        updateCaption(`${PET_SPECIES_META[worker.species].shortName} 在电脑前疯狂敲代码打工中 💻⚡`);
      }
    } else if (mode === 3) {
      // 4. Coffee & water break!
      const drinker = visible[0];
      drinker.x = teaPos.x - 10;
      drinker.y = teaPos.y + 8;
      drinker.facing = 1;
      drinker.phase = Math.random() < 0.5 ? "drink_coffee" : "drink_water";
      drinker.phaseUntil = now + 3800;
      updateCaption(
        drinker.phase === "drink_coffee"
          ? `${PET_SPECIES_META[drinker.species].shortName} 捧着热咖啡悠闲续命中 ☕`
          : `${PET_SPECIES_META[drinker.species].shortName} 吨吨喝水补能量 💧`
      );
    } else if (visible.length >= 2 && dramaMode === "lively") {
      // 5. Cute angry standoff -> fight cloud -> cry -> makeup!
      const [p1, p2] = visible;
      p1.x = -10;
      p1.y = size * 0.2;
      p2.x = 10;
      p2.y = size * 0.2;
      p1.socialCooldownUntil = 0;
      p2.socialCooldownUntil = 0;
      p1.phase = "angry";
      p2.phase = "angry";
      p1.phaseUntil = now + 900;
      p2.phaseUntil = now + 900;
      p1.partnerId = p2.id;
      p2.partnerId = p1.id;
      p1.facing = 1;
      p2.facing = -1;
      updateCaption(
        `${PET_SPECIES_META[p1.species].shortName} 和 ${PET_SPECIES_META[p2.species].shortName} 对上眼啦，准备开闹 💢`
      );
    } else {
      triggerHandClimbFor(visible[0], now, "hour");
    }
  };

  return (
    <div className="flex flex-col items-center gap-2">
      {/* Interactive Circular Clock + Pixel Pet Arena */}
      <div className="clock-case relative flex items-center justify-center">
        {status === "running" && (
          <div
            aria-hidden="true"
            className="focus-aura pointer-events-none absolute inset-2 rounded-full blur-2xl"
            style={{
              background:
                phase === "focus"
                  ? "radial-gradient(circle, var(--aura-a), var(--aura-b))"
                  : "rgba(52, 211, 153, 0.22)",
            }}
          />
        )}
        <canvas
          ref={canvasRef}
          width={size}
          height={size}
          onClick={handleCanvasClick}
          role="img"
          aria-label={`番茄时钟，当前有 ${petCount} 只像素桌宠`}
          className="relative z-10 block cursor-pointer select-none rounded-full"
        />
      </div>

      {/* Whisper-Quiet Single-Row Controls Toggle (Unfolds full Pet & Sound Tray on 1 Tap) */}
      <div className="flex w-full flex-col items-center gap-2">
        <div className="flex flex-wrap items-center justify-center gap-1.5">
          {compactControls && (
            <button
              type="button"
              onClick={() => {
                unlockClockAudio();
                setControlsOpen((v) => !v);
              }}
              aria-expanded={controlsOpen}
              className={cn(
                "learnos-capsule inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-[11px] font-medium transition",
                darkCanvasOverride
                  ? "border-white/12 bg-white/[0.06] text-slate-300 hover:border-white/25 hover:text-white"
                  : controlsOpen
                    ? "border-primary/35 bg-primary/10 text-primary"
                    : "border-border/80 bg-secondary/55 text-muted-foreground hover:border-primary/35 hover:text-foreground"
              )}
            >
              <SlidersHorizontal className="h-3 w-3" />
              <span>
                桌宠 {petCount} · {tickEnabled ? "轻滴答" : "静音"}
                {ambientMode !== "off" ? ` · ${AMBIENT_NOISE_SHORT[ambientMode]}` : ""}
              </span>
              <ChevronDown
                className={cn("h-3 w-3 transition-transform duration-200", controlsOpen && "rotate-180")}
              />
            </button>
          )}

          {petCount > 0 && status === "running" && phase === "focus" && (
            <button
              type="button"
              onClick={handleTriggerVignette}
              title="触发小剧场（滑指针 / 敲电脑送咖啡 / 喝水 / 热闹互动）"
              className={cn(
                "learnos-capsule inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-[11px] font-medium",
                darkCanvasOverride
                  ? "border-white/12 bg-white/[0.06] text-slate-200 hover:border-white/25"
                  : "border-border/80 bg-card/85 text-muted-foreground hover:border-primary/40 hover:text-primary"
              )}
            >
              <Sparkles className="h-3 w-3 text-primary" />
              <span>逗一下</span>
            </button>
          )}
        </div>

        {controlsOpen && (
          <div className="clock-settings focus-expand-reveal flex flex-wrap items-center justify-center gap-1.5 rounded-2xl border border-border/70 bg-secondary/45 px-2.5 py-2">
            <LiquidSegmentedControl
              ariaLabel="选择表盘内像素桌宠数量"
              value={petCount}
              onChange={(n) => {
                unlockClockAudio();
                setPetCount(n);
              }}
              options={COUNT_CHOICES.map((n) => ({
                value: n,
                label: n,
                title: n === 0 ? "极简纯钟表" : `放 ${n} 只桌宠进表盘`,
              }))}
              className="rounded-xl border border-border/80 bg-secondary/65 p-0.5"
              indicatorClassName="rounded-lg"
              itemClassName="min-w-[24px] rounded-lg px-1.5 py-0.5 text-[11px] font-semibold tabular-nums"
            />

            {petCount >= 2 && (
              <button
                type="button"
                onClick={() => setDramaMode((m) => (m === "lively" ? "calm" : "lively"))}
                title={
                  dramaMode === "lively"
                    ? "当前：热闹互动（滑指针、打工、喝咖啡、打闹和好），点击切乖巧"
                    : "当前：乖巧玩耍（不打架），点击切热闹"
                }
                className={cn(
                  "learnos-capsule inline-flex items-center gap-1 rounded-xl border px-2 py-1 text-[11px] font-medium",
                  dramaMode === "lively"
                    ? "border-primary/35 bg-primary/10 text-primary"
                    : "border-border/80 bg-card/85 text-muted-foreground hover:text-foreground"
                )}
              >
                {dramaMode === "lively" ? (
                  <>
                    <Flame className="h-3 w-3" />
                    <span>热闹</span>
                  </>
                ) : (
                  <>
                    <Heart className="h-3 w-3" />
                    <span>乖巧</span>
                  </>
                )}
              </button>
            )}

            {/* Independent Mechanical Clock Tick Toggle */}
            <button
              type="button"
              onClick={() => {
                const next = !tickEnabled;
                setTickEnabled(next);
                if (next) {
                  unlockClockAudio();
                  playClockTickTock(true);
                }
              }}
              title={tickEnabled ? "关闭机械表轻滴答声" : "开启机械表轻滴答声（可与经典背景音乐叠加）"}
              aria-label={tickEnabled ? "关闭表针滴答声" : "开启轻柔表针滴答声"}
              className={cn(
                "learnos-capsule inline-flex items-center gap-1 rounded-xl border px-2 py-1 text-[11px] font-medium",
                tickEnabled
                  ? "border-primary/35 bg-primary/10 text-primary"
                  : "border-border/80 bg-card/85 text-muted-foreground hover:text-foreground"
              )}
            >
              {tickEnabled ? <Volume2 className="h-3 w-3" /> : <VolumeX className="h-3 w-3" />}
              <span>{tickEnabled ? "轻滴答" : "静音"}</span>
            </button>

            {/* Independent Classic Study Felt-Piano BGM Selector */}
            <button
              type="button"
              onClick={() => {
                const next =
                  AMBIENT_NOISE_ORDER[
                    (AMBIENT_NOISE_ORDER.indexOf(ambientMode) + 1) % AMBIENT_NOISE_ORDER.length
                  ];
                setAmbientMode(next);
                if (next !== "off") {
                  unlockClockAudio();
                  syncClockAmbientSound(next, status === "running");
                } else {
                  stopClockAmbientSound();
                }
              }}
              title={`经典学习背景音乐（当前：${AMBIENT_NOISE_LABELS[ambientMode]}，轻声柔琴不盖过滴答；点击切换：卡农 / 萨蒂 / 月光 / 关闭）`}
              aria-label={`切换背景音乐，当前：${AMBIENT_NOISE_LABELS[ambientMode]}`}
              className={cn(
                "learnos-capsule inline-flex items-center gap-1 rounded-xl border px-2 py-1 text-[11px] font-medium",
                ambientMode !== "off"
                  ? "border-primary/35 bg-primary/10 text-primary"
                  : "border-border/80 bg-card/85 text-muted-foreground hover:text-foreground"
              )}
            >
              <Music className={cn("h-3 w-3", ambientMode === "off" && "opacity-60")} />
              <span>{AMBIENT_NOISE_SHORT[ambientMode]}</span>
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
