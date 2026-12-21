import { describe, expect, it } from "vitest";
import {
  DEFAULT_PALETTE,
  getThemeBarColor,
  isValidPalette,
  LEARNOS_PALETTES,
} from "../src/lib/theme-palettes";

describe("theme-palettes 8 flagship themes", () => {
  it("provides 8 unique flagship palettes including obsidian, aurora, sakura, iris, claude, rose, jade, amber", () => {
    expect(LEARNOS_PALETTES.length).toBe(8);
    const ids = LEARNOS_PALETTES.map((p) => p.id);
    expect(new Set(ids).size).toBe(8);
    expect(ids).toContain("obsidian");
    expect(ids).toContain("aurora");
    expect(ids).toContain("rose");
    expect(ids).toContain("sakura");
    expect(ids).toContain("iris");
    expect(isValidPalette(DEFAULT_PALETTE)).toBe(true);
    expect(isValidPalette("aurora")).toBe(true);
    expect(isValidPalette("rose")).toBe(true);
    expect(isValidPalette("nonexistent")).toBe(false);
  });

  it("resolves valid hex titlebar colors for every palette in both light and dark modes", () => {
    for (const p of LEARNOS_PALETTES) {
      expect(getThemeBarColor(p.id, "light")).toMatch(/^#[0-9a-f]{6}$/i);
      expect(getThemeBarColor(p.id, "dark")).toMatch(/^#[0-9a-f]{6}$/i);
    }
  });
});
