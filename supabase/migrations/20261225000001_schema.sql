-- Team Task Management: tables, constraints and indexes.
create schema if not exists private;
create schema if not exists extensions;
create extension if not exists pg_trgm with schema extensions;

create type public.org_role as enum ('superuser', 'project_manager', 'team_lead', 'member');
create type public.member_status as enum ('invited', 'active', 'inactive');
create type public.priority as enum ('critical', 'high', 'medium', 'low');
create type public.project_status as enum ('planning', 'active', 'on_hold', 'completed', 'archived');
create type public.milestone_status as enum ('upcoming', 'in_progress', 'completed', 'delayed');
create type public.sprint_status as enum ('planned', 'active', 'completed', 'cancelled');
create type public.task_status as enum ('backlog', 'todo', 'in_progress', 'in_review', 'blocked', 'completed', 'cancelled');
create type public.visibility as enum ('private', 'shared');
create type public.invitation_status as enum ('pending', 'accepted', 'revoked');

create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  email text not null,
  full_name text not null default '' check (char_length(full_name) <= 120),
  avatar_url text check (char_length(avatar_url) <= 1000),
  job_title text check (char_length(job_title) <= 120),
  phone text check (char_length(phone) <= 40),
  last_login_at timestamptz,
  last_active_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.organizations (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(trim(name)) between 1 and 120),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.organization_members (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  role public.org_role not null default 'member',
  status public.member_status not null default 'invited',
  joined_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (organization_id, user_id)
);
create index organization_members_user_idx on public.organization_members (user_id, status);

create table public.invitations (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  email text not null check (email = lower(email) and char_length(email) <= 254),
  full_name text not null default '',
  role public.org_role not null default 'member',
  project_ids uuid[] not null default '{}',
  status public.invitation_status not null default 'pending',
  invited_by uuid references public.profiles (id) on delete set null,
  expires_at timestamptz not null default now() + interval '7 days',
  accepted_at timestamptz,
  created_at timestamptz not null default now()
);
create unique index invitations_pending_email_idx on public.invitations (organization_id, email) where status = 'pending';
create index invitations_invited_by_idx on public.invitations (invited_by);

create table public.projects (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  name text not null check (char_length(trim(name)) between 1 and 160),
  code text not null check (code ~ '^[A-Z][A-Z0-9]{1,9}$'),
  description text not null default '' check (char_length(description) <= 20000),
  manager_id uuid references public.profiles (id) on delete set null,
  start_date date,
  end_date date,
  priority public.priority not null default 'medium',
  status public.project_status not null default 'planning',
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (organization_id, code),
  check (end_date is null or start_date is null or end_date >= start_date)
);
create index projects_org_status_idx on public.projects (organization_id, status);
create index projects_manager_idx on public.projects (manager_id);
create index projects_created_by_idx on public.projects (created_by);

create table public.project_members (
  project_id uuid not null references public.projects (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  added_at timestamptz not null default now(),
  primary key (project_id, user_id)
);
create index project_members_user_idx on public.project_members (user_id);

create table public.milestones (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects (id) on delete cascade,
  name text not null check (char_length(trim(name)) between 1 and 160),
  description text not null default '' check (char_length(description) <= 20000),
  owner_id uuid references public.profiles (id) on delete set null,
  start_date date,
  due_date date,
  status public.milestone_status not null default 'upcoming',
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, project_id),
  check (due_date is null or start_date is null or due_date >= start_date)
);
create index milestones_project_idx on public.milestones (project_id, due_date);
create index milestones_owner_idx on public.milestones (owner_id);
create index milestones_created_by_idx on public.milestones (created_by);

create table public.sprints (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects (id) on delete cascade,
  name text not null check (char_length(trim(name)) between 1 and 160),
  goal text not null default '' check (char_length(goal) <= 5000),
  number integer not null check (number > 0),
  start_date date not null,
  end_date date not null,
  owner_id uuid references public.profiles (id) on delete set null,
  status public.sprint_status not null default 'planned',
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, project_id),
  unique (project_id, number),
  check (end_date >= start_date)
);
create index sprints_status_idx on public.sprints (status);
create index sprints_owner_idx on public.sprints (owner_id);
create index sprints_created_by_idx on public.sprints (created_by);

create table public.tasks (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects (id) on delete cascade,
  number integer not null,
  milestone_id uuid,
  sprint_id uuid,
  title text not null check (char_length(trim(title)) between 1 and 240),
  description text not null default '' check (char_length(description) <= 50000),
  priority public.priority not null default 'medium',
  status public.task_status not null default 'todo',
  start_date date,
  due_date date,
  estimated_hours numeric(7, 2) check (estimated_hours >= 0),
  actual_hours numeric(7, 2) check (actual_hours >= 0),
  story_points integer check (story_points between 0 and 1000),
  position double precision not null default extract(epoch from clock_timestamp()),
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  completed_at timestamptz,
  unique (project_id, number),
  check (due_date is null or start_date is null or due_date >= start_date),
  -- Composite keys guarantee a task's milestone and sprint belong to its own project.
  foreign key (milestone_id, project_id) references public.milestones (id, project_id) on delete set null (milestone_id),
  foreign key (sprint_id, project_id) references public.sprints (id, project_id) on delete set null (sprint_id)
);
create index tasks_project_status_idx on public.tasks (project_id, status, position);
create index tasks_milestone_idx on public.tasks (milestone_id, project_id);
create index tasks_sprint_idx on public.tasks (sprint_id, project_id);
create index tasks_open_due_idx on public.tasks (due_date) where status not in ('completed', 'cancelled');
create index tasks_completed_idx on public.tasks (completed_at) where completed_at is not null;
create index tasks_created_idx on public.tasks (created_at desc);
create index tasks_created_by_idx on public.tasks (created_by);
create index tasks_title_trgm_idx on public.tasks using gin (title extensions.gin_trgm_ops);

create table public.subtasks (
  id uuid primary key default gen_random_uuid(),
  task_id uuid not null references public.tasks (id) on delete cascade,
  title text not null check (char_length(trim(title)) between 1 and 240),
  description text not null default '' check (char_length(description) <= 10000),
  assignee_id uuid references public.profiles (id) on delete set null,
  priority public.priority not null default 'medium',
  status public.task_status not null default 'todo',
  due_date date,
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  completed_at timestamptz
);
create index subtasks_task_idx on public.subtasks (task_id, created_at);
create index subtasks_assignee_idx on public.subtasks (assignee_id);
create index subtasks_created_by_idx on public.subtasks (created_by);

create table public.task_assignees (
  task_id uuid not null references public.tasks (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  assigned_at timestamptz not null default now(),
  primary key (task_id, user_id)
);
create index task_assignees_user_idx on public.task_assignees (user_id);

create table public.task_comments (
  id uuid primary key default gen_random_uuid(),
  task_id uuid not null references public.tasks (id) on delete cascade,
  created_by uuid references public.profiles (id) on delete set null,
  body text not null check (char_length(trim(body)) between 1 and 10000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index task_comments_task_idx on public.task_comments (task_id, created_at);
create index task_comments_created_by_idx on public.task_comments (created_by);

create table public.task_attachments (
  id uuid primary key default gen_random_uuid(),
  task_id uuid not null references public.tasks (id) on delete cascade,
  created_by uuid references public.profiles (id) on delete set null,
  file_name text not null check (char_length(file_name) between 1 and 255),
  storage_path text not null unique,
  mime_type text,
  size_bytes bigint not null check (size_bytes between 0 and 10485760),
  created_at timestamptz not null default now(),
  check (storage_path like task_id::text || '/%')
);
create index task_attachments_task_idx on public.task_attachments (task_id);
create index task_attachments_created_by_idx on public.task_attachments (created_by);

create table public.task_tags (
  task_id uuid not null references public.tasks (id) on delete cascade,
  tag text not null check (tag = lower(trim(tag)) and char_length(tag) between 1 and 40),
  primary key (task_id, tag)
);
create index task_tags_tag_idx on public.task_tags (tag);

-- Audit trail for tasks, projects, milestones, sprints and membership changes.
create table public.task_activity_logs (
  id bigint generated always as identity primary key,
  organization_id uuid not null references public.organizations (id) on delete cascade,
  project_id uuid references public.projects (id) on delete set null,
  task_id uuid references public.tasks (id) on delete set null,
  actor_id uuid references public.profiles (id) on delete set null,
  action text not null,
  entity_type text not null,
  entity_id uuid,
  metadata jsonb not null default '{}',
  created_at timestamptz not null default now()
);
create index activity_org_idx on public.task_activity_logs (organization_id, created_at desc);
create index activity_project_idx on public.task_activity_logs (project_id, created_at desc);
create index activity_task_idx on public.task_activity_logs (task_id, created_at desc);
create index activity_actor_idx on public.task_activity_logs (actor_id, created_at desc);

create table public.saved_notes (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  title text not null check (char_length(trim(title)) between 1 and 200),
  content text not null default '' check (char_length(content) <= 100000),
  category text not null default 'General' check (char_length(category) <= 60),
  tags text[] not null default '{}' check (cardinality(tags) <= 20),
  visibility public.visibility not null default 'private',
  is_pinned boolean not null default false,
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index saved_notes_org_idx on public.saved_notes (organization_id, is_pinned desc, updated_at desc);
create index saved_notes_created_by_idx on public.saved_notes (created_by);

create table public.saved_commands (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  title text not null check (char_length(trim(title)) between 1 and 200),
  description text not null default '' check (char_length(description) <= 5000),
  content text not null check (char_length(content) between 1 and 50000),
  category text not null default 'General' check (char_length(category) <= 60),
  language text not null default 'bash' check (char_length(language) <= 40),
  tags text[] not null default '{}' check (cardinality(tags) <= 20),
  visibility public.visibility not null default 'private',
  is_pinned boolean not null default false,
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index saved_commands_org_idx on public.saved_commands (organization_id, is_pinned desc, updated_at desc);
create index saved_commands_created_by_idx on public.saved_commands (created_by);

create table public.notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  organization_id uuid not null references public.organizations (id) on delete cascade,
  type text not null,
  title text not null,
  body text not null default '',
  project_id uuid references public.projects (id) on delete cascade,
  task_id uuid references public.tasks (id) on delete cascade,
  sprint_id uuid references public.sprints (id) on delete cascade,
  dedupe_key text,
  read_at timestamptz,
  created_at timestamptz not null default now(),
  unique (user_id, dedupe_key)
);
create index notifications_user_idx on public.notifications (user_id, created_at desc);
create index notifications_unread_idx on public.notifications (user_id) where read_at is null;
create index notifications_org_idx on public.notifications (organization_id);
create index notifications_project_idx on public.notifications (project_id);
create index notifications_task_idx on public.notifications (task_id);
create index notifications_sprint_idx on public.notifications (sprint_id);

create table public.sprint_retrospectives (
  sprint_id uuid primary key references public.sprints (id) on delete cascade,
  went_well text not null default '' check (char_length(went_well) <= 10000),
  to_improve text not null default '' check (char_length(to_improve) <= 10000),
  action_items text not null default '' check (char_length(action_items) <= 10000),
  updated_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index sprint_retrospectives_updated_by_idx on public.sprint_retrospectives (updated_by);

-- Closed until the security migration adds policies.
do $$
declare t text;
begin
  for t in select tablename from pg_tables where schemaname = 'public' loop
    execute format('alter table public.%I enable row level security', t);
  end loop;
end $$;
