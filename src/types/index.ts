export type OrgRole = "superuser" | "project_manager" | "team_lead" | "member";
export type MemberStatus = "invited" | "active" | "inactive";
export type Priority = "critical" | "high" | "medium" | "low";
export type ProjectStatus = "planning" | "active" | "on_hold" | "completed" | "archived";
export type MilestoneStatus = "upcoming" | "in_progress" | "completed" | "delayed";
export type SprintStatus = "planned" | "active" | "completed" | "cancelled";
export type TaskStatus = "backlog" | "todo" | "in_progress" | "in_review" | "blocked" | "completed" | "cancelled";
export type Visibility = "private" | "shared";

export type Profile = {
  id: string; email: string; full_name: string; avatar_url: string | null; job_title: string | null; phone: string | null;
  last_login_at: string | null; last_active_at: string | null; created_at: string;
};
export type Member = { id: string; user_id: string; role: OrgRole; status: MemberStatus; joined_at: string | null; profile: Profile };
export type Project = {
  id: string; organization_id: string; name: string; code: string; description: string; manager_id: string | null;
  start_date: string | null; end_date: string | null; priority: Priority; status: ProjectStatus; created_by: string | null;
  created_at: string; updated_at: string;
  total_tasks: number; completed_tasks: number; overdue_tasks: number; progress: number; member_count: number;
};
export type Milestone = {
  id: string; project_id: string; name: string; description: string; owner_id: string | null; start_date: string | null; due_date: string | null;
  status: MilestoneStatus; effective_status: MilestoneStatus; total_tasks: number; completed_tasks: number; progress: number;
};
export type Sprint = {
  id: string; project_id: string; name: string; goal: string; number: number; start_date: string; end_date: string; owner_id: string | null;
  status: SprintStatus; total_tasks: number; completed_tasks: number; total_points: number; completed_points: number; progress: number;
};
export type Task = {
  id: string; project_id: string; number: number; milestone_id: string | null; sprint_id: string | null; title: string; description: string;
  priority: Priority; status: TaskStatus; start_date: string | null; due_date: string | null; estimated_hours: number | null; actual_hours: number | null;
  story_points: number | null; position: number; created_by: string | null; created_at: string; updated_at: string; completed_at: string | null;
  project: { id: string; name: string; code: string } | null;
  sprint: { id: string; name: string } | null;
  milestone: { id: string; name: string } | null;
  task_assignees: { user_id: string }[];
  task_tags: { tag: string }[];
  subtasks: { id: string; status: TaskStatus }[];
};
export type Subtask = {
  id: string; task_id: string; title: string; description: string; assignee_id: string | null; priority: Priority; status: TaskStatus;
  due_date: string | null; created_by: string | null; created_at: string; completed_at: string | null;
};
export type Comment = { id: string; task_id: string; created_by: string | null; body: string; created_at: string; updated_at: string };
export type Attachment = { id: string; file_name: string; storage_path: string; size_bytes: number; created_by: string | null; created_at: string };
export type Activity = {
  id: number; project_id: string | null; task_id: string | null; actor_id: string | null; action: string; entity_type: string;
  metadata: { name?: string; from?: string; to?: string; fields?: string[]; member?: string }; created_at: string;
};
export type Note = {
  id: string; title: string; content: string; category: string; tags: string[]; visibility: Visibility; is_pinned: boolean;
  created_by: string | null; created_at: string; updated_at: string;
};
export type Command = Note & { description: string; language: string };
export type Notification = {
  id: string; type: string; title: string; body: string; project_id: string | null; task_id: string | null; sprint_id: string | null;
  read_at: string | null; created_at: string;
};
