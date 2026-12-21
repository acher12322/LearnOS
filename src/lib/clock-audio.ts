/**
 * Physically modeled mechanical desk-clock "tick-tock" & Classic Quiet Study Felt-Piano BGM:
 * - Mechanical Tick: Warm dry double-transient wooden/Apple escapement click (gain 0.34).
 * - Classic BGM (independently toggleable, strictly softer than the clock tick, warm felt-piano + room reverb):
 *   - "canon":      Pachelbel's Canon in D (卡农·柔琴) — slow lullaby felt piano.
 *   - "gymnopedie": Erik Satie's Gymnopédie No. 1 (萨蒂·吉诺佩蒂) — iconic quiet library waltz.
 *   - "moonlight":  Debussy Clair de Lune-inspired serenade (月光·柔琴) — dreamy moonlit arpeggios.
 *   - "off":        Silent (BGM off).
 */

export type ClassicBgmTrack = "canon" | "gymnopedie" | "moonlight";
export type AmbientNoiseMode = "off" | ClassicBgmTrack;

export const AMBIENT_NOISE_ORDER: readonly AmbientNoiseMode[] = [
  "off",
  "canon",
  "gymnopedie",
  "moonlight",
];

export const AMBIENT_NOISE_LABELS: Record<AmbientNoiseMode, string> = {
  off: "关闭背景乐",
  canon: "卡农·柔琴",
  gymnopedie: "萨蒂·吉诺佩蒂",
  moonlight: "月光·柔琴",
};

export const AMBIENT_NOISE_SHORT: Record<AmbientNoiseMode, string> = {
  off: "背景乐",
  canon: "卡农",
  gymnopedie: "萨蒂",
  moonlight: "月光",
};

export interface SharedClockAudioPrefs {
  tickEnabled: boolean;
  ambientMode: AmbientNoiseMode;
}

export interface BgmNoteEvent {
  beat: number;
  midi: number;
  duration: number;
  velocity: number;
  role: "bass" | "chord" | "melody";
}

export interface ClassicBgmScore {
  id: ClassicBgmTrack;
  bpm: number;
  totalBeats: number;
  notes: BgmNoteEvent[];
}

const CLOCK_AUDIO_PREFS_EVENT = "learnos:clock-audio-prefs";
let mainClockHostCount = 0;

export function registerMainClockAudioHost(): () => void {
  mainClockHostCount += 1;
  return () => {
    mainClockHostCount = Math.max(0, mainClockHostCount - 1);
  };
}

export function isMainClockAudioHostActive(): boolean {
  return mainClockHostCount > 0;
}

export function notifyClockAudioPrefsChanged(prefs: SharedClockAudioPrefs): void {
  if (typeof window === "undefined") return;
  window.dispatchEvent(
    new CustomEvent<SharedClockAudioPrefs>(CLOCK_AUDIO_PREFS_EVENT, { detail: prefs })
  );
}

export function subscribeClockAudioPrefs(
  onUpdate: (prefs: SharedClockAudioPrefs) => void
): () => void {
  if (typeof window === "undefined") return () => {};
  const onEvent = (ev: Event) => {
    const detail = (ev as CustomEvent<SharedClockAudioPrefs>).detail;
    if (detail) onUpdate(detail);
  };
  window.addEventListener(CLOCK_AUDIO_PREFS_EVENT, onEvent);
  return () => window.removeEventListener(CLOCK_AUDIO_PREFS_EVENT, onEvent);
}

export function midiToFreq(midi: number): number {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

/**
 * Pure deterministic classic felt-piano scores arranged specifically for quiet, focused studying.
 */
function buildCanonScore(): ClassicBgmScore {
  const notes: BgmNoteEvent[] = [];
  // Classic 8-chord Pachelbel progression in D major (2 beats per chord = 16 beats per cycle)
  const chords: Array<{ bass: number; arp: [number, number, number] }> = [
    { bass: 50, arp: [57, 62, 66] }, // D:  D3 | A3 D4 F#4
    { bass: 45, arp: [52, 57, 61] }, // A:  A2 | E3 A3 C#4
    { bass: 47, arp: [54, 59, 62] }, // Bm: B2 | F#3 B3 D4
    { bass: 42, arp: [49, 54, 57] }, // F#m: F#2 -> bump to 54 below? Keep warm F#2=42? Let's use 49/54: actually 45+ range is warmer on laptops; use 54(F#3) bass? Let's use 42+54 octave soft!
    { bass: 43, arp: [50, 55, 59] }, // G:  G2 | D3 G3 B3
    { bass: 50, arp: [57, 62, 66] }, // D:  D3 | A3 D4 F#4
    { bass: 43, arp: [50, 55, 59] }, // G:  G2 | D3 G3 B3
    { bass: 45, arp: [52, 57, 61] }, // A:  A2 | E3 A3 C#4
  ];
  // Use warm F#3 (54) with soft C#4/F#4/A4 so laptop speakers stay rich & never muddy
  chords[3] = { bass: 49, arp: [54, 57, 61] }; // C#3 / F#m6 warm inversion

  // Two 16-beat cycles = 32 beats total
  for (let cycle = 0; cycle < 2; cycle++) {
    const baseBeat = cycle * 16;
    chords.forEach((ch, idx) => {
      const b = baseBeat + idx * 2;
      notes.push({ beat: b, midi: ch.bass, duration: 2.3, velocity: 0.48, role: "bass" });
      notes.push({ beat: b + 0.5, midi: ch.arp[0], duration: 1.7, velocity: 0.36, role: "chord" });
      notes.push({ beat: b + 1.0, midi: ch.arp[1], duration: 1.5, velocity: 0.34, role: "chord" });
      notes.push({ beat: b + 1.5, midi: ch.arp[2], duration: 1.3, velocity: 0.32, role: "chord" });
    });
  }

  // Phrase A (beats 0..16): Iconic serene descending Canon theme
  const themeA = [78, 76, 74, 73, 71, 69, 71, 73]; // F#5 E5 D5 C#5 B4 A4 B4 C#5
  themeA.forEach((midi, idx) => {
    notes.push({
      beat: idx * 2,
      midi,
      duration: 2.2,
      velocity: 0.62,
      role: "melody",
    });
  });

  // Phrase B (beats 16..32): Gentle lyrical flowing second variation leading smoothly back to F#5
  const themeB: Array<[number, number, number]> = [
    [16, 74, 1.15], // D5
    [17, 78, 1.25], // F#5
    [18, 76, 1.15], // E5
    [19, 73, 1.25], // C#5
    [20, 74, 1.15], // D5
    [21, 71, 1.25], // B4
    [22, 69, 1.15], // A4
    [23, 73, 1.25], // C#5
    [24, 71, 1.15], // B4
    [25, 74, 1.25], // D5
    [26, 69, 1.15], // A4
    [27, 74, 1.25], // D5
    [28, 71, 1.15], // B4
    [29, 74, 1.25], // D5
    [30, 73, 1.15], // C#5
    [31, 76, 1.35], // E5 -> resolves cleanly into F#5 on beat 0!
  ];
  for (const [beat, midi, duration] of themeB) {
    notes.push({ beat, midi, duration, velocity: 0.58, role: "melody" });
  }

  notes.sort((a, b) => a.beat - b.beat);
  return { id: "canon", bpm: 58, totalBeats: 32, notes };
}

function buildGymnopedieScore(): ClassicBgmScore {
  const notes: BgmNoteEvent[] = [];
  // Erik Satie - Gymnopédie No. 1 (3/4 slow dreamy waltz, 16 bars = 48 beats)
  type WaltzBar = { bass: number; chord: number[] };
  const GMAJ7: WaltzBar = { bass: 43, chord: [59, 62, 66] }; // G2 + [B3, D4, F#4]
  const DMAJ7: WaltzBar = { bass: 50, chord: [57, 61, 66] }; // D3 + [A3, C#4, F#4]
  const BM7: WaltzBar = { bass: 47, chord: [62, 66, 69] }; // B2 + [D4, F#4, A4]
  const FSM7: WaltzBar = { bass: 54, chord: [57, 61, 64] }; // F#3 + [A3, C#4, E4]
  const EM7: WaltzBar = { bass: 52, chord: [55, 59, 62] }; // E3 + [G3, B3, D4]
  const A7SUS: WaltzBar = { bass: 45, chord: [57, 62, 64] }; // A2 + [A3, D4, E4]

  const bars: WaltzBar[] = [
    GMAJ7, DMAJ7, // Bars 0-1: quiet waltz intro
    GMAJ7, DMAJ7, GMAJ7, DMAJ7, GMAJ7, DMAJ7, // Bars 2-7: iconic opening melody
    GMAJ7, DMAJ7, BM7, FSM7, EM7, A7SUS, DMAJ7, DMAJ7, // Bars 8-15: wistful answer & breath
  ];

  bars.forEach((bar, barIdx) => {
    const b = barIdx * 3;
    notes.push({ beat: b, midi: bar.bass, duration: 2.9, velocity: 0.45, role: "bass" });
    bar.chord.forEach((m, ci) => {
      // Micro-rolled warm chord voicing (18ms apart) for realistic soft pianist touch
      notes.push({
        beat: b + 1 + ci * 0.025,
        midi: m,
        duration: 2.15,
        velocity: 0.31,
        role: "chord",
      });
    });
  });

  // Authentic Gymnopédie No. 1 sparse, tender melody
  const melody: Array<[number, number, number]> = [
    // Phrase 1 (bars 2..6)
    [2 * 3 + 1, 78, 1.15], // F#5
    [2 * 3 + 2, 81, 1.2], // A5
    [3 * 3 + 0, 79, 1.15], // G5
    [3 * 3 + 1, 78, 1.15], // F#5
    [3 * 3 + 2, 73, 1.25], // C#5
    [4 * 3 + 0, 71, 1.15], // B4
    [4 * 3 + 1, 73, 1.15], // C#5
    [4 * 3 + 2, 74, 1.25], // D5
    [5 * 3 + 0, 69, 3.1], // A4
    [6 * 3 + 0, 66, 3.2], // F#4
    // Phrase 2 (bars 8..14)
    [8 * 3 + 1, 78, 1.15], // F#5
    [8 * 3 + 2, 81, 1.2], // A5
    [9 * 3 + 0, 79, 1.15], // G5
    [9 * 3 + 1, 78, 1.15], // F#5
    [9 * 3 + 2, 73, 1.25], // C#5
    [10 * 3 + 0, 71, 1.15], // B4
    [10 * 3 + 1, 73, 1.15], // C#5
    [10 * 3 + 2, 74, 1.25], // D5
    [11 * 3 + 0, 76, 1.15], // E5
    [11 * 3 + 1, 74, 1.15], // D5
    [11 * 3 + 2, 73, 1.25], // C#5
    [12 * 3 + 0, 71, 3.0], // B4
    [13 * 3 + 0, 69, 3.0], // A4
    [14 * 3 + 0, 66, 3.3], // F#4
  ];

  for (const [beat, midi, duration] of melody) {
    notes.push({ beat, midi, duration, velocity: 0.56, role: "melody" });
  }

  notes.sort((a, b) => a.beat - b.beat);
  return { id: "gymnopedie", bpm: 70, totalBeats: 48, notes };
}

function buildMoonlightScore(): ClassicBgmScore {
  const notes: BgmNoteEvent[] = [];
  // Serene Clair-de-Lune inspired moonlit felt piano in C Major (8 bars x 4 beats = 32 beats)
  const bars: Array<{ bass: number; arp: [number, number, number, number] }> = [
    { bass: 48, arp: [55, 59, 62, 64] }, // Cmaj9
    { bass: 45, arp: [52, 55, 59, 60] }, // Am9
    { bass: 53, arp: [57, 60, 64, 67] }, // Fmaj9
    { bass: 43, arp: [50, 55, 59, 62] }, // G6/add9
    { bass: 48, arp: [55, 60, 64, 67] }, // Cmaj7
    { bass: 52, arp: [55, 59, 62, 67] }, // Em7
    { bass: 53, arp: [57, 60, 64, 67] }, // Fmaj9
    { bass: 43, arp: [50, 53, 57, 62] }, // G9sus4
  ];

  bars.forEach((bar, barIdx) => {
    const b = barIdx * 4;
    notes.push({ beat: b, midi: bar.bass, duration: 3.8, velocity: 0.44, role: "bass" });
    bar.arp.forEach((m, i) => {
      notes.push({
        beat: b + i * 0.85 + 0.25,
        midi: m,
        duration: 2.1,
        velocity: 0.3,
        role: "chord",
      });
    });
  });

  // Iconic floating Clair de Lune opening contour in C major
  const melody: Array<[number, number, number]> = [
    [0.5, 76, 1.8], // E5
    [2.25, 72, 1.8], // C5
    [4.0, 74, 1.5], // D5
    [5.5, 72, 1.4], // C5
    [7.0, 71, 1.5], // B4
    [8.0, 72, 2.0], // C5
    [10.0, 69, 2.2], // A4
    [12.0, 71, 2.0], // B4
    [14.0, 67, 2.3], // G4
    [16.0, 79, 1.6], // G5
    [17.5, 76, 1.5], // E5
    [19.0, 74, 1.6], // D5
    [20.0, 76, 2.0], // E5
    [22.0, 71, 2.2], // B4
    [24.0, 74, 1.6], // D5
    [25.5, 72, 1.5], // C5
    [27.0, 69, 1.6], // A4
    [28.0, 71, 2.2], // B4
    [30.5, 74, 1.8], // D5 -> melts softly back to E5
  ];

  for (const [beat, midi, duration] of melody) {
    notes.push({ beat, midi, duration, velocity: 0.56, role: "melody" });
  }

  notes.sort((a, b) => a.beat - b.beat);
  return { id: "moonlight", bpm: 56, totalBeats: 32, notes };
}

const CLASSIC_BGM_SCORES: Record<ClassicBgmTrack, ClassicBgmScore> = {
  canon: buildCanonScore(),
  gymnopedie: buildGymnopedieScore(),
  moonlight: buildMoonlightScore(),
};

export function getClassicBgmTrack(track: ClassicBgmTrack): ClassicBgmScore {
  return CLASSIC_BGM_SCORES[track];
}

let sharedCtx: AudioContext | null = null;
let tickBuffer: AudioBuffer | null = null;
let tockBuffer: AudioBuffer | null = null;
let reverbBuffer: AudioBuffer | null = null;
let cachedRate = 0;

interface ClassicBgmEngine {
  mode: ClassicBgmTrack;
  timerId: number;
  masterGain: GainNode;
  dryGain: GainNode;
  wetGain: GainNode | null;
  convolver: ConvolverNode | null;
  warmLp: BiquadFilterNode;
  stopped: boolean;
}
let activeBgm: ClassicBgmEngine | null = null;

/**
 * Pure deterministic PCM synthesizer for a realistic dry mechanical escapement tick/tock.
 */
export function synthesizeMechanicalTickSamples(
  sampleRate: number,
  isTick: boolean
): Float32Array {
  const durationSec = 0.022;
  const len = Math.max(1, Math.floor(sampleRate * durationSec));
  const out = new Float32Array(len);

  let seed = isTick ? 0x51a7c3 : 0x7b29e1;
  const nextRand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return (seed / 0xffffffff) * 2 - 1;
  };

  const fWood = isTick ? 1680 : 1380;
  const fBody = isTick ? 820 : 670;
  const fThump = isTick ? 210 : 180;
  const secondPulseStart = Math.floor(sampleRate * 0.0026);

  let lpNoise = 0;
  for (let i = 0; i < len; i++) {
    const t = i / sampleRate;
    const rawNoise = nextRand();
    lpNoise += 0.38 * (rawNoise - lpNoise);

    const attackA = Math.min(1, i / (sampleRate * 0.00035));
    const envA = attackA * Math.exp(-t / 0.0014);
    const pulseA =
      envA *
      0.34 *
      (lpNoise * 0.65 + Math.sin(2 * Math.PI * (fWood * 1.15) * t) * 0.35);

    let pulseB = 0;
    if (i >= secondPulseStart) {
      const tb = (i - secondPulseStart) / sampleRate;
      const attackB = Math.min(1, (i - secondPulseStart) / (sampleRate * 0.0003));
      const envFast = attackB * Math.exp(-tb / 0.0024);
      const envBody = attackB * Math.exp(-tb / 0.0046);
      const wood = Math.sin(2 * Math.PI * fWood * tb) * 0.42;
      const body = Math.sin(2 * Math.PI * fBody * tb) * 0.48;
      const thump = Math.sin(2 * Math.PI * fThump * tb) * 0.32;
      const dryClick = lpNoise * 0.45;
      pulseB = (dryClick + wood) * envFast * 0.58 + (body + thump) * envBody * 0.52;
    }

    out[i] = Math.tanh((pulseA + pulseB) * 1.15) * 0.78;
  }

  return out;
}

/**
 * Pure deterministic warm stereo wooden-room impulse response for lush felt-piano decay.
 */
export function synthesizeWarmReverbImpulse(
  sampleRate: number,
  seconds = 2.1
): { left: Float32Array; right: Float32Array } {
  const len = Math.max(1, Math.floor(sampleRate * seconds));
  const left = new Float32Array(len);
  const right = new Float32Array(len);

  let seedL = 0x243f6a88;
  let seedR = 0x85a308d3;
  const randL = () => {
    seedL = (seedL * 1664525 + 1013904223) >>> 0;
    return (seedL / 0xffffffff) * 2 - 1;
  };
  const randR = () => {
    seedR = (seedR * 1664525 + 1013904223) >>> 0;
    return (seedR / 0xffffffff) * 2 - 1;
  };

  let lpL = 0;
  let lpR = 0;
  for (let i = 0; i < len; i++) {
    const progress = i / len;
    const env = Math.pow(1 - progress, 2.7) * Math.min(1, i / (sampleRate * 0.015));
    // Warm damping: progressive lowpass so late reflections sound silky & wooden
    const alpha = 0.24 * (1 - progress * 0.55);
    lpL += alpha * (randL() - lpL);
    lpR += alpha * (randR() - lpR);
    left[i] = Math.max(-1, Math.min(1, lpL * env * 1.6));
    right[i] = Math.max(-1, Math.min(1, lpR * env * 1.6));
  }

  return { left, right };
}

function getAudioContext(): AudioContext | null {
  if (typeof window === "undefined") return null;
  const Ctor =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctor) return null;
  if (!sharedCtx) {
    sharedCtx = new Ctor();
  }
  return sharedCtx;
}

function ensureBuffers(ctx: AudioContext) {
  if (tickBuffer && tockBuffer && reverbBuffer && cachedRate === ctx.sampleRate) return;
  cachedRate = ctx.sampleRate;

  const tickSamples = synthesizeMechanicalTickSamples(ctx.sampleRate, true);
  const tockSamples = synthesizeMechanicalTickSamples(ctx.sampleRate, false);
  tickBuffer = ctx.createBuffer(1, tickSamples.length, ctx.sampleRate);
  tickBuffer.getChannelData(0).set(tickSamples);
  tockBuffer = ctx.createBuffer(1, tockSamples.length, ctx.sampleRate);
  tockBuffer.getChannelData(0).set(tockSamples);

  const ir = synthesizeWarmReverbImpulse(ctx.sampleRate, 2.1);
  reverbBuffer = ctx.createBuffer(2, ir.left.length, ctx.sampleRate);
  reverbBuffer.getChannelData(0).set(ir.left);
  reverbBuffer.getChannelData(1).set(ir.right);
}

export function unlockClockAudio(): boolean {
  try {
    const ctx = getAudioContext();
    if (!ctx) return false;
    if (ctx.state === "suspended") {
      void ctx.resume();
    }
    return true;
  } catch {
    return false;
  }
}

export function playClockTickTock(isTick: boolean): boolean {
  try {
    const ctx = getAudioContext();
    if (!ctx) return false;
    if (ctx.state === "suspended") void ctx.resume();
    ensureBuffers(ctx);

    const buf = isTick ? tickBuffer : tockBuffer;
    if (!buf) return false;

    const now = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = buf;

    const filter = ctx.createBiquadFilter();
    filter.type = "lowpass";
    filter.frequency.setValueAtTime(isTick ? 2750 : 2300, now);
    filter.Q.setValueAtTime(0.65, now);

    // Clear, calm mechanical clock presence (louder than background study music)
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.34, now);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);
    src.start(now);
    return true;
  } catch {
    return false;
  }
}

/**
 * Schedules a single warm felt-piano note (detuned acoustic string pair + soft 2nd harmonic)
 * directly onto Web Audio hardware time so playback is velvety and click-free.
 */
function scheduleFeltPianoNote(
  ctx: AudioContext,
  dest: AudioNode,
  when: number,
  note: BgmNoteEvent,
  secPerBeat: number
) {
  const freq = midiToFreq(note.midi);
  const holdSec = Math.max(0.45, note.duration * secPerBeat * 1.48);
  const stopAt = when + holdSec + 0.12;
  const peak = note.velocity * (note.role === "melody" ? 0.27 : note.role === "bass" ? 0.25 : 0.2);

  const noteGain = ctx.createGain();
  noteGain.gain.setValueAtTime(0.0001, when);
  // Soft felt hammer attack (18ms) -> natural exponential piano sustain tail
  noteGain.gain.linearRampToValueAtTime(peak, when + 0.018);
  noteGain.gain.exponentialRampToValueAtTime(Math.max(0.0004, peak * 0.36), when + holdSec * 0.45);
  noteGain.gain.exponentialRampToValueAtTime(0.0001, when + holdSec);

  // Voice A: pure warm fundamental
  const oscA = ctx.createOscillator();
  oscA.type = "sine";
  oscA.frequency.setValueAtTime(freq, when);
  oscA.detune.setValueAtTime(-1.6, when);

  // Voice B: soft felt body overtone (slightly detuned triangle for organic acoustic bloom)
  const oscB = ctx.createOscillator();
  oscB.type = "triangle";
  oscB.frequency.setValueAtTime(freq, when);
  oscB.detune.setValueAtTime(1.6, when);
  const bGain = ctx.createGain();
  bGain.gain.setValueAtTime(0.24, when);

  // Voice C: delicate wooden hammer 2nd harmonic that fades fast
  const oscH = ctx.createOscillator();
  oscH.type = "sine";
  oscH.frequency.setValueAtTime(freq * 2, when);
  const hGain = ctx.createGain();
  hGain.gain.setValueAtTime(0.11, when);
  hGain.gain.exponentialRampToValueAtTime(0.0001, when + Math.min(0.6, holdSec * 0.38));

  oscA.connect(noteGain);
  oscB.connect(bGain);
  bGain.connect(noteGain);
  oscH.connect(hGain);
  hGain.connect(noteGain);
  noteGain.connect(dest);

  oscA.start(when);
  oscB.start(when);
  oscH.start(when);
  oscA.stop(stopAt);
  oscB.stop(stopAt);
  oscH.stop(stopAt);
}

export function syncClockAmbientSound(mode: AmbientNoiseMode, active: boolean): void {
  try {
    const wantBgm = active && mode !== "off";
    if (!wantBgm) {
      stopClockAmbientSound();
      return;
    }

    if (activeBgm && !activeBgm.stopped && activeBgm.mode === mode) {
      return;
    }

    stopClockAmbientSound();
    const ctx = getAudioContext();
    if (!ctx) return;
    if (ctx.state === "suspended") void ctx.resume();
    ensureBuffers(ctx);

    const score = getClassicBgmTrack(mode);
    const secPerBeat = 60 / score.bpm;
    const loopDurSec = score.totalBeats * secPerBeat;
    const now = ctx.currentTime;

    // Warm master acoustic bus: lowpass felt-tone filter + parallel wooden room reverb
    const warmLp = ctx.createBiquadFilter();
    warmLp.type = "lowpass";
    warmLp.frequency.setValueAtTime(1680, now);
    warmLp.Q.setValueAtTime(0.5, now);

    // Master BGM volume strictly softer than the 0.34 mechanical clock tick for calm studying
    const masterGain = ctx.createGain();
    const targetVol = 0.092;
    masterGain.gain.setValueAtTime(0.0001, now);
    masterGain.gain.linearRampToValueAtTime(targetVol, now + 0.75);

    const dryGain = ctx.createGain();
    dryGain.gain.setValueAtTime(0.62, now);
    warmLp.connect(dryGain);
    dryGain.connect(masterGain);

    let convolver: ConvolverNode | null = null;
    let wetGain: GainNode | null = null;
    if (typeof ctx.createConvolver === "function" && reverbBuffer) {
      convolver = ctx.createConvolver();
      convolver.buffer = reverbBuffer;
      wetGain = ctx.createGain();
      wetGain.gain.setValueAtTime(0.42, now);
      warmLp.connect(convolver);
      convolver.connect(wetGain);
      wetGain.connect(masterGain);
    }

    masterGain.connect(ctx.destination);

    // Lookahead hardware-clock note scheduler (seamless infinite loop, zero drift)
    let cycleStartTime = now + 0.06;
    let nextNoteIdx = 0;

    const engine: ClassicBgmEngine = {
      mode,
      timerId: 0,
      masterGain,
      dryGain,
      wetGain,
      convolver,
      warmLp,
      stopped: false,
    };

    const scheduleAhead = () => {
      if (engine.stopped) return;
      const horizon = ctx.currentTime + 0.34;
      let guard = 0;
      while (guard < 64) {
        guard++;
        if (nextNoteIdx >= score.notes.length) {
          nextNoteIdx = 0;
          cycleStartTime += loopDurSec;
        }
        const ev = score.notes[nextNoteIdx];
        const when = cycleStartTime + ev.beat * secPerBeat;
        if (when > horizon) break;
        if (when >= ctx.currentTime - 0.05) {
          scheduleFeltPianoNote(ctx, warmLp, Math.max(ctx.currentTime + 0.005, when), ev, secPerBeat);
        }
        nextNoteIdx++;
      }
    };

    scheduleAhead();
    engine.timerId = window.setInterval(scheduleAhead, 120);
    activeBgm = engine;
  } catch {
    // ignore audio errors
  }
}

export function stopClockAmbientSound(): void {
  if (!activeBgm) return;
  const eng = activeBgm;
  activeBgm = null;
  eng.stopped = true;
  try {
    window.clearInterval(eng.timerId);
    const ctx = sharedCtx;
    if (ctx) {
      const now = ctx.currentTime;
      eng.masterGain.gain.cancelScheduledValues(now);
      eng.masterGain.gain.setValueAtTime(Math.max(0.0001, eng.masterGain.gain.value), now);
      eng.masterGain.gain.linearRampToValueAtTime(0.0001, now + 0.32);
      window.setTimeout(() => {
        try {
          eng.masterGain.disconnect();
          eng.warmLp.disconnect();
          eng.dryGain.disconnect();
          eng.wetGain?.disconnect();
          eng.convolver?.disconnect();
        } catch {
          // already disconnected
        }
      }, 360);
    }
  } catch {
    // ignore
  }
}
