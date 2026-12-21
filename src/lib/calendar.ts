export function formatIsoDate(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function getTodayIso(): string {
  return formatIsoDate(new Date());
}

export function shiftIsoDate(iso: string, offsetDays: number): string {
  const [y, m, d] = iso.split("-").map(Number);
  const dt = new Date(y, (m || 1) - 1, (d || 1) + offsetDays);
  return formatIsoDate(dt);
}

export function parseIsoParts(iso: string | null | undefined): {
  year: number;
  month: number; // 1-12
  day: number; // 1-31
} | null {
  if (!iso || !/^\d{4}-\d{2}-\d{2}$/.test(iso)) return null;
  const [year, month, day] = iso.split("-").map(Number);
  return { year, month, day };
}

export interface WeekBucket {
  weekIndex: number; // 1-based inside month
  label: string;
  startIso: string;
  endIso: string;
  days: Array<{
    iso: string;
    dayNum: number;
    weekdayIndex: number; // 1=Mon .. 7=Sun
    weekdayLabel: string;
  }>;
}

const WEEKDAY_LABELS = ["", "周一", "周二", "周三", "周四", "周五", "周六", "周日"];

/**
 * Splits a calendar month (1-12) into Monday-starting week buckets.
 */
export function getWeeksOfMonth(year: number, month: number): WeekBucket[] {
  const daysInMonth = new Date(year, month, 0).getDate();
  const weeks: WeekBucket[] = [];
  let currentDays: WeekBucket["days"] = [];

  for (let d = 1; d <= daysInMonth; d++) {
    const dt = new Date(year, month - 1, d);
    const jsDay = dt.getDay(); // 0=Sun..6=Sat
    const weekdayIndex = jsDay === 0 ? 7 : jsDay; // 1=Mon..7=Sun
    const iso = formatIsoDate(dt);

    if (weekdayIndex === 1 && currentDays.length > 0) {
      weeks.push(makeWeekBucket(weeks.length + 1, currentDays));
      currentDays = [];
    }

    currentDays.push({
      iso,
      dayNum: d,
      weekdayIndex,
      weekdayLabel: WEEKDAY_LABELS[weekdayIndex],
    });
  }

  if (currentDays.length > 0) {
    weeks.push(makeWeekBucket(weeks.length + 1, currentDays));
  }
  return weeks;
}

function makeWeekBucket(weekIndex: number, days: WeekBucket["days"]): WeekBucket {
  const startIso = days[0].iso;
  const endIso = days[days.length - 1].iso;
  const fmtShort = (s: string) => `${Number(s.slice(5, 7))}/${Number(s.slice(8, 10))}`;
  return {
    weekIndex,
    label: `第 ${weekIndex} 周 (${fmtShort(startIso)} - ${fmtShort(endIso)})`,
    startIso,
    endIso,
    days,
  };
}

/**
 * Returns the 7 Monday-to-Sunday dates containing the given ISO date.
 */
export function getCurrentWeekDays(anchorIso: string): Array<{
  iso: string;
  shortDate: string;
  weekdayLabel: string;
}> {
  const parts = parseIsoParts(anchorIso);
  const base = parts ? new Date(parts.year, parts.month - 1, parts.day) : new Date();
  const jsDay = base.getDay();
  const diffToMon = jsDay === 0 ? -6 : 1 - jsDay;
  const monday = new Date(base.getFullYear(), base.getMonth(), base.getDate() + diffToMon);

  return Array.from({ length: 7 }, (_, i) => {
    const dt = new Date(monday.getFullYear(), monday.getMonth(), monday.getDate() + i);
    const iso = formatIsoDate(dt);
    return {
      iso,
      shortDate: `${dt.getMonth() + 1}/${dt.getDate()}`,
      weekdayLabel: WEEKDAY_LABELS[i + 1],
    };
  });
}

export function formatChineseDate(iso: string): string {
  const p = parseIsoParts(iso);
  if (!p) return iso;
  const dt = new Date(p.year, p.month - 1, p.day);
  const wd = WEEKDAY_LABELS[dt.getDay() === 0 ? 7 : dt.getDay()];
  return `${p.month}月${p.day}日 · ${wd}`;
}
