"use client";

import { Loader2 } from "lucide-react";
import { createContext, useCallback, useContext, useState } from "react";
import { useAskTested } from "@/components/shared";
import { Field, MarkdownField, PeoplePick, Pick, useAction } from "@/components/forms/parts";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { COMMAND_CATEGORIES, LANGUAGES, MILESTONE_STATUS, NOTE_CATEGORIES, options, PRIORITY, PROJECT_STATUS, SPRINT_STATUS, TASK_STATUS } from "@/config/constants";
import { useQuery } from "@/hooks/use-query";
import { useMe, useMembers, useProjects } from "@/lib/permissions/auth";
import { must, mustChange, supabase } from "@/lib/supabase/client";
import { commandSchema, type Errors, milestoneSchema, noteSchema, projectSchema, sprintSchema, taskSchema, validate } from "@/lib/validations";
import type { Command, Milestone, Note, Project, Sprint, Task } from "@/types";

export type FormRequest =
  | { kind: "task"; record?: Task; defaults?: Partial<Task> }
  | { kind: "project"; record?: Project }
  | { kind: "milestone"; record?: Milestone; defaults?: Partial<Milestone> }
  | { kind: "sprint"; record?: Sprint; defaults?: Partial<Sprint> }
  | { kind: "note"; record?: Note }
  | { kind: "command"; record?: Command };

const FormContext = createContext<(r: FormRequest) => void>(() => undefined);
/** Opens the create or edit dialog for any record type, from anywhere in the app. */
export const useForms = () => useContext(FormContext);

export function FormProvider({ children }: { children: React.ReactNode }) {
  const [request, setRequest] = useState<FormRequest | null>(null);
  const [open, setOpen] = useState(false);
  const [count, setCount] = useState(0);
  const show = useCallback((r: FormRequest) => { setRequest(r); setCount((c) => c + 1); setOpen(true); }, []);
  const close = () => setOpen(false);
  return (
    <FormContext.Provider value={show}>
      {children}
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-h-[calc(100dvh-2rem)] overflow-y-auto sm:max-w-2xl">
          {request && (
            <div key={count} className="contents">
              <DialogHeader>
                <DialogTitle className="text-lg">{request.record ? "Edit" : "New"} {request.kind}</DialogTitle>
                <DialogDescription className="sr-only">Fill in the details and save.</DialogDescription>
              </DialogHeader>
              {request.kind === "task" && <TaskForm record={request.record} defaults={request.defaults} close={close} />}
              {request.kind === "project" && <ProjectForm record={request.record} close={close} />}
              {request.kind === "milestone" && <MilestoneForm record={request.record} defaults={request.defaults} close={close} />}
              {request.kind === "sprint" && <SprintForm record={request.record} defaults={request.defaults} close={close} />}
              {(request.kind === "note" || request.kind === "command") && <KnowledgeForm kind={request.kind} record={request.record as Command | undefined} close={close} />}
            </div>
          )}
        </DialogContent>
      </Dialog>
    </FormContext.Provider>
  );
}

function useDraft<T extends object>(initial: T) {
  const [v, setV] = useState(initial);
  const [errors, setErrors] = useState<Errors>({});
  return { v, errors, setErrors, set: (change: Partial<T>) => { setV((old) => ({ ...old, ...change })); setErrors({}); } };
}

function Actions({ busy, label, close }: { busy: boolean; label: string; close: () => void }) {
  return (
    <div className="col-span-full flex justify-end gap-2 pt-1">
      <Button type="button" variant="outline" onClick={close}>Cancel</Button>
      <Button type="submit" disabled={busy}>{busy && <Loader2 className="animate-spin" />}{label}</Button>
    </div>
  );
}

const grid = "grid gap-4 sm:grid-cols-2";
const DateInput = ({ id, value, onChange, invalid }: { id: string; value: string | null; onChange: (v: string | null) => void; invalid?: boolean }) =>
  <Input id={id} type="date" className="bg-card" aria-invalid={invalid} value={value ?? ""} onChange={(e) => onChange(e.target.value || null)} />;
const NumberInput = ({ id, value, onChange, step = "1" }: { id: string; value: number | null; onChange: (v: number | null) => void; step?: string }) =>
  <Input id={id} type="number" min={0} step={step} inputMode="decimal" className="bg-card" value={value ?? ""} onChange={(e) => onChange(e.target.value === "" ? null : Number(e.target.value))} />;

function usePeopleOptions() {
  const { assignable, name } = useMembers();
  return assignable.map((m) => ({ value: m.user_id, label: name(m.user_id) }));
}

function TaskForm({ record, defaults, close }: { record?: Task; defaults?: Partial<Task>; close: () => void }) {
  const me = useMe();
  const askTested = useAskTested();
  const { projects: visible, managed, manages } = useProjects();
  const base = record ?? defaults;
  const full = !record || manages(record.project_id) || record.created_by === me.id; // other assignees may only edit progress fields
  const { v, set, errors, setErrors } = useDraft({
    project_id: base?.project_id ?? (visible.length === 1 ? visible[0].id : null) as string | null, milestone_id: base?.milestone_id ?? null, sprint_id: base?.sprint_id ?? null,
    title: base?.title ?? "", description: base?.description ?? "", priority: base?.priority ?? "medium", status: base?.status ?? "todo",
    start_date: base?.start_date ?? null, due_date: base?.due_date ?? null, estimated_hours: base?.estimated_hours ?? null,
    actual_hours: base?.actual_hours ?? null, story_points: base?.story_points ?? null,
    people: record?.task_assignees.map((a) => a.user_id) ?? [], tags: record?.task_tags.map((t) => t.tag).join(", ") ?? "",
  });
  const leads = v.project_id ? manages(v.project_id) : managed.length > 0;
  const { busy, run } = useAction();
  const plan = useQuery(v.project_id ? `plan-options:${v.project_id}` : null, async () => {
    const [milestones, sprints] = await Promise.all([
      must<{ id: string; name: string }[]>(supabase.from("milestones").select("id, name").eq("project_id", v.project_id!).order("due_date")),
      must<{ id: string; name: string; status: string }[]>(supabase.from("sprints").select("id, name, status").eq("project_id", v.project_id!).order("number", { ascending: false })),
    ]);
    return { milestones, sprints };
  });

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const found = validate(taskSchema, v);
    if (Object.keys(found).length) return setErrors(found);
    const { people, tags, ...task } = v;
    const fields = full ? task : { status: v.status, description: v.description, actual_hours: v.actual_hours };
    const ok = await run(() => must(supabase.rpc("save_task", {
      p_id: record?.id ?? null, p_task: fields, p_assignees: full ? people : null, p_tags: full ? tags.split(",").map((t) => t.trim()).filter(Boolean) : null,
    })), record ? "Task saved" : "Task created");
    if (ok) close();
  }
  const projects = !record ? visible : !managed.some((p) => p.id === record.project_id) && record.project ? [...managed, record.project] : managed;

  return (
    <form onSubmit={submit} className={grid} noValidate>
      {full && <Field label="Title" error={errors.title} className="col-span-full">{(id) => <Input id={id} autoFocus maxLength={240} className="bg-card" value={v.title} onChange={(e) => set({ title: e.target.value })} />}</Field>}
      <Field label="Description" className="col-span-full">{(id) => <MarkdownField id={id} value={v.description} onChange={(description) => set({ description })} />}</Field>
      {full && <>
        <Field label="Project" error={errors.project_id}>{(id) => <Pick id={id} label="Choose a project" className="w-full" disabled={!!record && !manages(record.project_id)} value={v.project_id} onChange={(project_id) => set({ project_id, milestone_id: null, sprint_id: null })} items={projects.map((p) => ({ value: p.id, label: p.name }))} />}</Field>
        <Field label="Assigned to" hint={!record && !leads ? "Leave empty to assign it to yourself" : undefined}>{(id) => <PeoplePick id={id} value={v.people} onChange={(people) => set({ people })} />}</Field>
        <Field label="Milestone">{(id) => <Pick id={id} label="Milestone" className="w-full" empty="No milestone" disabled={!v.project_id} value={v.milestone_id} onChange={(milestone_id) => set({ milestone_id })} items={(plan.data?.milestones ?? []).map((m) => ({ value: m.id, label: m.name }))} />}</Field>
        <Field label="Sprint">{(id) => <Pick id={id} label="Sprint" className="w-full" empty="No sprint" disabled={!v.project_id} value={v.sprint_id} onChange={(sprint_id) => set({ sprint_id })} items={(plan.data?.sprints ?? []).filter((s) => s.status === "planned" || s.status === "active" || s.id === v.sprint_id).map((s) => ({ value: s.id, label: s.name }))} />}</Field>
      </>}
      <Field label="Status">{(id) => <Pick id={id} label="Status" className="w-full" value={v.status} onChange={async (s) => { if (s !== "completed" || record?.status === "completed" || (await askTested())) set({ status: s as Task["status"] }); }} items={options(TASK_STATUS)} />}</Field>
      {full && <>
        <Field label="Priority">{(id) => <Pick id={id} label="Priority" className="w-full" value={v.priority} onChange={(p) => set({ priority: p as Task["priority"] })} items={options(PRIORITY)} />}</Field>
        <Field label="Start date">{(id) => <DateInput id={id} value={v.start_date} onChange={(start_date) => set({ start_date })} />}</Field>
        <Field label="Due date" error={errors.due_date}>{(id) => <DateInput id={id} value={v.due_date} onChange={(due_date) => set({ due_date })} />}</Field>
        <Field label="Estimated hours" error={errors.estimated_hours}>{(id) => <NumberInput id={id} step="0.25" value={v.estimated_hours} onChange={(estimated_hours) => set({ estimated_hours })} />}</Field>
      </>}
      <Field label="Actual hours" error={errors.actual_hours}>{(id) => <NumberInput id={id} step="0.25" value={v.actual_hours} onChange={(actual_hours) => set({ actual_hours })} />}</Field>
      {full && <>
        <Field label="Story points" error={errors.story_points}>{(id) => <NumberInput id={id} value={v.story_points} onChange={(story_points) => set({ story_points })} />}</Field>
        <Field label="Tags" hint="Separate tags with commas">{(id) => <Input id={id} className="bg-card" value={v.tags} onChange={(e) => set({ tags: e.target.value })} />}</Field>
      </>}
      <Actions busy={busy} close={close} label={record ? "Save task" : "Create task"} />
    </form>
  );
}

const suggestCode = (name: string) => name.replace(/[^A-Za-z0-9]/g, "").replace(/^\d+/, "").slice(0, 4).toUpperCase();

function ProjectForm({ record, close }: { record?: Project; close: () => void }) {
  const me = useMe();
  const people = usePeopleOptions();
  const members = useQuery(record ? `project-members:${record.id}` : null, () => must<{ user_id: string }[]>(supabase.from("project_members").select("user_id").eq("project_id", record!.id)));
  const { v, set, errors, setErrors } = useDraft({
    name: record?.name ?? "", code: record?.code ?? "", description: record?.description ?? "", manager_id: record ? record.manager_id : me.id as string | null,
    start_date: record?.start_date ?? null, end_date: record?.end_date ?? null, priority: record?.priority ?? "medium", status: record?.status ?? "planning",
    team: null as string[] | null,
  });
  const team = v.team ?? members.data?.map((m) => m.user_id) ?? [];
  const { busy, run } = useAction();
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const found = validate(projectSchema, v);
    if (Object.keys(found).length) return setErrors(found);
    const { team: changed, ...project } = v;
    const ok = await run(() => must(supabase.rpc("save_project", {
      p_id: record?.id ?? null, p_project: record ? project : { ...project, organization_id: me.orgId }, p_members: changed ?? (record ? null : []),
    })), record ? "Project saved" : "Project created");
    if (ok) close();
  }
  return (
    <form onSubmit={submit} className={grid} noValidate>
      <Field label="Project name" error={errors.name}>{(id) => <Input id={id} autoFocus maxLength={160} className="bg-card" value={v.name}
        onChange={(e) => set({ name: e.target.value, ...(!record && v.code === suggestCode(v.name) && { code: suggestCode(e.target.value) }) })} />}</Field>
      <Field label="Project code" error={errors.code} hint="Prefix for task numbers, such as WEB-12">{(id) => <Input id={id} maxLength={10} className="bg-card uppercase" value={v.code} onChange={(e) => set({ code: e.target.value.toUpperCase() })} />}</Field>
      <Field label="Description" className="col-span-full">{(id) => <MarkdownField id={id} rows={4} value={v.description} onChange={(description) => set({ description })} />}</Field>
      <Field label="Project manager">{(id) => <Pick id={id} label="Project manager" className="w-full" empty={me.isAdmin ? "No manager" : undefined} value={v.manager_id} onChange={(manager_id) => set({ manager_id })} items={people} />}</Field>
      <Field label="Team members">{(id) => <PeoplePick id={id} value={team} onChange={(t) => set({ team: t })} />}</Field>
      <Field label="Status">{(id) => <Pick id={id} label="Status" className="w-full" value={v.status} onChange={(s) => set({ status: s as Project["status"] })} items={options(PROJECT_STATUS)} />}</Field>
      <Field label="Priority">{(id) => <Pick id={id} label="Priority" className="w-full" value={v.priority} onChange={(p) => set({ priority: p as Project["priority"] })} items={options(PRIORITY)} />}</Field>
      <Field label="Start date">{(id) => <DateInput id={id} value={v.start_date} onChange={(start_date) => set({ start_date })} />}</Field>
      <Field label="End date" error={errors.end_date}>{(id) => <DateInput id={id} value={v.end_date} onChange={(end_date) => set({ end_date })} />}</Field>
      <Actions busy={busy} close={close} label={record ? "Save project" : "Create project"} />
    </form>
  );
}

function MilestoneForm({ record, defaults, close }: { record?: Milestone; defaults?: Partial<Milestone>; close: () => void }) {
  const { managed } = useProjects();
  const people = usePeopleOptions();
  const base = record ?? defaults;
  const { v, set, errors, setErrors } = useDraft({
    project_id: base?.project_id ?? null as string | null, name: base?.name ?? "", description: base?.description ?? "", owner_id: base?.owner_id ?? null as string | null,
    start_date: base?.start_date ?? null as string | null, due_date: base?.due_date ?? null as string | null, status: base?.status ?? "upcoming",
  });
  const { busy, run } = useAction();
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const found = validate(milestoneSchema, v);
    if (Object.keys(found).length) return setErrors(found);
    const row = { ...v, name: v.name.trim() };
    const ok = await run(() => record ? mustChange(supabase.from("milestones").update(row).eq("id", record.id).select("id")) : must(supabase.from("milestones").insert(row)),
      record ? "Milestone saved" : "Milestone created");
    if (ok) close();
  }
  return (
    <form onSubmit={submit} className={grid} noValidate>
      <Field label="Milestone name" error={errors.name} className="col-span-full">{(id) => <Input id={id} autoFocus maxLength={160} className="bg-card" value={v.name} onChange={(e) => set({ name: e.target.value })} />}</Field>
      <Field label="Description" className="col-span-full">{(id) => <Textarea id={id} rows={3} className="bg-card" value={v.description} onChange={(e) => set({ description: e.target.value })} />}</Field>
      <Field label="Project" error={errors.project_id}>{(id) => <Pick id={id} label="Choose a project" className="w-full" disabled={!!record} value={v.project_id} onChange={(project_id) => set({ project_id })} items={managed.map((p) => ({ value: p.id, label: p.name }))} />}</Field>
      <Field label="Owner">{(id) => <Pick id={id} label="Owner" className="w-full" empty="No owner" value={v.owner_id} onChange={(owner_id) => set({ owner_id })} items={people} />}</Field>
      <Field label="Start date">{(id) => <DateInput id={id} value={v.start_date} onChange={(start_date) => set({ start_date })} />}</Field>
      <Field label="Due date" error={errors.due_date}>{(id) => <DateInput id={id} value={v.due_date} onChange={(due_date) => set({ due_date })} />}</Field>
      <Field label="Status" hint="Unfinished milestones show as delayed once the due date passes">{(id) => <Pick id={id} label="Status" className="w-full" value={v.status} onChange={(s) => set({ status: s as Milestone["status"] })} items={options(MILESTONE_STATUS)} />}</Field>
      <Actions busy={busy} close={close} label={record ? "Save milestone" : "Create milestone"} />
    </form>
  );
}

function SprintForm({ record, defaults, close }: { record?: Sprint; defaults?: Partial<Sprint>; close: () => void }) {
  const { managed } = useProjects();
  const people = usePeopleOptions();
  const base = record ?? defaults;
  const { v, set, errors, setErrors } = useDraft({
    project_id: base?.project_id ?? null as string | null, name: base?.name ?? null as string | null, goal: base?.goal ?? "", number: base?.number ?? null as number | null,
    start_date: base?.start_date ?? null as string | null, end_date: base?.end_date ?? null as string | null, owner_id: base?.owner_id ?? null as string | null, status: base?.status ?? "planned",
  });
  const last = useQuery(!record && v.project_id ? `last-sprint:${v.project_id}` : null, async () =>
    (await must<{ number: number }[]>(supabase.from("sprints").select("number").eq("project_id", v.project_id!).order("number", { ascending: false }).limit(1)))[0]?.number ?? 0);
  const number = v.number ?? (last.data !== undefined ? last.data + 1 : null);
  const name = v.name ?? (number ? `Sprint ${number}` : "");
  const { busy, run } = useAction();
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const row = { ...v, number, name: name.trim() };
    const found = validate(sprintSchema, row);
    if (Object.keys(found).length) return setErrors(found);
    const ok = await run(() => record ? mustChange(supabase.from("sprints").update(row).eq("id", record.id).select("id")) : must(supabase.from("sprints").insert(row)),
      record ? "Sprint saved" : "Sprint created");
    if (ok) close();
  }
  return (
    <form onSubmit={submit} className={grid} noValidate>
      <Field label="Project" error={errors.project_id}>{(id) => <Pick id={id} label="Choose a project" className="w-full" disabled={!!record} value={v.project_id} onChange={(project_id) => set({ project_id })} items={managed.map((p) => ({ value: p.id, label: p.name }))} />}</Field>
      <Field label="Sprint number" error={errors.number}>{(id) => <NumberInput id={id} value={number} onChange={(n) => set({ number: n })} />}</Field>
      <Field label="Sprint name" error={errors.name} className="col-span-full">{(id) => <Input id={id} maxLength={160} className="bg-card" value={name} onChange={(e) => set({ name: e.target.value })} />}</Field>
      <Field label="Sprint goal" className="col-span-full">{(id) => <Textarea id={id} rows={2} className="bg-card" value={v.goal} onChange={(e) => set({ goal: e.target.value })} />}</Field>
      <Field label="Start date" error={errors.start_date}>{(id) => <DateInput id={id} value={v.start_date} onChange={(start_date) => set({ start_date })} />}</Field>
      <Field label="End date" error={errors.end_date}>{(id) => <DateInput id={id} value={v.end_date} onChange={(end_date) => set({ end_date })} />}</Field>
      <Field label="Owner">{(id) => <Pick id={id} label="Owner" className="w-full" empty="No owner" value={v.owner_id} onChange={(owner_id) => set({ owner_id })} items={people} />}</Field>
      <Field label="Status">{(id) => <Pick id={id} label="Status" className="w-full" value={v.status} onChange={(s) => set({ status: s as Sprint["status"] })} items={options(SPRINT_STATUS)} />}</Field>
      <Actions busy={busy} close={close} label={record ? "Save sprint" : "Create sprint"} />
    </form>
  );
}

function KnowledgeForm({ kind, record, close }: { kind: "note" | "command"; record?: Command; close: () => void }) {
  const { orgId } = useMe();
  const isCommand = kind === "command";
  const { v, set, errors, setErrors } = useDraft({
    title: record?.title ?? "", description: record?.description ?? "", content: record?.content ?? "", category: record?.category ?? "General",
    language: record?.language ?? "bash", tags: record?.tags.join(", ") ?? "", shared: record?.visibility === "shared", is_pinned: record?.is_pinned ?? false,
  });
  const { busy, run } = useAction();
  const categories = [...new Set([...(isCommand ? COMMAND_CATEGORIES : NOTE_CATEGORIES), v.category])];
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const found = validate(isCommand ? commandSchema : noteSchema, v);
    if (Object.keys(found).length) return setErrors(found);
    const row = {
      title: v.title.trim(), content: v.content, category: v.category, is_pinned: v.is_pinned, visibility: v.shared ? "shared" : "private",
      tags: [...new Set(v.tags.split(",").map((t) => t.trim().toLowerCase()).filter(Boolean))], ...(isCommand && { description: v.description, language: v.language }),
    };
    const table = isCommand ? "saved_commands" : "saved_notes";
    const ok = await run(() => record ? mustChange(supabase.from(table).update(row).eq("id", record.id).select("id")) : must(supabase.from(table).insert({ ...row, organization_id: orgId })),
      isCommand ? "Command saved" : "Note saved");
    if (ok) close();
  }
  return (
    <form onSubmit={submit} className={grid} noValidate>
      <Field label="Title" error={errors.title} className="col-span-full">{(id) => <Input id={id} autoFocus maxLength={200} className="bg-card" value={v.title} onChange={(e) => set({ title: e.target.value })} />}</Field>
      {isCommand ? <>
        <Field label="Command" error={errors.content} className="col-span-full" hint="Don't save passwords or access tokens here">{(id) => <Textarea id={id} rows={5} spellCheck={false} className="bg-card font-mono text-xs" value={v.content} onChange={(e) => set({ content: e.target.value })} />}</Field>
        <Field label="What it does" className="col-span-full">{(id) => <Textarea id={id} rows={2} className="bg-card" value={v.description} onChange={(e) => set({ description: e.target.value })} />}</Field>
        <Field label="Language">{(id) => <Pick id={id} label="Language" className="w-full" value={v.language} onChange={(l) => set({ language: l ?? "bash" })} items={LANGUAGES.map((l) => ({ value: l, label: l }))} />}</Field>
      </> : <Field label="Content" className="col-span-full">{(id) => <MarkdownField id={id} rows={10} value={v.content} onChange={(content) => set({ content })} />}</Field>}
      <Field label="Category">{(id) => <Pick id={id} label="Category" className="w-full" value={v.category} onChange={(c) => set({ category: c ?? "General" })} items={categories.map((c) => ({ value: c, label: c }))} />}</Field>
      <Field label="Tags" hint="Separate tags with commas">{(id) => <Input id={id} className="bg-card" value={v.tags} onChange={(e) => set({ tags: e.target.value })} />}</Field>
      <div className="col-span-full flex flex-wrap gap-6">
        <label className="flex items-center gap-2 text-sm"><Switch checked={v.shared} onCheckedChange={(shared) => set({ shared })} />Share with the team</label>
        <label className="flex items-center gap-2 text-sm"><Switch checked={v.is_pinned} onCheckedChange={(is_pinned) => set({ is_pinned })} />Pin to the top</label>
      </div>
      <Actions busy={busy} close={close} label={isCommand ? "Save command" : "Save note"} />
    </form>
  );
}
