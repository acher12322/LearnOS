export type LearnOSPalette =
  | "obsidian"
  | "claude"
  | "sakura"
  | "iris"
  | "aurora"
  | "rose"
  | "jade"
  | "amber";

export interface PaletteOption {
  id: LearnOSPalette;
  name: string;
  shortName: string;
  desc: string;
  swatchLight: string;
  swatchDark: string;
  ringColor: string;
  titlebarLight: string;
  titlebarDark: string;
  previewBgLight: string;
  previewBgDark: string;
}

export const PALETTE_STORAGE_KEY = "learnos_palette_v1";

export const LEARNOS_PALETTES: readonly PaletteOption[] = [
  {
    id: "obsidian",
    name: "黑曜棱镜",
    shortName: "黑曜",
    desc: "建筑灰白 × 钛蓝棱镜",
    swatchLight: "#2659D9",
    swatchDark: "#63AEFA",
    ringColor: "linear-gradient(135deg, #2563EB, #6366F1 55%, #38BDF8)",
    titlebarLight: "#eef1f6",
    titlebarDark: "#0b0d13",
    previewBgLight: "#eef2f8",
    previewBgDark: "#0c0f17",
  },
  {
    id: "claude",
    name: "暖陶黑曜",
    shortName: "暖陶",
    desc: "美术馆亚麻 × 窑变暖陶",
    swatchLight: "#B75434",
    swatchDark: "#E07E5F",
    ringColor: "linear-gradient(135deg, #C45A38, #E4956A)",
    titlebarLight: "#f3efe6",
    titlebarDark: "#12100e",
    previewBgLight: "#f4f0e8",
    previewBgDark: "#13110f",
  },
  {
    id: "sakura",
    name: "樱花粉雾",
    shortName: "樱粉",
    desc: "真丝粉珠 × 玫瑰石英",
    swatchLight: "#C43F6E",
    swatchDark: "#F27EB0",
    ringColor: "linear-gradient(135deg, #C84B78, #EC93B4)",
    titlebarLight: "#f6edf1",
    titlebarDark: "#140c11",
    previewBgLight: "#f7eef2",
    previewBgDark: "#140c11",
  },
  {
    id: "iris",
    name: "鸢尾星紫",
    shortName: "星紫",
    desc: "冷雾薰衣草 × 皇家鸢尾",
    swatchLight: "#6550D6",
    swatchDark: "#A38CFA",
    ringColor: "linear-gradient(135deg, #6D5CE7, #A88BFA)",
    titlebarLight: "#f0eef7",
    titlebarDark: "#0f0c18",
    previewBgLight: "#f1eff8",
    previewBgDark: "#0f0c18",
  },
  {
    id: "aurora",
    name: "极光青岚",
    shortName: "极光",
    desc: "北欧峡湾冰雾 × 极光青",
    swatchLight: "#167A9E",
    swatchDark: "#45C8F5",
    ringColor: "linear-gradient(135deg, #0E7C9E, #2BB3A3)",
    titlebarLight: "#ebf3f7",
    titlebarDark: "#091117",
    previewBgLight: "#ecf4f8",
    previewBgDark: "#091218",
  },
  {
    id: "rose",
    name: "暮光微醺",
    shortName: "暮光",
    desc: "香槟丝绒 × 波尔多微醺",
    swatchLight: "#B33658",
    swatchDark: "#F4758E",
    ringColor: "linear-gradient(135deg, #B83B5E, #E08E6D)",
    titlebarLight: "#f6eef0",
    titlebarDark: "#140b0f",
    previewBgLight: "#f6eef0",
    previewBgDark: "#140c10",
  },
  {
    id: "jade",
    name: "松石青玉",
    shortName: "青玉",
    desc: "宋瓷青釉 × 静谧松石",
    swatchLight: "#1D7768",
    swatchDark: "#3BD0B8",
    ringColor: "linear-gradient(135deg, #147D73, #3EB489)",
    titlebarLight: "#edf3f1",
    titlebarDark: "#0a1213",
    previewBgLight: "#eef4f2",
    previewBgDark: "#0b1314",
  },
  {
    id: "amber",
    name: "琥珀流金",
    shortName: "流金",
    desc: "洞石暖乳 × 锻金琥珀",
    swatchLight: "#B66B1B",
    swatchDark: "#EDB247",
    ringColor: "linear-gradient(135deg, #C2741E, #E5A93C)",
    titlebarLight: "#f5f0e5",
    titlebarDark: "#120f0a",
    previewBgLight: "#f5f0e6",
    previewBgDark: "#13100b",
  },
] as const;

export const DEFAULT_PALETTE: LearnOSPalette = "obsidian";

export function isValidPalette(val: string | null | undefined): val is LearnOSPalette {
  return LEARNOS_PALETTES.some((p) => p.id === val);
}

export function getThemeBarColor(palette: LearnOSPalette, theme: "light" | "dark"): string {
  const found = LEARNOS_PALETTES.find((p) => p.id === palette) ?? LEARNOS_PALETTES[0];
  return theme === "dark" ? found.titlebarDark : found.titlebarLight;
}
