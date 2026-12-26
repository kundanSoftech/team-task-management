-- Security and business-rule tests, run as real API roles with real JWT claims.
\set ON_ERROR_STOP 1
\set QUIET 1
create schema t;
create table t.ids (k text primary key, v uuid);
create table t.results (n serial, name text, ok boolean, detail text);
grant usage on schema t to authenticated, anon; grant all on all tables in schema t to authenticated, anon; grant all on all sequences in schema t to authenticated, anon;
create function t.id(text) returns uuid language sql as $$ select v from t.ids where k = $1 $$;
create function t.login(who int) returns void language sql as
  $$ select set_config('request.jwt.claims', json_build_object('sub', '00000000-0000-0000-0000-00000000000' || who)::text, false) $$;
-- scalar result equals expectation
create function t.eq(name text, q text, want text) returns void language plpgsql as $$
declare got text; begin execute q into got; insert into t.results (name, ok, detail) values (name, got is not distinct from want, format('got %s want %s', got, want));
exception when others then insert into t.results (name, ok, detail) values (name, false, sqlerrm); end $$;
-- statement is refused, either with an error or by touching zero rows
create function t.denied(name text, q text) returns void language plpgsql as $$
declare n int; begin execute q; get diagnostics n = row_count; insert into t.results (name, ok, detail) values (name, n = 0, n || ' rows affected');
exception when insufficient_privilege or check_violation or raise_exception or foreign_key_violation then insert into t.results (name, ok, detail) values (name, true, sqlerrm); end $$;
create function t.ok(name text, q text) returns void language plpgsql as $$
declare n int; begin execute q; get diagnostics n = row_count; insert into t.results (name, ok, detail) values (name, n > 0, n || ' rows affected');
exception when others then insert into t.results (name, ok, detail) values (name, false, sqlerrm); end $$;
insert into t.ids select 'org', id from public.organizations;

select t.denied('bootstrap runs only once', $$select private.bootstrap_superuser('ben@example.test', 'Evil')$$) \g /dev/null
select t.denied('uninvited signup is blocked', $$insert into auth.users (email) values ('stranger@example.test')$$) \g /dev/null

set role authenticated; select t.login(2) \g /dev/null
select t.eq('invited but not accepted sees no org', 'select count(*) from public.organizations', '0') \g /dev/null
select t.eq('accept invitation', 'select public.accept_invitation()', 'true') \g /dev/null
select t.login(3), public.accept_invitation() \g /dev/null
select t.login(4), public.accept_invitation() \g /dev/null

-- superuser builds two projects
select t.login(1) \g /dev/null
insert into t.ids select 'pa', public.save_project(null, jsonb_build_object('organization_id', t.id('org'), 'name', 'Alpha', 'code', 'alp', 'status', 'active'), array['00000000-0000-0000-0000-000000000002','00000000-0000-0000-0000-000000000003']::uuid[]);
insert into t.ids select 'pb', public.save_project(null, jsonb_build_object('organization_id', t.id('org'), 'name', 'Beta', 'code', 'BET', 'status', 'active'), '{}');
with x as (insert into public.milestones (project_id, name, due_date) values (t.id('pa'), 'M1', current_date - 1) returning id) insert into t.ids select 'ma', id from x;
with x as (insert into public.sprints (project_id, name, number, start_date, end_date) values (t.id('pa'), 'S1', 1, current_date - 3, current_date + 7) returning id) insert into t.ids select 'sa', id from x;
insert into t.ids select 'shared', public.save_task(null, jsonb_build_object('project_id', t.id('pa'), 'title', 'Shared task', 'milestone_id', t.id('ma'), 'sprint_id', t.id('sa'), 'story_points', 5), array['00000000-0000-0000-0000-000000000002','00000000-0000-0000-0000-000000000003']::uuid[], array['API', 'api ']);
insert into t.ids select 'ben', public.save_task(null, jsonb_build_object('project_id', t.id('pa'), 'title', 'Ben only', 'sprint_id', t.id('sa'), 'story_points', 3, 'due_date', current_date - 2), array['00000000-0000-0000-0000-000000000003']::uuid[], '{}');
insert into t.ids select 'secret', public.save_task(null, jsonb_build_object('project_id', t.id('pb'), 'title', 'Secret beta'), '{}', '{}');
select t.eq('task numbers count per project', $$select string_agg(number::text, ',' order by number) from public.tasks where project_id = t.id('pa')$$, '1,2') \g /dev/null
select t.eq('tags are normalised', $$select string_agg(tag, ',') from public.task_tags where task_id = t.id('shared')$$, 'api') \g /dev/null
select t.eq('late milestone shows delayed', $$select effective_status from public.milestone_overview where id = t.id('ma')$$, 'delayed') \g /dev/null
select t.denied('milestone from another project rejected', $$insert into public.tasks (project_id, number, title, milestone_id) values (t.id('pb'), 0, 'x', t.id('ma'))$$) \g /dev/null

-- Asha: ordinary member of Alpha
select t.login(2) \g /dev/null
select t.eq('member sees only own projects', 'select string_agg(name, $$,$$) from public.projects', 'Alpha') \g /dev/null
select t.eq('member cannot read other project tasks', $$select count(*) from public.tasks where project_id = t.id('pb')$$, '0') \g /dev/null
select t.eq('member cannot read other project logs', $$select count(*) from public.task_activity_logs where project_id = t.id('pb')$$, '0') \g /dev/null
select t.eq('view respects RLS', 'select count(*) from public.project_overview', '1') \g /dev/null
select t.denied('member cannot run team report', $$select public.report('team', t.id('org'), now() - interval '7 days', now(), 'UTC', current_date)$$) \g /dev/null
select t.denied('member cannot edit task of another', $$update public.tasks set status = 'completed' where id = t.id('ben')$$) \g /dev/null
select t.denied('member cannot retitle own task', $$update public.tasks set title = 'hacked' where id = t.id('shared')$$) \g /dev/null
select t.denied('member cannot reassign', $$insert into public.task_assignees values (t.id('ben'), auth.uid())$$) \g /dev/null
select t.denied('member cannot create task in a project they are not on', $$insert into public.tasks (project_id, number, title) values (t.id('pb'), 0, 'x')$$) \g /dev/null
select t.denied('member cannot delete task', $$delete from public.tasks where id = t.id('shared')$$) \g /dev/null
select t.denied('member cannot create project', $$insert into public.projects (organization_id, name, code) values (t.id('org'), 'X', 'XX')$$) \g /dev/null
select t.denied('member cannot promote self', $$update public.organization_members set role = 'superuser' where user_id = auth.uid()$$) \g /dev/null
select t.denied('member cannot change own email', $$update public.profiles set email = 'x@x.test' where id = auth.uid()$$) \g /dev/null
select t.denied('member cannot edit another profile', $$update public.profiles set full_name = 'x' where id <> auth.uid()$$) \g /dev/null
select t.denied('member cannot call bootstrap', $$select private.bootstrap_superuser('asha@example.test', 'x')$$) \g /dev/null
select t.denied('member cannot forge audit log', $$insert into public.task_activity_logs (organization_id, action, entity_type) values (t.id('org'), 'x', 'x')$$) \g /dev/null
select t.denied('member cannot forge via log function', $$select private.log_activity(t.id('org'), null, null, 'x', 'x', null, '{}')$$) \g /dev/null
select t.denied('member cannot forge notification', $$insert into public.notifications (user_id, organization_id, type, title) values ('00000000-0000-0000-0000-000000000001', t.id('org'), 'x', 'x')$$) \g /dev/null
select t.eq('member cannot see invitations', 'select count(*) from public.invitations', '0') \g /dev/null
select t.denied('member cannot comment on hidden task', $$insert into public.task_comments (task_id, body) values (t.id('secret'), 'x')$$) \g /dev/null
select t.denied('member cannot add subtask to other task', $$insert into public.subtasks (task_id, title) values (t.id('ben'), 'x')$$) \g /dev/null
select t.ok('member adds subtask to own task', $$insert into public.subtasks (task_id, title) values (t.id('shared'), 'Step')$$) \g /dev/null
select t.ok('member comments', $$insert into public.task_comments (task_id, body, created_by) values (t.id('shared'), 'Hello', '00000000-0000-0000-0000-000000000001')$$) \g /dev/null
select t.eq('comment author cannot be spoofed', 'select created_by = auth.uid() from public.task_comments', 'true') \g /dev/null
select t.ok('member updates own task status', $$update public.tasks set status = 'completed', actual_hours = 2 where id = t.id('shared')$$) \g /dev/null
select t.eq('completed_at is stamped', $$select completed_at is not null from public.tasks where id = t.id('shared')$$, 'true') \g /dev/null
select t.ok('member edits through save_task', $$select public.save_task(t.id('shared'), '{"actual_hours": 3}', null, null)$$) \g /dev/null
select t.eq('dashboard is personal for members', $$select public.dashboard_stats(t.id('org'), now() - interval '7 days', now() + interval '1 day', 'UTC', current_date, '{"member":"00000000-0000-0000-0000-000000000003"}') #>> '{cards,total}'$$, '1') \g /dev/null
select t.eq('search does not leak', $$select count(*) from public.search_all(t.id('org'), 'secret')$$, '0') \g /dev/null
insert into public.saved_notes (organization_id, title, visibility) values (t.id('org'), 'Asha private', 'private'), (t.id('org'), 'Asha shared', 'shared');
select t.ok('attachment upload to own task', $$insert into storage.objects (bucket_id, name, owner_id) values ('task-attachments', t.id('shared') || '/a.txt', auth.uid()::text)$$) \g /dev/null
select t.denied('attachment upload to hidden task', $$insert into storage.objects (bucket_id, name) values ('task-attachments', t.id('secret') || '/a.txt')$$) \g /dev/null
select t.denied('avatar upload to other folder', $$insert into storage.objects (bucket_id, name) values ('avatars', '00000000-0000-0000-0000-000000000001/a.png')$$) \g /dev/null

-- Ben
select t.login(3) \g /dev/null
select t.eq('private notes hidden from others', 'select string_agg(title, $$,$$) from public.saved_notes', 'Asha shared') \g /dev/null
select t.denied('member cannot edit shared note of other', $$update public.saved_notes set title = 'x'$$) \g /dev/null
select t.eq('commented and completed notifications arrive', $$select string_agg(distinct type, ',' order by type) from public.notifications$$, 'comment,project_assigned,task_assigned,task_completed') \g /dev/null
select t.eq('no deadline reminders exist', $$select count(*) from public.notifications where type in ('task_overdue', 'deadline_approaching')$$, '0') \g /dev/null

-- project manager role
select t.login(4) \g /dev/null
select t.eq('manager sees no foreign projects', 'select count(*) from public.projects', '0') \g /dev/null
insert into t.ids select 'pc', public.save_project(null, jsonb_build_object('organization_id', t.id('org'), 'name', 'Gamma', 'code', 'GAM', 'manager_id', auth.uid()), '{}');
select t.ok('manager creates task in own project', $$select public.save_task(null, jsonb_build_object('project_id', t.id('pc'), 'title', 'PM task'), array[auth.uid()], '{}')$$) \g /dev/null
select t.denied('manager cannot run reports', $$select public.report('team', t.id('org'), now() - interval '7 days', now(), 'UTC', current_date)$$) \g /dev/null

-- superuser reports
select t.login(1) \g /dev/null
select t.eq('superuser sees all projects', 'select count(*) from public.projects', '3') \g /dev/null
select t.eq('superuser cannot read private notes', $$select count(*) from public.saved_notes where title = 'Asha private'$$, '0') \g /dev/null
select t.eq('shared task counted once in team total', $$select public.report('team', t.id('org'), now() - interval '7 days', now() + interval '1 day', 'UTC', current_date) #>> '{totals,completed_in_period}'$$, '1') \g /dev/null
select t.eq('both assignees credited', $$select sum((m ->> 'completed_in_period')::int) from jsonb_array_elements(public.report('team', t.id('org'), now() - interval '7 days', now() + interval '1 day', 'UTC', current_date) -> 'members') m$$, '2') \g /dev/null
select t.eq('subtasks are not counted as tasks', $$select public.report('team', t.id('org'), now() - interval '7 days', now() + interval '1 day', 'UTC', current_date) #>> '{totals,total}'$$, '4') \g /dev/null
select t.eq('period filter uses completed_at', $$select public.report('team', t.id('org'), now() - interval '30 days', now() - interval '20 days', 'UTC', current_date) #>> '{totals,completed_in_period}'$$, '0') \g /dev/null
select t.eq('member report', $$select public.report('member', t.id('org'), now() - interval '7 days', now() + interval '1 day', 'UTC', current_date, '{"member":"00000000-0000-0000-0000-000000000002"}') #>> '{members,0,points_completed}'$$, '5') \g /dev/null
select t.eq('sprint report', $$select (r #>> '{sprints,0,planned}') || '/' || (r #>> '{sprints,0,completed}') || '/' || (r #>> '{sprints,0,points_planned}') from public.report('sprint', t.id('org'), now() - interval '7 days', now() + interval '1 day', 'UTC', current_date) r$$, '2/1/8') \g /dev/null
select t.eq('project report', $$select p ->> 'progress' from jsonb_array_elements(public.report('project', t.id('org'), now() - interval '7 days', now() + interval '1 day', 'UTC', current_date) -> 'projects') p where p ->> 'code' = 'ALP'$$, '50') \g /dev/null
select t.ok('reopening', $$update public.tasks set status = 'in_progress' where id = t.id('shared')$$) \g /dev/null
select t.eq('reopening clears completed_at', $$select completed_at is null from public.tasks where id = t.id('shared')$$, 'true') \g /dev/null
select t.denied('last superuser cannot be demoted', $$update public.organization_members set role = 'member' where user_id = auth.uid()$$) \g /dev/null
select t.ok('reassign', $$select public.save_task(t.id('shared'), '{}', array['00000000-0000-0000-0000-000000000004']::uuid[], null)$$) \g /dev/null
select t.ok('move task to another project', $$select public.save_task(t.id('shared'), jsonb_build_object('project_id', t.id('pb')), null, null)$$) \g /dev/null
select t.eq('moved task gets new number and drops sprint', $$select number || coalesce(sprint_id::text, '-') || coalesce(milestone_id::text, '-') from public.tasks where id = t.id('shared')$$, '2--') \g /dev/null
select t.ok('deactivate Ben', $$update public.organization_members set status = 'inactive' where user_id = '00000000-0000-0000-0000-000000000003'$$) \g /dev/null
select t.denied('cannot assign to inactive member', $$insert into public.task_assignees values (t.id('secret'), '00000000-0000-0000-0000-000000000003')$$) \g /dev/null
select t.login(4) \g /dev/null
select t.eq('reassignment is notified', $$select count(*) from public.notifications where type = 'task_reassigned'$$, '1') \g /dev/null
select t.login(3) \g /dev/null
select t.eq('deactivated member loses all access', 'select (select count(*) from public.projects) + (select count(*) from public.tasks) + (select count(*) from public.saved_notes) + (select count(*) from public.notifications)', '0') \g /dev/null
-- Asha creates a task of their own
select t.login(2) \g /dev/null
insert into t.ids select 'own', public.save_task(null, jsonb_build_object('project_id', t.id('pa'), 'title', 'Asha idea'), null, array['Idea']);
select t.eq('member-created task is assigned to its creator', $$select string_agg(user_id::text, ',') from public.task_assignees where task_id = t.id('own')$$, '00000000-0000-0000-0000-000000000002') \g /dev/null
select t.eq('member can tag own new task', $$select string_agg(tag, ',') from public.task_tags where task_id = t.id('own')$$, 'idea') \g /dev/null
select t.ok('member creates a task for someone else', $$insert into t.ids select 'gift', public.save_task(null, jsonb_build_object('project_id', t.id('pa'), 'title', 'For Pia'), array['00000000-0000-0000-0000-000000000004']::uuid[], null)$$) \g /dev/null
select t.eq('it is assigned only to the person chosen', $$select string_agg(user_id::text, ',') from public.task_assignees where task_id = t.id('gift')$$, '00000000-0000-0000-0000-000000000004') \g /dev/null
select t.eq('they can open the project', $$select count(*) from public.project_members where project_id = t.id('pa') and user_id = '00000000-0000-0000-0000-000000000004'$$, '1') \g /dev/null
select t.denied('member cannot assign an inactive person', $$insert into public.task_assignees values (t.id('gift'), '00000000-0000-0000-0000-000000000003')$$) \g /dev/null
select t.denied('member cannot assign tasks others created', $$insert into public.task_assignees values (t.id('ben'), auth.uid())$$) \g /dev/null
select t.denied('member cannot unassign on tasks others created', $$delete from public.task_assignees where task_id = t.id('ben')$$) \g /dev/null
select t.ok('creator edits title, dates, sprint and tags', $$select public.save_task(t.id('own'), jsonb_build_object('title', 'Asha plan', 'priority', 'high', 'due_date', current_date, 'sprint_id', t.id('sa')), null, array['plan'])$$) \g /dev/null
select t.eq('creator edits are saved', $$select title || priority || (sprint_id = t.id('sa')) from public.tasks where id = t.id('own')$$, 'Asha planhightrue') \g /dev/null
select t.eq('start date is recorded when a task is added', $$select start_date = current_date from public.tasks where id = t.id('own')$$, 'true') \g /dev/null
select t.ok('start date can move past an old due date', $$select public.save_task(t.id('own'), jsonb_build_object('start_date', current_date + 5), null, null)$$) \g /dev/null
select t.eq('clearing the start date keeps it', $$select (select start_date from public.tasks where id = public.save_task(t.id('own'), '{"start_date": null}', null, null)) = current_date + 5$$, 'true') \g /dev/null
select t.ok('creator assigns others', $$insert into public.task_assignees values (t.id('own'), '00000000-0000-0000-0000-000000000004')$$) \g /dev/null
select t.ok('creator unassigns', $$delete from public.task_assignees where task_id = t.id('own') and user_id = '00000000-0000-0000-0000-000000000004'$$) \g /dev/null
select t.denied('creator cannot delete the task', $$delete from public.tasks where id = t.id('own')$$) \g /dev/null
select t.denied('creator cannot move the task to another project', $$update public.tasks set project_id = t.id('pb') where id = t.id('own')$$) \g /dev/null
select t.denied('member still cannot edit tasks of others', $$update public.tasks set title = 'x' where id = t.id('ben')$$) \g /dev/null
select t.denied('member still cannot tag tasks of others', $$insert into public.task_tags values (t.id('ben'), 'x')$$) \g /dev/null
select t.login(1) \g /dev/null
select t.ok('superuser edits every field of a member task', $$select public.save_task(t.id('own'), jsonb_build_object('title', 'Lead title', 'priority', 'low', 'status', 'in_review', 'estimated_hours', 4), null, array['lead'])$$) \g /dev/null
select t.ok('superuser deletes a member task', $$delete from public.tasks where id = t.id('gift')$$) \g /dev/null
select t.ok('lead reassigns a member task', $$select public.save_task(t.id('own'), '{}', array['00000000-0000-0000-0000-000000000004']::uuid[], null)$$) \g /dev/null
select t.login(2) \g /dev/null
select t.ok('creator still edits after reassignment', $$update public.tasks set title = 'Asha plan 2' where id = t.id('own')$$) \g /dev/null
select t.ok('creator still adds subtasks after reassignment', $$insert into public.subtasks (task_id, title) values (t.id('own'), 'Step')$$) \g /dev/null
select t.login(1) \g /dev/null
select t.ok('remove member from project', $$delete from public.project_members where project_id = t.id('pa') and user_id = '00000000-0000-0000-0000-000000000002'$$) \g /dev/null
select t.login(2) \g /dev/null
select t.denied('creator removed from the project loses the task', $$update public.tasks set title = 'x' where id = t.id('own')$$) \g /dev/null
select t.denied('removed member cannot create tasks there', $$insert into public.tasks (project_id, number, title) values (t.id('pa'), 0, 'x')$$) \g /dev/null

select t.login(1) \g /dev/null
select t.ok('delete project with content', $$delete from public.projects where id = t.id('pa')$$) \g /dev/null
select t.eq('deletion is audited', $$select count(*) from public.task_activity_logs where action = 'deleted' and entity_type = 'project'$$, '1') \g /dev/null

reset role; set role anon; select set_config('request.jwt.claims', '', false) \g /dev/null
select t.denied('anonymous cannot read tasks', 'select * from public.tasks') \g /dev/null
select t.denied('anonymous cannot search', $$select * from public.search_all(t.id('org'), 'beta')$$) \g /dev/null
reset role;
select t.ok('auth user can be deleted', $$delete from auth.users where id = '00000000-0000-0000-0000-000000000004'$$) \g /dev/null
\pset footer off
select name as failed, detail from t.results where not ok;
select count(*) filter (where ok) as passed, count(*) filter (where not ok) as failed from t.results;
do $$ begin if exists (select 1 from t.results where not ok) then raise exception 'security tests failed'; end if; end $$;
