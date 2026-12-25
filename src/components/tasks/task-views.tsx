"use client";

import { ArrowDown, ArrowUp, CalendarDays, Columns3, LayoutGrid, List, Search, X } from "lucide-react";
import { useEffect, useState } from "react";
import { useForms } from "@/components/forms";
import { Bar, Empty, Load, People, Pick, Pill } from "@/components/shared";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { options, PRIORITY, TASK_STATUS } from "@/config/constants";
import { useParamState, usePreference } from "@/hooks/use-params";
import { useQuery } from "@/hooks/use-query";
import { useMe, useMembers, useProjects } from "@/lib/permissions/auth";
import { must, supabase } from "@/lib/supabase/client";
import { cn } from "@/lib/utils";
import { isOverdue, shortDate, showDate } from "@/lib/utils/dates";
import type { Task } from "@/types";
import { FILTER_KEYS, loadTasks, type TaskFilters, taskKey, taskProgress, taskQuery } from "./data";
import { TaskBoard } from "./task-board";
import { TaskCalendar } from "./task-calendar";

const VIEWS = [{ value: "list", label: "List", icon: List }, { value: "grid", label: "Grid", icon: LayoutGrid }, { value: "board", label: "Board", icon: Columns3 }, { value: "calendar", label: "Calendar", icon: CalendarDays }];
const PAGE = 25;

export function DueDate({ task, compact }: { task: Pick<Task, "due_date" | "status">; compact?: boolean }) {
  const late = isOverdue(task);
  return <span className={cn("text-sm whitespace-nowrap tabular-nums", late ? "font-medium text-st-red" : "text-muted-foreground")}>{late && compact ? `Overdue ${shortDate(task.due_date!)}` : showDate(task.due_date)}{late && !compact && " (overdue)"}</span>;
}

/** Filter bar plus list, grid, board and calendar. `fixed` pins filters when embedded in a project or sprint. */
export function TaskViews({ fixed = {}, only }: { fixed?: TaskFilters; only?: "calendar" | "board" }) {
  const { orgId } = useMe();
  const params = useParamState();
  const [preferred, setPreferred] = usePreference("task-view", "list");
  const view = only ?? preferred;
  const filters: TaskFilters = { ...Object.fromEntries(FILTER_KEYS.map((k) => [k, params.get(k) ?? undefined])), ...fixed };
  const { projects } = useProjects();
  const { members, name } = useMembers();
  const [text, setText] = useState(filters.q ?? "");
  const urlText = params.get("q") ?? "";
  const { set } = params;
  useEffect(() => {
    if (text.trim() === urlText) return;
    const t = setTimeout(() => set({ q: text.trim(), page: null }), 300);
    return () => clearTimeout(t);
  }, [text, urlText, set]);
  const choose = (key: string) => (v: string | null) => set({ [key]: v, page: null, ...(key === "project" && { sprint: null, milestone: null }) });

  const plan = useQuery(filters.project ? `plan-options:${filters.project}` : null, async () => {
    const [milestones, sprints] = await Promise.all([
      must<{ id: string; name: string }[]>(supabase.from("milestones").select("id, name").eq("project_id", filters.project!).order("due_date")),
      must<{ id: string; name: string; status: string }[]>(supabase.from("sprints").select("id, name, status").eq("project_id", filters.project!).order("number", { ascending: false })),
    ]);
    return { milestones, sprints };
  });
  const active = FILTER_KEYS.filter((k) => params.get(k) && !(k in fixed));
  // A milestone or sprint opened from search has no project filter, so it isn't in a dropdown. Name it instead.
  const loose = !filters.project && (filters.milestone || (filters.sprint && filters.sprint !== "none" && !fixed.sprint));

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative w-full sm:w-52">
          <Search aria-hidden className="absolute top-2 left-2.5 size-4 text-muted-foreground" />
          <Input aria-label="Search tasks by title" placeholder="Search tasks" className="bg-card pl-8" value={text} onChange={(e) => setText(e.target.value)} />
        </div>
        {!fixed.project && <Pick label="Project" empty="All projects" value={filters.project} onChange={choose("project")} items={projects.map((p) => ({ value: p.id, label: p.name }))} />}
        {filters.project && !fixed.sprint && <Pick label="Sprint" empty="All sprints" value={filters.sprint} onChange={choose("sprint")} items={[{ value: "none", label: "No sprint" }, ...(plan.data?.sprints ?? []).map((s) => ({ value: s.id, label: s.name }))]} />}
        {filters.project && !fixed.milestone && !fixed.sprint && <Pick label="Milestone" empty="All milestones" value={filters.milestone} onChange={choose("milestone")} items={(plan.data?.milestones ?? []).map((m) => ({ value: m.id, label: m.name }))} />}
        <Pick label="Assignee" empty="Everyone" value={filters.assignee} onChange={choose("assignee")} items={members.map((m) => ({ value: m.user_id, label: name(m.user_id) }))} />
        <Pick label="Priority" empty="Any priority" value={filters.priority} onChange={choose("priority")} items={options(PRIORITY)} />
        {view !== "board" && <Pick label="Status" empty="Any status" value={filters.status} onChange={choose("status")} items={[...options(TASK_STATUS), { value: "pending", label: "All pending" }, { value: "active", label: "In progress or review" }]} />}
        {view !== "calendar" && <Pick label="Due" empty="Any due date" value={filters.due} onChange={choose("due")} items={[{ value: "overdue", label: "Overdue" }, { value: "week", label: "Due in 7 days" }]} />}
        {filters.tag && <Button variant="secondary" onClick={() => set({ tag: null, page: null })}>Tag: {filters.tag}<X /></Button>}
        {loose && <span className="text-sm text-muted-foreground">Showing one {filters.milestone ? "milestone" : "sprint"}</span>}
        {active.length > 0 && <Button variant="ghost" onClick={() => { setText(""); set({ ...Object.fromEntries(FILTER_KEYS.map((k) => [k, null])), page: null }); }}>Clear filters</Button>}
        {!only && (
          <div role="group" aria-label="View" className="ml-auto flex rounded-lg border bg-card p-0.5">
            {VIEWS.map((v) => <Button key={v.value} size="sm" variant={view === v.value ? "secondary" : "ghost"} aria-pressed={view === v.value} onClick={() => setPreferred(v.value)}><v.icon /><span className="hidden md:inline">{v.label}</span></Button>)}
          </div>
        )}
      </div>
      {view === "board" ? <TaskBoard orgId={orgId} filters={{ ...filters, status: undefined }} />
        : view === "calendar" ? <TaskCalendar orgId={orgId} filters={{ ...filters, due: undefined }} />
          : <TaskPages orgId={orgId} filters={filters} grid={view === "grid"} filtered={active.length > 0} />}
    </div>
  );
}

const COLUMNS = [
  { key: "title", label: "Task" }, { key: "project(name)", label: "Project" }, { key: "", label: "Assignee" }, { key: "priority", label: "Priority" },
  { key: "status", label: "Status" }, { key: "sprint(name)", label: "Sprint" }, { key: "due_date", label: "Due date" }, { key: "", label: "Progress" },
];

function TaskPages({ orgId, filters, grid, filtered }: { orgId: string; filters: TaskFilters; grid: boolean; filtered: boolean }) {
  const { get, set, openTask } = useParamState();
  const open = useForms();
  const { projects } = useProjects();
  const page = Math.max(0, Number(get("page") ?? 0) || 0);
  const requested = get("sort") ?? "";
  const sort = COLUMNS.some((c) => c.key && c.key === requested) ? requested : "created_at";
  const ascending = sort !== "created_at" && get("dir") !== "desc";
  const query = useQuery(orgId ? `tasks:${orgId}:${JSON.stringify(filters)}:${page}:${sort}:${ascending}` : null, () =>
    loadTasks(taskQuery(orgId, filters).order(sort, { ascending, nullsFirst: false }).order("id").range(page * PAGE, page * PAGE + PAGE - 1)));
  const tasks = query.data?.tasks ?? [];
  const count = query.data?.count ?? 0;

  return (
    <Load query={query} rows={6}>
      {!tasks.length ? (
        page > 0 ? <Empty title="No tasks on this page" action={<Button variant="outline" onClick={() => set({ page: null })}>Back to the first page</Button>} />
          : <Empty title={filtered ? "No tasks match these filters" : "No tasks yet"} action={!filtered && projects.length > 0 && <Button onClick={() => open({ kind: "task", defaults: { project_id: filters.project, sprint_id: filters.sprint === "none" ? null : filters.sprint } })}>Create task</Button>}>
            {filtered ? "Clear a filter to see more." : projects.length ? "Create the first task to get work moving." : "Tasks appear here once someone assigns you to a project."}
          </Empty>
      ) : grid ? (
        <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4">
          {tasks.map((t) => (
            <li key={t.id} className="relative flex flex-col gap-3 rounded-xl border bg-card p-4 transition-shadow focus-within:ring-2 focus-within:ring-ring hover:shadow-md">
              <div className="flex items-center justify-between gap-2 text-xs text-muted-foreground"><span className="truncate">{t.project?.name}</span><span className="tabular-nums">{taskKey(t)}</span></div>
              <div>
                <button type="button" onClick={() => openTask(t.id)} className="text-left font-medium outline-none after:absolute after:inset-0">{t.title}</button>
                {t.description && <p className="mt-1 line-clamp-2 text-sm text-muted-foreground">{t.description.replace(/[#*_`>[\]]/g, "")}</p>}
              </div>
              <div className="flex flex-wrap gap-1.5"><Pill kind="task" value={t.status} /><Pill kind="priority" value={t.priority} /></div>
              <Bar value={taskProgress(t)} label={`Progress of ${t.title}`} className="mt-auto" />
              <div className="flex items-center justify-between gap-2"><People ids={t.task_assignees.map((a) => a.user_id)} /><DueDate task={t} /></div>
            </li>
          ))}
        </ul>
      ) : (
        <div className="overflow-x-auto rounded-xl border bg-card">
          <Table>
            <TableHeader><TableRow>{COLUMNS.map((c) => (
              <TableHead key={c.label} aria-sort={c.key && sort === c.key ? (ascending ? "ascending" : "descending") : undefined}>
                {c.key ? <button type="button" className="inline-flex items-center gap-1 rounded outline-none focus-visible:ring-2 focus-visible:ring-ring" onClick={() => set({ sort: c.key, dir: sort === c.key && ascending ? "desc" : null, page: null })}>
                  {c.label}{sort === c.key && (ascending ? <ArrowUp className="size-3" /> : <ArrowDown className="size-3" />)}</button> : c.label}
              </TableHead>))}</TableRow></TableHeader>
            <TableBody>{tasks.map((t) => (
              <TableRow key={t.id}>
                <TableCell className="max-w-80 min-w-48 whitespace-normal"><button type="button" onClick={() => openTask(t.id)} className="text-left font-medium outline-none hover:underline focus-visible:underline">{t.title}</button><span className="block text-xs text-muted-foreground tabular-nums">{taskKey(t)}</span></TableCell>
                <TableCell className="max-w-40 truncate">{t.project?.name}</TableCell>
                <TableCell className="max-w-44"><People ids={t.task_assignees.map((a) => a.user_id)} /></TableCell>
                <TableCell><Pill kind="priority" value={t.priority} /></TableCell>
                <TableCell><Pill kind="task" value={t.status} /></TableCell>
                <TableCell className="max-w-32 truncate text-muted-foreground">{t.sprint?.name ?? "None"}</TableCell>
                <TableCell><DueDate task={t} /></TableCell>
                <TableCell><Bar value={taskProgress(t)} label={`Progress of ${t.title}`} className="w-28" /></TableCell>
              </TableRow>))}</TableBody>
          </Table>
        </div>
      )}
      {count > PAGE && (
        <nav aria-label="Pages" className="mt-3 flex items-center justify-between gap-2 text-sm text-muted-foreground">
          <span className="tabular-nums">{page * PAGE + 1} to {Math.min(count, (page + 1) * PAGE)} of {count}</span>
          <span className="flex gap-2">
            <Button variant="outline" size="sm" disabled={page === 0} onClick={() => set({ page: page > 1 ? String(page - 1) : null })}>Previous</Button>
            <Button variant="outline" size="sm" disabled={(page + 1) * PAGE >= count} onClick={() => set({ page: String(page + 1) })}>Next</Button>
          </span>
        </nav>
      )}
    </Load>
  );
}
