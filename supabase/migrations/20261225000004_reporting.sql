-- Progress views, dashboard, reports and global search. Everything is SECURITY INVOKER, so RLS still applies.
-- Definitions used throughout:
--   completed   = status 'completed' (period figures use completed_at)
--   pending     = backlog, todo, blocked
--   in progress = in_progress, in_review
--   overdue     = due date passed and not completed or cancelled
--   rate        = completed / (total - cancelled)
-- Subtasks are never counted as tasks. Totals count each task once; per-member figures credit every assignee.

create function private.pct(done bigint, total bigint) returns integer
language sql immutable set search_path = '' as $$ select case when total > 0 then round(100.0 * done / total)::int else 0 end $$;
revoke execute on function private.pct(bigint, bigint) from public, anon;
grant execute on function private.pct(bigint, bigint) to authenticated;

create view public.project_overview with (security_invoker = true) as
select p.*, s.total_tasks, s.completed_tasks, s.overdue_tasks, private.pct(s.completed_tasks, s.total_tasks - s.cancelled) as progress,
       (select count(*) from public.project_members pm where pm.project_id = p.id) as member_count
from public.projects p cross join lateral (
  select count(*) as total_tasks, count(*) filter (where status = 'completed') as completed_tasks,
         count(*) filter (where status = 'cancelled') as cancelled,
         count(*) filter (where due_date < current_date and status not in ('completed', 'cancelled')) as overdue_tasks
  from public.tasks t where t.project_id = p.id) s;

create view public.milestone_overview with (security_invoker = true) as
select m.*, case when m.status <> 'completed' and m.due_date < current_date then 'delayed'::public.milestone_status else m.status end as effective_status,
       s.total_tasks, s.completed_tasks, private.pct(s.completed_tasks, s.total_tasks - s.cancelled) as progress
from public.milestones m cross join lateral (
  select count(*) as total_tasks, count(*) filter (where status = 'completed') as completed_tasks, count(*) filter (where status = 'cancelled') as cancelled
  from public.tasks t where t.milestone_id = m.id) s;

create view public.sprint_overview with (security_invoker = true) as
select sp.*, s.total_tasks, s.completed_tasks, s.total_points, s.completed_points, private.pct(s.completed_tasks, s.total_tasks - s.cancelled) as progress
from public.sprints sp cross join lateral (
  select count(*) as total_tasks, count(*) filter (where status = 'completed') as completed_tasks, count(*) filter (where status = 'cancelled') as cancelled,
         coalesce(sum(story_points) filter (where status <> 'cancelled'), 0) as total_points,
         coalesce(sum(story_points) filter (where status = 'completed'), 0) as completed_points
  from public.tasks t where t.sprint_id = sp.id) s;

grant select on public.project_overview, public.milestone_overview, public.sprint_overview to authenticated;
revoke all on public.project_overview, public.milestone_overview, public.sprint_overview from anon;

-- Tasks of one organization matching the optional filters project, sprint, member, status and priority.
create function private.scoped_tasks(p_org uuid, f jsonb) returns setof public.tasks
language sql stable security invoker set search_path = '' as $$
  select t.* from public.tasks t join public.projects p on p.id = t.project_id
  where p.organization_id = p_org
    and (f ->> 'project' is null or t.project_id = (f ->> 'project')::uuid)
    and (f ->> 'sprint' is null or t.sprint_id = (f ->> 'sprint')::uuid)
    and (f ->> 'status' is null or t.status = (f ->> 'status')::public.task_status)
    and (f ->> 'priority' is null or t.priority = (f ->> 'priority')::public.priority)
    and (f ->> 'member' is null or exists (select 1 from public.task_assignees a where a.task_id = t.id and a.user_id = (f ->> 'member')::uuid))
$$;

create function private.require_admin(p_org uuid) returns void
language plpgsql stable security invoker set search_path = '' as $$
begin
  if not public.is_org_admin(p_org) then raise exception 'Reports are available to superusers only' using errcode = '42501'; end if;
end $$;
revoke execute on function private.scoped_tasks(uuid, jsonb), private.require_admin(uuid) from public, anon;
grant execute on function private.scoped_tasks(uuid, jsonb), private.require_admin(uuid) to authenticated;

-- p_from is inclusive and p_to exclusive. Anyone but a superuser gets their own personal dashboard.
create function public.dashboard_stats(p_org uuid, p_from timestamptz, p_to timestamptz, p_tz text, p_today date, p_filters jsonb default '{}')
returns jsonb language plpgsql stable security invoker set search_path = '' as $$
declare f jsonb := coalesce(p_filters, '{}'); proj uuid; step interval; result jsonb;
begin
  if not public.is_org_admin(p_org) then f := f || jsonb_build_object('member', (select auth.uid())); end if;
  proj := (f ->> 'project')::uuid;
  step := case when p_to - p_from > interval '100 days' then interval '1 week' else interval '1 day' end;
  with t as materialized (select * from private.scoped_tasks(p_org, f)),
  who as materialized (
    select a.user_id, t.* from t join public.task_assignees a on a.task_id = t.id
    where f ->> 'member' is null or a.user_id = (f ->> 'member')::uuid)
  select jsonb_build_object(
    'cards', (select jsonb_build_object(
        'total', count(*), 'completed', count(*) filter (where status = 'completed'),
        'pending', count(*) filter (where status in ('backlog', 'todo', 'blocked')),
        'in_progress', count(*) filter (where status in ('in_progress', 'in_review')),
        'overdue', count(*) filter (where due_date < p_today and status not in ('completed', 'cancelled')),
        'completed_in_period', count(*) filter (where completed_at >= p_from and completed_at < p_to),
        'created_in_period', count(*) filter (where created_at >= p_from and created_at < p_to)) from t)
      || (select jsonb_build_object('projects', count(*), 'active_projects', count(*) filter (where status = 'active'))
          from public.projects where organization_id = p_org and (proj is null or id = proj))
      || jsonb_build_object(
        'milestones', (select count(*) from public.milestones m join public.projects p on p.id = m.project_id where p.organization_id = p_org and (proj is null or p.id = proj)),
        'active_sprints', (select count(*) from public.sprints s join public.projects p on p.id = s.project_id where p.organization_id = p_org and s.status = 'active' and (proj is null or p.id = proj)),
        'members', case when proj is null then (select count(*) from public.organization_members where organization_id = p_org and status = 'active')
                        else (select count(*) from public.project_members where project_id = proj) end),
    'completed_over_time', (select coalesce(jsonb_agg(jsonb_build_object('date', d.day::date,
          'completed', (select count(*) from t where completed_at at time zone p_tz >= d.day and completed_at at time zone p_tz < d.day + step)) order by d.day), '[]')
        from generate_series(date_trunc('day', p_from at time zone p_tz), (p_to at time zone p_tz) - interval '1 second', step) as d(day)),
    'by_status', (select coalesce(jsonb_object_agg(status, n), '{}') from (select status, count(*) n from t group by status) x),
    'by_priority', (select coalesce(jsonb_object_agg(priority, n), '{}') from (select priority, count(*) n from t where status not in ('completed', 'cancelled') group by priority) x),
    'members', (select coalesce(jsonb_agg(x order by x.completed desc, x.open desc), '[]') from (
        select w.user_id, count(*) filter (where completed_at >= p_from and completed_at < p_to) as completed,
               count(*) filter (where status not in ('completed', 'cancelled')) as open,
               coalesce(sum(estimated_hours) filter (where status not in ('completed', 'cancelled')), 0) as open_hours
        from who w group by w.user_id order by 2 desc, 3 desc limit 12) x),
    'projects', (select coalesce(jsonb_agg(x), '[]') from (
        select id, name, code, progress, total_tasks, completed_tasks from public.project_overview
        where organization_id = p_org and status in ('planning', 'active', 'on_hold') and (proj is null or id = proj) order by updated_at desc limit 8) x),
    'sprints', (select coalesce(jsonb_agg(x), '[]') from (
        select s.id, s.name, s.progress, s.total_points, s.completed_points, s.end_date from public.sprint_overview s join public.projects p on p.id = s.project_id
        where p.organization_id = p_org and s.status = 'active' and (proj is null or p.id = proj) order by s.end_date limit 6) x),
    'weekly', (select jsonb_agg(jsonb_build_object('week', w.start::date,
          'created', (select count(*) from t where created_at at time zone p_tz >= w.start and created_at at time zone p_tz < w.start + interval '7 days'),
          'completed', (select count(*) from t where completed_at at time zone p_tz >= w.start and completed_at at time zone p_tz < w.start + interval '7 days')) order by w.start)
        from generate_series(date_trunc('week', p_today::timestamp) - interval '7 weeks', date_trunc('week', p_today::timestamp), interval '7 days') as w(start))
  ) into result;
  return result;
end $$;

-- One row per organization member. Each assignee of a shared task is credited, so rows can add up to more than the team total.
create function private.member_rows(p_org uuid, p_from timestamptz, p_to timestamptz, p_tz text, p_today date, f jsonb) returns jsonb
language sql stable security invoker set search_path = '' as $$
  with t as materialized (select * from private.scoped_tasks(p_org, f))
  select coalesce(jsonb_agg(x order by x.completed_in_period desc, x.name), '[]') from (
    select m.user_id, coalesce(nullif(pr.full_name, ''), pr.email) as name, pr.email, m.role, m.status as member_status,
      count(t.id) as assigned, count(t.id) filter (where t.status = 'completed') as completed,
      count(t.id) filter (where t.completed_at >= p_from and t.completed_at < p_to) as completed_in_period,
      count(t.id) filter (where t.status in ('backlog', 'todo', 'blocked')) as pending,
      count(t.id) filter (where t.status in ('in_progress', 'in_review')) as in_progress,
      count(t.id) filter (where t.due_date < p_today and t.status not in ('completed', 'cancelled')) as overdue,
      count(t.id) filter (where t.completed_at at time zone p_tz >= date_trunc('week', p_today::timestamp)) as completed_this_week,
      count(t.id) filter (where t.completed_at at time zone p_tz >= date_trunc('month', p_today::timestamp)) as completed_this_month,
      coalesce(sum(t.story_points) filter (where t.completed_at >= p_from and t.completed_at < p_to), 0) as points_completed,
      round((avg(extract(epoch from t.completed_at - t.created_at)) filter (where t.completed_at >= p_from and t.completed_at < p_to) / 3600)::numeric, 1) as avg_completion_hours,
      private.pct(count(t.id) filter (where t.status = 'completed'), count(t.id) filter (where t.status <> 'cancelled')) as completion_rate
    from public.organization_members m join public.profiles pr on pr.id = m.user_id
    left join public.task_assignees a on a.user_id = m.user_id
    left join t on t.id = a.task_id
    where m.organization_id = p_org and (f ->> 'member' is null or m.user_id = (f ->> 'member')::uuid)
    group by m.user_id, pr.full_name, pr.email, m.role, m.status
    having m.status = 'active' or count(t.id) > 0) x
$$;

-- p_kind: team | member | project | sprint
create function public.report(p_kind text, p_org uuid, p_from timestamptz, p_to timestamptz, p_tz text, p_today date, p_filters jsonb default '{}')
returns jsonb language plpgsql stable security invoker set search_path = '' as $$
declare f jsonb := coalesce(p_filters, '{}'); result jsonb;
begin
  perform private.require_admin(p_org);
  if p_kind = 'team' or p_kind = 'member' then
    if p_kind = 'member' and f ->> 'member' is null then raise exception 'Select a team member' using errcode = '22023'; end if;
    select jsonb_build_object(
      'totals', (select jsonb_build_object('total', count(*), 'completed', count(*) filter (where status = 'completed'),
          'created_in_period', count(*) filter (where created_at >= p_from and created_at < p_to),
          'completed_in_period', count(*) filter (where completed_at >= p_from and completed_at < p_to),
          'pending', count(*) filter (where status in ('backlog', 'todo', 'blocked')),
          'in_progress', count(*) filter (where status in ('in_progress', 'in_review')),
          'overdue', count(*) filter (where due_date < p_today and status not in ('completed', 'cancelled')),
          'completion_rate', private.pct(count(*) filter (where status = 'completed'), count(*) filter (where status <> 'cancelled')))
        from private.scoped_tasks(p_org, f)),
      'active_members', (select count(*) from public.organization_members where organization_id = p_org and status = 'active'),
      'members', private.member_rows(p_org, p_from, p_to, p_tz, p_today, f)) into result;
    if p_kind = 'member' then
      result := result || jsonb_build_object(
        'projects', (select coalesce(jsonb_agg(jsonb_build_object('id', p.id, 'name', p.name, 'code', p.code) order by p.name), '[]')
          from public.projects p where p.organization_id = p_org
            and exists (select 1 from public.project_members pm where pm.project_id = p.id and pm.user_id = (f ->> 'member')::uuid)),
        'completed_tasks', (select coalesce(jsonb_agg(x), '[]') from (
          select t.id, p.code || '-' || t.number as key, t.title, p.name as project, t.priority, t.story_points, t.actual_hours, t.completed_at
          from private.scoped_tasks(p_org, f) t join public.projects p on p.id = t.project_id
          where t.completed_at >= p_from and t.completed_at < p_to order by t.completed_at desc limit 500) x),
        'activity', (select coalesce(jsonb_agg(x), '[]') from (
          select id, action, entity_type, metadata, created_at, task_id from public.task_activity_logs
          where organization_id = p_org and actor_id = (f ->> 'member')::uuid order by created_at desc limit 20) x));
    end if;
  elsif p_kind = 'project' then
    with t as materialized (select * from private.scoped_tasks(p_org, f))
    select jsonb_build_object('projects', coalesce(jsonb_agg(x order by x.name), '[]')) into result from (
      select p.id, p.name, p.code, p.status, count(t.id) as total, count(t.id) filter (where t.status = 'completed') as completed,
        count(t.id) filter (where t.completed_at >= p_from and t.completed_at < p_to) as completed_in_period,
        count(t.id) filter (where t.status in ('backlog', 'todo', 'blocked')) as pending,
        count(t.id) filter (where t.status in ('in_progress', 'in_review')) as in_progress,
        count(t.id) filter (where t.due_date < p_today and t.status not in ('completed', 'cancelled')) as overdue,
        private.pct(count(t.id) filter (where t.status = 'completed'), count(t.id) filter (where t.status <> 'cancelled')) as progress,
        (select count(*) from public.milestones m where m.project_id = p.id) as milestones,
        (select count(*) from public.milestones m where m.project_id = p.id and m.status = 'completed') as milestones_completed,
        (select count(*) from public.sprints s where s.project_id = p.id and s.status <> 'cancelled') as sprints,
        (select count(*) from public.sprints s where s.project_id = p.id and s.status = 'completed') as sprints_completed,
        (select coalesce(jsonb_agg(c order by c.completed desc), '[]') from (
          select a.user_id, count(*) filter (where t2.status = 'completed') as completed, count(*) as assigned
          from t t2 join public.task_assignees a on a.task_id = t2.id where t2.project_id = p.id group by a.user_id) c) as contributions
      from public.projects p left join t on t.project_id = p.id
      where p.organization_id = p_org and (f ->> 'project' is null or p.id = (f ->> 'project')::uuid)
      group by p.id) x;
  elsif p_kind = 'sprint' then
    -- The date range selects sprints that overlap it.
    with t as materialized (select * from private.scoped_tasks(p_org, f))
    select jsonb_build_object('sprints', coalesce(jsonb_agg(x order by x.start_date desc), '[]')) into result from (
      select s.id, s.name, s.number, s.status, s.start_date, s.end_date, s.end_date - s.start_date + 1 as duration_days, p.name as project,
        count(t.id) filter (where t.status <> 'cancelled') as planned, count(t.id) filter (where t.status = 'completed') as completed,
        count(t.id) filter (where t.status not in ('completed', 'cancelled')) as incomplete,
        coalesce(sum(t.story_points) filter (where t.status <> 'cancelled'), 0) as points_planned,
        coalesce(sum(t.story_points) filter (where t.status = 'completed'), 0) as points_completed,
        private.pct(count(t.id) filter (where t.status = 'completed'), count(t.id) filter (where t.status <> 'cancelled')) as completion_rate
      from public.sprints s join public.projects p on p.id = s.project_id left join t on t.sprint_id = s.id
      where p.organization_id = p_org and (f ->> 'project' is null or p.id = (f ->> 'project')::uuid)
        and (f ->> 'sprint' is null or s.id = (f ->> 'sprint')::uuid)
        and s.start_date < (p_to at time zone p_tz) and s.end_date >= (p_from at time zone p_tz)::date
      group by s.id, p.name) x;
  else
    raise exception 'Unknown report' using errcode = '22023';
  end if;
  return result;
end $$;

-- Per-member task counts for the Team page (limited to what the caller may see).
create function public.team_stats(p_org uuid, p_today date) returns table (user_id uuid, total bigint, completed bigint, pending bigint, in_progress bigint, overdue bigint)
language sql stable security invoker set search_path = '' as $$
  select a.user_id, count(*), count(*) filter (where t.status = 'completed'), count(*) filter (where t.status in ('backlog', 'todo', 'blocked')),
         count(*) filter (where t.status in ('in_progress', 'in_review')), count(*) filter (where t.due_date < p_today and t.status not in ('completed', 'cancelled'))
  from private.scoped_tasks(p_org, '{}') t join public.task_assignees a on a.task_id = t.id group by a.user_id
$$;

create function public.search_all(p_org uuid, p_query text) returns table (kind text, id uuid, title text, subtitle text)
language sql stable security invoker set search_path = '' as $$
  with q as (select '%' || replace(replace(replace(trim(p_query), '\', '\\'), '%', '\%'), '_', '\_') || '%' as pat where char_length(trim(p_query)) >= 2)
  (select 'task', t.id, t.title, p.code || '-' || t.number from q, public.tasks t join public.projects p on p.id = t.project_id
     where p.organization_id = p_org and (t.title ilike q.pat or p.code || '-' || t.number ilike q.pat) order by t.updated_at desc limit 8)
  union all (select 'project', p.id, p.name, p.code from q, public.projects p where p.organization_id = p_org and (p.name ilike q.pat or p.code ilike q.pat) limit 5)
  union all (select 'milestone', m.id, m.name, p.name from q, public.milestones m join public.projects p on p.id = m.project_id where p.organization_id = p_org and m.name ilike q.pat limit 5)
  union all (select 'sprint', s.id, s.name, p.name from q, public.sprints s join public.projects p on p.id = s.project_id where p.organization_id = p_org and s.name ilike q.pat limit 5)
  union all (select 'member', pr.id, coalesce(nullif(pr.full_name, ''), pr.email), pr.email from q, public.profiles pr join public.organization_members m on m.user_id = pr.id
     where m.organization_id = p_org and (pr.full_name ilike q.pat or pr.email ilike q.pat) limit 5)
  union all (select 'note', n.id, n.title, n.category from q, public.saved_notes n where n.organization_id = p_org and (n.title ilike q.pat or n.content ilike q.pat) limit 5)
  union all (select 'command', c.id, c.title, c.category from q, public.saved_commands c where c.organization_id = p_org and (c.title ilike q.pat or c.content ilike q.pat or c.description ilike q.pat) limit 5)
$$;

revoke execute on function private.member_rows(uuid, timestamptz, timestamptz, text, date, jsonb),
  public.dashboard_stats(uuid, timestamptz, timestamptz, text, date, jsonb), public.report(text, uuid, timestamptz, timestamptz, text, date, jsonb),
  public.team_stats(uuid, date), public.search_all(uuid, text) from public, anon;
grant execute on function private.member_rows(uuid, timestamptz, timestamptz, text, date, jsonb),
  public.dashboard_stats(uuid, timestamptz, timestamptz, text, date, jsonb), public.report(text, uuid, timestamptz, timestamptz, text, date, jsonb),
  public.team_stats(uuid, date), public.search_all(uuid, text) to authenticated;
