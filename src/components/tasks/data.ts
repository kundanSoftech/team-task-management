import { addDays } from "date-fns";
import { supabase } from "@/lib/supabase/client";
import { isoDate, today } from "@/lib/utils/dates";
import type { Task } from "@/types";

export type TaskFilters = { q?: string; project?: string; sprint?: string; milestone?: string; assignee?: string; priority?: string; status?: string; tag?: string; due?: string };
export const FILTER_KEYS = ["q", "project", "sprint", "milestone", "assignee", "priority", "status", "tag", "due"] as const;

/** Status groups used by the dashboard and reports, so their links open the same tasks they count. */
const STATUS_GROUPS: Record<string, string[]> = { pending: ["backlog", "todo", "blocked"], active: ["in_progress", "in_review"] };

const SELECT = `*, project:projects!tasks_project_id_fkey!inner(id, name, code), sprint:sprints(id, name), milestone:milestones(id, name),
  task_assignees(user_id), task_tags(tag), subtasks(id, status)`;

export function taskQuery(orgId: string, f: TaskFilters = {}) {
  let q = supabase.from("tasks")
    .select(SELECT + (f.assignee ? ", by_assignee:task_assignees!inner(user_id)" : "") + (f.tag ? ", by_tag:task_tags!inner(tag)" : ""), { count: "exact" })
    .eq("project.organization_id", orgId);
  if (f.q) q = q.ilike("title", `%${f.q.replace(/[\\%_]/g, "\\$&")}%`);
  if (f.project) q = q.eq("project_id", f.project);
  if (f.sprint) q = f.sprint === "none" ? q.is("sprint_id", null) : q.eq("sprint_id", f.sprint);
  if (f.milestone) q = q.eq("milestone_id", f.milestone);
  if (f.assignee) q = q.eq("by_assignee.user_id", f.assignee);
  if (f.tag) q = q.eq("by_tag.tag", f.tag);
  if (f.priority) q = q.eq("priority", f.priority);
  if (f.status) q = f.status in STATUS_GROUPS ? q.in("status", STATUS_GROUPS[f.status]) : q.eq("status", f.status);
  if (f.due) {
    q = q.not("status", "in", "(completed,cancelled)");
    q = f.due === "overdue" ? q.lt("due_date", today()) : q.gte("due_date", today()).lte("due_date", isoDate(addDays(new Date(), 7)));
  }
  return q;
}

export async function loadTasks(query: PromiseLike<{ data: unknown; error: unknown; count: number | null }>) {
  const { data, error, count } = await query;
  if (error) throw error;
  return { tasks: data as Task[], count: count ?? 0 };
}

export const taskKey = (t: Pick<Task, "number" | "project">) => `${t.project?.code ?? ""}-${t.number}`;

/** Share of completed subtasks. A task without subtasks is either done or not. */
export function taskProgress(t: Pick<Task, "status" | "subtasks">) {
  if (t.status === "completed") return 100;
  const live = t.subtasks.filter((s) => s.status !== "cancelled");
  return live.length ? Math.round((100 * live.filter((s) => s.status === "completed").length) / live.length) : 0;
}
