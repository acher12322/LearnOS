import { describe, expect, it } from "vitest";
import {
  AMBIENT_NOISE_ORDER,
  getClassicBgmTrack,
  isMainClockAudioHostActive,
  midiToFreq,
  registerMainClockAudioHost,
  synthesizeMechanicalTickSamples,
  synthesizeWarmReverbImpulse,
} from "../src/lib/clock-audio";

describe("clock-audio physical tick & classic study felt-piano BGM", () => {
  it("exposes independent classic BGM choices (off, canon, gymnopedie, moonlight)", () => {
    expect(AMBIENT_NOISE_ORDER).toEqual(["off", "canon", "gymnopedie", "moonlight"]);
  });

  it("synthesizes bounded, distinct dry mechanical tick and tock impulses without clipping", () => {
    const sr = 44100;
    const tick = synthesizeMechanicalTickSamples(sr, true);
    const tock = synthesizeMechanicalTickSamples(sr, false);

    expect(tick.length).toBeGreaterThan(500);
    expect(tock.length).toBe(tick.length);

    let peakTick = 0;
    let peakTock = 0;
    let diffSum = 0;
    for (let i = 0; i < tick.length; i++) {
      expect(Number.isFinite(tick[i])).toBe(true);
      expect(Number.isFinite(tock[i])).toBe(true);
      peakTick = Math.max(peakTick, Math.abs(tick[i]));
      peakTock = Math.max(peakTock, Math.abs(tock[i]));
      diffSum += Math.abs(tick[i] - tock[i]);
    }
    expect(peakTick).toBeGreaterThan(0.15);
    expect(peakTick).toBeLessThanOrEqual(1);
    expect(peakTock).toBeGreaterThan(0.15);
    expect(peakTock).toBeLessThanOrEqual(1);
    expect(diffSum).toBeGreaterThan(1);

    const tailEnd = tick.slice(tick.length - 40);
    const tailPeak = Math.max(...Array.from(tailEnd, (v) => Math.abs(v)));
    expect(tailPeak).toBeLessThan(0.08);
  });

  it("defines authentic, valid, warm-range classic felt-piano scores for Canon, Gymnopédie, and Moonlight", () => {
    expect(midiToFreq(69)).toBeCloseTo(440, 5);
    expect(midiToFreq(60)).toBeCloseTo(261.6256, 3);

    for (const id of ["canon", "gymnopedie", "moonlight"] as const) {
      const score = getClassicBgmTrack(id);
      expect(score.bpm).toBeGreaterThanOrEqual(50);
      expect(score.bpm).toBeLessThanOrEqual(75);
      expect(score.totalBeats).toBeGreaterThanOrEqual(32);
      expect(score.notes.length).toBeGreaterThan(30);

      for (const n of score.notes) {
        expect(n.beat).toBeGreaterThanOrEqual(0);
        expect(n.beat).toBeLessThan(score.totalBeats);
        expect(n.midi).toBeGreaterThanOrEqual(42);
        expect(n.midi).toBeLessThanOrEqual(84);
        expect(n.duration).toBeGreaterThan(0.4);
        expect(n.velocity).toBeGreaterThan(0.2);
        expect(n.velocity).toBeLessThanOrEqual(0.75);
      }
    }
  });

  it("synthesizes bounded, finite stereo warm hall reverb impulse response", () => {
    const { left, right } = synthesizeWarmReverbImpulse(22050, 1.0);
    expect(left.length).toBe(22050);
    expect(right.length).toBe(22050);
    let peakL = 0;
    let peakR = 0;
    for (let i = 0; i < left.length; i++) {
      expect(Number.isFinite(left[i])).toBe(true);
      expect(Number.isFinite(right[i])).toBe(true);
      peakL = Math.max(peakL, Math.abs(left[i]));
      peakR = Math.max(peakR, Math.abs(right[i]));
    }
    expect(peakL).toBeGreaterThan(0.05);
    expect(peakL).toBeLessThanOrEqual(1);
    expect(peakR).toBeGreaterThan(0.05);
    expect(peakR).toBeLessThanOrEqual(1);
  });

  it("tracks active main clock audio host cleanly so PiP mini-window avoids double ticks", () => {
    expect(isMainClockAudioHostActive()).toBe(false);
    const releaseA = registerMainClockAudioHost();
    expect(isMainClockAudioHostActive()).toBe(true);
    const releaseB = registerMainClockAudioHost();
    releaseA();
    expect(isMainClockAudioHostActive()).toBe(true);
    releaseB();
    expect(isMainClockAudioHostActive()).toBe(false);
  });
});
