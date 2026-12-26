# Team Task Management

A task management system for teams: projects, milestones, sprints, tasks and subtasks, a shared knowledge base, a live dashboard and reports. It runs as a static site on GitHub Pages with Supabase as the only backend.

**Live app:** https://kundansoftech.github.io/team-task-management/

Access is by invitation. There is no public registration.

## What it does

| Area | Features |
|---|---|
| Dashboard | Nine figures, eight charts and a bar of tasks by stage. Filter by period, project and member. Superusers see the organization, everyone else sees their own work. |
| Projects | Create, edit, archive, restore, delete, members, progress, activity |
| Milestones | Dates, owner, status, timeline, progress; unfinished ones past their date show as delayed |
| Sprints | Goal, dates, board, backlog, points, report, retrospective, start and complete |
| Tasks | List, grid, board (drag and drop) and calendar (month, week, day). Several assignees, subtasks, files, comments, tags, hours, story points, activity. The chosen view is remembered. Tasks have no due dates: the start date is the day a task is added (it can be changed), and the end date is recorded on completion. Completing a task asks whether it was tested. |
| Knowledge base | Markdown notes and saved commands with highlighting, copy, tags, pinning, private or shared |
| Team | Invite, roles, activate and deactivate, project access, reset links, task counts |
| Reports | Team, individual, project and sprint. Period, project, sprint, member, status and priority filters. CSV and print or PDF. Superusers only. |
| Everywhere | Search (⌘K or Ctrl+K), quick create, notifications, light and dark themes, phone to desktop |

## Set it up

### 1. Supabase

1. Create a project and run the files in `supabase/migrations/` in order (SQL editor, or `supabase db push`).
2. Deploy the Edge Function: `supabase functions deploy manage-members --no-verify-jwt`. The function checks the caller itself. Supabase supplies its keys; there is nothing to configure.
3. In **Authentication > Sign In / Providers**, turn off **Allow new users to sign up**. The database also refuses uninvited accounts once a superuser exists, so this is a second lock.
4. In **Authentication > URL Configuration**, set the Site URL to the live address and add `<live address>/set-password/` to the redirect URLs. "Forgot password" emails need this.

### 2. Create the first superuser (once)

1. **Authentication > Users > Add user > Create new user**: enter your email and a strong password, and tick **Auto Confirm User**.
2. In the **SQL editor** run:

   ```sql
   select private.bootstrap_superuser('you@example.com', 'Your organization');
   ```

3. Sign in on the live app.

The function works once: it refuses to run when any superuser exists, and it can't be reached through the API.

### 3. Invite people

**Team > Invite member**: enter the email, role and projects, then send the person the one-time link you get. They choose a password and they're in. The invitation lasts 7 days; Supabase's own link lifetime (Email OTP Expiration, 1 hour by default) also applies, so raise it in the Auth settings or make a new link from the member's menu.

Links are shared by you rather than emailed because Supabase's built-in mail only reaches your own Supabase team and is limited to a few messages an hour. To send email, including "Forgot password", connect an SMTP provider in the Auth settings. Until then, use **Create password reset link** in the member's menu.

## Configuration

| Variable | Where | Meaning |
|---|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | `.env.local`, repository secret | Project URL |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | `.env.local`, repository secret | Publishable (`sb_publishable_…`) or anon key. Public by design. |
| `NEXT_PUBLIC_BASE_PATH` | set by the workflow | `/team-task-management` on github.io, empty on a custom domain |

Never put the service role key in any of these. The build fails if one is found in the output.

## Develop

```bash
npm install
cp .env.local.example .env.local   # fill in both values
npm run dev
```

### Tests

They run on your machine against a real Postgres 17 and PostgREST, never against the live project (`brew install postgresql@17 postgrest`, plus Google Chrome).

```bash
npm run test:db            # 98 permission and reporting checks
./tests/local/up.sh        # build and start the local stack, leave it running
npm run test:e2e           # 56 browser checks, in another terminal
npm run typecheck && npm run lint
```

`tests/fingerprint.sql` prints hashes of the schema, policies, functions and grants, to confirm that two databases match.

## Deployment

`.github/workflows/deploy.yml` runs on every push to `main` and on demand: install, type-check, lint, build, check the output, publish. A failure at any step stops the deployment.

For a new repository: add the two secrets under **Settings > Secrets and variables > Actions**, and choose **GitHub Actions** as the source under **Settings > Pages**. For a custom domain, set it under **Settings > Pages**; the workflow picks up the new base path on the next run. Update the Supabase URLs too.

## Roles

| | Superuser | Project manager | Team lead | Member |
|---|---|---|---|---|
| Projects they can see | All | Theirs | Theirs | Theirs |
| Create projects | Yes | Yes, as manager | No | No |
| Create tasks | Yes | In their projects | In their projects | In their projects, assigned to anyone |
| Edit tasks | All | In their projects | In their projects | Tasks they created |
| Edit projects, sprints, milestones | All | In their projects | In their projects | No |
| Assign people to tasks | All | In their projects | In their projects | Tasks they created |
| Move tasks to another project, delete tasks | All | In their projects | In their projects | No |
| Update tasks assigned to them | Yes | Yes | Yes | Status, hours, description |
| Delete projects, manage members, reports | Yes | No | No | No |

The database enforces all of this. See [docs/DATABASE.md](docs/DATABASE.md) for tables, policies and how figures are calculated.

## Known limits

- **Supabase free plan:** a project pauses after about a week without activity; 500 MB database, 1 GB files, no automatic backups. Check the current terms before relying on it.
- **Notifications** refresh every two minutes while the page is visible.
- **PDF** export uses the browser's print dialog.
- **Private notes** are private from superusers too.
- Two people editing the same task at once: the last save wins.
- GitHub Pages on a free plan needs a public repository. The code is public; the data isn't.

## Growing further

1. Connect SMTP, and move to a paid Supabase plan for backups and no pausing.
2. Use Supabase Realtime for notifications and boards.
3. Past roughly 100,000 tasks, store daily report totals instead of computing them on request.
4. More organizations need no schema change; add an organization switcher to the header.
