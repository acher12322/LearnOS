import { describe, expect, it } from "vitest";
import {
  buildClockFurnitureLayers,
  buildFightCloudLayers,
  buildMiniFightCloudLayers,
  buildMiniPetFrameLayers,
  buildPetFrameLayers,
  COSTUME_ORDER,
  getHabitatPropLayer,
  getSpeciesPalette,
  HABITAT_ORDER,
  PET_SPECIES_META,
  SPECIES_ORDER,
  type PetMood,
} from "../src/lib/pet-sprites";

const ALL_MOODS: PetMood[] = [
  "idle",
  "walk",
  "hop",
  "happy",
  "celebrate",
  "focus",
  "sleep",
  "angry",
  "cry",
  "work",
  "coffee",
  "water",
  "slide",
  "climb",
];

describe("pet-sprites multi-species pixel engine", () => {
  it("defines metadata and valid palettes for all 6 AI pixel pets", () => {
    expect(SPECIES_ORDER).toEqual(["clawd", "gpt", "gemini", "deepseek", "cat", "dragon"]);
    for (const species of SPECIES_ORDER) {
      const meta = PET_SPECIES_META[species];
      expect(meta.name.length).toBeGreaterThan(0);
      expect(meta.idleLines.length).toBeGreaterThanOrEqual(3);
      const pal = getSpeciesPalette(species);
      expect(pal["#"]).toMatch(/^#/);
      expect(pal.o).toMatch(/^#/);
    }
  });

  it("produces non-empty valid pixel layers across every species, mood, and costume", () => {
    for (const species of SPECIES_ORDER) {
      const pal = getSpeciesPalette(species);
      for (const mood of ALL_MOODS) {
        for (const costume of COSTUME_ORDER) {
          for (const tick of [1, 10, 18]) {
            const layers = buildPetFrameLayers({
              species,
              mood,
              costume,
              tick,
              airborne: mood === "hop",
            });
            expect(layers.length).toBeGreaterThan(0);
            for (const layer of layers) {
              for (const row of layer.rows) {
                for (const ch of row) {
                  if (ch === "." || ch === " ") continue;
                  expect(
                    pal[ch],
                    `missing color token '${ch}' for ${species}/${mood}/${costume}`
                  ).toBeDefined();
                }
              }
            }
          }
        }
      }
    }
  });

  it("renders all habitat props with animated coffee steam", () => {
    const pal = getSpeciesPalette("clawd");
    for (const hab of HABITAT_ORDER) {
      if (hab === "auto") continue;
      const layer = getHabitatPropLayer(hab, 1);
      if (hab === "none") {
        expect(layer).toBeNull();
      } else {
        expect(layer).not.toBeNull();
        for (const row of layer!.rows) {
          for (const ch of row) {
            if (ch === "." || ch === " ") continue;
            expect(pal[ch]).toBeDefined();
          }
        }
      }
    }
    const steamA = getHabitatPropLayer("coffee", 1);
    const steamB = getHabitatPropLayer("coffee", 6);
    expect(steamA?.rows[0]).not.toEqual(steamB?.rows[0]);
  });

  it("renders animated fight dust cloud with valid two-pet accents", () => {
    for (let tick = 0; tick < 4; tick++) {
      const { layers, palette } = buildFightCloudLayers(tick, "#D97757", "#10A37F");
      expect(layers.length).toBeGreaterThanOrEqual(3);
      for (const layer of layers) {
        for (const row of layer.rows) {
          for (const ch of row) {
            if (ch === "." || ch === " ") continue;
            expect(palette[ch]).toBeDefined();
          }
        }
      }
    }
  });

  it("renders miniature chibi clock sprites and mini fight clouds across all species and moods", () => {
    for (const species of SPECIES_ORDER) {
      const pal = getSpeciesPalette(species);
      for (const mood of ALL_MOODS) {
        for (const tick of [1, 10]) {
          const layers = buildMiniPetFrameLayers({ species, mood, tick, airborne: mood === "hop" });
          expect(layers.length).toBeGreaterThan(0);
          for (const layer of layers) {
            for (const row of layer.rows) {
              for (const ch of row) {
                if (ch === "." || ch === " ") continue;
                expect(pal[ch], `missing mini token '${ch}' for ${species}/${mood}`).toBeDefined();
              }
            }
          }
        }
      }
    }
    for (let tick = 0; tick < 4; tick++) {
      const { layers, palette } = buildMiniFightCloudLayers(tick, "#10A37F", "#5B8CFF");
      expect(layers.length).toBe(2);
      for (const layer of layers) {
        for (const row of layer.rows) {
          for (const ch of row) {
            if (ch === "." || ch === " ") continue;
            expect(palette[ch]).toBeDefined();
          }
        }
      }
    }

    for (const kind of ["desk", "tea_table"] as const) {
      const { layers, palette } = buildClockFurnitureLayers(kind, 3, true);
      expect(layers.length).toBeGreaterThanOrEqual(2);
      for (const layer of layers) {
        for (const row of layer.rows) {
          for (const ch of row) {
            if (ch === "." || ch === " ") continue;
            expect(palette[ch]).toBeDefined();
          }
        }
      }
    }
  });
});
