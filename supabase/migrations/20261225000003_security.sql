-- Row Level Security, grants and storage policies. This is the enforcement layer; the UI only mirrors it.
do $$
declare t text;
begin
  for t in select tablename from pg_tables where schemaname = 'public' loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
  end loop;
end $$;

grant usage on schema public to authenticated, service_role;
grant select on all tables in schema public to authenticated;
grant all on all tables in schema public to service_role;
grant usage on all sequences in schema public to service_role;

-- Column-level grants: users cannot touch email, login stamps, notification content and so on.
grant update (full_name, avatar_url, job_title, phone) on public.profiles to authenticated;
grant update (name) on public.organizations to authenticated;
grant update (role, status) on public.organization_members to authenticated;
grant update (read_at) on public.notifications to authenticated;
grant delete on public.notifications to authenticated;
grant insert, update, delete on public.projects, public.milestones, public.sprints, public.tasks, public.subtasks,
  public.saved_notes, public.saved_commands to authenticated;
grant insert, delete on public.project_members, public.task_assignees, public.task_tags, public.task_attachments, public.task_comments to authenticated;
grant update (body) on public.task_comments to authenticated;
grant insert, update on public.sprint_retrospectives to authenticated;

-- Functions: nothing is callable unless listed here.
revoke all on schema private from public, anon;
grant usage on schema private to authenticated, service_role;
revoke execute on all functions in schema private from public, anon, authenticated;
grant execute on function private.my_orgs(), private.my_admin_orgs(), private.my_creator_orgs(), private.my_projects(),
  private.my_managed_projects(), private.my_managed_tasks(), private.my_assigned_tasks(), private.my_colleagues() to authenticated;
revoke execute on function public.is_org_admin(uuid), public.accept_invitation(), public.touch_activity(boolean),
  public.refresh_deadline_notifications(date), public.save_task(uuid, jsonb, uuid[], text[]), public.save_project(uuid, jsonb, uuid[])
  from public, anon;
grant execute on function public.is_org_admin(uuid), public.accept_invitation(), public.touch_activity(boolean),
  public.refresh_deadline_notifications(date), public.save_task(uuid, jsonb, uuid[], text[]), public.save_project(uuid, jsonb, uuid[])
  to authenticated;

-- identity
create policy profiles_select on public.profiles for select to authenticated
  using (id = (select auth.uid()) or id in (select private.my_colleagues()));
create policy profiles_update on public.profiles for update to authenticated
  using (id = (select auth.uid())) with check (id = (select auth.uid()));

create policy organizations_select on public.organizations for select to authenticated using (id in (select private.my_orgs()));
create policy organizations_update on public.organizations for update to authenticated
  using (id in (select private.my_admin_orgs())) with check (id in (select private.my_admin_orgs()));

create policy members_select on public.organization_members for select to authenticated
  using (user_id = (select auth.uid()) or organization_id in (select private.my_orgs()));
create policy members_update on public.organization_members for update to authenticated
  using (organization_id in (select private.my_admin_orgs())) with check (organization_id in (select private.my_admin_orgs()));

create policy invitations_select on public.invitations for select to authenticated using (organization_id in (select private.my_admin_orgs()));

-- projects
create policy projects_select on public.projects for select to authenticated
  using (organization_id in (select private.my_admin_orgs())
         or (manager_id = (select auth.uid()) and organization_id in (select private.my_orgs()))
         or id in (select private.my_projects()));
create policy projects_insert on public.projects for insert to authenticated
  with check (organization_id in (select private.my_admin_orgs())
              or (organization_id in (select private.my_creator_orgs()) and manager_id = (select auth.uid())));
create policy projects_update on public.projects for update to authenticated
  using (id in (select private.my_managed_projects())) with check (organization_id in (select private.my_orgs()));
create policy projects_delete on public.projects for delete to authenticated using (organization_id in (select private.my_admin_orgs()));

create policy project_members_select on public.project_members for select to authenticated using (project_id in (select private.my_projects()));
create policy project_members_insert on public.project_members for insert to authenticated with check (project_id in (select private.my_managed_projects()));
create policy project_members_delete on public.project_members for delete to authenticated using (project_id in (select private.my_managed_projects()));

do $$
declare t text;
begin
  foreach t in array array['milestones', 'sprints', 'tasks'] loop
    execute format('create policy %1$s_select on public.%1$I for select to authenticated using (project_id in (select private.my_projects()))', t);
    execute format('create policy %1$s_insert on public.%1$I for insert to authenticated with check (project_id in (select private.my_managed_projects()))', t);
    execute format('create policy %1$s_delete on public.%1$I for delete to authenticated using (project_id in (select private.my_managed_projects()))', t);
  end loop;
  foreach t in array array['milestones', 'sprints'] loop
    execute format('create policy %1$s_update on public.%1$I for update to authenticated using (project_id in (select private.my_managed_projects())) with check (project_id in (select private.my_managed_projects()))', t);
  end loop;
end $$;

-- tasks: managers edit everything, assignees only their own (columns limited by guard_task_update)
create policy tasks_update on public.tasks for update to authenticated
  using (project_id in (select private.my_managed_projects()) or id in (select private.my_assigned_tasks()))
  with check (project_id in (select private.my_managed_projects()) or id in (select private.my_assigned_tasks()));

-- Child rows are readable exactly when the parent task is (the subquery runs under the tasks policy).
create policy subtasks_select on public.subtasks for select to authenticated using (task_id in (select id from public.tasks));
create policy subtasks_insert on public.subtasks for insert to authenticated
  with check (task_id in (select private.my_managed_tasks()) or task_id in (select private.my_assigned_tasks()));
create policy subtasks_update on public.subtasks for update to authenticated
  using (task_id in (select private.my_managed_tasks()) or task_id in (select private.my_assigned_tasks())
         or (assignee_id = (select auth.uid()) and task_id in (select id from public.tasks)))
  with check (task_id in (select private.my_managed_tasks()) or task_id in (select private.my_assigned_tasks())
         or (assignee_id = (select auth.uid()) and task_id in (select id from public.tasks)));
create policy subtasks_delete on public.subtasks for delete to authenticated
  using (task_id in (select private.my_managed_tasks())
         or (created_by = (select auth.uid()) and task_id in (select private.my_assigned_tasks())));

create policy task_assignees_select on public.task_assignees for select to authenticated using (task_id in (select id from public.tasks));
create policy task_assignees_insert on public.task_assignees for insert to authenticated with check (task_id in (select private.my_managed_tasks()));
create policy task_assignees_delete on public.task_assignees for delete to authenticated using (task_id in (select private.my_managed_tasks()));

create policy task_tags_select on public.task_tags for select to authenticated using (task_id in (select id from public.tasks));
create policy task_tags_insert on public.task_tags for insert to authenticated with check (task_id in (select private.my_managed_tasks()));
create policy task_tags_delete on public.task_tags for delete to authenticated using (task_id in (select private.my_managed_tasks()));

create policy task_comments_select on public.task_comments for select to authenticated using (task_id in (select id from public.tasks));
create policy task_comments_insert on public.task_comments for insert to authenticated with check (task_id in (select id from public.tasks));
create policy task_comments_update on public.task_comments for update to authenticated
  using (created_by = (select auth.uid()) and task_id in (select id from public.tasks))
  with check (created_by = (select auth.uid()) and task_id in (select id from public.tasks));
create policy task_comments_delete on public.task_comments for delete to authenticated
  using (task_id in (select private.my_managed_tasks()) or (created_by = (select auth.uid()) and task_id in (select id from public.tasks)));

create policy task_attachments_select on public.task_attachments for select to authenticated using (task_id in (select id from public.tasks));
create policy task_attachments_insert on public.task_attachments for insert to authenticated
  with check (task_id in (select private.my_managed_tasks()) or task_id in (select private.my_assigned_tasks()));
create policy task_attachments_delete on public.task_attachments for delete to authenticated
  using (task_id in (select private.my_managed_tasks()) or (created_by = (select auth.uid()) and task_id in (select private.my_assigned_tasks())));

create policy retrospectives_select on public.sprint_retrospectives for select to authenticated using (sprint_id in (select id from public.sprints));
create policy retrospectives_insert on public.sprint_retrospectives for insert to authenticated
  with check (sprint_id in (select id from public.sprints where project_id in (select private.my_managed_projects())));
create policy retrospectives_update on public.sprint_retrospectives for update to authenticated
  using (sprint_id in (select id from public.sprints where project_id in (select private.my_managed_projects())))
  with check (sprint_id in (select id from public.sprints where project_id in (select private.my_managed_projects())));

-- Append-only audit log: rows are written by triggers, no client role can insert, change or delete them.
create policy activity_select on public.task_activity_logs for select to authenticated
  using (organization_id in (select private.my_admin_orgs()) or project_id in (select private.my_projects()));

create policy notifications_select on public.notifications for select to authenticated
  using (user_id = (select auth.uid()) and organization_id in (select private.my_orgs()));
create policy notifications_update on public.notifications for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy notifications_delete on public.notifications for delete to authenticated using (user_id = (select auth.uid()));

-- knowledge base: private entries are visible to their author only, superusers included
do $$
declare t text; mine text := '(created_by = (select auth.uid()) and organization_id in (select private.my_orgs()))';
        moderated text := '(visibility = ''shared'' and organization_id in (select private.my_admin_orgs()))';
begin
  foreach t in array array['saved_notes', 'saved_commands'] loop
    execute format('create policy %1$s_select on public.%1$I for select to authenticated using (%2$s or (visibility = ''shared'' and organization_id in (select private.my_orgs())))', t, mine);
    execute format('create policy %1$s_insert on public.%1$I for insert to authenticated with check %2$s', t, mine);
    execute format('create policy %1$s_update on public.%1$I for update to authenticated using (%2$s or %3$s) with check (%2$s or %3$s)', t, mine, moderated);
    execute format('create policy %1$s_delete on public.%1$I for delete to authenticated using (%2$s or %3$s)', t, mine, moderated);
  end loop;
end $$;

-- storage: avatars/<user id>/..., task-attachments/<task id>/...
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types) values
  ('avatars', 'avatars', true, 1048576, array['image/png', 'image/jpeg', 'image/webp']),
  ('task-attachments', 'task-attachments', false, 10485760, null)
on conflict (id) do nothing;

create policy avatars_select on storage.objects for select to authenticated
  using (bucket_id = 'avatars' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy avatars_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'avatars' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy avatars_delete on storage.objects for delete to authenticated
  using (bucket_id = 'avatars' and (storage.foldername(name))[1] = (select auth.uid())::text);

create policy attachments_select on storage.objects for select to authenticated
  using (bucket_id = 'task-attachments' and (storage.foldername(name))[1] in (select id::text from public.tasks));
create policy attachments_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'task-attachments' and ((storage.foldername(name))[1] in (select m::text from private.my_managed_tasks() m)
                                               or (storage.foldername(name))[1] in (select a::text from private.my_assigned_tasks() a)));
create policy attachments_delete on storage.objects for delete to authenticated
  using (bucket_id = 'task-attachments' and ((storage.foldername(name))[1] in (select m::text from private.my_managed_tasks() m)
         or (owner_id = (select auth.uid())::text and (storage.foldername(name))[1] in (select a::text from private.my_assigned_tasks() a))));
