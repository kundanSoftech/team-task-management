-- Members create tasks in projects they belong to and edit the ones they created.
-- Assigning people, deleting tasks and moving them between projects stays with project leads.
create function private.my_created_tasks() returns setof uuid
language sql stable security definer set search_path = '' as $$
  select id from public.tasks where created_by = (select auth.uid()) and project_id in (select private.my_projects())
$$;
revoke execute on function private.my_created_tasks() from public, anon;
grant execute on function private.my_created_tasks() to authenticated;

-- A task created by someone who can't assign people is assigned to them.
create function private.assign_creator() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if (select auth.uid()) is not null and new.project_id not in (select private.my_managed_projects()) then
    insert into public.task_assignees (task_id, user_id) values (new.id, (select auth.uid())) on conflict do nothing;
  end if;
  return null;
end $$;
revoke execute on function private.assign_creator() from public, anon, authenticated;
create trigger tasks_assign_creator after insert on public.tasks for each row execute function private.assign_creator();

create or replace function private.guard_task_update() returns trigger
language plpgsql security definer set search_path = '' as $$
declare allowed text[] := array['status', 'actual_hours', 'description', 'position', 'updated_at', 'completed_at'];
begin
  if (select auth.uid()) is null or old.project_id in (select private.my_managed_projects()) then return new; end if;
  if old.created_by = (select auth.uid()) then
    allowed := allowed || array['title', 'priority', 'milestone_id', 'sprint_id', 'start_date', 'due_date', 'estimated_hours', 'story_points'];
  end if;
  if (to_jsonb(new) - allowed) is distinct from (to_jsonb(old) - allowed) then
    if old.created_by = (select auth.uid()) then
      raise exception 'Only project leads can move a task to another project' using errcode = '42501';
    end if;
    raise exception 'You can only update the status, description and actual hours of your tasks' using errcode = '42501';
  end if;
  return new;
end $$;

alter policy tasks_insert on public.tasks
  with check (project_id in (select private.my_managed_projects()) or project_id in (select private.my_projects()));
alter policy tasks_update on public.tasks
  using (project_id in (select private.my_managed_projects()) or id in (select private.my_assigned_tasks()) or id in (select private.my_created_tasks()))
  with check (project_id in (select private.my_managed_projects()) or id in (select private.my_assigned_tasks()) or id in (select private.my_created_tasks()));

alter policy task_tags_insert on public.task_tags
  with check (task_id in (select private.my_managed_tasks()) or task_id in (select private.my_created_tasks()));
alter policy task_tags_delete on public.task_tags
  using (task_id in (select private.my_managed_tasks()) or task_id in (select private.my_created_tasks()));

-- Subtasks and files: creators keep working on their task even if a lead reassigns it.
alter policy subtasks_insert on public.subtasks
  with check (task_id in (select private.my_managed_tasks()) or task_id in (select private.my_assigned_tasks()) or task_id in (select private.my_created_tasks()));
alter policy subtasks_update on public.subtasks
  using (task_id in (select private.my_managed_tasks()) or task_id in (select private.my_assigned_tasks()) or task_id in (select private.my_created_tasks())
         or (assignee_id = (select auth.uid()) and task_id in (select id from public.tasks)))
  with check (task_id in (select private.my_managed_tasks()) or task_id in (select private.my_assigned_tasks()) or task_id in (select private.my_created_tasks())
         or (assignee_id = (select auth.uid()) and task_id in (select id from public.tasks)));
alter policy subtasks_delete on public.subtasks
  using (task_id in (select private.my_managed_tasks())
         or (created_by = (select auth.uid()) and (task_id in (select private.my_assigned_tasks()) or task_id in (select private.my_created_tasks()))));
alter policy task_attachments_insert on public.task_attachments
  with check (task_id in (select private.my_managed_tasks()) or task_id in (select private.my_assigned_tasks()) or task_id in (select private.my_created_tasks()));
alter policy task_attachments_delete on public.task_attachments
  using (task_id in (select private.my_managed_tasks())
         or (created_by = (select auth.uid()) and (task_id in (select private.my_assigned_tasks()) or task_id in (select private.my_created_tasks()))));
alter policy attachments_insert on storage.objects
  with check (bucket_id = 'task-attachments' and ((storage.foldername(name))[1] in (select m::text from private.my_managed_tasks() m)
         or (storage.foldername(name))[1] in (select a::text from private.my_assigned_tasks() a)
         or (storage.foldername(name))[1] in (select c::text from private.my_created_tasks() c)));
alter policy attachments_delete on storage.objects
  using (bucket_id = 'task-attachments' and ((storage.foldername(name))[1] in (select m::text from private.my_managed_tasks() m)
         or (owner_id = (select auth.uid())::text and ((storage.foldername(name))[1] in (select a::text from private.my_assigned_tasks() a)
           or (storage.foldername(name))[1] in (select c::text from private.my_created_tasks() c)))));
