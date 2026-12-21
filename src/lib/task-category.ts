import type { GoalTreeNode, LearningDomain } from "@shared/index";

export const DAILY_TASK_CATEGORIES = ["学习", "工作", "科研", "项目", "生活"] as const;

export type DailyTaskCategory = (typeof DAILY_TASK_CATEGORIES)[number];

export const DAILY_CATEGORY_STYLES: Record<
  DailyTaskCategory,
  { badge: string; dot: string }
> = {
  学习: {
    badge: "bg-teal-500/10 text-teal-700 dark:text-teal-300 border-teal-500/25",
    dot: "bg-teal-600 dark:bg-teal-400",
  },
  工作: {
    badge: "bg-blue-500/10 text-blue-700 dark:text-blue-300 border-blue-500/25",
    dot: "bg-blue-600 dark:bg-blue-400",
  },
  科研: {
    badge: "bg-indigo-500/10 text-indigo-700 dark:text-indigo-300 border-indigo-500/25",
    dot: "bg-indigo-600 dark:bg-indigo-400",
  },
  项目: {
    badge: "bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border-emerald-500/25",
    dot: "bg-emerald-600 dark:bg-emerald-400",
  },
  生活: {
    badge: "bg-amber-500/10 text-amber-700 dark:text-amber-300 border-amber-500/25",
    dot: "bg-amber-500 dark:bg-amber-400",
  },
};

// Matches "[分类:学习]" or "[分类:学习|60m]" or "[分类:学习|60m|10:00]"
const META_TAG_REGEX =
  /^\[分类:(学习|工作|科研|项目|生活)(?:\|(\d+)m)?(?:\|([0-2]\d:[0-5]\d))?\]\s*/;

export interface ParsedTaskMeta {
  category: DailyTaskCategory;
  durationMin: number;
  fixedStart: string | null; // "HH:MM" if pinned, else null (auto-slot into free time)
  cleanOutcome: string;
}

export function parseTaskCategory(
  goal: Pick<GoalTreeNode, "expectedOutcome" | "title">,
  domainName?: string
): ParsedTaskMeta {
  const raw = goal.expectedOutcome ?? "";
  const match = raw.match(META_TAG_REGEX);
  if (match) {
    return {
      category: match[1] as DailyTaskCategory,
      durationMin: match[2] ? Math.max(15, Math.min(360, Number(match[2]))) : 60,
      fixedStart: match[3] ?? null,
      cleanOutcome: raw.replace(META_TAG_REGEX, "").trim(),
    };
  }

  const hint = `${domainName ?? ""} ${goal.title}`.toLowerCase();
  let category: DailyTaskCategory = "学习";
  if (/科研|论文|统计|方差|文献|实验|r\s|spss/.test(hint)) category = "科研";
  else if (/项目|learnos|大健康|开发|原型|科普/.test(hint)) category = "项目";
  else if (/工作|周报|会议|汇报|实习|临床值班/.test(hint)) category = "工作";
  else if (/跑步|运动|健身|睡眠|生活|休息/.test(hint)) category = "生活";

  return {
    category,
    durationMin: 60,
    fixedStart: null,
    cleanOutcome: raw,
  };
}

export function encodeTaskCategory(
  category: DailyTaskCategory,
  cleanOutcome = "",
  durationMin = 60,
  fixedStart?: string | null
): string {
  const trimmed = cleanOutcome.replace(META_TAG_REGEX, "").trim();
  const slotPart = fixedStart ? `|${fixedStart}` : "";
  const tag = `[分类:${category}|${durationMin}m${slotPart}]`;
  return trimmed ? `${tag} ${trimmed}` : tag;
}

export function pickDomainForCategory(
  category: DailyTaskCategory,
  domains: LearningDomain[]
): string {
  if (!domains.length) return "";
  const active = domains.filter((d) => d.isActive);
  const pool = active.length ? active : domains;

  const findBy = (pattern: RegExp) => pool.find((d) => pattern.test(d.name));
  if (category === "科研") return (findBy(/科研|论文/) ?? pool[0]).id;
  if (category === "项目") return (findBy(/项目|大健康|科普/) ?? pool[0]).id;
  if (category === "学习") return (findBy(/医学基础|英语|人工智能|学习/) ?? pool[0]).id;
  return pool[0].id;
}
