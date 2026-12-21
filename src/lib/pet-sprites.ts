export type PetSpecies = "clawd" | "gpt" | "gemini" | "deepseek" | "cat" | "dragon";
export type PetCostume = "classic" | "cowboy" | "shades" | "wizard";
export type HabitatProp = "auto" | "lamp" | "desk" | "coffee" | "books" | "starjar" | "none";
export type PetMood =
  | "idle"
  | "walk"
  | "hop"
  | "happy"
  | "celebrate"
  | "focus"
  | "sleep"
  | "angry"
  | "cry"
  | "work"
  | "coffee"
  | "water"
  | "slide"
  | "climb";

export interface PixelLayer {
  ox: number;
  oy: number;
  rows: string[];
}

export interface PetSpeciesMeta {
  id: PetSpecies;
  name: string;
  shortName: string;
  badge: string;
  accentHex: string;
  tagline: string;
  focusLine: string;
  celebrateFallback: string;
  pomoDoneFallback: string;
  idleLines: string[];
}

export const SPECIES_ORDER: PetSpecies[] = [
  "clawd",
  "gpt",
  "gemini",
  "deepseek",
  "cat",
  "dragon",
];

export const PET_SPECIES_META: Record<PetSpecies, PetSpeciesMeta> = {
  clawd: {
    id: "clawd",
    name: "Claude 小蟹",
    shortName: "小蟹",
    badge: "🦀",
    accentHex: "#D97757",
    tagline: "温和靠谱的编程伴学小蟹",
    focusLine: "专注计时中！Claude 小蟹在旁边安静陪你 ⏱️",
    celebrateFallback: "又拿下一项任务，小蟹举钳欢呼！✨",
    pomoDoneFallback: "一轮番茄完成啦，起来伸个懒腰吧 ☕",
    idleLines: [
      "摸摸头~ 专注 25 分钟再休息 5 分钟刚刚好 ☕",
      "每完成一个小任务，小蟹都会为你举钳欢呼 ✨",
      "保持节奏，不急不躁，咱们稳稳推进 💫",
    ],
  },
  gpt: {
    id: "gpt",
    name: "GPT 小绿机",
    shortName: "GPT",
    badge: "🤖",
    accentHex: "#10A37F",
    tagline: "拆解清晰的全能学霸绿团",
    focusLine: "GPT 专注模式开启！逐个击破当前步骤 ⏱️",
    celebrateFallback: "任务验证通过！GPT 小绿机点亮满分灯泡 💡",
    pomoDoneFallback: "25 分钟高效输出达成，补充点水分吧 🍵",
    idleLines: [
      "把难题拆成 3 个小步骤，立刻就不焦虑啦 💡",
      "天线信号满格！需要复盘错题记得写下验收笔记 📝",
      "保持连贯专注，这一轮进度条一定飙升 ⚡",
    ],
  },
  gemini: {
    id: "gemini",
    name: "Gemini 星灵",
    shortName: "Gemini",
    badge: "✦",
    accentHex: "#5B8CFF",
    tagline: "灵感满满的多模态星光精灵",
    focusLine: "Gemini 星光护航中 ✦ 心流状态已锁定",
    celebrateFallback: "太棒啦！Gemini 星灵撒下一片极光星尘 ✦",
    pomoDoneFallback: "星光番茄圆满结束，远眺放松一下眼睛吧 🌌",
    idleLines: [
      "星芒充能完毕 ✦ 今天也要把灵感变成实绩！",
      "多换一个视角看这道题，说不定瞬间打通 💡",
      "星灵悄悄记录着你的每一次坚持，超厉害的 ✦",
    ],
  },
  deepseek: {
    id: "deepseek",
    name: "DeepSeek 蓝鲸",
    shortName: "蓝鲸",
    badge: "🐳",
    accentHex: "#4E6FFF",
    tagline: "深度思考的理科推导小蓝鲸",
    focusLine: "深度思考中… DeepSeek 蓝鲸陪你静心推导 🐳",
    celebrateFallback: "推导完胜！小蓝鲸开心喷出像素水花 💦",
    pomoDoneFallback: "深度专注完成！浮出水面深呼吸一口气吧 🌊",
    idleLines: [
      "慢慢想不着急，把底层原理吃透比盲刷更值 🐳",
      "噗嗤~ 喷个水花提醒你：坐姿端正、喝口温水 💧",
      "深度专注的每一分钟都在悄悄拉开差距 🌊",
    ],
  },
  cat: {
    id: "cat",
    name: "紫晶星猫",
    shortName: "星猫",
    badge: "🐱",
    accentHex: "#947FD6",
    tagline: "软萌呼噜的黑曜棱镜小猫",
    focusLine: "喵~ 星猫揣好小爪安静陪你学习 🐾",
    celebrateFallback: "喵呜！星猫原地起跳给你踩奶庆祝 ✨",
    pomoDoneFallback: "番茄响啦喵~ 伸个大大的猫猫懒腰吧 🐱",
    idleLines: [
      "呼噜呼噜~ 摸摸紫晶耳朵，学习动力 +100 🐾",
      "学完这一小节，咱们就一起休息 5 分钟喵 ☕",
      "尾巴轻轻摇，节奏稳稳走，今天也很棒 🌙",
    ],
  },
  dragon: {
    id: "dragon",
    name: "极光小龙",
    shortName: "小龙",
    badge: "🐉",
    accentHex: "#95A8DC",
    tagline: "热血护航的星尘守护小龙",
    focusLine: "极光小龙展翼护航！冲刺这一轮番茄 🔥",
    celebrateFallback: "吼呜！小龙喷出庆祝小火苗，拿下！🔥",
    pomoDoneFallback: "一轮冲刺完美收官，收起翅膀休息一下 ✨",
    idleLines: [
      "展开小翅膀！今天的重点任务咱们一一拿下 🐉",
      "别小看每天的一点点积累，终会汇成星海 ✨",
      "冲刺归冲刺，记得留出复盘和喘息时间哦 🔥",
    ],
  },
};

export const COSTUME_ORDER: PetCostume[] = ["classic", "cowboy", "shades", "wizard"];
export const COSTUME_LABELS: Record<PetCostume, string> = {
  classic: "经典造型",
  cowboy: "牛仔帽",
  shades: "酷墨镜",
  wizard: "巫师帽",
};

export const HABITAT_ORDER: HabitatProp[] = [
  "auto",
  "desk",
  "lamp",
  "coffee",
  "books",
  "starjar",
  "none",
];
export const HABITAT_LABELS: Record<HabitatProp, string> = {
  auto: "自动道具",
  desk: "电脑书桌",
  lamp: "像素台灯",
  coffee: "热咖啡",
  books: "学习书堆",
  starjar: "星光瓶",
  none: "无道具",
};

// Shared prop + hat + symbol palette
const SHARED_PALETTE: Record<string, string> = {
  o: "#141413", // 1x2 crisp vertical pixel eyes
  h: "rgba(20, 20, 19, 0.22)", // ground shadow
  // Cowboy hat
  H: "#8B5E3C",
  R: "#A6744E",
  // Shades
  G: "#141413",
  g: "#6D778A",
  w: "#FFFFFF",
  // Wizard hat
  M: "#6F58C9",
  m: "#4E3A99",
  y: "#F2C14E",
  // Props & symbols
  r: "#FF4D6D", // pixel heart
  V: "#FFF3D6", // warm lamp / flame core
  Y: "#F5B841", // warm amber / spark
  f: "#F97316", // dragon flame mid
  F: "#DC2626", // dragon flame tip
  z: "#756F69", // lamp stem
  l: "#5A524C", // stand/base
  n: "#8B5E3C", // wood/coffee
  c: "#ECDFC6", // mug cream
  k: "#9C958C", // steam/zZz
  B: "#4F8BFF", // blue book / spout
  S: "#3F9E78", // green book
  A: "#60A5FA", // aqua / spout / starjar
  E: "#D6E8FF", // bright highlight / star
  K: "#B794F4", // violet shimmer
  b: "#CFE3EE", // jar glass
  C: "#38BDF8", // cyan highlight
  P: "#F0ABFC", // pink-violet prism shimmer
  N: "#6EE7B7", // GPT mint neon glow
  W: "#D1FAE5", // GPT soft mint white
  p: "#FF9EBB", // kawaii rosy blush cheek & soft cat inner-ear pink
};

// Per-species body tokens (# primary, s shadow, U belly/detail, T trim/horn, X wing/accent, q mid-accent)
const SPECIES_PALETTES: Record<PetSpecies, Record<string, string>> = {
  clawd: {
    ...SHARED_PALETTE,
    "#": "#DE7A5A",
    s: "#C06549",
    p: "#FFAB9B",
  },
  gpt: {
    ...SHARED_PALETTE,
    "#": "#16C490",
    s: "#0E9B70",
    U: "#E3FDF2",
    T: "#5EEAD4",
    X: "#12A87B",
    q: "#A7F3D0",
  },
  gemini: {
    ...SHARED_PALETTE,
    "#": "#5B9BFF",
    s: "#574CD6",
    U: "#8B78FF",
    T: "#B0CEFF",
    X: "#B497FF",
    q: "#D4C6FF",
  },
  deepseek: {
    ...SHARED_PALETTE,
    "#": "#5280FF",
    s: "#3755D4",
    U: "#EEF5FF",
    T: "#B2D2FF",
    X: "#38BDF8",
    q: "#8EA9FF",
  },
  cat: {
    ...SHARED_PALETTE,
    "#": "#9C86E0",
    s: "#7A63BF",
    U: "#EAE2FF",
    T: "#DDD3FA",
    X: "#735CC0",
    q: "#C2B4EE",
  },
  dragon: {
    ...SHARED_PALETTE,
    "#": "#DFE7F8",
    s: "#9CA8CA",
    o: "#1E1936",
    U: "#F4F7FF",
    T: "#ABAEE0",
    X: "#8E98C6",
    q: "#C9C8EE",
  },
};

export function getSpeciesPalette(species: PetSpecies): Record<string, string> {
  return SPECIES_PALETTES[species];
}

// ============================================================================
// Common shadows, eyes, costumes, symbols & habitat props
// ============================================================================

const SHADOW_W10: PixelLayer = { ox: 3, oy: 10, rows: ["hhhhhhhhhh"] };
const SHADOW_W12: PixelLayer = { ox: 2, oy: 10, rows: ["hhhhhhhhhhhh"] };
const SHADOW_W14: PixelLayer = { ox: 1, oy: 10, rows: ["hhhhhhhhhhhhhh"] };

const EYES_BASE: Record<string, PixelLayer> = {
  open: { ox: 4, oy: 2, rows: ["o......o", "o......o"] },
  left: { ox: 3, oy: 2, rows: ["o......o", "o......o"] },
  right: { ox: 5, oy: 2, rows: ["o......o", "o......o"] },
  blink: { ox: 3, oy: 3, rows: ["ss......ss"] },
  happy: { ox: 3, oy: 2, rows: [".o......o.", "o.o....o.o"] },
  sleep: { ox: 3, oy: 3, rows: ["oo......oo"] },
  angry: { ox: 3, oy: 2, rows: ["oo......oo", ".oo....oo."] },
  cry: { ox: 3, oy: 3, rows: ["oo......oo", "A........A"] },
};

const COSTUME_LAYERS: Record<PetCostume, PixelLayer | null> = {
  classic: null,
  cowboy: {
    ox: 2,
    oy: -3,
    rows: ["...HHHHHH...", ".HHHHHHHHHH.", "RRRRRRRRRRRR"],
  },
  shades: {
    ox: 3,
    oy: 2,
    rows: ["GGwG..GGwG", "GGGGGGGGGG"],
  },
  wizard: {
    ox: 2,
    oy: -4,
    rows: [".....MM.....", "....MyMM....", "...MMMMMM...", "mmmmmmmmmmmm"],
  },
};

const SYMBOLS: Record<string, PixelLayer> = {
  heart: {
    ox: 5,
    oy: -7,
    rows: [".r.r.", "rrrrr", ".rrr.", "..r.."],
  },
  spark: {
    ox: 6,
    oy: -7,
    rows: ["..y..", "yyyyy", "..y.."],
  },
  vein: {
    ox: 11,
    oy: -6,
    rows: [".r.r.", "rr.rr", ".....", "rr.rr", ".r.r."],
  },
  tearsA: {
    ox: 3,
    oy: 5,
    rows: ["C........C", "A........A", "..........", ".C......C."],
  },
  tearsB: {
    ox: 3,
    oy: 5,
    rows: ["A........A", "..........", "C........C", ".A......A."],
  },
  zzzA: {
    ox: 11,
    oy: -6,
    rows: ["kkk", "..k", ".k.", "kkk"],
  },
  zzzB: {
    ox: 12,
    oy: -8,
    rows: ["kkkk", "..k.", ".k..", "kkkk"],
  },
  sweat: {
    ox: 13,
    oy: -4,
    rows: [".C.", "CAC", "CAC", ".A."],
  },
  geminiStar0: {
    ox: 5,
    oy: -8,
    rows: ["..C..", ".CEC.", "CEwEC", ".CKC.", "..K.."],
  },
  geminiStar1: {
    ox: 5,
    oy: -8,
    rows: ["..P..", ".PKP.", "PKwKP", ".CEC.", "..C.."],
  },
  gptBulb: {
    ox: 5,
    oy: -8,
    rows: [".N.N.", "NWWWN", "NWwWN", ".NNN.", "..gg."],
  },
  whaleSpout0: {
    ox: 5,
    oy: -3,
    rows: [".B..B.", "..AA..", "..BA..", "..AA.."],
  },
  whaleSpout1: {
    ox: 4,
    oy: -5,
    rows: [".B....B.", "B.A..A.B", "..AB.BA.", "...AA...", "...BA...", "...AA..."],
  },
  dragonFlame0: {
    ox: 14,
    oy: 4,
    rows: [".f.", "YVf", ".f."],
  },
  dragonFlame1: {
    ox: 14,
    oy: 3,
    rows: ["..fF.", ".YVfF", "VYYfF", ".fF.."],
  },
};

export const HABITAT_SPRITES: Record<Exclude<HabitatProp, "auto" | "none">, PixelLayer> = {
  desk: {
    ox: 0,
    oy: 2,
    rows: [
      "..ggggg.",
      "..gCCAg.",
      "..gENNg.",
      "..ggggg.",
      ".nnnnnnn",
      ".n.....n",
      ".n.....n",
      ".l.....l",
    ],
  },
  lamp: {
    ox: 1,
    oy: 1,
    rows: [
      "..yy..",
      ".lYYl.",
      "lYVVYl",
      "lVVVVl",
      ".yVVy.",
      "..zz..",
      "..zz..",
      ".zzzz.",
      "lzzzzl",
    ],
  },
  coffee: {
    ox: 1,
    oy: 3,
    rows: [
      ".k..k.",
      "k..k..",
      "cccccc",
      "cnnncc",
      "cnnn.c",
      "cccccc",
      ".cccc.",
    ],
  },
  books: {
    ox: 1,
    oy: 3,
    rows: [
      ".rryrr.",
      ".rwwwr.",
      "BByBBBB",
      "BwwwwBB",
      "SSyySSS",
      "ScccccS",
      "SSSSSSS",
    ],
  },
  starjar: {
    ox: 1,
    oy: 2,
    rows: [
      ".nnnn.",
      ".bbbb.",
      "bEAKAb",
      "bAVVAb",
      "bKAEKb",
      "bAEEAb",
      ".bbbb.",
      "..bb..",
    ],
  },
};

export function getHabitatPropLayer(
  habitat: Exclude<HabitatProp, "auto">,
  tick: number
): PixelLayer | null {
  if (habitat === "none") return null;
  const base = HABITAT_SPRITES[habitat];
  if (habitat === "coffee") {
    // Animate rising coffee steam
    const steamA = [".k..k.", "k..k.."];
    const steamB = ["k..k..", "..k..k"];
    return {
      ...base,
      rows: [...(tick % 10 < 5 ? steamA : steamB), ...base.rows.slice(2)],
    };
  }
  if (habitat === "desk") {
    // Animate glowing laptop code lines on the pixel desk
    const scrA = ["..gCCAg.", "..gENNg."];
    const scrB = ["..gENAg.", "..gCNCg."];
    return {
      ...base,
      rows: [base.rows[0], ...(tick % 8 < 4 ? scrA : scrB), ...base.rows.slice(3)],
    };
  }
  return base;
}

export function resolveAutoHabitat(): Exclude<HabitatProp, "auto" | "none"> {
  const h = new Date().getHours();
  if (h >= 21 || h < 6) return "lamp";
  if (h < 11) return "coffee";
  if (h < 18) return "desk";
  return "starjar";
}

// ============================================================================
// Species Part Atlases (all 16x10 canonical blocky grammar)
// ============================================================================

const CLAWD = {
  bodyStand: {
    ox: 2,
    oy: 0,
    rows: [
      "############",
      "############",
      "############",
      "############",
      "#p########p#",
      "############",
      "############",
      "############",
    ],
  },
  bodySquash: {
    ox: 1,
    oy: 2,
    rows: [
      ".ssssssssssss.",
      "##############",
      "##############",
      "##p########p##",
      "##############",
      "##############",
      "##############",
    ],
  },
  bodyHop: {
    ox: 2,
    oy: -1,
    rows: [
      "############",
      "############",
      "############",
      "############",
      "#p########p#",
      "############",
      "############",
      "############",
    ],
  },
  legsStand: { ox: 2, oy: 8, rows: [".#.#....#.#.", ".#.#....#.#."] },
  legsCrouch: { ox: 2, oy: 9, rows: [".#.#....#.#."] },
  legsWalkA: { ox: 2, oy: 8, rows: [".#.s....#.s.", ".#......#..."] },
  legsWalkB: { ox: 2, oy: 8, rows: [".s.#....s.#.", "...#......#."] },
  legsHop: { ox: 2, oy: 7, rows: ["..#.#..#.#..", "..#.#..#.#.."] },
  clawStubL: { ox: 0, oy: 5, rows: ["##", "##"] },
  clawStubR: { ox: 14, oy: 5, rows: ["##", "##"] },
  clawUpL: { ox: 0, oy: 0, rows: ["##", "##", "#."] },
  clawUpR: { ox: 14, oy: 0, rows: ["##", "##", ".#"] },
  clawWaveR: { ox: 14, oy: 1, rows: [".##", ".##", "#.."] },
  clawSquashL: { ox: 0, oy: 6, rows: ["ss", "##"] },
  clawSquashR: { ox: 14, oy: 6, rows: ["ss", "##"] },
};

// Kawaii GPT Emerald Sprout-Bot: soft rounded pillow silhouette, bouncing twin-leaf mint sprout, rosy cheeks & pastel tummy
const GPT = {
  antennaA: { ox: 5, oy: -2, rows: ["qN..Nq", "..TT.."] },
  antennaB: { ox: 5, oy: -3, rows: [".q..q.", ".N..N.", "..TT.."] },
  bodyStand: {
    ox: 2,
    oy: 0,
    rows: [
      "..########..",
      ".##########.",
      "############",
      "############",
      "#p########p#",
      "###UUUUUU###",
      ".##UUUUUU##.",
      "..########..",
    ],
  },
  bodySquash: {
    ox: 1,
    oy: 2,
    rows: [
      "..ssssssssss..",
      ".############.",
      "##############",
      "##p########p##",
      "####UUUUUU####",
      ".###UUUUUU###.",
      "..##########..",
    ],
  },
  bodyHop: {
    ox: 2,
    oy: -1,
    rows: [
      "..########..",
      ".##########.",
      "############",
      "############",
      "#p########p#",
      "###UUUUUU###",
      ".##UUUUUU##.",
      "..########..",
    ],
  },
  podStubL: { ox: 0, oy: 4, rows: [".#", "##", ".s"] },
  podStubR: { ox: 14, oy: 4, rows: ["#.", "##", "s."] },
  podUpL: { ox: 0, oy: 1, rows: ["q#", "##", ".#"] },
  podUpR: { ox: 14, oy: 1, rows: ["#q", "##", "#."] },
  podWaveR: { ox: 14, oy: 2, rows: [".q", "##", "#."] },
  podSquashL: { ox: 0, oy: 5, rows: ["ss", "##"] },
  podSquashR: { ox: 14, oy: 5, rows: ["ss", "##"] },
  legsStand: { ox: 2, oy: 8, rows: ["..##....##..", "..ss....ss.."] },
  legsCrouch: { ox: 2, oy: 9, rows: ["..##....##.."] },
  legsWalkA: { ox: 2, oy: 8, rows: ["..##....ss..", "..##........"] },
  legsWalkB: { ox: 2, oy: 8, rows: ["..ss....##..", "........##.."] },
  legsHop: { ox: 2, oy: 7, rows: ["...##..##...", "...ss..ss..."] },
};

// Gemini Star Spirit: dreamy sky-blue to lavender gradient body, rosy cheeks, twinkling 4-point Gemini star halo, pastel star-winglets
const GEMINI = {
  crestA: { ox: 5, oy: -4, rows: ["..C...", ".CwC..", "CwEwC.", ".CKC..", "..K..."] },
  crestB: { ox: 5, oy: -4, rows: ["..P...", ".PwP..", "PwEwP.", ".CEC..", "..C..."] },
  bodyStand: {
    ox: 2,
    oy: 1,
    rows: [
      "..########..",
      ".##########.",
      "############",
      "#p########p#",
      "##UUUUUUUU##",
      ".#UUUUUUUU#.",
      "..UUUUUUUU..",
    ],
  },
  bodySquash: {
    ox: 1,
    oy: 3,
    rows: [
      "..ssssssssss..",
      ".############.",
      "##p########p##",
      "###UUUUUUUU###",
      ".##UUUUUUUU##.",
      "..UUUUUUUUUU..",
    ],
  },
  bodyHop: {
    ox: 2,
    oy: 0,
    rows: [
      "..########..",
      ".##########.",
      "############",
      "#p########p#",
      "##UUUUUUUU##",
      ".#UUUUUUUU#.",
      "..UUUUUUUU..",
    ],
  },
  wingIdleL: { ox: 0, oy: 3, rows: [".T", "TX", ".X"] },
  wingIdleR: { ox: 14, oy: 3, rows: ["T.", "XT", "X."] },
  wingUpL: { ox: 0, oy: 1, rows: ["CT", "TX", ".q"] },
  wingUpR: { ox: 14, oy: 1, rows: ["TC", "XT", "q."] },
  wingWaveR: { ox: 14, oy: 2, rows: [".E", "XT", "q."] },
  feetHoverA: { ox: 4, oy: 8, rows: [".q....q."] },
  feetHoverB: { ox: 4, oy: 9, rows: [".X....X."] },
};

// DeepSeek Blue Whale (faithfully ported from Obsidian Prism dual-mascot-rig)
const DEEPSEEK = {
  bodyStand: {
    ox: 2,
    oy: 1,
    rows: [
      "..########..",
      ".##########.",
      "############",
      "############",
      "#p########p#",
      "##UUUUUUUU##",
      "#UUUUUUUUUU#",
      ".#UUUUUUUU#.",
      "..TTTTTTTT..",
    ],
  },
  bodySquash: {
    ox: 1,
    oy: 3,
    rows: [
      "..ssssssssss..",
      ".############.",
      "##############",
      "##p########p##",
      "##UUUUUUUUUU##",
      ".#UUUUUUUUUU#.",
      "..TTTTTTTTTT..",
    ],
  },
  bodyHop: {
    ox: 2,
    oy: 0,
    rows: [
      "..########..",
      ".##########.",
      "############",
      "############",
      "#p########p#",
      "##UUUUUUUU##",
      "#UUUUUUUUUU#",
      ".#UUUUUUUU#.",
      "..TTTTTTTT..",
    ],
  },
  finIdle: { ox: 0, oy: 6, rows: [".s", "ss"] },
  finFlap: { ox: 0, oy: 5, rows: ["ss", ".s"] },
  finCheer: { ox: 0, oy: 4, rows: ["ss............ss", ".s............s."] },
  tailUp: {
    ox: 13,
    oy: 1,
    rows: ["..#..#", "..####", "...##.", "..###.", ".###..", "##s..."],
  },
  tailSway: {
    ox: 13,
    oy: 2,
    rows: ["...#..#", "..####.", "..###..", ".###...", "##s...."],
  },
  tailCurl: {
    ox: 13,
    oy: 3,
    rows: ["..#.#.", "..###.", ".###..", "##s..."],
  },
};

// Obsidian Prism Amethyst Cat (faithfully ported from dual-mascot-rig)
const CAT = {
  earsStand: { ox: 2, oy: -1, rows: ["#..........#", "#p........p#"] },
  earsLoaf: { ox: 2, oy: 1, rows: ["#..........#", "#p........p#"] },
  earsTwitch: { ox: 2, oy: -1, rows: ["...........#", "#p........p#"] },
  bodyStand: {
    ox: 2,
    oy: 1,
    rows: [
      "############",
      "############",
      "############",
      "#p########p#",
      "###UUUUUU###",
      "###UUUUUU###",
      ".##########.",
    ],
  },
  bodyLoaf: {
    ox: 1,
    oy: 3,
    rows: [
      ".ssssssssssss.",
      "##############",
      "##p########p##",
      "####UUUUUU####",
      "##############",
      ".############.",
    ],
  },
  bodyHop: {
    ox: 2,
    oy: 0,
    rows: [
      "############",
      "############",
      "############",
      "#p########p#",
      "###UUUUUU###",
      "###UUUUUU###",
      ".##########.",
    ],
  },
  pawsCheer: { ox: 0, oy: 2, rows: ["#..............#", "#..............#"] },
  pawsWaveR: { ox: 14, oy: 1, rows: ["##", "##"] },
  tailUp: { ox: 14, oy: 3, rows: [".s", ".#", ".#", "##"] },
  tailSway: { ox: 14, oy: 3, rows: [".#", ".#", "s#", "#."] },
  tailLoaf: { ox: 14, oy: 6, rows: [".#", ".#", "s#"] },
};

// Obsidian Prism Aurora Dragon (faithfully ported from dual-mascot-rig)
const DRAGON = {
  hornsStand: { ox: 1, oy: -1, rows: [".T............T.", "..XT........TX.."] },
  hornsSquash: { ox: 1, oy: 1, rows: [".T............T.", "..XT........TX.."] },
  hornsHop: { ox: 1, oy: -2, rows: [".T............T.", "..XT........TX.."] },
  bodyStand: {
    ox: 2,
    oy: 1,
    rows: [
      "############",
      "############",
      "############",
      "############",
      "###UUUUUU###",
      "###qqqqqq###",
      "###UUUUUU###",
    ],
  },
  bodySquash: {
    ox: 1,
    oy: 3,
    rows: [
      ".ssssssssssss.",
      "##############",
      "##############",
      "####UUUUUU####",
      "####qqqqqq####",
      "####UUUUUU####",
    ],
  },
  bodyHop: {
    ox: 2,
    oy: 0,
    rows: [
      "############",
      "############",
      "############",
      "############",
      "###UUUUUU###",
      "###qqqqqq###",
      "###UUUUUU###",
    ],
  },
  wingsIdle: {
    ox: 0,
    oy: 2,
    rows: ["X..............X", "Xq............qX", ".X............X."],
  },
  wingsCheer: {
    ox: 0,
    oy: 0,
    rows: ["X..............X", "Xq............qX", ".XX..........XX."],
  },
  wingsUp: {
    ox: -1,
    oy: 1,
    rows: ["XX..............XX", "Xqq............qqX", ".XX............XX."],
  },
  legsStand: { ox: 2, oy: 8, rows: [".##......##.", ".##......##."] },
  legsCrouch: { ox: 2, oy: 9, rows: [".##......##."] },
  legsWalkA: { ox: 2, oy: 8, rows: [".##......ss.", ".##........."] },
  legsWalkB: { ox: 2, oy: 8, rows: [".ss......##.", ".........##."] },
  legsHop: { ox: 2, oy: 7, rows: ["..##....##..", "..##....##.."] },
  tailUp: { ox: 14, oy: 4, rows: ["...T", "..XT", ".##.", "##s."] },
  tailSway: { ox: 14, oy: 5, rows: ["...T", ".##T", "##s."] },
};

function offsetLayer(layer: PixelLayer, dy: number, dx = 0): PixelLayer {
  if (dx === 0 && dy === 0) return layer;
  return { ...layer, ox: layer.ox + dx, oy: layer.oy + dy };
}

/**
 * Builds the ordered list of PixelLayers for any species, mood, costume, habitat, and animation tick.
 * Pure function so it is deterministic and unit-testable.
 */
export function buildPetFrameLayers(params: {
  species: PetSpecies;
  mood: PetMood;
  costume: PetCostume;
  habitat?: Exclude<HabitatProp, "auto">;
  tick: number;
  airborne?: boolean;
}): PixelLayer[] {
  const { species, mood, costume, tick: t, airborne = false } = params;
  const layers: PixelLayer[] = [];

  // Eye baseline offset: Clawd & GPT sit at oy=0 (eyes oy+0); Gemini/DeepSeek/Cat/Dragon sit at oy=1 (eyes oy+1)
  const baseEyeDy = species === "clawd" || species === "gpt" ? 0 : 1;
  const hasTopHat = costume === "cowboy" || costume === "wizard";
  const hatBaseDy = baseEyeDy; // keeps hats snug on top of the head

  const pushHat = (extraDy: number, extraDx = 0) => {
    const hat = COSTUME_LAYERS[costume];
    if (!hat) return;
    const dy = costume === "shades" ? baseEyeDy + extraDy : hatBaseDy + extraDy;
    layers.push(offsetLayer(hat, dy, extraDx));
  };

  // Unified expressive social moods (angry, cry, sleep) across all 6 species
  if (mood === "angry" || mood === "cry" || mood === "sleep") {
    const isSquash = mood === "cry" || mood === "sleep";
    const shakeX = mood === "angry" ? (t % 2 === 0 ? -1 : 1) : 0;
    const sobY = mood === "cry" ? (t % 4 < 2 ? 0 : 1) : mood === "sleep" ? (t % 16 < 8 ? 0 : 1) : 0;

    if (!airborne) layers.push(isSquash ? SHADOW_W14 : SHADOW_W12);

    if (species === "clawd") {
      layers.push(
        offsetLayer(isSquash ? CLAWD.legsCrouch : CLAWD.legsStand, sobY, shakeX),
        offsetLayer(isSquash ? CLAWD.bodySquash : CLAWD.bodyStand, sobY, shakeX),
        offsetLayer(mood === "angry" ? CLAWD.clawUpL : CLAWD.clawSquashL, sobY, shakeX),
        offsetLayer(mood === "angry" ? CLAWD.clawUpR : CLAWD.clawSquashR, sobY, shakeX)
      );
    } else if (species === "gpt") {
      const ant = t % 6 < 3 ? GPT.antennaA : GPT.antennaB;
      layers.push(
        offsetLayer(isSquash ? GPT.legsCrouch : GPT.legsStand, sobY, shakeX),
        offsetLayer(isSquash ? GPT.bodySquash : GPT.bodyStand, sobY, shakeX),
        offsetLayer(mood === "angry" ? GPT.podUpL : GPT.podSquashL, sobY, shakeX),
        offsetLayer(mood === "angry" ? GPT.podUpR : GPT.podSquashR, sobY, shakeX)
      );
      if (!hasTopHat) layers.push(offsetLayer(ant, (isSquash ? 2 : 0) + sobY, shakeX));
    } else if (species === "gemini") {
      const crest = t % 6 < 3 ? GEMINI.crestA : GEMINI.crestB;
      layers.push(
        offsetLayer(isSquash ? GEMINI.bodySquash : GEMINI.bodyStand, sobY, shakeX),
        offsetLayer(mood === "angry" ? GEMINI.wingUpL : GEMINI.wingIdleL, (isSquash ? 2 : 0) + sobY, shakeX),
        offsetLayer(mood === "angry" ? GEMINI.wingUpR : GEMINI.wingIdleR, (isSquash ? 2 : 0) + sobY, shakeX)
      );
      if (!hasTopHat) layers.push(offsetLayer(crest, (isSquash ? 2 : 0) + sobY, shakeX));
    } else if (species === "deepseek") {
      layers.push(
        offsetLayer(isSquash ? DEEPSEEK.tailCurl : DEEPSEEK.tailUp, sobY, shakeX),
        offsetLayer(isSquash ? DEEPSEEK.bodySquash : DEEPSEEK.bodyStand, sobY, shakeX),
        offsetLayer(mood === "angry" ? DEEPSEEK.finCheer : DEEPSEEK.finIdle, sobY, shakeX)
      );
    } else if (species === "cat") {
      if (!isSquash) layers.push(offsetLayer(CLAWD.legsStand, sobY, shakeX));
      layers.push(
        offsetLayer(isSquash ? CAT.tailLoaf : CAT.tailUp, sobY, shakeX),
        offsetLayer(isSquash ? CAT.bodyLoaf : CAT.bodyStand, sobY, shakeX)
      );
      if (mood === "angry") layers.push(offsetLayer(CAT.pawsCheer, sobY, shakeX));
      if (!hasTopHat) layers.push(offsetLayer(isSquash ? CAT.earsLoaf : CAT.earsStand, sobY, shakeX));
    } else {
      layers.push(
        offsetLayer(isSquash ? DRAGON.legsCrouch : DRAGON.legsStand, sobY, shakeX),
        offsetLayer(isSquash ? DRAGON.tailSway : DRAGON.tailUp, sobY, shakeX),
        offsetLayer(isSquash ? DRAGON.bodySquash : DRAGON.bodyStand, sobY, shakeX),
        offsetLayer(mood === "angry" ? DRAGON.wingsUp : DRAGON.wingsIdle, (isSquash ? 2 : 0) + sobY, shakeX)
      );
      if (!hasTopHat) layers.push(offsetLayer(isSquash ? DRAGON.hornsSquash : DRAGON.hornsStand, sobY, shakeX));
    }

    const eyeExtraY = baseEyeDy + (isSquash ? 2 : 0) + sobY;
    if (mood === "angry") {
      layers.push(offsetLayer(EYES_BASE.angry, eyeExtraY, shakeX));
      pushHat(sobY, shakeX);
      layers.push(offsetLayer(SYMBOLS.vein, t % 4 < 2 ? 0 : -1, shakeX));
    } else if (mood === "cry") {
      layers.push(
        offsetLayer(EYES_BASE.cry, eyeExtraY),
        offsetLayer(t % 4 < 2 ? SYMBOLS.tearsA : SYMBOLS.tearsB, baseEyeDy + 1 + sobY)
      );
      pushHat(2 + sobY);
    } else {
      layers.push(offsetLayer(EYES_BASE.sleep, eyeExtraY));
      pushHat(2 + sobY);
      layers.push(t % 12 < 6 ? SYMBOLS.zzzA : SYMBOLS.zzzB);
    }
    return layers;
  }

  // Pick idle gaze
  const cycle = t % 46;
  const idleEye =
    cycle === 18 || cycle === 19
      ? EYES_BASE.blink
      : cycle >= 28 && cycle <= 34
        ? EYES_BASE.left
        : cycle >= 36 && cycle <= 42
          ? EYES_BASE.right
          : EYES_BASE.open;

  const isJumpPose = mood === "hop" || airborne;

  if (species === "clawd") {
    if (mood === "happy") {
      layers.push(
        SHADOW_W14,
        CLAWD.legsCrouch,
        CLAWD.bodySquash,
        CLAWD.clawSquashL,
        CLAWD.clawSquashR,
        offsetLayer(EYES_BASE.happy, 2)
      );
      pushHat(2);
      layers.push(offsetLayer(SYMBOLS.heart, t % 6 < 3 ? 0 : -1));
    } else if (mood === "celebrate" || isJumpPose) {
      const up = mood === "hop" ? true : t % 4 < 2;
      const dy = up ? -1 : 0;
      layers.push(
        ...(airborne ? [] : [SHADOW_W10]),
        up ? CLAWD.legsHop : CLAWD.legsStand,
        up ? CLAWD.bodyHop : CLAWD.bodyStand,
        up ? CLAWD.clawUpL : CLAWD.clawStubL,
        up ? CLAWD.clawUpR : CLAWD.clawWaveR,
        offsetLayer(mood === "celebrate" ? EYES_BASE.happy : EYES_BASE.open, dy)
      );
      pushHat(dy);
      if (mood === "celebrate") {
        layers.push(offsetLayer(t % 4 < 2 ? SYMBOLS.spark : SYMBOLS.heart, up ? -1 : 0));
      }
    } else if (mood === "walk") {
      const step = t % 4 < 2;
      layers.push(
        SHADOW_W12,
        step ? CLAWD.legsWalkA : CLAWD.legsWalkB,
        step ? CLAWD.bodyStand : offsetLayer(CLAWD.bodyStand, 1),
        CLAWD.clawStubL,
        step ? CLAWD.clawStubR : CLAWD.clawWaveR,
        offsetLayer(EYES_BASE.right, step ? 0 : 1)
      );
      pushHat(step ? 0 : 1);
    } else if (mood === "focus") {
      const breathe = t % 20 === 0 ? 1 : 0;
      const blink = t % 38 === 0;
      layers.push(
        SHADOW_W12,
        CLAWD.legsStand,
        offsetLayer(CLAWD.bodyStand, breathe),
        CLAWD.clawStubL,
        CLAWD.clawStubR,
        offsetLayer(blink ? EYES_BASE.blink : EYES_BASE.open, breathe)
      );
      pushHat(breathe);
      if (t % 24 < 6) layers.push({ ...SYMBOLS.spark, ox: 12, oy: -5 });
    } else {
      const wave = cycle >= 10 && cycle <= 14;
      layers.push(
        SHADOW_W12,
        CLAWD.legsStand,
        CLAWD.bodyStand,
        CLAWD.clawStubL,
        wave ? CLAWD.clawWaveR : CLAWD.clawStubR,
        idleEye
      );
      pushHat(0);
    }
    return layers;
  }

  if (species === "gpt") {
    const ant = t % 8 < 4 ? GPT.antennaA : GPT.antennaB;
    if (mood === "happy") {
      layers.push(
        SHADOW_W14,
        GPT.legsCrouch,
        GPT.bodySquash,
        GPT.podSquashL,
        GPT.podSquashR,
        offsetLayer(EYES_BASE.happy, 2)
      );
      if (!hasTopHat) layers.push(offsetLayer(ant, 2));
      pushHat(2);
      layers.push(offsetLayer(SYMBOLS.heart, t % 6 < 3 ? 0 : -1));
    } else if (mood === "celebrate" || isJumpPose) {
      const up = mood === "hop" ? true : t % 4 < 2;
      const dy = up ? -1 : 0;
      layers.push(
        ...(airborne ? [] : [SHADOW_W10]),
        up ? GPT.legsHop : GPT.legsStand,
        up ? GPT.bodyHop : GPT.bodyStand,
        up ? GPT.podUpL : GPT.podStubL,
        up ? GPT.podUpR : GPT.podWaveR,
        offsetLayer(mood === "celebrate" ? EYES_BASE.happy : EYES_BASE.open, dy)
      );
      if (!hasTopHat) layers.push(offsetLayer(ant, dy));
      pushHat(dy);
      if (mood === "celebrate") layers.push(offsetLayer(SYMBOLS.gptBulb, up ? -1 : 0));
    } else if (mood === "walk") {
      const step = t % 4 < 2;
      const dy = step ? 0 : 1;
      layers.push(
        SHADOW_W12,
        step ? GPT.legsWalkA : GPT.legsWalkB,
        offsetLayer(GPT.bodyStand, dy),
        GPT.podStubL,
        step ? GPT.podStubR : GPT.podWaveR,
        offsetLayer(EYES_BASE.right, dy)
      );
      if (!hasTopHat) layers.push(offsetLayer(ant, dy));
      pushHat(dy);
    } else if (mood === "focus") {
      const breathe = t % 18 === 0 ? 1 : 0;
      const blink = t % 36 === 0;
      layers.push(
        SHADOW_W12,
        GPT.legsStand,
        offsetLayer(GPT.bodyStand, breathe),
        GPT.podStubL,
        GPT.podStubR,
        offsetLayer(blink ? EYES_BASE.blink : EYES_BASE.open, breathe)
      );
      if (!hasTopHat) layers.push(offsetLayer(ant, breathe));
      pushHat(breathe);
      if (t % 20 < 8) layers.push(offsetLayer(SYMBOLS.gptBulb, 0, 5));
    } else {
      const wave = cycle >= 10 && cycle <= 14;
      layers.push(
        SHADOW_W12,
        GPT.legsStand,
        GPT.bodyStand,
        GPT.podStubL,
        wave ? GPT.podWaveR : GPT.podStubR,
        idleEye
      );
      if (!hasTopHat) layers.push(ant);
      pushHat(0);
    }
    return layers;
  }

  if (species === "gemini") {
    const crest = t % 6 < 3 ? GEMINI.crestA : GEMINI.crestB;
    const hoverDy = t % 12 < 6 ? 0 : -1;
    if (mood === "happy") {
      layers.push(
        SHADOW_W14,
        GEMINI.bodySquash,
        offsetLayer(GEMINI.wingUpL, 2),
        offsetLayer(GEMINI.wingUpR, 2),
        offsetLayer(EYES_BASE.happy, 3)
      );
      if (!hasTopHat) layers.push(offsetLayer(crest, 2));
      pushHat(2);
      layers.push(offsetLayer(SYMBOLS.heart, t % 6 < 3 ? -1 : -2));
    } else if (mood === "celebrate" || isJumpPose) {
      const up = mood === "hop" ? true : t % 4 < 2;
      const dy = up ? -1 : 0;
      layers.push(
        ...(airborne ? [] : [SHADOW_W10]),
        up ? GEMINI.bodyHop : GEMINI.bodyStand,
        up ? GEMINI.wingUpL : GEMINI.wingIdleL,
        up ? GEMINI.wingUpR : GEMINI.wingWaveR,
        up ? GEMINI.feetHoverA : GEMINI.feetHoverB,
        offsetLayer(mood === "celebrate" ? EYES_BASE.happy : EYES_BASE.open, baseEyeDy + dy)
      );
      if (!hasTopHat) layers.push(offsetLayer(crest, dy));
      pushHat(dy);
      if (mood === "celebrate") {
        layers.push(
          offsetLayer(t % 4 < 2 ? SYMBOLS.geminiStar0 : SYMBOLS.geminiStar1, up ? -1 : 0, 6)
        );
      }
    } else if (mood === "walk") {
      const step = t % 4 < 2;
      const dy = step ? -1 : 0;
      layers.push(
        SHADOW_W10,
        offsetLayer(GEMINI.bodyStand, dy),
        step ? GEMINI.wingUpL : GEMINI.wingIdleL,
        step ? GEMINI.wingWaveR : GEMINI.wingIdleR,
        step ? GEMINI.feetHoverA : GEMINI.feetHoverB,
        offsetLayer(EYES_BASE.right, baseEyeDy + dy)
      );
      if (!hasTopHat) layers.push(offsetLayer(crest, dy));
      pushHat(dy);
    } else if (mood === "focus") {
      const blink = t % 38 === 0;
      layers.push(
        SHADOW_W10,
        offsetLayer(GEMINI.bodyStand, hoverDy),
        offsetLayer(GEMINI.wingIdleL, hoverDy),
        offsetLayer(GEMINI.wingIdleR, hoverDy),
        hoverDy < 0 ? GEMINI.feetHoverA : GEMINI.feetHoverB,
        offsetLayer(blink ? EYES_BASE.blink : EYES_BASE.open, baseEyeDy + hoverDy)
      );
      if (!hasTopHat) layers.push(offsetLayer(crest, hoverDy));
      pushHat(hoverDy);
      if (t % 16 < 8) {
        layers.push(offsetLayer(t % 8 < 4 ? SYMBOLS.geminiStar0 : SYMBOLS.geminiStar1, 1, 7));
      }
    } else {
      const wave = cycle >= 10 && cycle <= 14;
      layers.push(
        SHADOW_W10,
        offsetLayer(GEMINI.bodyStand, hoverDy),
        offsetLayer(GEMINI.wingIdleL, hoverDy),
        offsetLayer(wave ? GEMINI.wingWaveR : GEMINI.wingIdleR, hoverDy),
        hoverDy < 0 ? GEMINI.feetHoverA : GEMINI.feetHoverB,
        offsetLayer(idleEye, baseEyeDy + hoverDy)
      );
      if (!hasTopHat) layers.push(offsetLayer(crest, hoverDy));
      pushHat(hoverDy);
    }
    return layers;
  }

  if (species === "deepseek") {
    const spout = t % 6 < 3 ? SYMBOLS.whaleSpout0 : SYMBOLS.whaleSpout1;
    if (mood === "happy") {
      layers.push(
        SHADOW_W14,
        DEEPSEEK.tailCurl,
        DEEPSEEK.bodySquash,
        DEEPSEEK.finFlap,
        offsetLayer(EYES_BASE.happy, 3)
      );
      pushHat(2);
      layers.push(offsetLayer(spout, 1), offsetLayer(SYMBOLS.heart, -2));
    } else if (mood === "celebrate" || isJumpPose) {
      const up = mood === "hop" ? true : t % 4 < 2;
      const dy = up ? -1 : 0;
      layers.push(
        ...(airborne ? [] : [SHADOW_W10]),
        up ? DEEPSEEK.tailUp : DEEPSEEK.tailSway,
        up ? DEEPSEEK.bodyHop : DEEPSEEK.bodyStand,
        up ? DEEPSEEK.finCheer : DEEPSEEK.finFlap,
        offsetLayer(mood === "celebrate" ? EYES_BASE.happy : EYES_BASE.open, baseEyeDy + dy)
      );
      pushHat(dy);
      if (mood === "celebrate" || (mood === "hop" && !hasTopHat)) layers.push(offsetLayer(spout, dy));
    } else if (mood === "walk") {
      const step = t % 4 < 2;
      const dy = step ? 0 : 1;
      layers.push(
        SHADOW_W12,
        step ? DEEPSEEK.tailUp : DEEPSEEK.tailSway,
        offsetLayer(DEEPSEEK.bodyStand, dy),
        step ? DEEPSEEK.finFlap : DEEPSEEK.finIdle,
        offsetLayer(EYES_BASE.right, baseEyeDy + dy)
      );
      pushHat(dy);
    } else if (mood === "focus") {
      const breathe = t % 20 === 0 ? 1 : 0;
      const blink = t % 38 === 0;
      layers.push(
        SHADOW_W12,
        t % 16 < 8 ? DEEPSEEK.tailSway : DEEPSEEK.tailCurl,
        offsetLayer(DEEPSEEK.bodyStand, breathe),
        DEEPSEEK.finIdle,
        offsetLayer(blink ? EYES_BASE.blink : EYES_BASE.open, baseEyeDy + breathe)
      );
      pushHat(breathe);
      if (t % 28 < 8) layers.push(spout);
    } else {
      const spouting = cycle >= 10 && cycle <= 16;
      layers.push(
        SHADOW_W12,
        cycle % 16 < 8 ? DEEPSEEK.tailUp : DEEPSEEK.tailSway,
        DEEPSEEK.bodyStand,
        spouting ? DEEPSEEK.finFlap : DEEPSEEK.finIdle,
        offsetLayer(idleEye, baseEyeDy)
      );
      pushHat(0);
      if (spouting && !hasTopHat) layers.push(spout);
    }
    return layers;
  }

  if (species === "cat") {
    if (mood === "happy") {
      layers.push(
        SHADOW_W14,
        CAT.tailLoaf,
        CAT.bodyLoaf,
        offsetLayer(EYES_BASE.happy, 3)
      );
      if (!hasTopHat) layers.push(CAT.earsLoaf);
      pushHat(2);
      layers.push(offsetLayer(SYMBOLS.heart, t % 6 < 3 ? 0 : -1));
    } else if (mood === "celebrate" || isJumpPose) {
      const up = mood === "hop" ? true : t % 4 < 2;
      const dy = up ? -1 : 0;
      layers.push(
        ...(airborne ? [] : [SHADOW_W10]),
        up ? CLAWD.legsHop : CLAWD.legsStand,
        up ? CAT.tailUp : CAT.tailSway,
        up ? CAT.bodyHop : CAT.bodyStand,
        up ? CAT.pawsCheer : CAT.pawsWaveR,
        offsetLayer(mood === "celebrate" ? EYES_BASE.happy : EYES_BASE.open, baseEyeDy + dy)
      );
      if (!hasTopHat) layers.push(offsetLayer(CAT.earsStand, dy));
      pushHat(dy);
      if (mood === "celebrate") {
        layers.push(offsetLayer(t % 4 < 2 ? SYMBOLS.spark : SYMBOLS.heart, up ? -1 : 0));
      }
    } else if (mood === "walk") {
      const step = t % 4 < 2;
      const dy = step ? 0 : 1;
      layers.push(
        SHADOW_W12,
        step ? CLAWD.legsWalkA : CLAWD.legsWalkB,
        step ? CAT.tailUp : CAT.tailSway,
        offsetLayer(CAT.bodyStand, dy),
        offsetLayer(EYES_BASE.right, baseEyeDy + dy)
      );
      if (!hasTopHat) layers.push(offsetLayer(CAT.earsStand, dy));
      pushHat(dy);
    } else if (mood === "focus") {
      const breathe = t % 20 === 0 ? 1 : 0;
      const blink = t % 38 === 0;
      layers.push(
        SHADOW_W12,
        CLAWD.legsStand,
        t % 16 < 8 ? CAT.tailSway : CAT.tailUp,
        offsetLayer(CAT.bodyStand, breathe),
        offsetLayer(blink ? EYES_BASE.blink : EYES_BASE.open, baseEyeDy + breathe)
      );
      if (!hasTopHat) layers.push(offsetLayer(CAT.earsStand, breathe));
      pushHat(breathe);
      if (t % 24 < 6) layers.push({ ...SYMBOLS.spark, ox: 12, oy: -5 });
    } else {
      const twitch = cycle === 8 || cycle === 9;
      layers.push(
        SHADOW_W12,
        CLAWD.legsStand,
        cycle % 14 < 7 ? CAT.tailUp : CAT.tailSway,
        CAT.bodyStand,
        offsetLayer(idleEye, baseEyeDy)
      );
      if (!hasTopHat) layers.push(twitch ? CAT.earsTwitch : CAT.earsStand);
      pushHat(0);
    }
    return layers;
  }

  // Dragon
  const flame = t % 4 < 2 ? SYMBOLS.dragonFlame0 : SYMBOLS.dragonFlame1;
  if (mood === "happy") {
    layers.push(
      SHADOW_W14,
      DRAGON.legsCrouch,
      DRAGON.tailSway,
      DRAGON.bodySquash,
      offsetLayer(DRAGON.wingsCheer, 2),
      offsetLayer(EYES_BASE.happy, 3)
    );
    if (!hasTopHat) layers.push(DRAGON.hornsSquash);
    pushHat(2);
    layers.push(offsetLayer(SYMBOLS.heart, t % 6 < 3 ? 0 : -1));
  } else if (mood === "celebrate" || isJumpPose) {
    const up = mood === "hop" ? true : t % 4 < 2;
    const dy = up ? -1 : 0;
    layers.push(
      ...(airborne ? [] : [SHADOW_W10]),
      up ? DRAGON.legsHop : DRAGON.legsStand,
      up ? DRAGON.tailUp : DRAGON.tailSway,
      up ? DRAGON.bodyHop : DRAGON.bodyStand,
      up ? DRAGON.wingsUp : DRAGON.wingsCheer,
      offsetLayer(mood === "celebrate" ? EYES_BASE.happy : EYES_BASE.open, baseEyeDy + dy),
      ...(mood === "celebrate" ? [offsetLayer(flame, dy)] : [])
    );
    if (!hasTopHat) layers.push(up ? DRAGON.hornsHop : DRAGON.hornsStand);
    pushHat(dy);
    if (mood === "celebrate") layers.push(offsetLayer(SYMBOLS.spark, up ? -1 : 0));
  } else if (mood === "walk") {
    const step = t % 4 < 2;
    const dy = step ? 0 : 1;
    layers.push(
      SHADOW_W12,
      step ? DRAGON.legsWalkA : DRAGON.legsWalkB,
      step ? DRAGON.tailUp : DRAGON.tailSway,
      offsetLayer(DRAGON.bodyStand, dy),
      step ? DRAGON.wingsCheer : DRAGON.wingsIdle,
      offsetLayer(EYES_BASE.right, baseEyeDy + dy)
    );
    if (!hasTopHat) layers.push(offsetLayer(DRAGON.hornsStand, dy));
    pushHat(dy);
  } else if (mood === "focus") {
    const breathe = t % 20 === 0 ? 1 : 0;
    const blink = t % 38 === 0;
    layers.push(
      SHADOW_W12,
      DRAGON.legsStand,
      t % 16 < 8 ? DRAGON.tailUp : DRAGON.tailSway,
      offsetLayer(DRAGON.bodyStand, breathe),
      offsetLayer(DRAGON.wingsIdle, breathe),
      offsetLayer(blink ? EYES_BASE.blink : EYES_BASE.open, baseEyeDy + breathe)
    );
    if (!hasTopHat) layers.push(offsetLayer(DRAGON.hornsStand, breathe));
    pushHat(breathe);
    if (t % 24 < 6) layers.push({ ...SYMBOLS.spark, ox: 12, oy: -5 });
  } else {
    const flap = cycle >= 10 && cycle <= 15;
    layers.push(
      SHADOW_W12,
      DRAGON.legsStand,
      cycle % 16 < 8 ? DRAGON.tailUp : DRAGON.tailSway,
      DRAGON.bodyStand,
      flap ? DRAGON.wingsCheer : DRAGON.wingsIdle,
      offsetLayer(idleEye, baseEyeDy)
    );
    if (!hasTopHat) layers.push(DRAGON.hornsStand);
    pushHat(0);
  }
  return layers;
}

/**
 * Animated pixel cartoon dust cloud when two pets playfully scuffle inside the Pomodoro clock!
 */
export function buildFightCloudLayers(
  tick: number,
  accentA: string,
  accentB: string
): { layers: PixelLayer[]; palette: Record<string, string> } {
  const frame = tick % 4;
  const cloudA: PixelLayer = {
    ox: 0,
    oy: 0,
    rows: [
      "....cccc......",
      "..ccwwwwcc....",
      ".cwwwwwwwwcc..",
      "cwwawwwwwwbwc.",
      "cwwwwywwwwwwc.",
      "cwwwwwyywwwwc.",
      ".cwwbwwwwawwc.",
      "..ccwwwwwwcc..",
      "....cccccc....",
    ],
  };
  const cloudB: PixelLayer = {
    ox: 0,
    oy: 0,
    rows: [
      ".....cccc.....",
      "...ccwwwwcc...",
      ".ccwwwwwwwwc..",
      "cwwbwwwwwwawc.",
      "cwwwwrwwwwwwc.",
      "cwwwywwwywwwc.",
      ".cwwawwwwbwc..",
      "..ccwwwwwwc...",
      "....cccccc....",
    ],
  };
  const sparkPos: PixelLayer =
    frame === 0
      ? { ox: -1, oy: -2, rows: [".y.", "yyy", ".y."] }
      : frame === 1
        ? { ox: 12, oy: -2, rows: [".r.r.", "rr.rr", ".r.r."] }
        : frame === 2
          ? { ox: 11, oy: 7, rows: [".y.", "yyy", ".y."] }
          : { ox: -1, oy: 6, rows: [".r.r.", "rr.rr", ".r.r."] };

  return {
    layers: [
      { ox: 2, oy: 9, rows: ["hhhhhhhhhh"] },
      frame % 2 === 0 ? cloudA : cloudB,
      sparkPos,
    ],
    palette: {
      w: "#F8FAFC",
      c: "#CBD5E1",
      r: "#FF4D6D",
      y: "#FBBF24",
      a: accentA,
      b: accentB,
      h: "rgba(20, 20, 19, 0.22)",
    },
  };
}

// ============================================================================
// Miniature Chibi Pixel Sprites (~12x6 compact grammar) for Pomodoro Clock Dial
// ============================================================================

const MINI_EYES: Record<string, PixelLayer> = {
  open: { ox: 3, oy: 1, rows: ["o....o"] },
  left: { ox: 2, oy: 1, rows: ["o....o"] },
  right: { ox: 4, oy: 1, rows: ["o....o"] },
  blink: { ox: 3, oy: 1, rows: ["s....s"] },
  happy: { ox: 3, oy: 1, rows: ["o....o"] },
  angry: { ox: 2, oy: 1, rows: ["oo..oo"] },
  cry: { ox: 3, oy: 2, rows: ["o....o"] },
  sleep: { ox: 3, oy: 2, rows: ["o....o"] },
};

const MINI_SYMBOLS: Record<string, PixelLayer> = {
  heart: { ox: 4, oy: -4, rows: ["r.r", "rrr", ".r."] },
  vein: { ox: 8, oy: -4, rows: ["r.r", ".r.", "r.r"] },
  spark: { ox: 5, oy: -4, rows: [".y.", "yyy", ".y."] },
  bulb: { ox: 4, oy: -5, rows: [".Y.", "YVY", ".g."] },
  sweat: { ox: 10, oy: -2, rows: ["C", "A"] },
  tearsA: { ox: 3, oy: 3, rows: ["C....C", "A....A"] },
  tearsB: { ox: 3, oy: 3, rows: ["A....A", ".C..C."] },
  zzzA: { ox: 8, oy: -3, rows: ["kk", ".k", "kk"] },
  zzzB: { ox: 9, oy: -4, rows: ["kk", ".k", "kk"] },
  spoutA: { ox: 4, oy: -2, rows: ["A..A", ".CC."] },
  spoutB: { ox: 3, oy: -3, rows: ["A....A", ".C..C.", "..AA.."] },
  coffeeA: { ox: 9, oy: 0, rows: [".k.", "ccc", "cnc", ".c."] },
  coffeeB: { ox: 9, oy: 0, rows: ["k..", "ccc", "cnc", ".c."] },
  waterA: { ox: 9, oy: 0, rows: ["bCb", "bAb", "bCb", ".b."] },
  waterB: { ox: 9, oy: 0, rows: ["bEb", "bCb", "bAb", ".b."] },
};

/**
 * Anthropomorphic miniature pixel furniture for the Pomodoro Clock Dial:
 * - Study Desk with glowing animated laptop screen (flashes fast when a pet works!)
 * - Cozy Side Table with steaming coffee mug & cool water glass
 */
export function buildClockFurnitureLayers(
  kind: "desk" | "tea_table",
  tick: number,
  active = false
): { layers: PixelLayer[]; palette: Record<string, string> } {
  if (kind === "desk") {
    const fast = active ? tick % 4 < 2 : tick % 14 < 7;
    const screenRow1 = active
      ? fast
        ? "..gNCEg.."
        : "..gCEEg.."
      : "..gCAAg..";
    const screenRow2 = active
      ? fast
        ? "..gENNg.."
        : "..gNCNg.."
      : "..gAEEg..";
    const glowSpark: PixelLayer | null =
      active && tick % 6 < 3 ? { ox: 4, oy: -2, rows: [".y.", "yyy"] } : null;
    const desk: PixelLayer = {
      ox: 0,
      oy: 0,
      rows: [
        "..ggggg..",
        screenRow1,
        screenRow2,
        ".ggggggg.",
        "nnnnnnnnn",
        "nn.....nn",
        "n.......n",
        "l.......l",
      ],
    };
    return {
      layers: [
        { ox: 0, oy: 8, rows: [".hhhhhhh."] },
        desk,
        ...(glowSpark ? [glowSpark] : []),
      ],
      palette: {
        g: "#475569",
        C: "#38BDF8",
        A: "#60A5FA",
        E: "#E0F2FE",
        N: "#6EE7B7",
        n: "#9C6B43",
        l: "#6B472B",
        y: "#FBBF24",
        h: "rgba(20, 20, 19, 0.20)",
      },
    };
  }

  // Cozy pixel coffee & water side table
  const steam = tick % 10 < 5 ? ".k....." : "..k....";
  const table: PixelLayer = {
    ox: 0,
    oy: 0,
    rows: [
      steam,
      "ccc.bCb",
      "cnc.bAb",
      "nnnnnnn",
      ".n...n.",
      ".l...l.",
    ],
  };
  return {
    layers: [{ ox: 0, oy: 6, rows: [".hhhhh."] }, table],
    palette: {
      k: "#CBD5E1",
      c: "#F8F3E6",
      n: "#9C6B43",
      l: "#6B472B",
      b: "#E0F2FE",
      C: "#38BDF8",
      A: "#60A5FA",
      h: "rgba(20, 20, 19, 0.20)",
    },
  };
}

/**
 * Compact chibi miniature sprite layers (12x6 footprint, origin centered at x=6, feet at y=6).
 * Designed specifically for the Pomodoro Clock Playground so 4-6 pets have ample room to run & hop!
 */
export function buildMiniPetFrameLayers(params: {
  species: PetSpecies;
  mood: PetMood;
  tick: number;
  airborne?: boolean;
}): PixelLayer[] {
  const { species, mood, tick: t, airborne = false } = params;
  const layers: PixelLayer[] = [];

  const isSquash = mood === "cry" || mood === "sleep" || mood === "happy";
  const isAngry = mood === "angry";
  const isWalk = mood === "walk";
  const isWork = mood === "work";
  const isSlide = mood === "slide";
  const isClimb = mood === "climb";
  const isSip = mood === "coffee" || mood === "water";
  const isHop = mood === "hop" || mood === "celebrate" || isSlide || airborne;

  const shakeX = isAngry ? (t % 2 === 0 ? -1 : 1) : 0;
  const step = t % 4 < 2;
  const climbAlt = t % 4 < 2;
  const workTap = t % 2 === 0;
  const bobY =
    mood === "cry"
      ? t % 4 < 2
        ? 0
        : 1
      : mood === "sleep"
        ? t % 16 < 8
          ? 0
          : 1
        : isWork
          ? workTap
            ? 0
            : 1
          : isClimb
            ? climbAlt
              ? 0
              : -1
            : isWalk
              ? step
                ? 0
                : 1
              : 0;

  const shift = (l: PixelLayer, dy = 0, dx = 0): PixelLayer => offsetLayer(l, dy + bobY, dx + shakeX);

  const cycle = t % 40;
  const idleEye =
    cycle === 18
      ? MINI_EYES.blink
      : cycle >= 26 && cycle <= 31
        ? MINI_EYES.left
        : cycle >= 33 && cycle <= 38
          ? MINI_EYES.right
          : MINI_EYES.open;

  if (species === "clawd") {
    const body: PixelLayer = isSquash
      ? { ox: 1, oy: 1, rows: [".ssssssss.", "##########", "#p######p#", ".########."] }
      : { ox: 2, oy: 0, rows: ["########", "########", "p######p", "########"] };
    const claws: PixelLayer =
      isHop || isAngry
        ? { ox: 0, oy: 0, rows: ["##........##", ".#........#."] }
        : { ox: 0, oy: 2, rows: ["##........##"] };
    const legs: PixelLayer = isSquash
      ? { ox: 2, oy: 5, rows: [".#.##.#."] }
      : isHop
        ? { ox: 3, oy: 4, rows: ["#.##.#"] }
        : isWalk
          ? step
            ? { ox: 2, oy: 4, rows: [".#.s.#.s"] }
            : { ox: 2, oy: 4, rows: [".s.#.s.#"] }
          : { ox: 2, oy: 4, rows: [".#.##.#."] };
    layers.push(shift(legs), shift(body), shift(claws));
  } else if (species === "gpt") {
    // Kawaii Mini GPT Sprout-Bot: twin-leaf mint sprout, soft rounded emerald body, rosy cheeks & pastel tummy!
    const ant: PixelLayer =
      t % 8 < 4
        ? { ox: 4, oy: -2, rows: ["q..N", ".TT."] }
        : { ox: 4, oy: -2, rows: ["N..q", ".qq."] };
    const body: PixelLayer = isSquash
      ? { ox: 1, oy: 1, rows: [".ssssssss.", "##########", "#p#UUUU#p#", ".########."] }
      : { ox: 2, oy: 0, rows: [".######.", "########", "p#UUUU#p", ".######."] };
    const pods: PixelLayer =
      isHop || isAngry
        ? { ox: 1, oy: 0, rows: ["q........q", "#........#"] }
        : { ox: 1, oy: 2, rows: ["#........#"] };
    const legs: PixelLayer = isWalk
      ? step
        ? { ox: 3, oy: 4, rows: ["#....s"] }
        : { ox: 3, oy: 4, rows: ["s....#"] }
      : { ox: 3, oy: 4, rows: ["#....#"] };
    layers.push(shift(legs), shift(body), shift(pods), shift(ant, isSquash ? 1 : 0));
  } else if (species === "gemini") {
    const hover = !isSquash && t % 10 < 5 ? -1 : 0;
    const crest: PixelLayer =
      t % 6 < 3
        ? { ox: 4, oy: -3, rows: [".C.", "CwC", ".K."] }
        : { ox: 4, oy: -3, rows: [".P.", "PwP", ".C."] };
    const body: PixelLayer = isSquash
      ? { ox: 1, oy: 1, rows: [".ssssssss.", "##########", "#pUUUUUUp#", "..UUUUUU.."] }
      : { ox: 2, oy: 0, rows: [".######.", "########", "pUUUUUUp", "..UUUU.."] };
    const wings: PixelLayer =
      isHop || isAngry
        ? { ox: 0, oy: 0, rows: ["CT........TC", ".X........X."] }
        : { ox: 1, oy: 2, rows: ["T........T"] };
    const feet: PixelLayer = { ox: 3, oy: 4, rows: ["q....q"] };
    layers.push(shift(feet, hover), shift(body, hover), shift(wings, hover), shift(crest, hover + (isSquash ? 1 : 0)));
  } else if (species === "deepseek") {
    const body: PixelLayer = isSquash
      ? { ox: 1, oy: 1, rows: [".ssssssss.", "##########", "#pUUUUUUp#", "..TTTTTT.."] }
      : { ox: 1, oy: 0, rows: [".########.", "##########", "#pUUUUUUp#", "..TTTTTT.."] };
    const tail: PixelLayer =
      t % 8 < 4
        ? { ox: 10, oy: 0, rows: [".#", "##", "#."] }
        : { ox: 10, oy: 1, rows: ["##", "#."] };
    const fin: PixelLayer = { ox: 0, oy: 2, rows: ["s"] };
    layers.push(shift(tail), shift(body), shift(fin));
    if ((isHop || mood === "happy" || (cycle >= 10 && cycle <= 16)) && mood !== "cry" && mood !== "sleep") {
      layers.push(shift(t % 6 < 3 ? MINI_SYMBOLS.spoutA : MINI_SYMBOLS.spoutB));
    }
  } else if (species === "cat") {
    const ears: PixelLayer =
      cycle === 8 ? { ox: 2, oy: -1, rows: ["......p#"] } : { ox: 2, oy: -1, rows: ["#p....p#"] };
    const body: PixelLayer = isSquash
      ? { ox: 1, oy: 1, rows: [".ssssssss.", "##########", "#p#UUUU#p#", ".########."] }
      : { ox: 2, oy: 0, rows: ["########", "########", "p#UUUU#p", ".######."] };
    const tail: PixelLayer =
      t % 10 < 5
        ? { ox: 10, oy: 1, rows: [".#", ".#", "#."] }
        : { ox: 10, oy: 2, rows: [".#", "##"] };
    const legs: PixelLayer = isSquash
      ? { ox: 3, oy: 5, rows: ["#....#"] }
      : isWalk
        ? step
          ? { ox: 3, oy: 4, rows: ["#....s"] }
          : { ox: 3, oy: 4, rows: ["s....#"] }
        : { ox: 3, oy: 4, rows: ["#....#"] };
    layers.push(shift(legs), shift(tail), shift(body), shift(ears, isSquash ? 1 : 0));
  } else {
    // Mini Aurora Dragon
    const horns: PixelLayer = { ox: 2, oy: -1, rows: ["T......T"] };
    const body: PixelLayer = isSquash
      ? { ox: 1, oy: 1, rows: [".ssssssss.", "##########", "#pUUUUUUp#", ".########."] }
      : { ox: 2, oy: 0, rows: [".######.", "########", "p#UUUU#p", ".######."] };
    const wings: PixelLayer =
      isHop || isAngry || (cycle >= 10 && cycle <= 15)
        ? { ox: 0, oy: 0, rows: ["Xq........qX", ".X........X."] }
        : { ox: 1, oy: 1, rows: ["X........X", "X........X"] };
    const tail: PixelLayer = { ox: 10, oy: 2, rows: [".T", "#."] };
    const legs: PixelLayer = isWalk
      ? step
        ? { ox: 3, oy: 4, rows: ["#....s"] }
        : { ox: 3, oy: 4, rows: ["s....#"] }
      : { ox: 3, oy: 4, rows: ["#....#"] };
    layers.push(shift(legs), shift(tail), shift(body), shift(wings), shift(horns, isSquash ? 1 : 0));
  }

  // Expressive mini eyes & mood symbols (including anthropomorphic work / coffee / water / slide!)
  const eyeDy = isSquash ? 1 : 0;
  if (mood === "angry") {
    layers.push(shift(MINI_EYES.angry, eyeDy), shift(MINI_SYMBOLS.vein, t % 4 < 2 ? 0 : -1));
  } else if (mood === "cry") {
    layers.push(
      shift(MINI_EYES.cry),
      shift(t % 4 < 2 ? MINI_SYMBOLS.tearsA : MINI_SYMBOLS.tearsB)
    );
  } else if (mood === "sleep") {
    layers.push(shift(MINI_EYES.sleep), shift(t % 12 < 6 ? MINI_SYMBOLS.zzzA : MINI_SYMBOLS.zzzB));
  } else if (isWork) {
    // Frantic focused coding/working at the pixel laptop!
    const typingPaws: PixelLayer = workTap
      ? { ox: 2, oy: 3, rows: ["s......s"] }
      : { ox: 3, oy: 3, rows: ["s....s"] };
    layers.push(shift(MINI_EYES.right, eyeDy), shift(typingPaws));
    if (t % 18 < 5) {
      layers.push(shift(MINI_SYMBOLS.bulb));
    } else if (t % 8 < 4) {
      layers.push(shift(MINI_SYMBOLS.sweat));
    }
  } else if (mood === "coffee") {
    layers.push(
      shift(t % 10 < 5 ? MINI_EYES.happy : MINI_EYES.blink, eyeDy),
      shift(t % 8 < 4 ? MINI_SYMBOLS.coffeeA : MINI_SYMBOLS.coffeeB)
    );
    if (t % 12 < 4) layers.push(shift(MINI_SYMBOLS.heart, -1));
  } else if (mood === "water") {
    layers.push(
      shift(t % 10 < 5 ? MINI_EYES.happy : MINI_EYES.open, eyeDy),
      shift(t % 8 < 4 ? MINI_SYMBOLS.waterA : MINI_SYMBOLS.waterB)
    );
    if (t % 10 < 4) layers.push(shift(MINI_SYMBOLS.spark, -1));
  } else if (isClimb) {
    // Alternating gripping claws/paws climbing uphill with determined eyes & effort sweat drop!
    const grip: PixelLayer = climbAlt
      ? { ox: 0, oy: 0, rows: ["s..........#", ".#........s."] }
      : { ox: 0, oy: 0, rows: ["#..........s", ".s........#."] };
    layers.push(shift(grip), shift(MINI_EYES.open, -1));
    if (t % 10 < 5) layers.push(shift(MINI_SYMBOLS.sweat));
  } else if (isSlide) {
    // Joyful wheee sliding down the clock hand!
    layers.push(shift(MINI_EYES.happy, eyeDy));
    if (t % 4 < 2) layers.push(shift(MINI_SYMBOLS.spark, -1));
  } else if (mood === "happy" || mood === "celebrate") {
    layers.push(shift(MINI_EYES.happy, eyeDy), shift(MINI_SYMBOLS.heart, t % 6 < 3 ? 0 : -1));
  } else if (mood === "walk" || isSip) {
    layers.push(shift(MINI_EYES.right, eyeDy));
  } else {
    layers.push(shift(idleEye, eyeDy));
  }

  return layers;
}

/**
 * Compact miniature cartoon brawl dust cloud matching chibi mini-pet scale!
 */
export function buildMiniFightCloudLayers(
  tick: number,
  accentA: string,
  accentB: string
): { layers: PixelLayer[]; palette: Record<string, string> } {
  const frame = tick % 4;
  const puffA: PixelLayer = {
    ox: 0,
    oy: 0,
    rows: [
      "..cccc....",
      ".cwwwwcc..",
      "cwawwwwbwc",
      "cwwwywwwwc",
      "cwbwwwwawc",
      ".cwwwwwwc.",
      "..cccccc..",
    ],
  };
  const puffB: PixelLayer = {
    ox: 0,
    oy: 0,
    rows: [
      "...cccc...",
      ".ccwwwwc..",
      "cwbwwwwawc",
      "cwwwrwwwwc",
      "cwawwwwbwc",
      ".cwwwwwwc.",
      "..cccccc..",
    ],
  };
  const fx: PixelLayer =
    frame === 0
      ? { ox: -1, oy: -2, rows: [".y.", "yyy", ".y."] }
      : frame === 1
        ? { ox: 8, oy: -2, rows: ["r.r", ".r.", "r.r"] }
        : frame === 2
          ? { ox: 8, oy: 5, rows: [".y.", "yyy", ".y."] }
          : { ox: -1, oy: 5, rows: ["r.r", ".r.", "r.r"] };

  return {
    layers: [frame % 2 === 0 ? puffA : puffB, fx],
    palette: {
      w: "#F8FAFC",
      c: "#CBD5E1",
      r: "#FF4D6D",
      y: "#FBBF24",
      a: accentA,
      b: accentB,
    },
  };
}

/**
 * Crisp run-length-batched pixel canvas renderer shared by Desk Pet & Pomodoro Clock Playground.
 */
export function drawPixelLayers(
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
