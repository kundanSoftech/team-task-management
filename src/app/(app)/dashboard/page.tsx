"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { useForms } from "@/components/forms";
import type { Series } from "@/components/dashboard/charts";
import { Empty, Load, PageHeader, Pick } from "@/components/shared";
import { usePeriod } from "@/components/shared/period";
import { Button } from "@/components/ui/button";
import { PRIORITY, TASK_STATUS } from "@/config/constants";
import { useParamState } from "@/hooks/use-params";
import { useQuery } from "@/hooks/use-query";
import { useMe, useMembers, useProjects } from "@/lib/permissions/auth";
import { must, supabase } from "@/lib/supabase/client";
import { cn } from "@/lib/utils";
import { rangeArgs, shortDate } from "@/lib/utils/dates";
import type { Priority, TaskStatus } from "@/types";

const chart = <K extends keyof typeof import("@/components/dashboard/charts")>(name: K) => dynamic(() => import("@/components/dashboard/charts").then((m) => m[name] as never), { ssr: false }) as unknown as (typeof import("@/components/dashboard/charts"))[K];
const ChartPanel = chart("ChartPanel"), TrendChart = chart("TrendChart"), ColumnChart = chart("ColumnChart"), RankChart = chart("RankChart");

type Stats = {
  cards: Record<"total" | "completed" | "pending" | "in_progress" | "overdue" | "completed_in_period" | "created_in_period" | "projects" | "active_projects" | "milestones" | "active_sprints" | "members", number>;
  completed_over_time: { date: string; completed: number }[]; by_status: Partial<Record<TaskStatus, number>>; by_priority: Partial<Record<Priority, number>>;
  members: { user_id: string; completed: number; open: number; open_hours: number }[];
  projects: { id: string; name: string; progress: number }[]; sprints: { id: string; name: string; progress: number }[];
  weekly: { week: string; created: number; completed: number }[];
};
const FLOW: [TaskStatus, string][] = [["backlog", "bg-st-gray/35"], ["todo", "bg-st-gray/70"], ["in_progress", "bg-st-blue"], ["in_review", "bg-st-violet"], ["blocked", "bg-st-red"], ["completed", "bg-st-green"]];

export default function DashboardPage() {
  const me = useMe();
  const { get, set } = useParamState();
  const { days, control } = usePeriod();
  const { projects } = useProjects();
  const { members, name } = useMembers();
  const form = useForms();
  const [project, member] = [get("project"), get("member")];
  const query = useQuery(me.orgId ? `dashboard:${me.orgId}:${days.from}:${days.to}:${project}:${member}` : null, () =>
    must<Stats>(supabase.rpc("dashboard_stats", { p_org: me.orgId, ...rangeArgs(days), p_filters: { ...(project && { project }), ...(member && { member }) } })));
  const d = query.data, c = d?.cards;
  const first = me.profile?.full_name.split(" ")[0];
  const scope = `${project ? `&project=${project}` : ""}${me.isAdmin ? (member ? `&assignee=${member}` : "") : `&assignee=${me.id}`}`;
  const flowTotal = d ? FLOW.reduce((n, [s]) => n + (d.by_status[s] ?? 0), 0) : 0;
  const S = (key: string, label: string): Series => ({ key, label });

  return (
    <>
      <PageHeader title={first ? `Hello, ${first}` : "Dashboard"} description={me.isAdmin ? `How work is moving at ${me.orgName}.` : "Your tasks and progress."}>
        {control}
        <Pick label="Project" empty="All projects" value={project} onChange={(v) => set({ project: v })} items={projects.map((p) => ({ value: p.id, label: p.name }))} />
        {me.isAdmin && <Pick label="Team member" empty="Whole team" value={member} onChange={(v) => set({ member: v })} items={members.map((m) => ({ value: m.user_id, label: name(m.user_id) }))} />}
      </PageHeader>
      <Load query={query}>{d && c && (
        <div className="space-y-4">
          {c.projects === 0 && !project && <Empty title={me.canCreateProjects ? "Start with a project" : "You're not on a project yet"} action={me.canCreateProjects && <Button onClick={() => form({ kind: "project" })}>Create project</Button>}>{me.canCreateProjects ? "Add your team to it, then create tasks. Your numbers appear here as work moves." : "Your tasks appear here once someone adds you to a project."}</Empty>}
          <section aria-label="Tasks by stage" className="rounded-xl border bg-card p-5">
            <div className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1">
              <p className="text-lg font-semibold">{c.completed_in_period} {c.completed_in_period === 1 ? "task" : "tasks"} completed in this period</p>
              <p className="text-sm text-muted-foreground">{c.created_in_period} created</p>
            </div>
            <div aria-hidden className="mt-4 flex h-4 gap-0.5 overflow-hidden rounded-md bg-secondary">{FLOW.map(([s, color]) => (d.by_status[s] ?? 0) > 0 && <div key={s} title={`${TASK_STATUS[s].label}: ${d.by_status[s]}`} className={color} style={{ width: `${(100 * d.by_status[s]!) / flowTotal}%` }} />)}</div>
            <ul className="mt-3 grid grid-cols-2 gap-x-4 gap-y-2 sm:grid-cols-3 lg:grid-cols-6">{FLOW.map(([s, color]) => <li key={s}><Link href={`/tasks/?status=${s}${scope}`} className="flex items-center gap-2 text-sm hover:underline"><span aria-hidden className={cn("size-2.5 rounded-sm", color)} />{TASK_STATUS[s].label}<span className="font-semibold tabular-nums">{d.by_status[s] ?? 0}</span></Link></li>)}</ul>
          </section>
          <dl className="grid grid-cols-2 gap-px overflow-hidden rounded-xl border bg-border sm:grid-cols-5">
            {([["Total tasks", c.total, `/tasks/?${scope.slice(1)}`], ["Completed", c.completed, `/tasks/?status=completed${scope}`], ["Pending", c.pending, `/tasks/?status=pending${scope}`], ["In progress", c.in_progress, `/tasks/?status=active${scope}`], ["Overdue", c.overdue, `/tasks/?due=overdue${scope}`],
              ["Projects", c.projects, "/projects/"], ["Active projects", c.active_projects, "/projects/?status=active"], ["Milestones", c.milestones, "/milestones/"], ["Active sprints", c.active_sprints, "/sprints/?status=active"], ["Team members", c.members, "/team/"]] as const).map(([label, value, href]) => (
              <div key={label} className="relative bg-card p-4 hover:bg-accent/50"><dt className="text-sm text-muted-foreground"><Link href={href} className="after:absolute after:inset-0">{label}</Link></dt><dd className={cn("mt-0.5 text-2xl font-semibold", label === "Overdue" && value > 0 && "text-st-red")}>{value}</dd></div>))}
          </dl>
          <div className="grid gap-4 lg:grid-cols-2">
            <ChartPanel title="Tasks completed over time" className="lg:col-span-2" series={[S("completed", "Completed")]} labelKey="day" rows={d.completed_over_time.map((r) => ({ ...r, day: shortDate(r.date) }))} empty="No tasks were completed in this period."><TrendChart rows={d.completed_over_time.map((r) => ({ ...r, day: shortDate(r.date) }))} x="day" series={S("completed", "Completed")} /></ChartPanel>
            {(() => { const rows = (Object.keys(TASK_STATUS) as TaskStatus[]).map((s) => ({ name: TASK_STATUS[s].label, tasks: d.by_status[s] ?? 0 })); return <ChartPanel title="Tasks by status" series={[S("tasks", "Tasks")]} labelKey="name" rows={rows} empty="No tasks yet."><RankChart rows={rows} y="name" series={S("tasks", "Tasks")} /></ChartPanel>; })()}
            {(() => { const rows = (Object.keys(PRIORITY) as Priority[]).map((p) => ({ name: PRIORITY[p].label, tasks: d.by_priority[p] ?? 0 })); return <ChartPanel title="Open tasks by priority" series={[S("tasks", "Open tasks")]} labelKey="name" rows={rows} empty="No open tasks."><RankChart rows={rows} y="name" series={S("tasks", "Open tasks")} /></ChartPanel>; })()}
            {(() => { const rows = d.members.map((m) => ({ name: name(m.user_id), completed: m.completed, open: m.open })); return <>
              <ChartPanel title="Completed by member" note="In this period. Shared tasks count for each assignee." series={[S("completed", "Completed")]} labelKey="name" rows={rows} empty="No one completed a task in this period."><RankChart rows={rows} y="name" series={S("completed", "Completed")} /></ChartPanel>
              <ChartPanel title="Workload" note="Open tasks per person." series={[S("open", "Open tasks")]} labelKey="name" rows={[...rows].sort((a, b) => b.open - a.open)} empty="No open tasks are assigned."><RankChart rows={[...rows].sort((a, b) => b.open - a.open)} y="name" series={S("open", "Open tasks")} /></ChartPanel></>; })()}
            <ChartPanel title="Project progress" series={[S("progress", "Complete (%)")]} labelKey="name" rows={d.projects} empty="Progress appears once a project has completed tasks."><RankChart rows={d.projects} y="name" series={S("progress", "Complete")} unit="%" max={100} /></ChartPanel>
            <ChartPanel title="Active sprint progress" series={[S("progress", "Complete (%)")]} labelKey="name" rows={d.sprints} empty="No active sprint has completed tasks yet."><RankChart rows={d.sprints} y="name" series={S("progress", "Complete")} unit="%" max={100} /></ChartPanel>
            {(() => { const rows = d.weekly.map((w) => ({ week: shortDate(w.week), completed: w.completed, created: w.created })); const series = [S("completed", "Completed"), S("created", "Created")]; return <ChartPanel title="Weekly productivity" note="Last eight weeks, by week starting Monday." className="lg:col-span-2" series={series} labelKey="week" rows={rows} empty="No tasks in the last eight weeks."><ColumnChart rows={rows} x="week" series={series} /></ChartPanel>; })()}
          </div>
        </div>)}</Load>
    </>
  );
}
