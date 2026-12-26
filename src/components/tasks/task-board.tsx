"use client";

import { useState } from "react";
import { toast } from "sonner";
import { Load, People, Pick, Pill, useAskTested } from "@/components/shared";
import { BOARD_COLUMNS, TASK_STATUS } from "@/config/constants";
import { useParamState } from "@/hooks/use-params";
import { refresh, useQuery } from "@/hooks/use-query";
import { useMe, useProjects } from "@/lib/permissions/auth";
import { errorMessage, mustChange, supabase } from "@/lib/supabase/client";
import { cn } from "@/lib/utils";
import type { Task, TaskStatus } from "@/types";
import { loadTasks, type TaskFilters, taskKey, taskQuery } from "./data";
import { DueDate } from "./task-views";

const LIMIT = 500;
type Moves = Record<string, { status: TaskStatus; position: number }>;

export function TaskBoard({ orgId, filters }: { orgId: string; filters: TaskFilters }) {
  const me = useMe();
  const { manages } = useProjects();
  const { openTask } = useParamState();
  const askTested = useAskTested();
  const [moves, setMoves] = useState<Moves>({}); // shown at once, dropped when the server has answered
  const [dragging, setDragging] = useState<string | null>(null);
  const [over, setOver] = useState<{ column: TaskStatus; before: string | null } | null>(null);
  const query = useQuery(orgId ? `board:${orgId}:${JSON.stringify(filters)}` : null, () =>
    loadTasks(taskQuery(orgId, filters).neq("status", "cancelled").order("position").order("id").limit(LIMIT)));

  const tasks = (query.data?.tasks ?? []).map((t) => ({ ...t, ...moves[t.id] })).sort((a, b) => a.position - b.position);
  const canMove = (t: Task) => manages(t.project_id) || t.created_by === me.id || t.task_assignees.some((a) => a.user_id === me.id);

  async function move(id: string, status: TaskStatus, before: string | null) {
    const task = tasks.find((t) => t.id === id);
    if (!task || before === id) return;
    const column = tasks.filter((t) => t.status === status && t.id !== id);
    const at = before ? column.findIndex((t) => t.id === before) : column.length;
    const prev = column[at - 1]?.position, next = column[at]?.position;
    const position = prev === undefined ? (next === undefined ? task.position : next - 1000) : next === undefined ? prev + 1000 : (prev + next) / 2;
    if (status === task.status && position === task.position) return;
    if (status === "completed" && task.status !== "completed" && !(await askTested())) return;
    setMoves((m) => ({ ...m, [id]: { status, position } }));
    try {
      await mustChange(supabase.from("tasks").update({ status, position }).eq("id", id).select("id"));
      if (status !== task.status) toast.success(`Moved to ${TASK_STATUS[status].label}`);
    } catch (e) { toast.error(`Couldn't move the task. ${errorMessage(e)}`); }
    refresh();
    // The reload above replaces this placeholder; keep it a moment so the card doesn't jump back meanwhile.
    setTimeout(() => setMoves((m) => { const rest = { ...m }; delete rest[id]; return rest; }), 800);
  }

  return (
    <Load query={query}>
      {(query.data?.count ?? 0) > LIMIT && <p className="text-sm text-muted-foreground">Showing the first {LIMIT} tasks. Filter by project or sprint to see the rest.</p>}
      <div className="flex gap-3 overflow-x-auto pb-3">
        {BOARD_COLUMNS.map((status) => {
          const column = tasks.filter((t) => t.status === status);
          return (
            <section key={status} aria-label={TASK_STATUS[status].label} data-column={status}
              onDragOver={(e) => { if (dragging) { e.preventDefault(); if (over?.column !== status) setOver({ column: status, before: null }); } }}
              onDrop={(e) => { e.preventDefault(); if (dragging) void move(dragging, status, over?.column === status ? over.before : null); setDragging(null); setOver(null); }}
              className={cn("flex w-72 shrink-0 flex-col rounded-xl bg-secondary/60 p-2 transition-colors xl:w-auto xl:min-w-52 xl:flex-1", dragging && over?.column === status && "bg-accent ring-2 ring-ring/50")}>
              <h3 className="flex items-center justify-between px-1.5 pt-1 pb-2.5 text-sm font-semibold">{TASK_STATUS[status].label}<span className="rounded-md bg-card px-1.5 text-xs font-medium text-muted-foreground tabular-nums">{column.length}</span></h3>
              <ul className="flex min-h-24 flex-1 flex-col gap-2">
                {column.map((t) => {
                  const movable = canMove(t);
                  return (
                    <li key={t.id} data-task={t.id} draggable={movable}
                      onDragStart={(e) => { e.dataTransfer.setData("text/plain", t.id); e.dataTransfer.effectAllowed = "move"; setDragging(t.id); }}
                      onDragEnd={() => { setDragging(null); setOver(null); }}
                      onDragOver={(e) => {
                        if (!dragging) return;
                        e.preventDefault(); e.stopPropagation();
                        const box = e.currentTarget.getBoundingClientRect();
                        const before = e.clientY < box.top + box.height / 2 ? t.id : column[column.indexOf(t) + 1]?.id ?? null;
                        if (over?.column !== status || over.before !== before) setOver({ column: status, before });
                      }}
                      className={cn("space-y-2.5 rounded-lg border bg-card p-3 shadow-xs", movable && "cursor-grab active:cursor-grabbing", dragging === t.id && "opacity-40", over?.before === t.id && dragging !== t.id && "border-t-2 border-t-primary")}>
                      <div className="flex justify-between gap-2 text-xs text-muted-foreground"><span className="truncate">{t.project?.name}</span><span className="shrink-0 whitespace-nowrap tabular-nums">{taskKey(t)}</span></div>
                      <button type="button" onClick={() => openTask(t.id)} className="block w-full text-left text-sm font-medium outline-none hover:underline focus-visible:underline">{t.title}</button>
                      <div className="flex flex-wrap items-center justify-between gap-2"><Pill kind="priority" value={t.priority} />{t.story_points != null && <span className="text-xs text-muted-foreground">{t.story_points} pts</span>}</div>
                      <div className="flex items-center justify-between gap-2"><People ids={t.task_assignees.map((a) => a.user_id)} />{t.due_date && <DueDate task={t} compact />}</div>
                      {movable && <Pick label={`Move ${t.title}`} className="h-7 w-full text-xs xl:hidden" value={t.status} onChange={(s) => void move(t.id, s as TaskStatus, null)} items={BOARD_COLUMNS.map((s) => ({ value: s, label: TASK_STATUS[s].label }))} />}
                    </li>
                  );
                })}
              </ul>
            </section>
          );
        })}
      </div>
    </Load>
  );
}
