"use client";

import { differenceInCalendarDays, parseISO } from "date-fns";
import { Pencil, Trash2 } from "lucide-react";
import Link from "next/link";
import { useForms } from "@/components/forms";
import { Bar, Empty, Load, Person, Pill, useConfirm } from "@/components/shared";
import { Button } from "@/components/ui/button";
import { useQuery } from "@/hooks/use-query";
import { useMe, useProjects } from "@/lib/permissions/auth";
import { must, mustChange, supabase } from "@/lib/supabase/client";
import { cn } from "@/lib/utils";
import { shortDate, showDate, today } from "@/lib/utils/dates";
import type { Milestone, Sprint } from "@/types";

export function usePlan<T extends Milestone | Sprint>(table: "milestone_overview" | "sprint_overview", project?: string | null) {
  const { orgId } = useMe();
  return useQuery(orgId ? `${table}:${project ?? "all"}` : null, () => {
    const q = supabase.from(table).select("*, project:projects!inner(organization_id)").eq("project.organization_id", orgId).order(table === "milestone_overview" ? "due_date" : "start_date", { ascending: table === "milestone_overview" });
    return must<T[]>(project ? q.eq("project_id", project) : q);
  });
}

type Span = { id: string; name: string; start: string | null; end: string | null; progress: number; late?: boolean };
/** Bars on a shared date axis with a marker for today. */
export function Timeline({ items }: { items: Span[] }) {
  const dated = items.map((i) => ({ ...i, start: i.start ?? i.end, end: i.end ?? i.start })).filter((i): i is Span & { start: string; end: string } => !!i.start && !!i.end);
  if (!dated.length) return <p className="text-sm text-muted-foreground">Add start and due dates to see a timeline.</p>;
  const min = dated.map((i) => i.start).sort()[0], max = dated.map((i) => i.end).sort().at(-1)!;
  const total = differenceInCalendarDays(parseISO(max), parseISO(min)) + 1;
  const at = (d: string) => (100 * differenceInCalendarDays(parseISO(d), parseISO(min))) / total;
  const now = today();
  return (
    <div className="grid grid-cols-[minmax(6rem,12rem)_1fr] gap-x-3 text-sm">
      <span /><div className="flex justify-between text-xs text-muted-foreground"><span>{showDate(min)}</span><span>{showDate(max)}</span></div>
      {dated.map((i) => (
        <div key={i.id} className="contents">
          <span className="truncate py-1.5" title={i.name}>{i.name}</span>
          <div className="relative border-l">
            {now >= min && now <= max && <span aria-hidden className="absolute inset-y-0 w-px bg-st-red/60" style={{ left: `${at(now)}%` }} />}
            <div title={`${showDate(i.start)} to ${showDate(i.end)}, ${i.progress}% complete`} className={cn("absolute top-2 h-4 min-w-1.5 overflow-hidden rounded", i.late ? "bg-st-red/25" : "bg-primary/20")} style={{ left: `${at(i.start)}%`, width: `${Math.max(1, at(i.end) + 100 / total - at(i.start))}%` }}>
              <div className={cn("h-full", i.late ? "bg-st-red" : "bg-primary")} style={{ width: `${i.progress}%` }} />
            </div>
          </div>
        </div>
      ))}
    </div>
  );
}

export function MilestoneCards({ list, showProject }: { list: Milestone[]; showProject?: boolean }) {
  const { byId, manages } = useProjects();
  const form = useForms();
  const confirm = useConfirm();
  return (
    <ul className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
      {list.map((m) => (
        <li key={m.id} className="flex flex-col gap-3 rounded-xl border bg-card p-4">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0"><Link href={`/tasks/?project=${m.project_id}&milestone=${m.id}`} className="font-medium hover:underline">{m.name}</Link>{showProject && <p className="truncate text-sm text-muted-foreground">{byId.get(m.project_id)?.name}</p>}</div>
            <Pill kind="milestone" value={m.effective_status} />
          </div>
          {m.description && <p className="line-clamp-2 text-sm text-muted-foreground">{m.description}</p>}
          <div className="mt-auto space-y-2"><Bar value={m.progress} label={`Progress of ${m.name}`} /><p className="text-xs text-muted-foreground">{m.completed_tasks} of {m.total_tasks} tasks completed</p></div>
          <div className="flex items-center justify-between gap-2"><Person id={m.owner_id} /><span className="text-xs text-muted-foreground">{m.due_date ? `Due ${showDate(m.due_date)}` : "No due date"}</span></div>
          {manages(m.project_id) && <div className="flex gap-1 border-t pt-2">
            <Button size="sm" variant="ghost" onClick={() => form({ kind: "milestone", record: m })}><Pencil />Edit</Button>
            <Button size="sm" variant="ghost" onClick={() => confirm({ title: "Delete this milestone?", body: `“${m.name}” will be deleted. Its ${m.total_tasks} tasks stay in the project.`, action: "Delete milestone", done: "Milestone deleted", work: () => mustChange(supabase.from("milestones").delete().eq("id", m.id).select("id")) })}><Trash2 />Delete</Button>
          </div>}
        </li>
      ))}
    </ul>
  );
}

export function SprintCards({ list, showProject }: { list: Sprint[]; showProject?: boolean }) {
  const { byId } = useProjects();
  return (
    <ul className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
      {list.map((s) => (
        <li key={s.id} className="relative flex flex-col gap-3 rounded-xl border bg-card p-4 transition-shadow focus-within:ring-2 focus-within:ring-ring hover:shadow-md">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0"><Link href={`/sprints/view/?id=${s.id}`} className="font-medium outline-none after:absolute after:inset-0">{s.name}</Link>{showProject && <p className="truncate text-sm text-muted-foreground">{byId.get(s.project_id)?.name}</p>}</div>
            <Pill kind="sprint" value={s.status} />
          </div>
          {s.goal && <p className="line-clamp-2 text-sm text-muted-foreground">{s.goal}</p>}
          <div className="mt-auto space-y-2"><Bar value={s.progress} label={`Progress of ${s.name}`} /><p className="text-xs text-muted-foreground">{s.completed_tasks} of {s.total_tasks} tasks, {s.completed_points} of {s.total_points} points</p></div>
          <p className="text-xs text-muted-foreground">{shortDate(s.start_date)} to {showDate(s.end_date)}</p>
        </li>
      ))}
    </ul>
  );
}

export function PlanTab({ kind, project }: { kind: "milestone" | "sprint"; project: string }) {
  const { manages } = useProjects();
  const form = useForms();
  const query = usePlan<Milestone & Sprint>(kind === "milestone" ? "milestone_overview" : "sprint_overview", project);
  const add = manages(project) && <Button onClick={() => form(kind === "milestone" ? { kind, defaults: { project_id: project } } : { kind, defaults: { project_id: project } })}>Create {kind}</Button>;
  return (
    <Load query={query}>
      {query.data?.length ? <div className="space-y-3">{add}{kind === "milestone" ? <MilestoneCards list={query.data} /> : <SprintCards list={query.data} />}</div>
        : <Empty title={`No ${kind}s yet`} action={add}>{kind === "milestone" ? "Milestones group tasks toward a dated goal." : "Sprints plan work in short, fixed periods."}</Empty>}
    </Load>
  );
}
