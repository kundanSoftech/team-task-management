"use client";

import { addDays, addMonths, addWeeks, eachDayOfInterval, endOfMonth, endOfWeek, format, isSameMonth, startOfDay, startOfMonth, startOfWeek } from "date-fns";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { useState } from "react";
import { Failed, Panel, Pill } from "@/components/shared";
import { Button } from "@/components/ui/button";
import { TASK_STATUS, TONE_CLASS } from "@/config/constants";
import { useParamState, usePreference } from "@/hooks/use-params";
import { useQuery } from "@/hooks/use-query";
import { cn } from "@/lib/utils";
import { isoDate, taskDays, today } from "@/lib/utils/dates";
import type { Task } from "@/types";
import { loadTasks, type TaskFilters, taskKey, taskQuery } from "./data";

const WEEK = { weekStartsOn: 1 } as const;
type Mode = "month" | "week" | "day";

export function TaskCalendar({ orgId, filters }: { orgId: string; filters: TaskFilters }) {
  const { openTask } = useParamState();
  const [saved, setMode] = usePreference("calendar-mode", "month");
  const mode = saved as Mode;
  const [cursor, setCursor] = useState(new Date());
  const [first, last] = mode === "month" ? [startOfWeek(startOfMonth(cursor), WEEK), endOfWeek(endOfMonth(cursor), WEEK)]
    : mode === "week" ? [startOfWeek(cursor, WEEK), endOfWeek(cursor, WEEK)] : [cursor, cursor];
  const [s, e] = [isoDate(first), isoDate(last)];
  const key = `${orgId}:${JSON.stringify(filters)}`;
  const query = useQuery(orgId ? `calendar:${key}:${s}:${e}` : null, () => loadTasks(taskQuery(orgId, filters)
    .or(`and(start_date.gte.${s},start_date.lte.${e}),and(completed_at.gte."${startOfDay(first).toISOString()}",completed_at.lt."${startOfDay(addDays(last, 1)).toISOString()}")`)
    .order("start_date").limit(500)));
  const tasks = query.data?.tasks ?? [];
  // A task appears on the day it started and on the day it was completed.
  const on = (day: string) => tasks.filter((t) => { const { start, end } = taskDays(t); return start === day || end === day; });
  const step = (n: number) => setCursor(mode === "month" ? addMonths(cursor, n) : mode === "week" ? addWeeks(cursor, n) : addDays(cursor, n));
  const days = eachDayOfInterval({ start: first, end: last });
  const heading = mode === "month" ? format(cursor, "MMMM yyyy") : mode === "week" ? `${format(first, "d MMM")} to ${format(last, "d MMM yyyy")}` : format(cursor, "EEEE, d MMMM yyyy");

  const chip = (t: Task, day: string) => (
    <button key={t.id} type="button" onClick={() => openTask(t.id)} title={`${taskKey(t)} ${t.title} (${TASK_STATUS[t.status].label})`}
      className={cn("block w-full truncate rounded px-1.5 py-0.5 text-left text-xs outline-none focus-visible:ring-2 focus-visible:ring-ring", TONE_CLASS[TASK_STATUS[t.status].tone], taskDays(t).end === day && "line-through")}>
      {t.title}{taskDays(t).end === day && <span className="font-semibold"> (completed)</span>}
    </button>
  );

  return (
    <div className="min-w-0">
        <div className="mb-3 flex flex-wrap items-center gap-2">
          <Button variant="outline" size="icon" aria-label={`Previous ${mode}`} onClick={() => step(-1)}><ChevronLeft /></Button>
          <Button variant="outline" size="icon" aria-label={`Next ${mode}`} onClick={() => step(1)}><ChevronRight /></Button>
          <Button variant="outline" onClick={() => setCursor(new Date())}>Today</Button>
          <h2 aria-live="polite" className="text-lg font-semibold">{heading}</h2>
          <div role="group" aria-label="Calendar range" className="ml-auto flex rounded-lg border bg-card p-0.5">
            {(["month", "week", "day"] as const).map((m) => <Button key={m} size="sm" variant={mode === m ? "secondary" : "ghost"} aria-pressed={mode === m} onClick={() => setMode(m)} className="capitalize">{m}</Button>)}
          </div>
        </div>
        {query.error ? <Failed message={query.error} /> : mode === "day" ? (
          <Panel>
            {on(s).length ? <ul className="divide-y">{on(s).map((t) => (
              <li key={t.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5"><button type="button" onClick={() => openTask(t.id)} className="text-left font-medium hover:underline">{t.title}</button><span className="flex gap-2"><Pill kind="priority" value={t.priority} /><Pill kind="task" value={t.status} /></span></li>))}</ul>
              : <p className="py-8 text-center text-sm text-muted-foreground">{query.loading ? "Loading" : "No tasks started or completed on this day"}</p>}
          </Panel>
        ) : (
          <div className="overflow-x-auto rounded-xl border bg-card">
            <div className="grid min-w-160 grid-cols-7">
              {days.slice(0, 7).map((d) => <div key={d.getDay()} className="border-b px-2 py-1.5 text-xs font-medium text-muted-foreground">{format(d, "EEE")}</div>)}
              {days.map((d) => {
                const day = isoDate(d), items = on(day), max = mode === "month" ? 3 : 20;
                return (
                  <div key={day} className={cn("min-w-0 space-y-1 border-r border-b p-1.5 [&:nth-child(7n)]:border-r-0", mode === "month" ? "min-h-26" : "min-h-80", mode === "month" && !isSameMonth(d, cursor) && "bg-muted/50 text-muted-foreground")}>
                    <button type="button" aria-label={format(d, "d MMMM yyyy")} onClick={() => { setCursor(d); setMode("day"); }} className={cn("flex size-6 items-center justify-center rounded-full text-xs tabular-nums hover:bg-accent", day === today() && "bg-primary font-semibold text-primary-foreground hover:bg-primary")}>{format(d, "d")}</button>
                    {items.slice(0, max).map((t) => chip(t, day))}
                    {items.length > max && <button type="button" className="px-1.5 text-xs text-muted-foreground hover:underline" onClick={() => { setCursor(d); setMode("day"); }}>{items.length - max} more</button>}
                  </div>
                );
              })}
            </div>
          </div>
        )}
    </div>
  );
}
