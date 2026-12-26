"use client";

import { Copy, Download, Paperclip, Pencil, Plus, Trash2 } from "lucide-react";
import { useRef, useState } from "react";
import { useForms } from "@/components/forms";
import { Bar, Failed, Field, Loading, People, Person, Pick, Pill, useAction, useConfirm, useAskTested } from "@/components/shared";
import { ActivityList } from "@/components/shared/activity";
import { Markdown } from "@/components/shared/markdown";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Sheet, SheetContent, SheetDescription, SheetTitle } from "@/components/ui/sheet";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { options, PRIORITY, TASK_STATUS } from "@/config/constants";
import { useParamState } from "@/hooks/use-params";
import { useQuery } from "@/hooks/use-query";
import { useMe, useMembers, useProjects } from "@/lib/permissions/auth";
import { must, mustChange, supabase } from "@/lib/supabase/client";
import { ago, isOverdue, showDate, showDateTime } from "@/lib/utils/dates";
import type { Attachment, Comment, Subtask, Task } from "@/types";
import { loadTasks, taskKey, taskProgress, taskQuery } from "./data";
import { DueDate } from "./task-views";

const MAX_FILE = 10 * 1024 * 1024;

/** Side panel shown on any page while `?task=<id>` is in the address. */
export function TaskPanel() {
  const { get, set } = useParamState();
  const { orgId } = useMe();
  const id = get("task");
  const query = useQuery(id && orgId ? `task:${id}` : null, async () => (await loadTasks(taskQuery(orgId).eq("id", id!))).tasks[0] ?? null);
  return (
    <Sheet open={!!id} onOpenChange={(open) => { if (!open) set({ task: null }); }}>
      <SheetContent className="gap-0 overflow-y-auto p-5 data-[side=right]:w-full data-[side=right]:sm:max-w-2xl">
        {query.data ? <TaskDetail key={query.data.id} task={query.data} close={() => set({ task: null })} /> : (
          <><SheetTitle>Task</SheetTitle><SheetDescription className="sr-only">Task details</SheetDescription><div className="mt-4">
            {query.error ? <Failed message={query.error} /> : query.data === null ? <p className="text-sm text-muted-foreground">This task was deleted, or you don&apos;t have access to it.</p> : <Loading />}
          </div></>
        )}
      </SheetContent>
    </Sheet>
  );
}

function TaskDetail({ task, close }: { task: Task; close: () => void }) {
  const me = useMe();
  const { name } = useMembers();
  const { manages } = useProjects();
  const { set } = useParamState();
  const form = useForms();
  const confirm = useConfirm();
  const { busy, run } = useAction();
  const askTested = useAskTested();
  const manager = manages(task.project_id);
  const editor = manager || task.created_by === me.id || task.task_assignees.some((a) => a.user_id === me.id);

  const duplicate = () => run(async () => {
    const { project_id, milestone_id, sprint_id, description, priority, start_date, due_date, estimated_hours, story_points } = task;
    const id = await must<string>(supabase.rpc("save_task", {
      p_id: null, p_task: { project_id, milestone_id, sprint_id, description, priority, start_date, due_date, estimated_hours, story_points, title: `Copy of ${task.title}`.slice(0, 240) },
      p_assignees: task.task_assignees.map((a) => a.user_id), p_tags: task.task_tags.map((t) => t.tag),
    }));
    set({ task: id });
  }, "Task duplicated");
  const remove = () => confirm({
    title: "Delete this task?", body: `“${task.title}” and its subtasks, comments and files will be permanently deleted.`, action: "Delete task", done: "Task deleted",
    work: async () => {
      const files = await must<{ storage_path: string }[]>(supabase.from("task_attachments").select("storage_path").eq("task_id", task.id));
      if (files.length) await must(supabase.storage.from("task-attachments").remove(files.map((f) => f.storage_path)));
      await mustChange(supabase.from("tasks").delete().eq("id", task.id).select("id"));
      close();
    },
  });

  const facts: [string, React.ReactNode][] = [
    ["Project", task.project?.name], ["Assigned to", <span key="a" className="flex flex-col gap-1">{task.task_assignees.length ? task.task_assignees.map((a) => <Person key={a.user_id} id={a.user_id} />) : "Nobody"}</span>],
    ["Milestone", task.milestone?.name ?? "None"], ["Sprint", task.sprint?.name ?? "None"],
    ["Start date", showDate(task.start_date)], ["Due date", <DueDate key="d" task={task} />],
    ["Hours", `${task.actual_hours ?? 0} of ${task.estimated_hours ?? "no estimate"}`], ["Story points", task.story_points ?? "None"],
    ["Created", `${showDate(task.created_at)} by ${task.created_by ? name(task.created_by) : "a former member"}`], ["Completed", task.completed_at ? showDateTime(task.completed_at) : "Not yet"],
  ];

  return (
    <div className="space-y-5">
      <div className="pr-8">
        <p className="text-sm text-muted-foreground tabular-nums">{taskKey(task)}</p>
        <SheetTitle className="text-xl leading-snug font-semibold">{task.title}</SheetTitle>
        <SheetDescription className="sr-only">Task details, subtasks, files, comments and history</SheetDescription>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        {editor ? <Pick label="Status" value={task.status} disabled={busy} items={options(TASK_STATUS)}
          onChange={async (s) => { if (s === "completed" && task.status !== "completed" && !(await askTested())) return; await run(() => mustChange(supabase.from("tasks").update({ status: s }).eq("id", task.id).select("id")), `Moved to ${TASK_STATUS[s as Task["status"]].label}`); }} /> : <Pill kind="task" value={task.status} />}
        <Pill kind="priority" value={task.priority} />
        {isOverdue(task) && <span className="text-sm font-medium text-st-red">Overdue</span>}
        <span className="ml-auto flex gap-1">
          {editor && <Button variant="outline" size="sm" onClick={() => form({ kind: "task", record: task })}><Pencil />Edit</Button>}
          {manager && <><Button variant="outline" size="sm" disabled={busy} onClick={duplicate}><Copy />Duplicate</Button><Button variant="destructive" size="icon-sm" aria-label="Delete task" onClick={remove}><Trash2 /></Button></>}
        </span>
      </div>
      <dl className="grid grid-cols-2 gap-x-4 gap-y-3 rounded-xl bg-muted/60 p-4 text-sm">{facts.map(([k, v]) => <div key={k} className="min-w-0"><dt className="text-xs text-muted-foreground">{k}</dt><dd className="mt-0.5 wrap-anywhere">{v}</dd></div>)}</dl>
      {task.task_tags.length > 0 && <div className="flex flex-wrap gap-1.5">{task.task_tags.map((t) => <button key={t.tag} type="button" onClick={() => set({ tag: t.tag, task: null })} className="rounded-md bg-secondary px-2 py-0.5 text-xs hover:bg-accent">{t.tag}</button>)}</div>}
      <section><h3 className="mb-1.5 text-sm font-semibold">Description</h3>{task.description ? <Markdown>{task.description}</Markdown> : <p className="text-sm text-muted-foreground">No description</p>}</section>
      <Subtasks task={task} editor={editor} manager={manager} />
      <Files task={task} editor={editor} manager={manager} />
      <Tabs defaultValue="comments">
        <TabsList><TabsTrigger value="comments">Comments</TabsTrigger><TabsTrigger value="activity">Activity</TabsTrigger></TabsList>
        <TabsContent value="comments" className="pt-3"><Comments task={task} manager={manager} /></TabsContent>
        <TabsContent value="activity" className="pt-3"><ActivityList by="task_id" value={task.id} inTask /></TabsContent>
      </Tabs>
    </div>
  );
}

function Subtasks({ task, editor, manager }: { task: Task; editor: boolean; manager: boolean }) {
  const me = useMe();
  const { assignable, name } = useMembers();
  const confirm = useConfirm();
  const { busy, run } = useAction();
  const [editing, setEditing] = useState<string | null>(null); // subtask id, or "new"
  const query = useQuery(`subtasks:${task.id}`, () => must<Subtask[]>(supabase.from("subtasks").select("*").eq("task_id", task.id).order("created_at")));
  const list = query.data ?? [];
  const done = list.filter((s) => s.status === "completed").length;
  const people = assignable.map((m) => ({ value: m.user_id, label: name(m.user_id) }));

  async function save(e: React.FormEvent<HTMLFormElement>, draft: SubtaskDraft, id?: string) {
    e.preventDefault();
    if (!draft.title.trim()) return;
    const row = { ...draft, title: draft.title.trim() };
    if (await run(() => id ? mustChange(supabase.from("subtasks").update(row).eq("id", id).select("id")) : must(supabase.from("subtasks").insert({ ...row, task_id: task.id })), id ? "Subtask saved" : "Subtask added")) setEditing(null);
  }
  return (
    <section>
      <div className="mb-2 flex items-center justify-between gap-2">
        <h3 className="text-sm font-semibold">Subtasks{list.length > 0 && <span className="font-normal text-muted-foreground"> {done} completed, {list.length - done} pending</span>}</h3>
        {editor && editing !== "new" && <Button size="sm" variant="ghost" onClick={() => setEditing("new")}><Plus />Add subtask</Button>}
      </div>
      {list.length > 0 && <Bar value={taskProgress({ ...task, subtasks: list })} label="Subtask progress" className="mb-2" />}
      {query.error && <Failed message={query.error} />}
      <ul className="divide-y rounded-xl border empty:hidden">
        {list.map((s) => {
          const mine = editor || s.assignee_id === me.id;
          return editing === s.id ? <li key={s.id} className="p-3"><SubtaskForm initial={s} people={people} busy={busy} cancel={() => setEditing(null)} save={(e, d) => save(e, d, s.id)} /></li> : (
            <li key={s.id} className="flex flex-wrap items-center gap-x-3 gap-y-2 p-3">
              <div className="min-w-40 flex-1"><p className={s.status === "completed" ? "text-sm text-muted-foreground line-through" : "text-sm font-medium"}>{s.title}</p>
                {s.description && <p className="text-xs whitespace-pre-wrap text-muted-foreground">{s.description}</p>}
                <p className="mt-0.5 flex flex-wrap gap-x-3 text-xs text-muted-foreground"><span>{PRIORITY[s.priority].label} priority</span>{s.due_date && <DueDate task={s} />}{s.completed_at && <span>Completed {ago(s.completed_at)}</span>}</p></div>
              <People ids={s.assignee_id ? [s.assignee_id] : []} />
              {mine ? <Pick label={`Status of ${s.title}`} className="h-7" value={s.status} items={options(TASK_STATUS)} onChange={(v) => run(() => mustChange(supabase.from("subtasks").update({ status: v }).eq("id", s.id).select("id")))} /> : <Pill kind="task" value={s.status} />}
              {mine && <Button size="icon-sm" variant="ghost" aria-label={`Edit ${s.title}`} onClick={() => setEditing(s.id)}><Pencil /></Button>}
              {(manager || (editor && s.created_by === me.id)) && <Button size="icon-sm" variant="ghost" aria-label={`Delete ${s.title}`} onClick={() => confirm({ title: "Delete this subtask?", body: `“${s.title}” will be permanently deleted.`, action: "Delete subtask", done: "Subtask deleted", work: () => mustChange(supabase.from("subtasks").delete().eq("id", s.id).select("id")) })}><Trash2 /></Button>}
            </li>
          );
        })}
        {editing === "new" && <li className="p-3"><SubtaskForm people={people} busy={busy} cancel={() => setEditing(null)} save={save} /></li>}
      </ul>
      {!list.length && editing !== "new" && !query.loading && <p className="text-sm text-muted-foreground">No subtasks</p>}
    </section>
  );
}

type SubtaskDraft = Pick<Subtask, "title" | "description" | "assignee_id" | "priority" | "due_date">;
function SubtaskForm({ initial, people, busy, cancel, save }: { initial?: Subtask; people: { value: string; label: string }[]; busy: boolean; cancel: () => void; save: (e: React.FormEvent<HTMLFormElement>, d: SubtaskDraft) => void }) {
  const [d, setD] = useState<SubtaskDraft>({ title: initial?.title ?? "", description: initial?.description ?? "", assignee_id: initial?.assignee_id ?? null, priority: initial?.priority ?? "medium", due_date: initial?.due_date ?? null });
  return (
    <form onSubmit={(e) => save(e, d)} className="grid gap-3 sm:grid-cols-3">
      <Field label="Subtask" className="col-span-full">{(id) => <Input id={id} autoFocus required maxLength={240} value={d.title} onChange={(e) => setD({ ...d, title: e.target.value })} />}</Field>
      <Field label="Details" className="col-span-full">{(id) => <Textarea id={id} rows={2} value={d.description} onChange={(e) => setD({ ...d, description: e.target.value })} />}</Field>
      <Field label="Assigned to">{(id) => <Pick id={id} label="Assigned to" className="w-full" empty="Nobody" value={d.assignee_id} items={people} onChange={(v) => setD({ ...d, assignee_id: v })} />}</Field>
      <Field label="Priority">{(id) => <Pick id={id} label="Priority" className="w-full" value={d.priority} items={options(PRIORITY)} onChange={(v) => setD({ ...d, priority: v as Subtask["priority"] })} />}</Field>
      <Field label="Due date">{(id) => <Input id={id} type="date" value={d.due_date ?? ""} onChange={(e) => setD({ ...d, due_date: e.target.value || null })} />}</Field>
      <div className="col-span-full flex justify-end gap-2"><Button type="button" size="sm" variant="outline" onClick={cancel}>Cancel</Button><Button size="sm" type="submit" disabled={busy}>{initial ? "Save subtask" : "Add subtask"}</Button></div>
    </form>
  );
}

function Files({ task, editor, manager }: { task: Task; editor: boolean; manager: boolean }) {
  const me = useMe();
  const input = useRef<HTMLInputElement>(null);
  const confirm = useConfirm();
  const { busy, run } = useAction();
  const query = useQuery(`files:${task.id}`, () => must<Attachment[]>(supabase.from("task_attachments").select("*").eq("task_id", task.id).order("created_at")));
  const bucket = supabase.storage.from("task-attachments");

  const upload = (file: File) => run(async () => {
    if (file.size > MAX_FILE) throw new Error("Files can be up to 10 MB.");
    const path = `${task.id}/${crypto.randomUUID()}-${file.name.normalize("NFKD").replace(/[^\w.-]+/g, "_").slice(-80)}`;
    await must(bucket.upload(path, file, { contentType: file.type || "application/octet-stream" }));
    try { await must(supabase.from("task_attachments").insert({ task_id: task.id, file_name: file.name.slice(-255), storage_path: path, mime_type: file.type || null, size_bytes: file.size })); }
    catch (e) { await bucket.remove([path]); throw e; }
  }, "File attached");
  const download = (f: Attachment) => run(async () => {
    const { signedUrl } = await must<{ signedUrl: string }>(bucket.createSignedUrl(f.storage_path, 60, { download: f.file_name }));
    window.location.assign(signedUrl);
  });

  return (
    <section>
      <div className="mb-2 flex items-center justify-between"><h3 className="text-sm font-semibold">Files</h3>
        {editor && <><input ref={input} type="file" className="sr-only" tabIndex={-1} aria-label="Attach a file" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) void upload(f); }} /><Button size="sm" variant="ghost" disabled={busy} onClick={() => input.current?.click()}><Paperclip />Attach file</Button></>}</div>
      {query.error && <Failed message={query.error} />}
      {query.data?.length ? <ul className="divide-y rounded-xl border">{query.data.map((f) => (
        <li key={f.id} className="flex items-center gap-2 p-2 pl-3 text-sm"><span className="min-w-0 flex-1 truncate">{f.file_name}</span><span className="text-xs text-muted-foreground tabular-nums">{f.size_bytes < 1048576 ? `${Math.max(1, Math.round(f.size_bytes / 1024))} KB` : `${(f.size_bytes / 1048576).toFixed(1)} MB`}</span>
          <Button size="icon-sm" variant="ghost" aria-label={`Download ${f.file_name}`} onClick={() => download(f)}><Download /></Button>
          {(manager || (editor && f.created_by === me.id)) && <Button size="icon-sm" variant="ghost" aria-label={`Delete ${f.file_name}`} onClick={() => confirm({ title: "Delete this file?", body: `“${f.file_name}” will be permanently deleted.`, action: "Delete file", done: "File deleted", work: async () => { await must(bucket.remove([f.storage_path])); await mustChange(supabase.from("task_attachments").delete().eq("id", f.id).select("id")); } })}><Trash2 /></Button>}
        </li>))}</ul> : <p className="text-sm text-muted-foreground">No files. Up to 10 MB each.</p>}
    </section>
  );
}

function Comments({ task, manager }: { task: Task; manager: boolean }) {
  const me = useMe();
  const { name } = useMembers();
  const { busy, run } = useAction();
  const confirm = useConfirm();
  const [body, setBody] = useState("");
  const [editing, setEditing] = useState<{ id: string; body: string } | null>(null);
  const query = useQuery(`comments:${task.id}`, () => must<Comment[]>(supabase.from("task_comments").select("*").eq("task_id", task.id).order("created_at")));
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (body.trim() && (await run(() => must(supabase.from("task_comments").insert({ task_id: task.id, body: body.trim() })), "Comment added"))) setBody("");
  }
  return (
    <div className="space-y-4">
      {query.error && <Failed message={query.error} />}
      <ul className="space-y-4">{query.data?.map((c) => (
        <li key={c.id} className="flex gap-2.5"><Person id={c.created_by ?? "none"} showName={false} />
          <div className="min-w-0 flex-1"><p className="text-sm"><span className="font-medium">{name(c.created_by)}</span> <span className="text-xs text-muted-foreground">{ago(c.created_at)}{c.updated_at !== c.created_at && ", edited"}</span></p>
            {editing?.id === c.id ? (
              <form className="mt-1 space-y-2" onSubmit={async (e) => { e.preventDefault(); if (editing.body.trim() && (await run(() => mustChange(supabase.from("task_comments").update({ body: editing.body.trim() }).eq("id", c.id).select("id")), "Comment saved"))) setEditing(null); }}>
                <Textarea aria-label="Edit comment" autoFocus value={editing.body} onChange={(e) => setEditing({ id: c.id, body: e.target.value })} /><div className="flex gap-2"><Button size="sm" type="submit" disabled={busy}>Save comment</Button><Button size="sm" type="button" variant="outline" onClick={() => setEditing(null)}>Cancel</Button></div></form>
            ) : <><Markdown>{c.body}</Markdown><div className="mt-1 flex gap-3 text-xs text-muted-foreground">
              {c.created_by === me.id && <button type="button" className="hover:underline" onClick={() => setEditing({ id: c.id, body: c.body })}>Edit</button>}
              {(manager || c.created_by === me.id) && <button type="button" className="hover:underline" onClick={() => confirm({ title: "Delete this comment?", body: "The comment will be permanently deleted.", action: "Delete comment", done: "Comment deleted", work: () => mustChange(supabase.from("task_comments").delete().eq("id", c.id).select("id")) })}>Delete</button>}
            </div></>}
          </div></li>))}</ul>
      <form onSubmit={submit} className="space-y-2"><Textarea aria-label="Add a comment" placeholder="Add a comment" rows={2} value={body} onChange={(e) => setBody(e.target.value)} /><Button size="sm" type="submit" disabled={busy || !body.trim()}>Add comment</Button></form>
    </div>
  );
}
