import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";
import type { DomainColor, GoalLevel, GoalStatus } from "@shared/index";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export const DOMAIN_COLOR_STYLES: Record<
  DomainColor,
  { badge: string; dot: string; border: string; label: string }
> = {
  teal: {
    badge: "bg-teal-500/10 text-teal-700 dark:text-teal-300 border-teal-500/25",
    dot: "bg-teal-600 dark:bg-teal-400",
    border: "border-l-teal-600 dark:border-l-teal-400",
    label: "医学青",
  },
  blue: {
    badge: "bg-blue-500/10 text-blue-700 dark:text-blue-300 border-blue-500/25",
    dot: "bg-blue-600 dark:bg-blue-400",
    border: "border-l-blue-600 dark:border-l-blue-400",
    label: "科研蓝",
  },
  indigo: {
    badge: "bg-indigo-500/10 text-indigo-700 dark:text-indigo-300 border-indigo-500/25",
    dot: "bg-indigo-600 dark:bg-indigo-400",
    border: "border-l-indigo-600 dark:border-l-indigo-400",
    label: "数据靛",
  },
  amber: {
    badge: "bg-amber-500/10 text-amber-700 dark:text-amber-300 border-amber-500/25",
    dot: "bg-amber-500 dark:bg-amber-400",
    border: "border-l-amber-500 dark:border-l-amber-400",
    label: "英语琥珀",
  },
  emerald: {
    badge: "bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border-emerald-500/25",
    dot: "bg-emerald-600 dark:bg-emerald-400",
    border: "border-l-emerald-600 dark:border-l-emerald-400",
    label: "健康绿",
  },
  rose: {
    badge: "bg-rose-500/10 text-rose-700 dark:text-rose-300 border-rose-500/25",
    dot: "bg-rose-600 dark:bg-rose-400",
    border: "border-l-rose-600 dark:border-l-rose-400",
    label: "创作玫",
  },
  slate: {
    badge: "bg-slate-500/10 text-slate-700 dark:text-slate-300 border-slate-500/25",
    dot: "bg-slate-500 dark:bg-slate-400",
    border: "border-l-slate-500 dark:border-l-slate-400",
    label: "中性灰",
  },
};

export const GOAL_LEVEL_BADGE_STYLES: Record<GoalLevel, string> = {
  long_term: "bg-purple-500/10 text-purple-700 dark:text-purple-300 border-purple-500/25",
  year: "bg-blue-500/10 text-blue-700 dark:text-blue-300 border-blue-500/25",
  semester: "bg-teal-500/10 text-teal-700 dark:text-teal-300 border-teal-500/25",
  quarter: "bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border-emerald-500/25",
  month: "bg-amber-500/10 text-amber-700 dark:text-amber-300 border-amber-500/25",
  week: "bg-orange-500/10 text-orange-700 dark:text-orange-300 border-orange-500/25",
  day: "bg-rose-500/10 text-rose-700 dark:text-rose-300 border-rose-500/25",
};

export const GOAL_STATUS_BADGE_STYLES: Record<GoalStatus, string> = {
  active: "bg-teal-500/10 text-teal-700 dark:text-teal-300 border-teal-500/25",
  paused: "bg-amber-500/10 text-amber-700 dark:text-amber-300 border-amber-500/25",
  completed: "bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border-emerald-500/25",
  archived: "bg-slate-500/10 text-slate-600 dark:text-slate-300 border-slate-500/25",
  dropped: "bg-rose-500/10 text-rose-700 dark:text-rose-300 border-rose-500/25",
};

export function formatMinutesToHours(minutes: number): string {
  const hrs = minutes / 60;
  return Number.isInteger(hrs) ? `${hrs} 小时` : `${hrs.toFixed(1)} 小时`;
}

export function formatWeeklyCapacity(weekdayMins: number, weekendMins: number): string {
  const totalMins = weekdayMins * 5 + weekendMins * 2;
  return formatMinutesToHours(totalMins);
}

export function flattenGoalTree<T extends { children: T[] }>(nodes: T[]): T[] {
  const out: T[] = [];
  const walk = (list: T[]) => {
    for (const node of list) {
      out.push(node);
      if (node.children?.length) walk(node.children);
    }
  };
  walk(nodes);
  return out;
}
