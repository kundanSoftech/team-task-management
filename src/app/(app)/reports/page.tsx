"use client";

import { Download, Printer } from "lucide-react";
import { Empty, Load, PageHeader, Panel, Person, Pick, Pill } from "@/components/shared";
import { describe } from "@/components/shared/activity";
import { usePeriod } from "@/components/shared/period";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableFooter, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { options, PRIORITY, PROJECT_STATUS, SPRINT_STATUS, TASK_STATUS } from "@/config/constants";
import { useParamState } from "@/hooks/use-params";
import { useQuery } from "@/hooks/use-query";
import { useMe, useMembers, useProjects } from "@/lib/permissions/auth";
import { must, supabase } from "@/lib/supabase/client";
import { downloadCsv } from "@/lib/utils/csv";
import { ago, rangeArgs, showDate, showDateTime } from "@/lib/utils/dates";
import type { Activity, Priority, ProjectStatus, SprintStatus } from "@/types";

type Kind = "team" | "member" | "project" | "sprint";
type MemberRow = { user_id: string; name: string; email: string; assigned: number; completed: number; completed_in_period: number; pending: number; in_progress: number; overdue: number; completed_this_week: number; completed_this_month: number; points_completed: number; avg_completion_hours: number | null; completion_rate: number };
type Report = {
  totals: Record<"total" | "completed" | "created_in_period" | "completed_in_period" | "pending" | "in_progress" | "overdue" | "completion_rate", number>; active_members: number; members: MemberRow[];
  projects: { id: string; name: string; code: string; status: ProjectStatus; total: number; completed: number; completed_in_period: number; pending: number; in_progress: number; overdue: number; progress: number; milestones: number; milestones_completed: number; sprints: number; sprints_completed: number; contributions: { user_id: string; completed: number; assigned: number }[] }[];
  sprints: { id: string; name: string; number: number; status: SprintStatus; start_date: string; end_date: string; duration_days: number; project: string; planned: number; completed: number; incomplete: number; points_planned: number; points_completed: number; completion_rate: number }[];
  completed_tasks: { id: string; key: string; title: string; project: string; priority: Priority; story_points: number | null; actual_hours: number | null; completed_at: string }[];
  activity: Activity[];
};
type Column<T> = { label: string; value: (r: T) => string | number | null; cell?: (r: T) => React.ReactNode };

function DataTable<T>({ columns, rows, total, empty }: { columns: Column<T>[]; rows: T[]; total?: (string | number)[]; empty: string }) {
  if (!rows.length) return <p className="text-sm text-muted-foreground">{empty}</p>;
  const right = (c: Column<T>) => (typeof c.value(rows[0]) === "number" ? "text-right tabular-nums" : undefined);
  return <div className="overflow-x-auto"><Table><TableHeader><TableRow>{columns.map((c) => <TableHead key={c.label} className={right(c)}>{c.label}</TableHead>)}</TableRow></TableHeader>
    <TableBody>{rows.map((r, i) => <TableRow key={i}>{columns.map((c) => <TableCell key={c.label} className={right(c)}>{c.cell ? c.cell(r) : c.value(r) ?? "None"}</TableCell>)}</TableRow>)}</TableBody>
    {total && <TableFooter><TableRow>{total.map((t, i) => <TableCell key={i} className={right(columns[i])}>{t}</TableCell>)}</TableRow></TableFooter>}</Table></div>;
}
const Figures = ({ items }: { items: [string, string | number][] }) => <dl className="grid grid-cols-2 gap-px overflow-hidden rounded-xl border bg-border sm:grid-cols-4">{items.map(([k, v]) => <div key={k} className="bg-card p-4"><dt className="text-sm text-muted-foreground">{k}</dt><dd className="mt-0.5 text-2xl font-semibold">{v}</dd></div>)}</dl>;
const duration = (h: number | null) => (h == null ? "None yet" : h < 1 ? "Under 1 hour" : h < 48 ? `${h} hours` : `${(h / 24).toFixed(1)} days`);

export default function ReportsPage() {
  const me = useMe();
  const { get, set } = useParamState();
  const { days, control } = usePeriod("month");
  const { projects } = useProjects();
  const { members, name } = useMembers();
  const raw = get("kind");
  const kind: Kind = raw === "member" || raw === "project" || raw === "sprint" ? raw : "team";
  const filters = Object.fromEntries((["project", "sprint", "member", "status", "priority"] as const).map((k) => [k, get(k)]).filter(([, v]) => v));
  const needsMember = kind === "member" && !filters.member;
  const sprints = useQuery(filters.project ? `report-sprints:${filters.project}` : null, () => must<{ id: string; name: string }[]>(supabase.from("sprints").select("id, name").eq("project_id", filters.project!).order("number", { ascending: false })));
  const query = useQuery(me.isAdmin && !needsMember ? `report:${kind}:${days.from}:${days.to}:${JSON.stringify(filters)}` : null, () =>
    must<Report>(supabase.rpc("report", { p_kind: kind, p_org: me.orgId, ...rangeArgs(days), p_filters: filters })));
  if (!me.isAdmin) return <Empty title="Reports are for superusers">Your own numbers are on your dashboard.</Empty>;

  const r = query.data, t = r?.totals, m = kind === "member" ? r?.members?.[0] : undefined;
  const memberColumns: Column<MemberRow>[] = [
    { label: "Member", value: (x) => x.name, cell: (x) => <button type="button" className="hover:underline" onClick={() => set({ kind: "member", member: x.user_id })}><Person id={x.user_id} /></button> },
    { label: "Completed in period", value: (x) => x.completed_in_period }, { label: "Assigned", value: (x) => x.assigned }, { label: "Completed (all time)", value: (x) => x.completed },
    { label: "Pending", value: (x) => x.pending }, { label: "In progress", value: (x) => x.in_progress }, { label: "Overdue", value: (x) => x.overdue },
    { label: "Story points in period", value: (x) => x.points_completed }, { label: "Completion rate", value: (x) => x.completion_rate, cell: (x) => `${x.completion_rate}%` },
  ];
  const taskColumns: Column<Report["completed_tasks"][number]>[] = [
    { label: "Task", value: (x) => x.key }, { label: "Title", value: (x) => x.title }, { label: "Project", value: (x) => x.project }, { label: "Priority", value: (x) => PRIORITY[x.priority].label },
    { label: "Story points", value: (x) => x.story_points ?? 0 }, { label: "Hours", value: (x) => x.actual_hours ?? 0 }, { label: "Completed", value: (x) => showDateTime(x.completed_at) },
  ];
  const projectColumns: Column<Report["projects"][number]>[] = [
    { label: "Project", value: (x) => x.name }, { label: "Status", value: (x) => PROJECT_STATUS[x.status].label, cell: (x) => <Pill kind="project" value={x.status} /> }, { label: "Total", value: (x) => x.total }, { label: "Completed", value: (x) => x.completed },
    { label: "Completed in period", value: (x) => x.completed_in_period }, { label: "Pending", value: (x) => x.pending }, { label: "In progress", value: (x) => x.in_progress }, { label: "Overdue", value: (x) => x.overdue }, { label: "Progress (%)", value: (x) => x.progress },
    { label: "Milestones", value: (x) => `${x.milestones_completed} of ${x.milestones}` }, { label: "Sprints", value: (x) => `${x.sprints_completed} of ${x.sprints}` },
    { label: "Completed by", value: (x) => x.contributions.map((c) => `${name(c.user_id)} (${c.completed})`).join(", ") || "No one yet", cell: (x) => <span className="block max-w-64 whitespace-normal">{x.contributions.map((c) => `${name(c.user_id)} (${c.completed})`).join(", ") || "No one yet"}</span> },
  ];
  const sprintColumns: Column<Report["sprints"][number]>[] = [
    { label: "Sprint", value: (x) => x.name }, { label: "Project", value: (x) => x.project }, { label: "Status", value: (x) => SPRINT_STATUS[x.status].label, cell: (x) => <Pill kind="sprint" value={x.status} /> },
    { label: "Dates", value: (x) => `${showDate(x.start_date)} to ${showDate(x.end_date)}` }, { label: "Days", value: (x) => x.duration_days }, { label: "Planned", value: (x) => x.planned }, { label: "Completed", value: (x) => x.completed }, { label: "Incomplete", value: (x) => x.incomplete },
    { label: "Points planned", value: (x) => x.points_planned }, { label: "Points completed", value: (x) => x.points_completed }, { label: "Completion (%)", value: (x) => x.completion_rate },
  ];

  function exportCsv() {
    if (!r) return;
    const save = <T,>(columns: Column<T>[], rows: T[]) => downloadCsv(`${kind}-report-${days.from}-to-${days.to}.csv`, columns.map((c) => c.label), rows.map((row) => columns.map((c) => c.value(row))));
    if (kind === "team") save([...memberColumns.slice(0, 1), { label: "Email", value: (x: MemberRow) => x.email }, ...memberColumns.slice(1)], r.members);
    else if (kind === "member") save(taskColumns, r.completed_tasks);
    else if (kind === "project") save(projectColumns, r.projects);
    else save(sprintColumns, r.sprints);
  }

  return (
    <>
      <PageHeader title="Reports" description={`${showDate(days.from)} to ${showDate(days.to)}`}>
        <Button variant="outline" disabled={!r} onClick={exportCsv}><Download />Export CSV</Button><Button variant="outline" disabled={!r} onClick={() => window.print()}><Printer />Print or save PDF</Button>
      </PageHeader>
      <div className="no-print mb-4 space-y-3">
        <div className="overflow-x-auto"><Tabs value={kind} onValueChange={(v) => set({ kind: v === "team" ? null : String(v), ...(v !== "member" && { member: null }) })}><TabsList><TabsTrigger value="team">Team</TabsTrigger><TabsTrigger value="member">Individual</TabsTrigger><TabsTrigger value="project">Projects</TabsTrigger><TabsTrigger value="sprint">Sprints</TabsTrigger></TabsList></Tabs></div>
        <div className="flex flex-wrap gap-2">
          {control}
          <Pick label="Team member" empty={kind === "member" ? "Choose a member" : "Everyone"} value={get("member")} onChange={(v) => set({ member: v })} items={members.map((x) => ({ value: x.user_id, label: name(x.user_id) }))} />
          <Pick label="Project" empty="All projects" value={get("project")} onChange={(v) => set({ project: v, sprint: null })} items={projects.map((p) => ({ value: p.id, label: p.name }))} />
          {filters.project && <Pick label="Sprint" empty="All sprints" value={get("sprint")} onChange={(v) => set({ sprint: v })} items={(sprints.data ?? []).map((s) => ({ value: s.id, label: s.name }))} />}
          <Pick label="Status" empty="Any status" value={get("status")} onChange={(v) => set({ status: v })} items={options(TASK_STATUS)} />
          <Pick label="Priority" empty="Any priority" value={get("priority")} onChange={(v) => set({ priority: v })} items={options(PRIORITY)} />
        </div>
      </div>
      {needsMember ? <Empty title="Choose a team member">Pick someone above to see what they completed in this period.</Empty> : <Load query={query}>{r && (
        <div className="space-y-4">
          {kind === "team" && t && <>
            <Figures items={[["Completed in period", t.completed_in_period], ["Created in period", t.created_in_period], ["Completion rate", `${t.completion_rate}%`], ["Team members", r.active_members], ["Total tasks", t.total], ["Pending", t.pending], ["In progress", t.in_progress], ["Overdue", t.overdue]]} />
            <Panel title="Completion by member"><DataTable columns={memberColumns} rows={r.members} empty="No members match." /><p className="mt-3 max-w-prose text-xs text-muted-foreground">The figures at the top count each task once. In this table a shared task counts for every person assigned to it, so the rows can add up to more than the team total.</p></Panel></>}
          {kind === "member" && m && <>
            <div className="flex flex-wrap items-center gap-x-6 gap-y-1"><Person id={m.user_id} size="lg" /><p className="text-sm text-muted-foreground">{r.projects.length ? `Projects: ${r.projects.map((p) => p.name).join(", ")}` : "Not on any project"}</p></div>
            <Figures items={[["Completed in period", m.completed_in_period], ["Completed this week", m.completed_this_week], ["Completed this month", m.completed_this_month], ["Completion rate", `${m.completion_rate}%`], ["Assigned (all time)", m.assigned], ["Completed (all time)", m.completed], ["Pending", m.pending], ["In progress", m.in_progress], ["Overdue", m.overdue], ["Story points in period", m.points_completed], ["Average time to complete", duration(m.avg_completion_hours)], ["Projects", r.projects.length]]} />
            <Panel title="Tasks completed in this period"><DataTable columns={taskColumns} rows={r.completed_tasks} empty="No tasks completed in this period." />{r.completed_tasks.length === 500 && <p className="mt-2 text-xs text-muted-foreground">Showing the latest 500. Choose a shorter period to see the rest.</p>}</Panel>
            <Panel title="Recent activity">{r.activity.length ? <ul className="space-y-2 text-sm">{r.activity.map((a) => <li key={a.id} className="flex justify-between gap-3"><span className="first-letter:uppercase">{describe(a)}</span><span className="shrink-0 text-xs text-muted-foreground">{ago(a.created_at)}</span></li>)}</ul> : <p className="text-sm text-muted-foreground">No activity yet</p>}</Panel></>}
          {kind === "project" && <Panel title="Project performance"><DataTable columns={projectColumns} rows={r.projects} empty="No projects match." /><p className="mt-3 text-xs text-muted-foreground">“Completed by” credits every person assigned to a shared task.</p></Panel>}
          {kind === "sprint" && <Panel title="Sprints overlapping this period"><DataTable columns={sprintColumns} rows={r.sprints} empty="No sprints overlap this period." /></Panel>}
        </div>)}</Load>}
    </>
  );
}
