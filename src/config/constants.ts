import { BarChart3, Bell, BookOpen, CalendarDays, CheckSquare, Flag, FolderKanban, LayoutDashboard, Repeat, Settings, Users } from "lucide-react";
import type { MilestoneStatus, OrgRole, Priority, ProjectStatus, SprintStatus, TaskStatus } from "@/types";

export const APP_NAME = "Team Tasks";

type Tone = "gray" | "blue" | "violet" | "green" | "amber" | "red";
type Meta = { label: string; tone: Tone };

export const TASK_STATUS: Record<TaskStatus, Meta> = {
  backlog: { label: "Backlog", tone: "gray" },
  todo: { label: "To do", tone: "gray" },
  in_progress: { label: "In progress", tone: "blue" },
  in_review: { label: "In review", tone: "violet" },
  blocked: { label: "Blocked", tone: "red" },
  completed: { label: "Completed", tone: "green" },
  cancelled: { label: "Cancelled", tone: "gray" },
};
export const BOARD_COLUMNS: TaskStatus[] = ["backlog", "todo", "in_progress", "in_review", "blocked", "completed"];
export const PRIORITY: Record<Priority, Meta> = {
  critical: { label: "Critical", tone: "red" },
  high: { label: "High", tone: "amber" },
  medium: { label: "Medium", tone: "blue" },
  low: { label: "Low", tone: "gray" },
};
export const PROJECT_STATUS: Record<ProjectStatus, Meta> = {
  planning: { label: "Planning", tone: "violet" },
  active: { label: "Active", tone: "blue" },
  on_hold: { label: "On hold", tone: "amber" },
  completed: { label: "Completed", tone: "green" },
  archived: { label: "Archived", tone: "gray" },
};
export const MILESTONE_STATUS: Record<MilestoneStatus, Meta> = {
  upcoming: { label: "Upcoming", tone: "gray" },
  in_progress: { label: "In progress", tone: "blue" },
  completed: { label: "Completed", tone: "green" },
  delayed: { label: "Delayed", tone: "red" },
};
export const SPRINT_STATUS: Record<SprintStatus, Meta> = {
  planned: { label: "Planned", tone: "gray" },
  active: { label: "Active", tone: "blue" },
  completed: { label: "Completed", tone: "green" },
  cancelled: { label: "Cancelled", tone: "gray" },
};
export const ROLE_LABEL: Record<OrgRole, string> = { superuser: "Superuser", project_manager: "Project manager", team_lead: "Team lead", member: "Team member" };

export const TONE_CLASS: Record<Tone, string> = {
  gray: "text-st-gray bg-st-gray/10", blue: "text-st-blue bg-st-blue/10", violet: "text-st-violet bg-st-violet/10",
  green: "text-st-green bg-st-green/10", amber: "text-st-amber bg-st-amber/12", red: "text-st-red bg-st-red/10",
};

export const options = <T extends string>(meta: Record<T, { label: string }>) =>
  (Object.keys(meta) as T[]).map((value) => ({ value, label: meta[value].label }));

export const NAV = [
  { href: "/dashboard/", label: "Dashboard", icon: LayoutDashboard },
  { href: "/projects/", label: "Projects", icon: FolderKanban },
  { href: "/milestones/", label: "Milestones", icon: Flag },
  { href: "/sprints/", label: "Sprints", icon: Repeat },
  { href: "/tasks/", label: "Tasks", icon: CheckSquare },
  { href: "/calendar/", label: "Calendar", icon: CalendarDays },
  { href: "/team/", label: "Team", icon: Users },
  { href: "/reports/", label: "Reports", icon: BarChart3, adminOnly: true },
  { href: "/knowledge-base/", label: "Knowledge base", icon: BookOpen },
  { href: "/notifications/", label: "Notifications", icon: Bell },
  { href: "/settings/", label: "Settings", icon: Settings },
];

export const NOTE_CATEGORIES = ["General", "Project documentation", "Technical instructions", "Important URLs", "Meeting notes", "Deployment", "API documentation"];
export const COMMAND_CATEGORIES = ["General", "Git", "NPM", "Docker", "Linux", "Database", "Deployment", "Server maintenance"];
export const LANGUAGES = ["bash", "sql", "javascript", "typescript", "python", "json", "yaml", "dockerfile", "plaintext"];
