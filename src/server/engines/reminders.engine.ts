import type {
  BridgeReminderItem,
  BridgeRemindersResponse,
  CreateCourseSlotInput,
  DailyScheduleResponse,
} from "@shared/index";
import { fromMinutes, toMinutes } from "./scheduler.engine";

function escapeIcsText(text: string): string {
  return text
    .replace(/\\/g, "\\\\")
    .replace(/\n/g, "\\n")
    .replace(/,/g, "\\,")
    .replace(/;/g, "\\;");
}

function toIcsDateTime(dateIso: string, hhmm: string): string {
  const d = dateIso.replace(/-/g, "");
  const t = hhmm.replace(":", "") + "00";
  return `${d}T${t}`;
}

export function buildDailyReminders(
  schedule: DailyScheduleResponse,
  notifyBeforeMinutes: number,
  eveningReviewTime: string
): BridgeRemindersResponse {
  const reminders: BridgeReminderItem[] = [];

  for (const item of schedule.scheduledTasks) {
    if (item.task.status === "verified" || item.task.status === "dropped" || item.matchQuality === "overflow") continue;
    const startMin = toMinutes(item.startTime);
    const triggerMin = Math.max(0, startMin - notifyBeforeMinutes);
    const triggerTime = fromMinutes(triggerMin);
    const crit = item.task.acceptanceCriteria[0]
      ? `（验收：${item.task.acceptanceCriteria[0]}）`
      : "";
    reminders.push({
      triggerTime,
      title: `#${item.order} ${item.task.title}`,
      message: `${item.startTime}-${item.endTime} 开始第 ${item.order} 项：${item.task.title}${crit}`,
      kind: "task_start",
    });
  }

  reminders.push({
    triggerTime: eveningReviewTime,
    title: "LearnOS 每晚复盘与成果验收",
    message: `今日共排 ${schedule.scheduledTasks.length} 项任务，请核对完成情况并安排明日计划。`,
    kind: "evening_review",
  });

  reminders.sort((a, b) => a.triggerTime.localeCompare(b.triggerTime));

  // Build standard RFC 5545 VCALENDAR (.ics) for phone Calendar / Shortcuts / Personal Agent
  const nowStamp = new Date().toISOString().replace(/[-:]/g, "").slice(0, 15) + "Z";
  const events: string[] = [];

  for (const item of schedule.scheduledTasks) {
    if (item.matchQuality === "overflow") continue;
    const desc = [
      `LearnOS #${item.order} (${item.task.energyLevel === "deep" ? "深度专注" : "轻量任务"})`,
      item.task.acceptanceCriteria.length
        ? `验收标准：${item.task.acceptanceCriteria.join("；")}`
        : "",
    ]
      .filter(Boolean)
      .join("\n");

    events.push(
      [
        "BEGIN:VEVENT",
        `UID:learnos-task-${item.task.id}@learnos.local`,
        `DTSTAMP:${nowStamp}`,
        `DTSTART:${toIcsDateTime(schedule.date, item.startTime)}`,
        `DTEND:${toIcsDateTime(schedule.date, item.endTime)}`,
        `SUMMARY:${escapeIcsText(`#${item.order} ${item.task.title}`)}`,
        `DESCRIPTION:${escapeIcsText(desc)}`,
        "BEGIN:VALARM",
        `TRIGGER:-PT${Math.max(1, notifyBeforeMinutes)}M`,
        "ACTION:DISPLAY",
        `DESCRIPTION:${escapeIcsText(`即将开始：${item.task.title}`)}`,
        "END:VALARM",
        "END:VEVENT",
      ].join("\r\n")
    );
  }

  const icsContent = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//LearnOS//Personal Schedule Bridge//ZH",
    "CALSCALE:GREGORIAN",
    "X-WR-CALNAME:LearnOS 每日排期",
    ...events,
    "END:VCALENDAR",
    "",
  ].join("\r\n");

  return {
    date: schedule.date,
    generatedAt: new Date().toISOString(),
    reminders,
    icsContent,
  };
}

const DAY_NAME_MAP: Record<string, number> = {
  周一: 1,
  星期一: 1,
  周二: 2,
  星期二: 2,
  周三: 3,
  星期三: 3,
  周四: 4,
  星期四: 4,
  周五: 5,
  星期五: 5,
  周六: 6,
  星期六: 6,
  周日: 7,
  周天: 7,
  星期日: 7,
  MO: 1,
  TU: 2,
  WE: 3,
  TH: 4,
  FR: 5,
  SA: 6,
  SU: 7,
};

function padHHMM(raw: string): string {
  const [h, m] = raw.split(":");
  return `${String(Number(h)).padStart(2, "0")}:${String(Number(m)).padStart(2, "0")}`;
}

/**
 * Parses either an iCalendar (.ics) string or Chinese multi-line course text into normalized CreateCourseSlotInput[].
 */
export function parseCoursesFromContent(
  raw: string,
  semesterName = "当前学期"
): { mode: "parsed_ics" | "parsed_text"; items: CreateCourseSlotInput[] } {
  if (raw.includes("BEGIN:VEVENT")) {
    const blocks = raw.split("BEGIN:VEVENT").slice(1);
    const items: CreateCourseSlotInput[] = [];
    for (const blk of blocks) {
      const summary = blk.match(/SUMMARY[^:]*:([^\r\n]+)/)?.[1]?.trim();
      const dtStart = blk.match(/DTSTART[^:]*:(\d{8})T(\d{2})(\d{2})/) ;
      const dtEnd = blk.match(/DTEND[^:]*:(\d{8})T(\d{2})(\d{2})/);
      const location = blk.match(/LOCATION[^:]*:([^\r\n]+)/)?.[1]?.trim() ?? "";
      const byDay = blk.match(/BYDAY=([A-Z]{2})/)?.[1];
      if (!summary || !dtStart || !dtEnd) continue;

      let dayOfWeek = byDay ? DAY_NAME_MAP[byDay] : undefined;
      if (!dayOfWeek) {
        const y = Number(dtStart[1].slice(0, 4));
        const m = Number(dtStart[1].slice(4, 6));
        const d = Number(dtStart[1].slice(6, 8));
        const jsDay = new Date(y, m - 1, d).getDay();
        dayOfWeek = jsDay === 0 ? 7 : jsDay;
      }

      const startTime = `${dtStart[2]}:${dtStart[3]}`;
      const endTime = `${dtEnd[2]}:${dtEnd[3]}`;
      if (startTime < endTime) {
        items.push({
          semesterName,
          courseName: summary.slice(0, 120),
          dayOfWeek,
          startTime,
          endTime,
          weekParity: "all",
          startWeek: 1,
          endWeek: 20,
          location: location.slice(0, 120),
        });
      }
    }
    return { mode: "parsed_ics", items };
  }

  const lines = raw
    .split(/\r?\n+/)
    .map((l) => l.trim())
    .filter(Boolean);
  const items: CreateCourseSlotInput[] = [];

  for (const line of lines) {
    const dayMatch = line.match(/(周[一二三四五六日天]|星期[一二三四五六日])/);
    const timeMatch = line.match(/([0-2]?\d:[0-5]\d)\s*[-~至到]\s*([0-2]?\d:[0-5]\d)/);
    if (!dayMatch || !timeMatch) continue;

    const dayOfWeek = DAY_NAME_MAP[dayMatch[1]] ?? 1;
    const startTime = padHHMM(timeMatch[1]);
    const endTime = padHHMM(timeMatch[2]);
    if (startTime >= endTime) continue;

    const parity = /单周/.test(line) ? "odd" : /双周/.test(line) ? "even" : "all";
    const roomMatch = line.match(/[（(]([^()（）]{1,30})[)）]/);
    const location = roomMatch ? roomMatch[1].trim() : "";

    const courseName = line
      .replace(dayMatch[0], "")
      .replace(timeMatch[0], "")
      .replace(/单周|双周/g, "")
      .replace(roomMatch?.[0] ?? "", "")
      .replace(/[|｜,，:：]/g, " ")
      .trim();

    if (courseName) {
      items.push({
        semesterName,
        courseName: courseName.slice(0, 120),
        dayOfWeek,
        startTime,
        endTime,
        weekParity: parity,
        startWeek: 1,
        endWeek: 20,
        location: location.slice(0, 120),
      });
    }
  }

  return { mode: "parsed_text", items };
}

/**
 * Checks whether a URL is safe to fetch from the server (blocks localhost/private IPv4 & IPv6 SSRF).
 */
export function isSafePublicHttpUrl(rawUrl: string): boolean {
  try {
    const u = new URL(rawUrl);
    if (u.protocol !== "http:" && u.protocol !== "https:") return false;
    if (u.username || u.password) return false;
    const host = u.hostname.toLowerCase().replace(/^\[|\]$/g, "");
    if (!host) return false;
    // Block numeric/hex/octal single-integer IPv4 obfuscation (e.g. 2130706433, 0x7f000001)
    if (/^(0x[0-9a-f]+|\d+)$/i.test(host)) return false;
    const isIpv6 = host.includes(":");
    if (
      host === "localhost" ||
      host.endsWith(".localhost") ||
      host.endsWith(".local") ||
      host.endsWith(".internal") ||
      (isIpv6 &&
        (host === "::1" ||
          host === "::" ||
          host.startsWith("fc") ||
          host.startsWith("fd") ||
          host.startsWith("fe80:") ||
          host.startsWith("::ffff:"))) ||
      host.startsWith("0.") ||
      host.startsWith("127.") ||
      host.startsWith("10.") ||
      host.startsWith("192.168.") ||
      host.startsWith("169.254.") ||
      /^172\.(1[6-9]|2\d|3[0-1])\./.test(host) ||
      /^100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\./.test(host)
    ) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}
