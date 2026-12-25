"use client";

import Link from "next/link";
import { useForms } from "@/components/forms";
import { Bar, Empty, Load, PageHeader, Person, Pick, Pill } from "@/components/shared";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { options, PRIORITY, PROJECT_STATUS } from "@/config/constants";
import { useParamState } from "@/hooks/use-params";
import { useMe, useProjects } from "@/lib/permissions/auth";
import { showDate } from "@/lib/utils/dates";

export default function ProjectsPage() {
  const { projects, loading, error } = useProjects();
  const { canCreateProjects } = useMe();
  const form = useForms();
  const { get, set } = useParamState();
  const q = (get("q") ?? "").toLowerCase(), status = get("status"), priority = get("priority");
  const shown = projects.filter((p) => (!q || `${p.name} ${p.code}`.toLowerCase().includes(q)) && (status ? p.status === status : p.status !== "archived") && (!priority || p.priority === priority));
  const create = canCreateProjects && <Button onClick={() => form({ kind: "project" })}>Create project</Button>;
  return (
    <>
      <PageHeader title="Projects">{create}</PageHeader>
      <div className="mb-4 flex flex-wrap gap-2">
        <Input aria-label="Search projects" placeholder="Search projects" className="w-full bg-card sm:w-60" defaultValue={get("q") ?? ""} onChange={(e) => set({ q: e.target.value })} />
        <Pick label="Status" empty="All except archived" value={status} onChange={(v) => set({ status: v })} items={options(PROJECT_STATUS)} />
        <Pick label="Priority" empty="Any priority" value={priority} onChange={(v) => set({ priority: v })} items={options(PRIORITY)} />
      </div>
      <Load query={{ data: loading ? undefined : projects, error, loading }}>
        {shown.length ? (
          <ul className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
            {shown.map((p) => (
              <li key={p.id} className="relative flex flex-col gap-3 rounded-xl border bg-card p-4 transition-shadow focus-within:ring-2 focus-within:ring-ring hover:shadow-md">
                <div className="flex items-start justify-between gap-2"><div className="min-w-0"><Link href={`/projects/view/?id=${p.id}`} className="font-medium outline-none after:absolute after:inset-0">{p.name}</Link><p className="text-sm text-muted-foreground">{p.code}</p></div><Pill kind="project" value={p.status} /></div>
                <Bar value={p.progress} label={`Progress of ${p.name}`} className="mt-auto" />
                <p className="text-xs text-muted-foreground">{p.completed_tasks} of {p.total_tasks} tasks completed{p.overdue_tasks > 0 && <span className="font-medium text-st-red">, {p.overdue_tasks} overdue</span>}</p>
                <div className="flex items-center justify-between gap-2">{p.manager_id ? <Person id={p.manager_id} /> : <span className="text-sm text-muted-foreground">No manager</span>}<span className="text-xs text-muted-foreground">{p.end_date ? `Ends ${showDate(p.end_date)}` : `${p.member_count} ${p.member_count === 1 ? "person" : "people"}`}</span></div>
              </li>
            ))}
          </ul>
        ) : projects.length ? <Empty title="No projects match">Change the search or status filter.</Empty>
          : <Empty title="No projects yet" action={create}>{canCreateProjects ? "Create a project, add your team, then break the work into tasks." : "Projects appear here once you're added to one."}</Empty>}
      </Load>
    </>
  );
}
