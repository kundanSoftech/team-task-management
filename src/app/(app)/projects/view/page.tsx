"use client";

import { Archive, Pencil, Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useForms } from "@/components/forms";
import { PlanTab, Timeline, usePlan } from "@/components/projects/plan";
import { Bar, Empty, Failed, Loading, PageHeader, Panel, Person, Pill, useAction, useConfirm } from "@/components/shared";
import { ActivityList } from "@/components/shared/activity";
import { Markdown } from "@/components/shared/markdown";
import { TaskViews } from "@/components/tasks/task-views";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useParamState } from "@/hooks/use-params";
import { useQuery } from "@/hooks/use-query";
import { useMe, useProjects } from "@/lib/permissions/auth";
import { must, mustChange, supabase } from "@/lib/supabase/client";
import { showDate, today } from "@/lib/utils/dates";
import type { Milestone, Sprint } from "@/types";

export default function ProjectPage() {
  const { get, set } = useParamState();
  const id = get("id") ?? "";
  const { byId, manages, loading, error } = useProjects();
  const { isAdmin } = useMe();
  const project = byId.get(id);
  const members = useQuery(project ? `project-members:${id}` : null, () => must<{ user_id: string }[]>(supabase.from("project_members").select("user_id").eq("project_id", id)));
  const milestones = usePlan<Milestone>("milestone_overview", id || null);
  const sprints = usePlan<Sprint>("sprint_overview", id || null);
  const form = useForms();
  const confirm = useConfirm();
  const router = useRouter();
  const { busy, run } = useAction();

  if (loading) return <Loading />;
  if (error) return <Failed message={error} />;
  if (!project) return <Empty title="Project not found" action={<Button onClick={() => router.push("/projects/")}>See all projects</Button>}>It may have been deleted, or you don&apos;t have access.</Empty>;
  const manager = manages(id);
  const archived = project.status === "archived";

  const remove = () => confirm({
    title: `Delete ${project.name}?`, body: `This permanently deletes the project with its ${project.total_tasks} tasks, milestones, sprints, comments and files. Archive it instead if you may need it again.`, action: "Delete project", done: "Project deleted",
    work: async () => {
      const files = await must<{ storage_path: string }[]>(supabase.from("task_attachments").select("storage_path, tasks!inner(project_id)").eq("tasks.project_id", id));
      for (let i = 0; i < files.length; i += 100) await must(supabase.storage.from("task-attachments").remove(files.slice(i, i + 100).map((f) => f.storage_path)));
      await mustChange(supabase.from("projects").delete().eq("id", id).select("id"));
      router.replace("/projects/");
    },
  });

  return (
    <>
      <PageHeader title={project.name} description={`${project.code}, ${showDate(project.start_date)} to ${showDate(project.end_date)}`}>
        <Pill kind="project" value={project.status} /><Pill kind="priority" value={project.priority} />
        {manager && <Button variant="outline" onClick={() => form({ kind: "project", record: project })}><Pencil />Edit</Button>}
        {manager && <Button variant="outline" disabled={busy} onClick={() => run(() => mustChange(supabase.from("projects").update({ status: archived ? "active" : "archived" }).eq("id", id).select("id")), archived ? "Project restored" : "Project archived")}><Archive />{archived ? "Restore" : "Archive"}</Button>}
        {isAdmin && <Button variant="destructive" size="icon" aria-label="Delete project" onClick={remove}><Trash2 /></Button>}
      </PageHeader>
      <Tabs value={get("tab") ?? "overview"} onValueChange={(v) => set({ tab: v === "overview" ? null : String(v) })}>
        <div className="overflow-x-auto"><TabsList><TabsTrigger value="overview">Overview</TabsTrigger><TabsTrigger value="tasks">Tasks</TabsTrigger><TabsTrigger value="milestones">Milestones</TabsTrigger><TabsTrigger value="sprints">Sprints</TabsTrigger><TabsTrigger value="activity">Activity</TabsTrigger></TabsList></div>
        <TabsContent value="overview" className="grid gap-4 pt-4 lg:grid-cols-3">
          <div className="space-y-4 lg:col-span-2">
            <Panel title="Progress"><Bar value={project.progress} label="Project progress" /><p className="mt-2 text-sm text-muted-foreground">{project.completed_tasks} of {project.total_tasks} tasks completed{project.overdue_tasks > 0 && `, ${project.overdue_tasks} overdue`}</p></Panel>
            <Panel title="Timeline"><Timeline items={[
              ...(milestones.data ?? []).map((m) => ({ id: m.id, name: m.name, start: m.start_date, end: m.due_date, progress: m.progress, late: m.effective_status === "delayed" })),
              ...(sprints.data ?? []).filter((s) => s.status !== "cancelled").map((s) => ({ id: s.id, name: s.name, start: s.start_date, end: s.end_date, progress: s.progress, late: s.status === "active" && s.end_date < today() })),
            ]} /></Panel>
            <Panel title="Description">{project.description ? <Markdown>{project.description}</Markdown> : <p className="text-sm text-muted-foreground">No description</p>}</Panel>
          </div>
          <div className="space-y-4">
            <Panel title="Project manager">{project.manager_id ? <Person id={project.manager_id} /> : <p className="text-sm text-muted-foreground">No manager</p>}</Panel>
            <Panel title={`Team (${members.data?.length ?? 0})`}><ul className="space-y-2">{members.data?.map((m) => <li key={m.user_id}><Person id={m.user_id} /></li>)}</ul></Panel>
            <Panel title="Record"><p className="flex items-center gap-2 text-sm text-muted-foreground">Created {showDate(project.created_at)}{project.created_by && <> by <Person id={project.created_by} /></>}</p><p className="mt-1 text-sm text-muted-foreground">Updated {showDate(project.updated_at)}</p></Panel>
          </div>
        </TabsContent>
        <TabsContent value="tasks" className="pt-4">{manager && <Button className="mb-3" onClick={() => form({ kind: "task", defaults: { project_id: id } })}>Create task</Button>}<TaskViews fixed={{ project: id }} /></TabsContent>
        <TabsContent value="milestones" className="pt-4"><PlanTab kind="milestone" project={id} /></TabsContent>
        <TabsContent value="sprints" className="pt-4"><PlanTab kind="sprint" project={id} /></TabsContent>
        <TabsContent value="activity" className="max-w-2xl pt-4"><Panel><ActivityList by="project_id" value={id} /></Panel></TabsContent>
      </Tabs>
    </>
  );
}
