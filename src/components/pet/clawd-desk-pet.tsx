"use client";

import { createPortal } from "react-dom";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ChevronDown, EyeOff, Lamp, Shirt, Sparkles } from "lucide-react";
import { useLearnOS } from "@/components/providers/learnos-provider";
import { getTodayIso } from "@/lib/calendar";
import { PET_EVENT_NAME, type PetEventDetail } from "@/lib/pet-events";
import { POMODORO_STORAGE_KEY } from "@/lib/focus-timer";
import {
  buildPetFrameLayers,
  COSTUME_LABELS,
  COSTUME_ORDER,
  getHabitatPropLayer,
  getSpeciesPalette,
  HABITAT_LABELS,
  HABITAT_ORDER,
  PET_SPECIES_META,
  resolveAutoHabitat,
  SPECIES_ORDER,
  type HabitatProp,
  type PetCostume,
  type PetMood,
  type PetSpecies,
  type PixelLayer,
} from "@/lib/pet-sprites";
import { cn } from "@/lib/utils";

const PET_PREFS_KEY = "learnos_clawd_pet_v1";

function drawLayers(
  ctx: CanvasRenderingContext2D,
  layers: PixelLayer[],
  palette: Record<string, string>,
  oxGrid: number,
  oyGrid: number,
  pxSize: number
) {
  let lastFill = "";
  for (const layer of layers) {
    for (let ry = 0; ry < layer.rows.length; ry++) {
      const row = layer.rows[ry];
      const y = Math.round((oyGrid + layer.oy + ry) * pxSize);
      const h = Math.round((oyGrid + layer.oy + ry + 1) * pxSize) - y;
      for (let rx = 0; rx < row.length; rx++) {
        const ch = row[rx];
        if (ch === "." || ch === " ") continue;
        const color = palette[ch];
        if (!color) continue;
        let run = 1;
        while (rx + run < row.length && row[rx + run] === ch) run++;
        if (color !== lastFill) {
          ctx.fillStyle = color;
          lastFill = color;
        }
        const x = Math.round((oxGrid + layer.ox + rx) * pxSize);
        const w = Math.round((oxGrid + layer.ox + rx + run) * pxSize) - x;
        ctx.fillRect(x, y, w, h);
        rx += run - 1;
      }
    }
  }
}

interface ClawdDeskPetProps {
  mode?: "sidebar" | "floating";
}

interface PhysicsState {
  x: number;
  targetX: number | null;
  y: number; // height above ground (>= 0)
  vy: number;
  facing: 1 | -1;
  pendingHops: number;
  nextDecisionAt: number;
}

const GRAVITY = 640; // px/s^2 for snappy pixel jump arcs

export function ClawdDeskPet({ mode = "floating" }: ClawdDeskPetProps) {
  const { tasks } = useLearnOS();
  const petCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const propCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const actorWrapRef = useRef<HTMLDivElement | null>(null);
  const shadowRef = useRef<HTMLDivElement | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);

  const [hydrated, setHydrated] = useState(false);
  // On mobile, start tucked as a lightweight pill so task cards & calendar stay 100% unobstructed
  const [hidden, setHidden] = useState(mode === "floating");
  const [species, setSpecies] = useState<PetSpecies>("clawd");
  const [costume, setCostume] = useState<PetCostume>("classic");
  const [habitat, setHabitat] = useState<HabitatProp>("auto");
  const [mood, setMood] = useState<PetMood>("idle");
  const [bubble, setBubble] = useState<string | null>(null);
  const [petCount, setPetCount] = useState(0);
  const [pickerOpen, setPickerOpen] = useState(false);

  const moodTimerRef = useRef<number | null>(null);
  const bubbleTimerRef = useRef<number | null>(null);
  const tickRef = useRef(0);

  const speciesRef = useRef<PetSpecies>(species);
  speciesRef.current = species;
  const moodRef = useRef<PetMood>(mood);
  moodRef.current = mood;
  const costumeRef = useRef<PetCostume>(costume);
  costumeRef.current = costume;
  const habitatRef = useRef<HabitatProp>(habitat);
  habitatRef.current = habitat;

  const maxWalkX = mode === "sidebar" ? 112 : 34;
  const jumpScale = mode === "sidebar" ? 1 : 0.72;

  const physRef = useRef<PhysicsState>({
    x: mode === "sidebar" ? 20 : 8,
    targetX: null,
    y: 0,
    vy: 0,
    facing: 1,
    pendingHops: 0,
    nextDecisionAt: 0,
  });

  // Hydrate persisted pet preferences
  useEffect(() => {
    try {
      const raw = window.localStorage.getItem(PET_PREFS_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as Partial<{
          hidden: boolean;
          species: PetSpecies;
          costume: PetCostume;
          habitat: HabitatProp;
          petCount: number;
        }>;
        if (mode === "sidebar" && typeof parsed.hidden === "boolean") setHidden(parsed.hidden);
        if (parsed.species && SPECIES_ORDER.includes(parsed.species)) setSpecies(parsed.species);
        if (parsed.costume && COSTUME_ORDER.includes(parsed.costume)) setCostume(parsed.costume);
        if (parsed.habitat && HABITAT_ORDER.includes(parsed.habitat)) setHabitat(parsed.habitat);
        if (typeof parsed.petCount === "number") setPetCount(parsed.petCount);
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
        PET_PREFS_KEY,
        JSON.stringify({ hidden, species, costume, habitat, petCount })
      );
    } catch {
      // ignore
    }
  }, [hydrated, hidden, species, costume, habitat, petCount]);

  // Close pet picker popover on outside click / Escape
  useEffect(() => {
    if (!pickerOpen) return;
    const onDown = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setPickerOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setPickerOpen(false);
    };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [pickerOpen]);

  const showBubble = useCallback((text: string, ms = 3600) => {
    setBubble(text);
    if (bubbleTimerRef.current) window.clearTimeout(bubbleTimerRef.current);
    bubbleTimerRef.current = window.setTimeout(() => setBubble(null), ms);
  }, []);

  const triggerMood = useCallback((next: PetMood, durationMs = 2400) => {
    setMood(next);
    if (moodTimerRef.current) window.clearTimeout(moodTimerRef.current);
    moodTimerRef.current = window.setTimeout(() => {
      setMood((prev) => (prev === next ? "idle" : prev));
    }, durationMs);
  }, []);

  const launchJump = useCallback(
    (velocity = 175, extraHops = 0) => {
      const p = physRef.current;
      if (p.y <= 0.5) {
        p.vy = velocity * jumpScale;
        p.pendingHops = Math.max(p.pendingHops, extraHops);
      }
    },
    [jumpScale]
  );

  // Listen for LearnOS celebration / focus events
  useEffect(() => {
    const onPetEvent = (ev: Event) => {
      const detail = (ev as CustomEvent<PetEventDetail>).detail;
      if (!detail) return;
      const meta = PET_SPECIES_META[speciesRef.current];
      if (detail.type === "celebrate") {
        triggerMood("celebrate", 3200);
        launchJump(195, 2);
        showBubble(
          detail.label
            ? `搞定「${detail.label.slice(0, 14)}」啦！${meta.badge}`
            : meta.celebrateFallback,
          4200
        );
      } else if (detail.type === "pomodoro_done") {
        triggerMood("celebrate", 3800);
        launchJump(200, 2);
        showBubble(
          detail.label ? `专注 ${detail.label} 完成！起来伸个懒腰吧 ☕` : meta.pomoDoneFallback,
          4500
        );
      } else if (detail.type === "focus_start") {
        setMood("focus");
        physRef.current.targetX = null;
        showBubble(meta.focusLine, 3200);
      }
    };
    window.addEventListener(PET_EVENT_NAME, onPetEvent);
    return () => window.removeEventListener(PET_EVENT_NAME, onPetEvent);
  }, [launchJump, showBubble, triggerMood]);

  // Pomodoro active check
  useEffect(() => {
    if (!hydrated || hidden) return;
    const checkPomo = () => {
      try {
        const raw = window.localStorage.getItem(POMODORO_STORAGE_KEY);
        if (!raw) return;
        const pomo = JSON.parse(raw) as { status?: string; phase?: string };
        if (pomo.status === "running" && pomo.phase === "focus") {
          if (moodRef.current === "idle" || moodRef.current === "walk" || moodRef.current === "hop") {
            setMood("focus");
            physRef.current.targetX = null;
          }
        } else if (moodRef.current === "focus") {
          setMood("idle");
        }
      } catch {
        // ignore
      }
    };
    checkPomo();
    const id = window.setInterval(checkPomo, 4000);
    return () => clearInterval(id);
  }, [hydrated, hidden]);

  // Autonomous Walk & Jump Physics Loop (60fps smooth position/jump + facing flip)
  useEffect(() => {
    if (!hydrated || hidden) return;
    const reducedMotion =
      typeof window !== "undefined" &&
      window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches;

    const p = physRef.current;
    p.x = Math.min(Math.max(4, p.x), maxWalkX);
    p.nextDecisionAt = performance.now() + 1400;

    let rafId = 0;
    let lastTs = performance.now();

    const applyDomTransform = () => {
      const wrap = actorWrapRef.current;
      if (wrap) {
        const tx = Math.round(p.x);
        const ty = Math.round(-p.y);
        wrap.style.transform = `translate3d(${tx}px, ${ty}px, 0) scaleX(${p.facing})`;
      }
      const sh = shadowRef.current;
      if (sh) {
        const tx = Math.round(p.x);
        const scale = Math.max(0.45, 1 - p.y / 42);
        sh.style.transform = `translate3d(${tx}px, 0, 0) scaleX(${scale.toFixed(2)})`;
        sh.style.opacity = `${Math.max(0.25, 1 - p.y / 38).toFixed(2)}`;
      }
    };

    applyDomTransform();

    const step = (ts: number) => {
      const dt = Math.min(0.05, Math.max(0.001, (ts - lastTs) / 1000));
      lastTs = ts;

      const curMood = moodRef.current;

      // 1. Vertical jump physics (gravity + multi-hop bounce)
      if (p.y > 0 || p.vy > 0) {
        p.y += p.vy * dt;
        p.vy -= GRAVITY * dt;
        if (p.y <= 0) {
          p.y = 0;
          if (p.pendingHops > 0) {
            p.pendingHops -= 1;
            p.vy = (148 + Math.random() * 28) * jumpScale;
          } else {
            p.vy = 0;
            if (curMood === "hop" && p.targetX === null) {
              setMood("idle");
            }
          }
        }
      }

      // 2. Horizontal walking physics
      if (p.targetX !== null && curMood !== "focus" && curMood !== "happy") {
        const dx = p.targetX - p.x;
        const speed = mode === "sidebar" ? 44 : 26;
        if (Math.abs(dx) <= speed * dt + 0.8) {
          p.x = p.targetX;
          p.targetX = null;
          if (curMood === "walk" && p.y === 0) {
            setMood("idle");
          }
          p.nextDecisionAt = ts + 1600 + Math.random() * 2200;
        } else {
          p.facing = dx >= 0 ? 1 : -1;
          p.x += Math.sign(dx) * speed * dt;
        }
      }

      // 3. Autonomous AI Brain: walk, jump, or bouncy walk-hop!
      if (!reducedMotion && ts >= p.nextDecisionAt) {
        if (curMood === "idle" && p.targetX === null && p.y === 0) {
          const roll = Math.random();
          if (roll < 0.42) {
            // Walk to a new spot on the runway
            let nextX = 4 + Math.random() * (maxWalkX - 4);
            if (Math.abs(nextX - p.x) < Math.min(28, maxWalkX * 0.45)) {
              nextX = p.x > maxWalkX * 0.5 ? 4 + Math.random() * (maxWalkX * 0.35) : maxWalkX * 0.65 + Math.random() * (maxWalkX * 0.35);
            }
            p.targetX = Math.max(4, Math.min(maxWalkX, nextX));
            p.facing = p.targetX >= p.x ? 1 : -1;
            setMood("walk");
            p.nextDecisionAt = ts + 2400 + Math.random() * 2000;
          } else if (roll < 0.72) {
            // Autonomous playful jump (single or double hop!)
            const doubleHop = Math.random() < 0.45 ? 1 : 0;
            p.vy = (165 + Math.random() * 28) * jumpScale;
            p.pendingHops = doubleHop;
            setMood("hop");
            p.nextDecisionAt = ts + 2200 + Math.random() * 2200;
          } else if (roll < 0.9) {
            // Bouncy trot: walk AND hop across the stage!
            const nextX = p.x > maxWalkX * 0.5 ? 6 + Math.random() * (maxWalkX * 0.3) : maxWalkX * 0.65 + Math.random() * (maxWalkX * 0.32);
            p.targetX = Math.max(4, Math.min(maxWalkX, nextX));
            p.facing = p.targetX >= p.x ? 1 : -1;
            p.vy = 155 * jumpScale;
            p.pendingHops = 1;
            setMood("walk");
            p.nextDecisionAt = ts + 2600 + Math.random() * 2200;
          } else {
            // Pause and look around / wave / spout
            p.nextDecisionAt = ts + 1800 + Math.random() * 1800;
          }
        } else {
          p.nextDecisionAt = ts + 1200;
        }
      }

      applyDomTransform();
      rafId = window.requestAnimationFrame(step);
    };

    rafId = window.requestAnimationFrame(step);
    return () => window.cancelAnimationFrame(rafId);
  }, [hydrated, hidden, jumpScale, maxWalkX, mode]);

  // Discrete 110ms pixel animation loop on HiDPI canvases (pet + stationary habitat prop)
  useEffect(() => {
    if (!hydrated || hidden) return;
    const petCanvas = petCanvasRef.current;
    if (!petCanvas) return;
    const petCtx = petCanvas.getContext("2d");
    if (!petCtx) return;

    const PX = 3;
    const PET_GRID_W = 20;
    const PET_GRID_H = 20;
    const petCssW = PET_GRID_W * PX;
    const petCssH = PET_GRID_H * PX;

    const PROP_GRID_W = 10;
    const PROP_GRID_H = 12;
    const propCssW = PROP_GRID_W * PX;
    const propCssH = PROP_GRID_H * PX;

    const renderFrame = () => {
      tickRef.current += 1;
      const t = tickRef.current;
      const dpr = Math.min(2, window.devicePixelRatio || 1);

      // 1. Render Pet Canvas
      if (
        petCanvas.width !== Math.round(petCssW * dpr) ||
        petCanvas.height !== Math.round(petCssH * dpr)
      ) {
        petCanvas.width = Math.round(petCssW * dpr);
        petCanvas.height = Math.round(petCssH * dpr);
      }
      petCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
      petCtx.imageSmoothingEnabled = false;
      petCtx.clearRect(0, 0, petCssW, petCssH);

      const curSpecies = speciesRef.current;
      const curMood = moodRef.current;
      const curCostume = costumeRef.current;
      const airborne = physRef.current.y > 2;
      const palette = getSpeciesPalette(curSpecies);
      const layers = buildPetFrameLayers({
        species: curSpecies,
        mood: curMood,
        costume: curCostume,
        tick: t,
        airborne,
      });
      drawLayers(petCtx, layers, palette, 2, 9, PX);

      // 2. Render Stationary Habitat Prop Canvas
      const propCanvas = propCanvasRef.current;
      if (propCanvas) {
        const propCtx = propCanvas.getContext("2d");
        if (propCtx) {
          if (
            propCanvas.width !== Math.round(propCssW * dpr) ||
            propCanvas.height !== Math.round(propCssH * dpr)
          ) {
            propCanvas.width = Math.round(propCssW * dpr);
            propCanvas.height = Math.round(propCssH * dpr);
          }
          propCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
          propCtx.imageSmoothingEnabled = false;
          propCtx.clearRect(0, 0, propCssW, propCssH);
          const resolvedHab =
            habitatRef.current === "auto" ? resolveAutoHabitat() : habitatRef.current;
          const propLayer = getHabitatPropLayer(resolvedHab, t);
          if (propLayer) {
            drawLayers(propCtx, [propLayer], palette, 1, 1, PX);
          }
        }
      }
    };

    renderFrame();
    const timer = window.setInterval(renderFrame, 110);
    return () => clearInterval(timer);
  }, [hydrated, hidden]);

  const currentMeta = PET_SPECIES_META[species];

  const contextMessage = useMemo(() => {
    const todayIso = getTodayIso();
    const todayTasks = tasks.filter((t) => t.plannedDate === todayIso && t.status !== "dropped");
    const todayDone = todayTasks.filter((t) => t.status === "verified").length;
    const progressLine =
      todayTasks.length > 0
        ? `今天已完成 ${todayDone}/${todayTasks.length} 项，${currentMeta.name}给你打气！${currentMeta.badge}`
        : `今天还没排任务，${currentMeta.shortName}陪你先开 1 个小番茄？🍅`;
    return [progressLine, ...currentMeta.idleLines];
  }, [tasks, currentMeta]);

  const handlePetClick = () => {
    setPetCount((n) => n + 1);
    physRef.current.targetX = null;
    launchJump(155, 0);
    triggerMood("happy", 1800);
    if (mood === "focus") {
      showBubble(currentMeta.focusLine, 3000);
    } else {
      const msg = contextMessage[petCount % contextMessage.length];
      showBubble(msg, 3400);
    }
  };

  const selectSpecies = (next: PetSpecies) => {
    setSpecies(next);
    setPickerOpen(false);
    physRef.current.targetX = null;
    launchJump(185, 1);
    triggerMood("celebrate", 1700);
    const meta = PET_SPECIES_META[next];
    showBubble(`${meta.name}报到！${meta.badge} ${meta.tagline}`, 3000);
  };

  const cycleCostume = (e: React.MouseEvent) => {
    e.stopPropagation();
    const next = COSTUME_ORDER[(COSTUME_ORDER.indexOf(costume) + 1) % COSTUME_ORDER.length];
    setCostume(next);
    launchJump(145, 0);
    triggerMood("celebrate", 1400);
    showBubble(`换装成功：${COSTUME_LABELS[next]} ✨`, 2400);
  };

  const cycleHabitat = (e: React.MouseEvent) => {
    e.stopPropagation();
    const next = HABITAT_ORDER[(HABITAT_ORDER.indexOf(habitat) + 1) % HABITAT_ORDER.length];
    setHabitat(next);
    showBubble(`切换小道具：${HABITAT_LABELS[next]}`, 2200);
  };

  if (!hydrated) return null;

  // Compact restore button when minimized
  if (hidden) {
    if (mode === "sidebar") {
      return (
        <button
          type="button"
          onClick={() => {
            setHidden(false);
            launchJump(180, 1);
            triggerMood("celebrate", 1600);
            showBubble(`${currentMeta.name}回来啦！${currentMeta.badge}`, 2500);
          }}
          title={`唤出像素宠物 ${currentMeta.name}`}
          aria-label="唤出像素桌宠"
          className="learnos-bento-tile flex w-full items-center justify-center gap-1.5 rounded-2xl px-3 py-2 text-xs font-medium text-muted-foreground hover:border-primary/40 hover:text-foreground"
        >
          <span
            className="h-2.5 w-2.5 rounded-sm"
            style={{ backgroundColor: currentMeta.accentHex }}
          />
          <span>召唤{currentMeta.name}</span>
        </button>
      );
    }
    const dock = document.getElementById("mobile-pet-dock");
    if (!dock) return null;
    return createPortal(
      <button
        type="button"
        onClick={() => {
          setHidden(false);
          launchJump(180, 1);
          triggerMood("celebrate", 1600);
          showBubble(`${currentMeta.name}回来啦！${currentMeta.badge}`, 2500);
        }}
        title={`唤出像素宠物 ${currentMeta.name}`}
        aria-label="唤出像素桌宠"
        className="inline-flex min-h-11 min-w-11 items-center justify-center gap-1.5 rounded-full text-[11px] font-medium text-muted-foreground active:bg-secondary"
      >
        <span
          className="h-2 w-2 rounded-[3px]"
          style={{ backgroundColor: currentMeta.accentHex }}
        />
        <span className="max-[370px]:hidden">{currentMeta.shortName}</span>
      </button>, dock
    );
  }

  const effectiveHabitat = habitat === "auto" ? resolveAutoHabitat() : habitat;
  const hasWarmGlow =
    effectiveHabitat === "lamp" || effectiveHabitat === "starjar" || effectiveHabitat === "desk";

  const pickerPopover = pickerOpen ? (
    <div
      role="dialog"
      aria-label="选择像素桌宠"
      className={cn(
        "absolute z-50 w-[232px] rounded-2xl border border-border bg-card p-2 shadow-2xl",
        mode === "sidebar" ? "bottom-full left-0 mb-2" : "bottom-full left-0 mb-2"
      )}
    >
      <div className="mb-1.5 flex items-center justify-between px-1">
        <span className="text-[11px] font-semibold text-foreground">切换 AI 像素桌宠</span>
        <span className="text-[10px] text-muted-foreground">共 {SPECIES_ORDER.length} 只</span>
      </div>
      <div className="grid grid-cols-2 gap-1">
        {SPECIES_ORDER.map((id) => {
          const item = PET_SPECIES_META[id];
          const active = id === species;
          return (
            <button
              key={id}
              type="button"
              onClick={() => selectSpecies(id)}
              className={cn(
                "flex items-center gap-1 rounded-xl border px-1.5 py-1.5 text-left text-[11px] font-medium transition",
                active
                  ? "border-primary bg-primary/15 text-foreground"
                  : "border-transparent bg-secondary/55 text-muted-foreground hover:border-border hover:text-foreground"
              )}
            >
              <span
                className="h-2 w-2 shrink-0 rounded-[2px]"
                style={{ backgroundColor: item.accentHex }}
              />
              <span className="whitespace-nowrap">{item.name}</span>
            </button>
          );
        })}
      </div>
    </div>
  ) : null;

  // Dedicated cozy sidebar habitat stage on desktop (zero overlap with main content!)
  if (mode === "sidebar") {
    return (
      <div
        ref={containerRef}
        aria-label="AI 像素伴学桌宠"
        className="learnos-bento-tile group relative select-none rounded-2xl px-3 pb-2 pt-2.5"
      >
        {pickerPopover}

        {/* Top micro-header + species selector + controls */}
        <div className="mb-1 flex items-center justify-between gap-1">
          <button
            type="button"
            onClick={() => setPickerOpen((o) => !o)}
            title="点击切换其他 AI 像素宠物（Claude / GPT / Gemini / DeepSeek / 星猫 / 小龙）"
            aria-label="切换像素宠物"
            aria-expanded={pickerOpen}
            className="inline-flex min-w-0 items-center gap-1 rounded-lg px-1 py-0.5 text-[11px] font-semibold text-foreground/90 transition hover:bg-secondary"
          >
            <span
              className="h-2 w-2 shrink-0 rounded-[2px]"
              style={{ backgroundColor: currentMeta.accentHex }}
            />
            <span className="truncate">
              {mood === "focus" ? currentMeta.shortName : currentMeta.name}
            </span>
            <ChevronDown className="h-3 w-3 shrink-0 text-muted-foreground" />
            {mood === "focus" && (
              <span
                title="专注伴学中"
                className="inline-flex shrink-0 items-center gap-0.5 whitespace-nowrap rounded-full bg-primary/15 px-1.5 py-0.5 text-[9px] font-semibold text-primary"
              >
                <Sparkles className="h-2.5 w-2.5" />
                <span>伴学</span>
              </span>
            )}
          </button>

          <div className="flex shrink-0 items-center gap-0.5 opacity-75 transition group-hover:opacity-100">
            <button
              type="button"
              onClick={cycleCostume}
              title={`切换造型（当前：${COSTUME_LABELS[costume]}）`}
              aria-label="切换宠物造型"
              className="rounded-md p-1 text-muted-foreground hover:bg-secondary hover:text-primary"
            >
              <Shirt className="h-3 w-3" />
            </button>
            <button
              type="button"
              onClick={cycleHabitat}
              title={`切换道具（当前：${HABITAT_LABELS[habitat]}）`}
              aria-label="切换栖息道具"
              className="rounded-md p-1 text-muted-foreground hover:bg-secondary hover:text-primary"
            >
              <Lamp className="h-3 w-3" />
            </button>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                setPickerOpen(false);
                setHidden(true);
              }}
              title="暂时收起桌宠"
              aria-label="收起像素桌宠"
              className="rounded-md p-1 text-muted-foreground hover:bg-secondary hover:text-foreground"
            >
              <EyeOff className="h-3 w-3" />
            </button>
          </div>
        </div>

        {/* Speech Bubble floating cleanly above the habitat */}
        {bubble && !pickerOpen && (
          <div className="pointer-events-none absolute bottom-full left-0 z-30 mb-1.5 max-w-[216px] rounded-2xl rounded-bl-sm border border-border bg-card px-2.5 py-1.5 text-[11px] font-medium leading-snug text-foreground shadow-lg">
            {bubble}
          </div>
        )}

        {/* Free-Roaming Walk & Jump Runway Stage */}
        <div className="relative h-[80px] overflow-hidden rounded-xl bg-secondary/45">
          {/* Stationary Habitat Prop on the right edge */}
          {effectiveHabitat !== "none" && (
            <div className="pointer-events-none absolute bottom-0.5 right-1.5 z-0">
              {hasWarmGlow && (
                <span
                  aria-hidden="true"
                  className="focus-aura pointer-events-none absolute -left-2 -top-1 h-10 w-10 rounded-full blur-lg"
                  style={{
                    background:
                      effectiveHabitat === "lamp"
                        ? "rgba(245, 184, 65, 0.42)"
                        : effectiveHabitat === "desk"
                          ? "rgba(56, 189, 248, 0.36)"
                          : "rgba(167, 139, 250, 0.42)",
                  }}
                />
              )}
              <canvas
                ref={propCanvasRef}
                width={30}
                height={36}
                style={{ width: 30, height: 36, imageRendering: "pixelated" }}
                className="relative z-10 block"
              />
            </div>
          )}

          {/* Ground shadow that scales with jump height */}
          <div
            ref={shadowRef}
            aria-hidden="true"
            className="pointer-events-none absolute bottom-[3px] left-[12px] z-10 h-[4px] w-[36px] rounded-full bg-foreground/20 will-change-transform"
          />

          {/* Walking & Jumping Pet Actor */}
          <div
            ref={actorWrapRef}
            className="absolute bottom-0 left-0 z-20 will-change-transform"
          >
            <button
              type="button"
              onClick={handlePetClick}
              title={`点击摸摸 ${currentMeta.name}`}
              className="relative block cursor-pointer active:scale-95"
            >
              <canvas
                ref={petCanvasRef}
                width={60}
                height={60}
                style={{ width: 60, height: 60, imageRendering: "pixelated" }}
                className="block"
              />
            </button>
          </div>
        </div>
      </div>
    );
  }

  // On mobile during active Pomodoro focus, pets have leaped into the Clock Playground — stay unobtrusive!
  if (mood === "focus") {
    return (
      <div
        aria-label="像素桌宠表盘伴学中"
        className="pointer-events-none fixed bottom-[calc(4.75rem+env(safe-area-inset-bottom))] left-3 z-30 inline-flex items-center gap-1.5 rounded-full border border-border/80 bg-card/90 px-2.5 py-1 text-[10px] font-medium text-muted-foreground shadow-sm backdrop-blur-md md:hidden"
      >
        <span
          className="h-2 w-2 rounded-[2px]"
          style={{ backgroundColor: currentMeta.accentHex }}
        />
        <span>桌宠正在表盘伴学 ✨</span>
      </div>
    );
  }

  // Mobile floating buddy tucked cleanly in bottom-left (never collides with bottom-right badges)
  return (
    <div
      ref={containerRef}
      aria-label="AI 像素伴学桌宠"
      className="fixed bottom-[calc(4.75rem+env(safe-area-inset-bottom))] left-3 z-40 select-none md:hidden"
    >
      {pickerPopover}

      {bubble && !pickerOpen && (
        <div className="pointer-events-none absolute bottom-full left-0 z-30 mb-1.5 max-w-[220px] rounded-2xl rounded-bl-sm border border-border bg-card px-2.5 py-1.5 text-[11px] font-medium leading-snug text-foreground shadow-xl">
          {bubble}
        </div>
      )}

      <div className="apple-surface overflow-hidden rounded-2xl px-2 pb-1 pt-1.5 shadow-xl">
        {/* Compact touch-friendly bar */}
        <div className="mb-0.5 flex items-center justify-between gap-1">
          <button
            type="button"
            onClick={() => setPickerOpen((o) => !o)}
            aria-label="切换像素宠物"
            aria-expanded={pickerOpen}
            className="inline-flex items-center gap-1 rounded-md px-1 py-0.5 text-[10px] font-semibold text-foreground"
          >
            <span
              className="h-2 w-2 rounded-[2px]"
              style={{ backgroundColor: currentMeta.accentHex }}
            />
            <span>{currentMeta.shortName}</span>
            <ChevronDown className="h-2.5 w-2.5 text-muted-foreground" />
          </button>
          <div className="flex items-center gap-0.5">
            <button
              type="button"
              onClick={cycleCostume}
              aria-label="切换宠物造型"
              className="rounded p-0.5 text-muted-foreground hover:text-primary"
            >
              <Shirt className="h-2.5 w-2.5" />
            </button>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                setPickerOpen(false);
                setHidden(true);
              }}
              aria-label="收起像素桌宠"
              className="rounded p-0.5 text-muted-foreground hover:text-foreground"
            >
              <EyeOff className="h-2.5 w-2.5" />
            </button>
          </div>
        </div>

        {/* Mini Walk & Jump Stage on Mobile */}
        <div className="relative h-[58px] w-[96px] overflow-hidden rounded-xl bg-secondary/45">
          {effectiveHabitat !== "none" && (
            <div className="pointer-events-none absolute bottom-0 right-1 z-0 opacity-90">
              <canvas
                ref={propCanvasRef}
                width={30}
                height={36}
                style={{ width: 22, height: 26, imageRendering: "pixelated" }}
                className="block"
              />
            </div>
          )}

          <div
            ref={shadowRef}
            aria-hidden="true"
            className="pointer-events-none absolute bottom-[2px] left-[9px] z-10 h-[3px] w-[30px] rounded-full bg-foreground/20 will-change-transform"
          />

          <div
            ref={actorWrapRef}
            className="absolute bottom-0 left-0 z-20 will-change-transform"
          >
            <button
              type="button"
              onClick={handlePetClick}
              title={`点击摸摸 ${currentMeta.name}`}
              className="block cursor-pointer active:scale-95"
            >
              <canvas
                ref={petCanvasRef}
                width={60}
                height={60}
                style={{ width: 48, height: 48, imageRendering: "pixelated" }}
                className="block"
              />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
