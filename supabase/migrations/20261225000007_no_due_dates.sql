-- Tasks have no deadlines. The start date is the day a task was added unless someone changes it,
-- and the end date is completed_at, stamped when the task is completed.
-- tasks.due_date and subtasks.due_date stay so nothing already entered is lost, but the app no longer uses them.
drop function public.refresh_deadline_notifications(date);
alter table public.tasks drop constraint tasks_check; -- due_date >= start_date: a hidden due date must not block edits

create or replace function public.save_task(p_id uuid, p_task jsonb, p_assignees uuid[], p_tags text[]) returns uuid
language plpgsql security invoker set search_path = '' as $$
declare v public.tasks; tid uuid := p_id;
begin
  if p_id is null then
    v := jsonb_populate_record(null::public.tasks, p_task);
    insert into public.tasks (project_id, milestone_id, sprint_id, title, description, priority, status, start_date, due_date,
                              estimated_hours, actual_hours, story_points, number)
    values (v.project_id, v.milestone_id, v.sprint_id, trim(v.title), coalesce(v.description, ''), coalesce(v.priority, 'medium'),
            coalesce(v.status, 'todo'), coalesce(v.start_date, current_date), v.due_date, v.estimated_hours, v.actual_hours, v.story_points, 0)
    returning id into tid;
    if coalesce(cardinality(p_assignees), 0) = 0 and v.project_id not in (select private.my_managed_projects()) then
      p_assignees := array[(select auth.uid())];
    end if;
  else
    select * into v from public.tasks where id = p_id;
    if v.id is null then raise exception 'Task not found' using errcode = 'P0002'; end if;
    v := jsonb_populate_record(v, p_task);
    update public.tasks set project_id = v.project_id, milestone_id = v.milestone_id, sprint_id = v.sprint_id, title = trim(v.title),
      description = v.description, priority = v.priority, status = v.status, start_date = coalesce(v.start_date, start_date), due_date = v.due_date,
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
