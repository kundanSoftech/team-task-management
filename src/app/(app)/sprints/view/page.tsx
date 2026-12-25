"use client";

import { Pencil, Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { useForms } from "@/components/forms";
import { usePlan } from "@/components/projects/plan";
import { Bar, Empty, Failed, Field, Load, Loading, PageHeader, Panel, Person, Pick, Pill, useAction, useConfirm } from "@/components/shared";
import { loadTasks, taskKey, taskQuery } from "@/components/tasks/data";
import { TaskViews } from "@/components/tasks/task-views";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { useParamState } from "@/hooks/use-params";
import { useQuery } from "@/hooks/use-query";
import { useMe, useProjects } from "@/lib/permissions/auth";
import { must, mustChange, supabase } from "@/lib/supabase/client";
import { showDate } from "@/lib/utils/dates";
import type { Sprint, Task } from "@/types";

export default function SprintPage() {
  const { get, set } = useParamState();
  const id = get("id") ?? "";
  const query = usePlan<Sprint>("sprint_overview");
  const { byId, manages } = useProjects();
  const router = useRouter();
  const form = useForms();
  const confirm = useConfirm();
  const { busy, run } = useAction();
  if (query.error) return <Failed message={query.error} />;
  if (!query.data) return <Loading />;
  const sprint = query.data.find((s) => s.id === id);
  if (!sprint) return <Empty title="Sprint not found" action={<Button onClick={() => router.push("/sprints/")}>See all sprints</Button>}>It may have been deleted, or you don&apos;t have access.</Empty>;
  const manager = manages(sprint.project_id);
  const setStatus = (status: Sprint["status"], done: string) => run(() => mustChange(supabase.from("sprints").update({ status }).eq("id", id).select("id")), done);
  const stats: [string, React.ReactNode][] = [["Story points", sprint.total_points], ["Points completed", sprint.completed_points], ["Points remaining", sprint.total_points - sprint.completed_points], ["Tasks completed", `${sprint.completed_tasks} of ${sprint.total_tasks}`]];
  return (
    <>
      <PageHeader title={sprint.name} description={`${byId.get(sprint.project_id)?.name ?? ""}, sprint ${sprint.number}, ${showDate(sprint.start_date)} to ${showDate(sprint.end_date)}`}>
        <Pill kind="sprint" value={sprint.status} />
        {manager && sprint.status === "planned" && <Button disabled={busy} onClick={() => setStatus("active", "Sprint started")}>Start sprint</Button>}
        {manager && sprint.status === "active" && <Button disabled={busy} onClick={() => setStatus("completed", "Sprint completed")}>Complete sprint</Button>}
        {manager && <Button variant="outline" onClick={() => form({ kind: "sprint", record: sprint })}><Pencil />Edit</Button>}
        {manager && <Button variant="destructive" size="icon" aria-label="Delete sprint" onClick={() => confirm({ title: "Delete this sprint?", body: `“${sprint.name}” and its retrospective will be deleted. Its ${sprint.total_tasks} tasks return to the backlog.`, action: "Delete sprint", done: "Sprint deleted", work: async () => { await mustChange(supabase.from("sprints").delete().eq("id", id).select("id")); router.replace("/sprints/"); } })}><Trash2 /></Button>}
      </PageHeader>
      <Panel className="mb-4">
        {sprint.goal && <p className="mb-3 max-w-prose text-sm"><span className="font-semibold">Goal:</span> {sprint.goal}</p>}
        <Bar value={sprint.progress} label="Sprint progress" />
        <dl className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-5">{stats.map(([k, v]) => <div key={k}><dt className="text-xs text-muted-foreground">{k}</dt><dd className="text-lg font-semibold">{v}</dd></div>)}<div><dt className="mb-1 text-xs text-muted-foreground">Owner</dt><dd><Person id={sprint.owner_id} /></dd></div></dl>
      </Panel>
      <Tabs value={get("tab") ?? "board"} onValueChange={(v) => set({ tab: v === "board" ? null : String(v) })}>
        <TabsList><TabsTrigger value="board">Board</TabsTrigger><TabsTrigger value="backlog">Backlog</TabsTrigger><TabsTrigger value="report">Report</TabsTrigger><TabsTrigger value="retro">Retrospective</TabsTrigger></TabsList>
        <TabsContent value="board" className="pt-4"><TaskViews fixed={{ project: sprint.project_id, sprint: id }} only="board" /></TabsContent>
        <TabsContent value="backlog" className="pt-4"><Backlog sprint={sprint} all={query.data} manager={manager} /></TabsContent>
        <TabsContent value="report" className="pt-4"><SprintReport sprint={sprint} /></TabsContent>
        <TabsContent value="retro" className="pt-4"><Retro key={id} id={id} manager={manager} /></TabsContent>
      </Tabs>
    </>
  );
}

function Backlog({ sprint, all, manager }: { sprint: Sprint; all: Sprint[]; manager: boolean }) {
  const { orgId } = useMe();
  const { openTask } = useParamState();
  const form = useForms();
  const { run } = useAction();
  const inside = useQuery(`sprint-tasks:${sprint.id}`, () => loadTasks(taskQuery(orgId, { sprint: sprint.id }).order("position").limit(200)));
  const outside = useQuery(`backlog:${sprint.project_id}`, () => loadTasks(taskQuery(orgId, { project: sprint.project_id, sprint: "none" }).not("status", "in", "(completed,cancelled)").order("position").limit(200)));
  const targets = all.filter((s) => s.project_id === sprint.project_id && (s.status === "planned" || s.status === "active" || s.id === sprint.id));
  const move = (t: Task, to: string | null) => run(() => mustChange(supabase.from("tasks").update({ sprint_id: to }).eq("id", t.id).select("id")), to ? "Task moved" : "Task returned to the backlog");
  const rows = (tasks: Task[]) => (
    <ul className="divide-y">{tasks.map((t) => (
      <li key={t.id} className="flex flex-wrap items-center gap-2 py-2">
        <button type="button" onClick={() => openTask(t.id)} className="min-w-40 flex-1 text-left text-sm hover:underline"><span className="text-muted-foreground tabular-nums">{taskKey(t)}</span> {t.title}</button>
        <Pill kind="priority" value={t.priority} /><span className="w-12 text-right text-xs text-muted-foreground">{t.story_points ?? 0} pts</span>
        {manager && <Pick label={`Sprint for ${t.title}`} className="h-7 w-36" empty="Backlog" value={t.sprint_id} onChange={(v) => move(t, v)} items={targets.map((s) => ({ value: s.id, label: s.name }))} />}
      </li>))}</ul>
  );
  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <Panel title={`In this sprint (${inside.data?.count ?? 0})`} action={manager && <Button size="sm" variant="outline" onClick={() => form({ kind: "task", defaults: { project_id: sprint.project_id, sprint_id: sprint.id } })}>Create task</Button>}>
        <Load query={inside} rows={2}>{inside.data?.tasks.length ? rows(inside.data.tasks) : <p className="text-sm text-muted-foreground">Move tasks here from the backlog.</p>}</Load></Panel>
      <Panel title={`Project backlog (${outside.data?.count ?? 0})`}><Load query={outside} rows={2}>{outside.data?.tasks.length ? rows(outside.data.tasks) : <p className="text-sm text-muted-foreground">Every open task is in a sprint.</p>}</Load></Panel>
    </div>
  );
}

function SprintReport({ sprint }: { sprint: Sprint }) {
  const { orgId } = useMe();
  const { openTask } = useParamState();
  const query = useQuery(`sprint-tasks:${sprint.id}`, () => loadTasks(taskQuery(orgId, { sprint: sprint.id }).order("position").limit(200)));
  const live = (query.data?.tasks ?? []).filter((t) => t.status !== "cancelled");
  const groups: [string, Task[]][] = [["Completed", live.filter((t) => t.status === "completed")], ["Not completed", live.filter((t) => t.status !== "completed")]];
  return (
    <Load query={query}><p className="mb-3 text-sm">{sprint.progress}% of planned tasks completed. {groups[0][1].length} done, {groups[1][1].length} left.</p>
      <div className="grid gap-4 lg:grid-cols-2">{groups.map(([title, tasks]) => (
        <Panel key={title} title={`${title} (${tasks.length})`}>{tasks.length ? <ul className="divide-y">{tasks.map((t) => <li key={t.id} className="flex items-center justify-between gap-2 py-2 text-sm"><button type="button" onClick={() => openTask(t.id)} className="text-left hover:underline">{t.title}</button><span className="flex items-center gap-2"><Pill kind="task" value={t.status} /><span className="text-xs text-muted-foreground">{t.story_points ?? 0} pts</span></span></li>)}</ul> : <p className="text-sm text-muted-foreground">None</p>}</Panel>))}</div>
    </Load>
  );
}

type RetroRow = { went_well: string; to_improve: string; action_items: string };
const PARTS: [keyof RetroRow, string][] = [["went_well", "What went well"], ["to_improve", "What to improve"], ["action_items", "Action items"]];
function Retro({ id, manager }: { id: string; manager: boolean }) {
  const query = useQuery(`retro:${id}`, () => must<RetroRow | null>(supabase.from("sprint_retrospectives").select("went_well, to_improve, action_items").eq("sprint_id", id).maybeSingle()));
  const [draft, setDraft] = useState<Partial<RetroRow>>({});
  const { busy, run } = useAction();
  const value = (k: keyof RetroRow) => draft[k] ?? query.data?.[k] ?? "";
  return (
    <Load query={query}>
      <form className="space-y-4" onSubmit={async (e) => { e.preventDefault(); if (await run(() => must(supabase.from("sprint_retrospectives").upsert({ sprint_id: id, went_well: value("went_well"), to_improve: value("to_improve"), action_items: value("action_items") })), "Retrospective saved")) setDraft({}); }}>
        <div className="grid gap-4 lg:grid-cols-3">{PARTS.map(([k, label]) => <Panel key={k}><Field label={label}>{(fid) => <Textarea id={fid} rows={8} readOnly={!manager} placeholder={manager ? "One point per line" : "Nothing recorded"} value={value(k)} onChange={(e) => setDraft({ ...draft, [k]: e.target.value })} />}</Field></Panel>)}</div>
        {manager && <Button type="submit" disabled={busy || !Object.keys(draft).length}>Save retrospective</Button>}
      </form>
    </Load>
  );
}
