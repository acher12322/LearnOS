import { z } from "zod";

export const isoDay = z.string().date().refine((day) => !day.startsWith("0000"));
export const shanghaiOffset = 8 * 60 * 60 * 1000;
export function localClock(now = Date.now()) {
  const iso = new Date(now + shanghaiOffset).toISOString();
  return { day: iso.slice(0, 10), time: iso.slice(11, 16) };
}
export function shiftDay(day: string, offset: number) {
  return new Date(Date.parse(day + "T00:00:00Z") + offset * 86_400_000).toISOString().slice(0, 10);
}
