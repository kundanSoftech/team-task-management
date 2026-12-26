# Database and security

Migrations live in `supabase/migrations/` and run in order: schema, logic, security, reporting, member tasks, member assignment, no due dates.

## Tables

| Table | Holds |
|---|---|
| `profiles` | One row per Auth user: name, photo, contact, last sign-in and activity |
| `organizations`, `organization_members` | Tenants, and each person's role and status (invited, active, inactive) |
| `invitations` | Pending, accepted and revoked invitations. Written only by the Edge Function |
| `projects`, `project_members` | Projects and who can open them |
| `milestones`, `sprints`, `sprint_retrospectives` | Planning |
| `tasks`, `subtasks`, `task_assignees`, `task_tags` | Work. A task's milestone and sprint must belong to its project (composite foreign keys) |
| `task_comments`, `task_attachments` | Discussion and file records; files are in the private `task-attachments` bucket |
| `task_activity_logs` | Append-only audit trail, written by triggers |
| `saved_notes`, `saved_commands` | Knowledge base |
| `notifications` | One row per recipient |

Views `project_overview`, `milestone_overview` and `sprint_overview` add progress and run with the reader's own permissions.

## How access is enforced

- Row Level Security is on for every table, and signed-out visitors have no privileges at all.
- Column grants limit what can be updated: people can't change their email, role, sign-in dates or the text of a notification.
- Membership helpers sit in the `private` schema, which the API doesn't expose.
- `guard_task_update` limits assignees to status, hours, description and board position on tasks others created. People can edit everything on a task they created except its project.
- People can assign anyone active to a task they created, which also adds that person to the project. A new task with nobody chosen goes to its creator, unless they lead the project. Only leads can move or delete tasks.
- The "Have you tested this task?" question is asked by the app, not enforced by the database.
- `guard_signup` refuses accounts without a valid invitation once a superuser exists.
- `guard_membership` keeps at least one active superuser, and only invited people can accept their own invitation.
- Deactivating someone removes access on their next request, even with a session open.
- The service role key exists only inside the `manage-members` Edge Function, which verifies the caller is a superuser on every request.

The Supabase security advisor lists two functions that signed-in users can run with elevated rights: `accept_invitation` and `touch_activity`. This is intended. Each acts only on the caller's own rows. `rls_auto_enable` comes with the Supabase project; it's an event trigger and can't be called.

## How figures are calculated

- **Completed:** status is Completed. Figures for a period use `completed_at`, in the reader's time zone.
- **Pending:** backlog, to do, blocked. **In progress:** in progress, in review.
- **Start and end:** `start_date` is the day a task was added unless changed; the end date is `completed_at`.
- `due_date` on tasks and subtasks, and the overdue counts some functions still return, are left over from an earlier version and not shown.
- **Completion rate and progress:** completed ÷ (total − cancelled).
- **Average time to complete:** from creation to completion.
- Subtasks never count as tasks. Team and project totals count each task once. Per-person figures credit every assignee, so they can add up to more than the total.
