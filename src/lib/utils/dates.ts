import { addDays, endOfMonth, endOfWeek, format, formatDistanceToNow, parseISO, startOfDay, startOfMonth, startOfWeek, subDays } from "date-fns";

export const isoDate = (d: Date) => format(d, "yyyy-MM-dd");
export const today = () => isoDate(new Date());
export const timeZone = () => Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
export const showDate = (d: string | null | undefined) => (d ? format(parseISO(d), "d MMM yyyy") : "No date");
export const shortDate = (d: string) => format(parseISO(d), "d MMM");
export const showDateTime = (d: string | null | undefined) => (d ? format(parseISO(d), "d MMM yyyy, HH:mm") : "Never");
export const ago = (d: string | null | undefined) => (d ? formatDistanceToNow(parseISO(d), { addSuffix: true }) : "Never");
/** The days a task was started and completed. Tasks have no deadlines. */
export const taskDays = (t: { start_date: string | null; created_at: string; completed_at: string | null }) =>
  ({ start: t.start_date ?? isoDate(parseISO(t.created_at)), end: t.completed_at ? isoDate(parseISO(t.completed_at)) : null });

export type Period = "today" | "week" | "month" | "30d" | "custom";
export const PERIODS: { value: Period; label: string }[] = [
  { value: "today", label: "Today" }, { value: "week", label: "This week" }, { value: "month", label: "This month" },
  { value: "30d", label: "Last 30 days" }, { value: "custom", label: "Custom range" },
];

/** First and last day (both inclusive) of a period. Weeks start on Monday, matching the database reports. */
export function periodDays(period: Period, from: string, to: string): { from: string; to: string } {
  const now = new Date();
  if (period === "today") return { from: today(), to: today() };
  if (period === "week") return { from: isoDate(startOfWeek(now, { weekStartsOn: 1 })), to: isoDate(endOfWeek(now, { weekStartsOn: 1 })) };
  if (period === "month") return { from: isoDate(startOfMonth(now)), to: isoDate(endOfMonth(now)) };
  if (period === "30d") return { from: isoDate(subDays(now, 29)), to: today() };
  return from <= to ? { from, to } : { from: to, to: from };
}

/** Arguments shared by the reporting functions. The end is exclusive: the start of the following day. */
export function rangeArgs(days: { from: string; to: string }) {
  return {
    p_from: startOfDay(parseISO(days.from)).toISOString(),
    p_to: startOfDay(addDays(parseISO(days.to), 1)).toISOString(),
    p_tz: timeZone(),
    p_today: today(),
  };
}
