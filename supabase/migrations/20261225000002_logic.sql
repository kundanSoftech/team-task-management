-- Permission helpers, triggers, audit logging, notifications and write RPCs.
-- Helpers live in `private`, which PostgREST does not expose. They are SECURITY DEFINER so
-- policies can consult membership tables without recursive RLS.

create function private.my_orgs() returns setof uuid
language sql stable security definer set search_path = '' as $$
  select organization_id from public.organization_members
  where user_id = (select auth.uid()) and status = 'active'
$$;

create function private.my_admin_orgs() returns setof uuid
language sql stable security definer set search_path = '' as $$
  select organization_id from public.organization_members
  where user_id = (select auth.uid()) and status = 'active' and role = 'superuser'
$$;

create function private.my_creator_orgs() returns setof uuid
language sql stable security definer set search_path = '' as $$
  select organization_id from public.organization_members
  where user_id = (select auth.uid()) and status = 'active' and role in ('superuser', 'project_manager')
$$;

create function private.my_projects() returns setof uuid
language sql stable security definer set search_path = '' as $$
  select p.id from public.projects p
  join public.organization_members m
    on m.organization_id = p.organization_id and m.user_id = (select auth.uid()) and m.status = 'active'
  where m.role = 'superuser' or p.manager_id = m.user_id
     or exists (select 1 from public.project_members pm where pm.project_id = p.id and pm.user_id = m.user_id)
$$;

create function private.my_managed_projects() returns setof uuid
language sql stable security definer set search_path = '' as $$
  select p.id from public.projects p
  join public.organization_members m
    on m.organization_id = p.organization_id and m.user_id = (select auth.uid()) and m.status = 'active'
  where m.role = 'superuser' or p.manager_id = m.user_id
     or (m.role in ('project_manager', 'team_lead')
         and exists (select 1 from public.project_members pm where pm.project_id = p.id and pm.user_id = m.user_id))
$$;

create function private.my_managed_tasks() returns setof uuid
language sql stable security definer set search_path = '' as $$
  select id from public.tasks where project_id in (select private.my_managed_projects())
$$;

-- Tasks assigned to the caller, in projects the caller can still access.
create function private.my_assigned_tasks() returns setof uuid
language sql stable security definer set search_path = '' as $$
  select t.id from public.tasks t
  join public.task_assignees a on a.task_id = t.id and a.user_id = (select auth.uid())
  where t.project_id in (select private.my_projects())
$$;

create function private.my_colleagues() returns setof uuid
language sql stable security definer set search_path = '' as $$
  select user_id from public.organization_members
  where organization_id in (select private.my_orgs())
$$;

-- ---------------------------------------------------------------- generic triggers
create function private.touch_updated_at() returns trigger
language plpgsql set search_path = '' as $$
begin new.updated_at := now(); return new; end $$;

create function private.stamp_creator() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.created_by := coalesce((select auth.uid()), new.created_by);
  return new;
end $$;

-- Columns named in the trigger arguments cannot be repointed (null is allowed for FK cleanup).
create function private.lock_columns() returns trigger
language plpgsql set search_path = '' as $$
declare col text;
begin
  foreach col in array tg_argv loop
    if (to_jsonb(new) ->> col) is not null and (to_jsonb(new) ->> col) is distinct from (to_jsonb(old) ->> col) then
      raise exception 'Column % cannot be changed', col using errcode = '42501';
    end if;
  end loop;
  return new;
end $$;

do $$
declare t text;
begin
  foreach t in array array['profiles','organizations','organization_members','projects','milestones','sprints','tasks',
                           'subtasks','task_comments','saved_notes','saved_commands','sprint_retrospectives'] loop
    execute format('create trigger touch_updated_at before update on public.%I for each row execute function private.touch_updated_at()', t);
  end loop;
  foreach t in array array['projects','milestones','sprints','tasks','subtasks','task_comments','task_attachments','saved_notes','saved_commands'] loop
    execute format('create trigger stamp_creator before insert on public.%I for each row execute function private.stamp_creator()', t);
  end loop;
end $$;

create trigger lock_columns before update on public.projects for each row execute function private.lock_columns('organization_id', 'created_by');
create trigger lock_columns before update on public.organization_members for each row execute function private.lock_columns('organization_id', 'user_id');
create trigger lock_columns before update on public.milestones for each row execute function private.lock_columns('project_id', 'created_by');
create trigger lock_columns before update on public.sprints for each row execute function private.lock_columns('project_id', 'created_by');
create trigger lock_columns before update on public.tasks for each row execute function private.lock_columns('created_by', 'created_at');
create trigger lock_columns before update on public.subtasks for each row execute function private.lock_columns('task_id', 'created_by', 'created_at');
create trigger lock_columns before update on public.task_comments for each row execute function private.lock_columns('task_id', 'created_by');
create trigger lock_columns before update on public.saved_notes for each row execute function private.lock_columns('organization_id', 'created_by');
create trigger lock_columns before update on public.saved_commands for each row execute function private.lock_columns('organization_id', 'created_by');

-- ---------------------------------------------------------------- audit and notifications
create function private.log_activity(p_org uuid, p_project uuid, p_task uuid, p_action text, p_type text, p_entity uuid, p_meta jsonb)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if p_org is null then return; end if; -- parent project already gone: cascade cleanup, nothing to attach to
  insert into public.task_activity_logs (organization_id, project_id, task_id, actor_id, action, entity_type, entity_id, metadata)
  values (p_org, p_project, p_task, (select p.id from public.profiles p where p.id = (select auth.uid())), p_action, p_type, p_entity, coalesce(p_meta, '{}'));
end $$;

-- Only people who can open the project are notified, and never the person who acted.
create function private.notify(p_users uuid[], p_project uuid, p_task uuid, p_sprint uuid, p_type text, p_title text, p_body text)
returns void language sql security definer set search_path = '' as $$
  insert into public.notifications (user_id, organization_id, type, title, body, project_id, task_id, sprint_id)
  select distinct m.user_id, p.organization_id, p_type, p_title, coalesce(p_body, ''), p.id, p_task, p_sprint
  from public.projects p
  join public.organization_members m on m.organization_id = p.organization_id and m.status <> 'inactive'
  where p.id = p_project and m.user_id = any (p_users) and m.user_id is distinct from (select auth.uid())
    and (m.role = 'superuser' or p.manager_id = m.user_id
         or exists (select 1 from public.project_members pm where pm.project_id = p.id and pm.user_id = m.user_id))
$$;

create function private.require_org_member(p_org uuid, p_user uuid) returns void
language plpgsql stable security definer set search_path = '' as $$
begin
  if p_user is not null and not exists (
    select 1 from public.organization_members where organization_id = p_org and user_id = p_user and status <> 'inactive'
  ) then
    raise exception 'That person is not an active member of this organization' using errcode = '23514';
  end if;
end $$;

-- ---------------------------------------------------------------- projects
create function private.projects_before() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT' or new.manager_id is distinct from old.manager_id then
    perform private.require_org_member(new.organization_id, new.manager_id);
  end if;
  return new;
end $$;
create trigger projects_before before insert or update on public.projects for each row execute function private.projects_before();

create function private.projects_after() returns trigger
language plpgsql security definer set search_path = '' as $$
declare changed jsonb;
begin
  if tg_op = 'DELETE' then
    if exists (select 1 from public.organizations where id = old.organization_id) then
      perform private.log_activity(old.organization_id, null, null, 'deleted', 'project', old.id, jsonb_build_object('name', old.name));
    end if;
    return null;
  end if;
  if new.manager_id is not null then
    insert into public.project_members (project_id, user_id) values (new.id, new.manager_id) on conflict do nothing;
  end if;
  if tg_op = 'INSERT' then
    perform private.log_activity(new.organization_id, new.id, null, 'created', 'project', new.id, jsonb_build_object('name', new.name));
  elsif new.status is distinct from old.status then
    perform private.log_activity(new.organization_id, new.id, null, 'status_changed', 'project', new.id,
      jsonb_build_object('name', new.name, 'from', old.status, 'to', new.status));
  else
    select jsonb_agg(n.key) into changed from jsonb_each(to_jsonb(new)) n
      join jsonb_each(to_jsonb(old)) o on o.key = n.key where n.value is distinct from o.value and n.key <> 'updated_at';
    if changed is not null then
      perform private.log_activity(new.organization_id, new.id, null, 'updated', 'project', new.id, jsonb_build_object('name', new.name, 'fields', changed));
    end if;
  end if;
  return null;
end $$;
create trigger projects_after after insert or update or delete on public.projects for each row execute function private.projects_after();

create function private.project_members_change() returns trigger
language plpgsql security definer set search_path = '' as $$
declare p public.projects; r record; who text;
begin
  if tg_op = 'DELETE' then r := old; else r := new; end if;
  select * into p from public.projects where id = r.project_id;
  if p.id is null then return null; end if;
  if tg_op = 'INSERT' then perform private.require_org_member(p.organization_id, new.user_id); end if;
  select coalesce(nullif(full_name, ''), email) into who from public.profiles where id = r.user_id;
  perform private.log_activity(p.organization_id, p.id, null, case tg_op when 'INSERT' then 'member_added' else 'member_removed' end,
    'project', p.id, jsonb_build_object('name', p.name, 'member', who));
  if tg_op = 'INSERT' then
    perform private.notify(array[new.user_id], p.id, null, null, 'project_assigned', 'Added to project', p.name);
  end if;
  return null;
end $$;
create trigger project_members_change after insert or delete on public.project_members for each row execute function private.project_members_change();

-- ---------------------------------------------------------------- milestones and sprints
create function private.plan_items_before() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT' or new.owner_id is distinct from old.owner_id then
    perform private.require_org_member((select organization_id from public.projects where id = new.project_id), new.owner_id);
  end if;
  return new;
end $$;
create trigger plan_items_before before insert or update on public.milestones for each row execute function private.plan_items_before();
create trigger plan_items_before before insert or update on public.sprints for each row execute function private.plan_items_before();

create function private.plan_items_after() returns trigger
language plpgsql security definer set search_path = '' as $$
declare r record; org uuid; kind text := rtrim(tg_table_name, 's');
begin
  if tg_op = 'DELETE' then r := old; else r := new; end if;
  select organization_id into org from public.projects where id = r.project_id;
  if org is null then return null; end if;
  if tg_op = 'UPDATE' and new.status::text is distinct from old.status::text then
    perform private.log_activity(org, r.project_id, null, 'status_changed', kind, r.id, jsonb_build_object('name', r.name, 'from', old.status, 'to', new.status));
    if kind = 'sprint' and new.status::text in ('active', 'completed') then
      perform private.notify(array(select user_id from public.project_members where project_id = r.project_id), r.project_id, null, r.id,
        case new.status::text when 'active' then 'sprint_started' else 'sprint_completed' end,
        case new.status::text when 'active' then 'Sprint started' else 'Sprint completed' end, r.name);
    end if;
  else
    perform private.log_activity(org, r.project_id, null, case tg_op when 'INSERT' then 'created' when 'UPDATE' then 'updated' else 'deleted' end,
      kind, r.id, jsonb_build_object('name', r.name));
  end if;
  return null;
end $$;
create trigger plan_items_after after insert or update or delete on public.milestones for each row execute function private.plan_items_after();
create trigger plan_items_after after insert or update or delete on public.sprints for each row execute function private.plan_items_after();

-- ---------------------------------------------------------------- tasks
create function private.stamp_completion() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.status <> 'completed' then
    new.completed_at := null;
  elsif (select auth.uid()) is null and new.completed_at is not null then
    null; -- trusted SQL (imports, seeds) may supply historical timestamps
  elsif tg_op = 'INSERT' or old.status <> 'completed' then
    new.completed_at := now();
  else
    new.completed_at := old.completed_at;
  end if;
  return new;
end $$;
create trigger stamp_completion before insert or update on public.tasks for each row execute function private.stamp_completion();
create trigger stamp_completion before insert or update on public.subtasks for each row execute function private.stamp_completion();

-- Assignees who do not manage the project may only change progress fields.
create function private.guard_task_update() returns trigger
language plpgsql security definer set search_path = '' as $$
declare allowed text[] := array['status', 'actual_hours', 'description', 'position', 'updated_at', 'completed_at'];
begin
  if (select auth.uid()) is null or old.project_id in (select private.my_managed_projects()) then return new; end if;
  if (to_jsonb(new) - allowed) is distinct from (to_jsonb(old) - allowed) then
    raise exception 'You can only update the status, description and actual hours of your tasks' using errcode = '42501';
  end if;
  return new;
end $$;
create trigger a_guard_task_update before update on public.tasks for each row execute function private.guard_task_update();

create function private.number_task() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'UPDATE' then
    if new.project_id = old.project_id then new.number := old.number; return new; end if;
    if new.milestone_id is not distinct from old.milestone_id then new.milestone_id := null; end if;
    if new.sprint_id is not distinct from old.sprint_id then new.sprint_id := null; end if;
  end if;
  perform 1 from public.projects where id = new.project_id for no key update; -- serialises numbering per project
  select coalesce(max(number), 0) + 1 into new.number from public.tasks where project_id = new.project_id;
  return new;
end $$;
create trigger number_task before insert or update on public.tasks for each row execute function private.number_task();

create function private.tasks_after() returns trigger
language plpgsql security definer set search_path = '' as $$
declare r record; org uuid; changed jsonb; people uuid[];
begin
  if tg_op = 'DELETE' then r := old; else r := new; end if;
  select organization_id into org from public.projects where id = r.project_id;
  if org is null then return null; end if;
  if tg_op = 'INSERT' then
    perform private.log_activity(org, r.project_id, r.id, 'created', 'task', r.id, jsonb_build_object('name', r.title));
  elsif tg_op = 'DELETE' then
    perform private.log_activity(org, r.project_id, null, 'deleted', 'task', r.id, jsonb_build_object('name', r.title));
  else
    if new.status is distinct from old.status then
      perform private.log_activity(org, r.project_id, r.id, 'status_changed', 'task', r.id, jsonb_build_object('name', r.title, 'from', old.status, 'to', new.status));
      if new.status = 'completed' then
        select array_agg(user_id) into people from public.task_assignees where task_id = r.id;
        people := coalesce(people, '{}') || r.created_by || (select manager_id from public.projects where id = r.project_id);
        perform private.notify(people, r.project_id, r.id, null, 'task_completed', 'Task completed', r.title);
      end if;
    end if;
    select jsonb_agg(n.key) into changed from jsonb_each(to_jsonb(new)) n join jsonb_each(to_jsonb(old)) o on o.key = n.key
      where n.value is distinct from o.value and n.key not in ('updated_at', 'position', 'status', 'completed_at', 'number');
    if changed is not null then
      perform private.log_activity(org, r.project_id, r.id, 'updated', 'task', r.id, jsonb_build_object('name', r.title, 'fields', changed));
    end if;
  end if;
  return null;
end $$;
create trigger tasks_after after insert or update or delete on public.tasks for each row execute function private.tasks_after();

create function private.task_assignees_after() returns trigger
language plpgsql security definer set search_path = '' as $$
declare r record; t public.tasks; org uuid; who text; again boolean;
begin
  if tg_op = 'DELETE' then r := old; else r := new; end if;
  select * into t from public.tasks where id = r.task_id;
  if t.id is null then return null; end if;
  select organization_id into org from public.projects where id = t.project_id;
  select coalesce(nullif(full_name, ''), email) into who from public.profiles where id = r.user_id;
  if tg_op = 'INSERT' then
    perform private.require_org_member(org, r.user_id);
    insert into public.project_members (project_id, user_id) values (t.project_id, r.user_id) on conflict do nothing;
    again := exists (select 1 from public.task_activity_logs where task_id = t.id and action = 'unassigned');
    perform private.log_activity(org, t.project_id, t.id, 'assigned', 'task', t.id, jsonb_build_object('name', t.title, 'member', who));
    perform private.notify(array[r.user_id], t.project_id, t.id, null, case when again then 'task_reassigned' else 'task_assigned' end,
      case when again then 'Task reassigned to you' else 'New task assigned' end, t.title);
  else
    perform private.log_activity(org, t.project_id, t.id, 'unassigned', 'task', t.id, jsonb_build_object('name', t.title, 'member', who));
  end if;
  return null;
end $$;
create trigger task_assignees_after after insert or delete on public.task_assignees for each row execute function private.task_assignees_after();

create function private.subtasks_after() returns trigger
language plpgsql security definer set search_path = '' as $$
declare r record; t public.tasks; org uuid;
begin
  if tg_op = 'DELETE' then r := old; else r := new; end if;
  select * into t from public.tasks where id = r.task_id;
  if t.id is null then return null; end if;
  select organization_id into org from public.projects where id = t.project_id;
  if tg_op <> 'DELETE' and r.assignee_id is not null and (tg_op = 'INSERT' or old.assignee_id is distinct from new.assignee_id) then
    perform private.require_org_member(org, r.assignee_id);
    insert into public.project_members (project_id, user_id) values (t.project_id, r.assignee_id) on conflict do nothing;
    perform private.notify(array[r.assignee_id], t.project_id, t.id, null, 'task_assigned', 'New subtask assigned', r.title);
  end if;
  perform private.log_activity(org, t.project_id, t.id,
    case when tg_op = 'INSERT' then 'subtask_added' when tg_op = 'DELETE' then 'subtask_deleted'
         when new.status is distinct from old.status then 'subtask_status_changed' else 'subtask_updated' end,
    'subtask', r.id,
    jsonb_build_object('name', r.title) || case when tg_op = 'UPDATE' and new.status is distinct from old.status
      then jsonb_build_object('from', old.status, 'to', new.status) else '{}'::jsonb end);
  return null;
end $$;
create trigger subtasks_after after insert or update or delete on public.subtasks for each row execute function private.subtasks_after();

create function private.comments_after() returns trigger
language plpgsql security definer set search_path = '' as $$
declare t public.tasks; org uuid;
begin
  select * into t from public.tasks where id = new.task_id;
  select organization_id into org from public.projects where id = t.project_id;
  perform private.log_activity(org, t.project_id, t.id, 'commented', 'comment', new.id, jsonb_build_object('name', t.title));
  perform private.notify(array(
      select user_id from public.task_assignees where task_id = t.id
      union select created_by from public.task_comments where task_id = t.id
      union select t.created_by), t.project_id, t.id, null, 'comment', 'New comment on ' || t.title, left(new.body, 160));
  return null;
end $$;
create trigger comments_after after insert on public.task_comments for each row execute function private.comments_after();

create function private.stamp_retro() returns trigger
language plpgsql set search_path = '' as $$
begin new.updated_by := coalesce((select auth.uid()), new.updated_by); return new; end $$;
create trigger stamp_retro before insert or update on public.sprint_retrospectives for each row execute function private.stamp_retro();

-- ---------------------------------------------------------------- membership
create function private.guard_membership() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if old.role = 'superuser' and old.status = 'active' and (new.role <> 'superuser' or new.status <> 'active') then
    perform 1 from public.organizations where id = old.organization_id for update; -- two admins cannot demote each other at once
    if not exists (select 1 from public.organization_members
                   where organization_id = old.organization_id and id <> old.id and role = 'superuser' and status = 'active') then
      raise exception 'The organization must keep at least one active superuser' using errcode = '23514';
    end if;
  end if;
  if (select auth.uid()) is not null and old.status = 'invited' and new.status = 'active'
     and new.user_id is distinct from (select auth.uid()) then
    raise exception 'An invited member becomes active by accepting the invitation' using errcode = '23514';
  end if;
  perform private.log_activity(new.organization_id, null, null, 'membership_changed', 'member', new.user_id,
    jsonb_build_object('name', (select coalesce(nullif(full_name, ''), email) from public.profiles where id = new.user_id),
                       'from', old.role || ' / ' || old.status, 'to', new.role || ' / ' || new.status));
  return new;
end $$;
create trigger guard_membership before update on public.organization_members for each row
  when (old.role is distinct from new.role or old.status is distinct from new.status) execute function private.guard_membership();

-- Public registration is closed in the database: once a superuser exists, only invited emails may be created.
create function private.guard_signup() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if exists (select 1 from public.organization_members where role = 'superuser')
     and not exists (select 1 from public.invitations
                     where email = lower(new.email) and status = 'pending' and expires_at > now()) then
    raise exception 'Registration is by invitation only' using errcode = '42501';
  end if;
  return new;
end $$;
create trigger guard_signup before insert on auth.users for each row execute function private.guard_signup();

create function private.handle_new_user() returns trigger
language plpgsql security definer set search_path = '' as $$
declare inv public.invitations;
begin
  insert into public.profiles (id, email, full_name)
  values (new.id, lower(new.email), left(coalesce(new.raw_user_meta_data ->> 'full_name', ''), 120))
  on conflict (id) do nothing;
  for inv in select * from public.invitations where email = lower(new.email) and status = 'pending' and expires_at > now() loop
    insert into public.organization_members (organization_id, user_id, role, status)
    values (inv.organization_id, new.id, inv.role, 'invited') on conflict do nothing;
    insert into public.project_members (project_id, user_id)
    select p.id, new.id from public.projects p where p.id = any (inv.project_ids) and p.organization_id = inv.organization_id
    on conflict do nothing;
    if inv.full_name <> '' then update public.profiles set full_name = left(inv.full_name, 120) where id = new.id; end if;
  end loop;
  return new;
end $$;
create trigger handle_new_user after insert on auth.users for each row execute function private.handle_new_user();

create function private.sync_email() returns trigger
language plpgsql security definer set search_path = '' as $$
begin update public.profiles set email = lower(new.email) where id = new.id; return new; end $$;
create trigger sync_email after update of email on auth.users for each row execute function private.sync_email();

-- One-time bootstrap. Not reachable through the API: run it in the Supabase SQL editor.
create function private.bootstrap_superuser(p_email text, p_org_name text) returns text
language plpgsql security definer set search_path = '' as $$
declare uid uuid; org uuid;
begin
  perform pg_advisory_xact_lock(hashtext('bootstrap_superuser'));
  if exists (select 1 from public.organization_members where role = 'superuser') then
    raise exception 'A superuser already exists. Invite further people from the Team page.';
  end if;
  select id into uid from auth.users where lower(email) = lower(trim(p_email));
  if uid is null then
    raise exception 'No user with email %. Create it first under Authentication > Users > Add user.', p_email;
  end if;
  insert into public.profiles (id, email) values (uid, lower(trim(p_email))) on conflict (id) do nothing;
  insert into public.organizations (name) values (p_org_name) returning id into org;
  insert into public.organization_members (organization_id, user_id, role, status, joined_at) values (org, uid, 'superuser', 'active', now());
  return format('%s is now the superuser of %s', p_email, p_org_name);
end $$;

-- ---------------------------------------------------------------- RPCs
create function public.is_org_admin(p_org uuid) returns boolean
language sql stable security invoker set search_path = '' as $$
  select p_org in (select private.my_admin_orgs())
$$;

create function public.accept_invitation() returns boolean
language plpgsql security definer set search_path = '' as $$
declare me uuid := auth.uid(); n integer;
begin
  if me is null then raise exception 'Not signed in' using errcode = '42501'; end if;
  with inv as (
    update public.invitations i set status = 'accepted', accepted_at = now()
    where i.status = 'pending' and i.expires_at > now() and i.email = (select lower(u.email) from auth.users u where u.id = me)
    returning i.organization_id)
  update public.organization_members m set status = 'active', joined_at = now()
  from inv where m.organization_id = inv.organization_id and m.user_id = me and m.status = 'invited';
  get diagnostics n = row_count;
  return n > 0;
end $$;

create function public.touch_activity(p_login boolean default false) returns void
language sql security definer set search_path = '' as $$
  update public.profiles set last_active_at = now(), last_login_at = case when p_login then now() else last_login_at end
  where id = auth.uid()
$$;

-- Free-plan friendly replacement for a cron job: each user materialises their own reminders on load.
create function public.refresh_deadline_notifications(p_today date) returns void
language sql security definer set search_path = '' as $$
  insert into public.notifications (user_id, organization_id, type, title, body, project_id, task_id, dedupe_key)
  select auth.uid(), p.organization_id,
         case when t.due_date < p_today then 'task_overdue' else 'deadline_approaching' end,
         case when t.due_date < p_today then 'Task overdue' else 'Deadline approaching' end,
         t.title || ' (due ' || to_char(t.due_date, 'DD Mon YYYY') || ')', p.id, t.id,
         case when t.due_date < p_today then 'overdue:' else 'soon:' end || t.id || ':' || t.due_date
  from public.tasks t join public.projects p on p.id = t.project_id
  where t.id in (select private.my_assigned_tasks()) and t.status not in ('completed', 'cancelled') and t.due_date <= p_today + 2
  on conflict (user_id, dedupe_key) do nothing
$$;

-- Create (p_id null) or edit a task with its assignees and tags in one transaction. Runs under the caller's RLS.
create function public.save_task(p_id uuid, p_task jsonb, p_assignees uuid[], p_tags text[]) returns uuid
language plpgsql security invoker set search_path = '' as $$
declare v public.tasks; tid uuid := p_id;
begin
  if p_id is null then
    v := jsonb_populate_record(null::public.tasks, p_task);
    insert into public.tasks (project_id, milestone_id, sprint_id, title, description, priority, status, start_date, due_date,
                              estimated_hours, actual_hours, story_points, number)
    values (v.project_id, v.milestone_id, v.sprint_id, trim(v.title), coalesce(v.description, ''), coalesce(v.priority, 'medium'),
            coalesce(v.status, 'todo'), v.start_date, v.due_date, v.estimated_hours, v.actual_hours, v.story_points, 0)
    returning id into tid;
  else
    select * into v from public.tasks where id = p_id;
    if v.id is null then raise exception 'Task not found' using errcode = 'P0002'; end if;
    v := jsonb_populate_record(v, p_task);
    update public.tasks set project_id = v.project_id, milestone_id = v.milestone_id, sprint_id = v.sprint_id, title = trim(v.title),
      description = v.description, priority = v.priority, status = v.status, start_date = v.start_date, due_date = v.due_date,
      estimated_hours = v.estimated_hours, actual_hours = v.actual_hours, story_points = v.story_points
    where id = p_id;
    if not found then raise exception 'You do not have permission to edit this task' using errcode = '42501'; end if;
  end if;
  if p_assignees is not null then
    delete from public.task_assignees where task_id = tid and user_id <> all (p_assignees);
    insert into public.task_assignees (task_id, user_id)
    select distinct tid, u from unnest(p_assignees) u
    where not exists (select 1 from public.task_assignees a where a.task_id = tid and a.user_id = u);
  end if;
  if p_tags is not null then
    delete from public.task_tags where task_id = tid and tag <> all (p_tags);
    insert into public.task_tags (task_id, tag)
    select distinct tid, lower(trim(g)) from unnest(p_tags) g
    where trim(g) <> '' and not exists (select 1 from public.task_tags x where x.task_id = tid and x.tag = lower(trim(g)));
  end if;
  return tid;
end $$;

create function public.save_project(p_id uuid, p_project jsonb, p_members uuid[]) returns uuid
language plpgsql security invoker set search_path = '' as $$
declare v public.projects; pid uuid := p_id;
begin
  if p_id is null then
    v := jsonb_populate_record(null::public.projects, p_project);
    insert into public.projects (organization_id, name, code, description, manager_id, start_date, end_date, priority, status)
    values (v.organization_id, trim(v.name), upper(trim(v.code)), coalesce(v.description, ''), v.manager_id, v.start_date, v.end_date,
            coalesce(v.priority, 'medium'), coalesce(v.status, 'planning'))
    returning id into pid;
  else
    select * into v from public.projects where id = p_id;
    if v.id is null then raise exception 'Project not found' using errcode = 'P0002'; end if;
    v := jsonb_populate_record(v, p_project);
    update public.projects set name = trim(v.name), code = upper(trim(v.code)), description = v.description, manager_id = v.manager_id,
      start_date = v.start_date, end_date = v.end_date, priority = v.priority, status = v.status where id = p_id;
    if not found then raise exception 'You do not have permission to edit this project' using errcode = '42501'; end if;
  end if;
  if p_members is not null then
    delete from public.project_members where project_id = pid and user_id <> all (p_members) and user_id is distinct from v.manager_id;
    insert into public.project_members (project_id, user_id)
    select distinct pid, u from unnest(p_members) u
    where not exists (select 1 from public.project_members m where m.project_id = pid and m.user_id = u);
  end if;
  return pid;
end $$;
