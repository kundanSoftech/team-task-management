"use client";

import { MoreHorizontal } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Load, PageHeader, Person, Pick, useAction, useConfirm } from "@/components/shared";
import { InviteDialog, LinkDialog, linkFor, manageMembers, ProjectsDialog, ROLES } from "@/components/team";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { ROLE_LABEL } from "@/config/constants";
import { useQuery } from "@/hooks/use-query";
import { nameOf, useMe, useMembers, useProjects } from "@/lib/permissions/auth";
import { must, mustChange, supabase } from "@/lib/supabase/client";
import { ago, today } from "@/lib/utils/dates";
import type { Member } from "@/types";

type Stat = { user_id: string; total: number; completed: number; pending: number; in_progress: number; overdue: number };

export default function TeamPage() {
  const me = useMe();
  const { members, loading, error } = useMembers();
  const { byId } = useProjects();
  const router = useRouter();
  const confirm = useConfirm();
  const { busy, run } = useAction();
  const [text, setText] = useState("");
  const [inviting, setInviting] = useState(false);
  const [link, setLink] = useState<{ url: string; name: string } | null>(null);
  const [assigning, setAssigning] = useState<Member | null>(null);
  const extra = useQuery(me.orgId ? `team:${me.orgId}` : null, async () => {
    const [stats, projects] = await Promise.all([
      must<Stat[]>(supabase.rpc("team_stats", { p_org: me.orgId, p_today: today() })),
      must<{ user_id: string; project_id: string }[]>(supabase.from("project_members").select("user_id, project_id")),
    ]);
    return { stats: new Map(stats.map((s) => [s.user_id, s])), projects };
  });
  const shown = members.filter((m) => `${m.profile.full_name} ${m.profile.email}`.toLowerCase().includes(text.toLowerCase()));
  const update = (m: Member, change: Partial<Member>, done: string) => run(() => mustChange(supabase.from("organization_members").update(change).eq("id", m.id).select("id")), done);
  const cells = ["total", "completed", "pending", "in_progress", "overdue"] as const;

  return (
    <>
      <PageHeader title="Team" description={me.isAdmin ? undefined : "Task counts cover the projects you can see."}>{me.isAdmin && <Button onClick={() => setInviting(true)}>Invite member</Button>}</PageHeader>
      <Input aria-label="Search team members" placeholder="Search by name or email" className="mb-4 bg-card sm:max-w-64" value={text} onChange={(e) => setText(e.target.value)} />
      <Load query={{ data: loading ? undefined : members, error: error ?? extra.error, loading }}>
        <div className="overflow-x-auto rounded-xl border bg-card">
          <Table>
            <TableHeader><TableRow><TableHead>Member</TableHead><TableHead>Role</TableHead><TableHead>Projects</TableHead>{["Tasks", "Completed", "Pending", "In progress", "Overdue"].map((h) => <TableHead key={h} className="text-right">{h}</TableHead>)}<TableHead>Last active</TableHead>{me.isAdmin && <TableHead><span className="sr-only">Actions</span></TableHead>}</TableRow></TableHeader>
            <TableBody>{shown.map((m) => {
              const s = extra.data?.stats.get(m.user_id);
              const names = (extra.data?.projects ?? []).filter((p) => p.user_id === m.user_id).map((p) => byId.get(p.project_id)?.name).filter(Boolean);
              return (
                <TableRow key={m.id} className={m.status === "inactive" ? "opacity-60" : undefined}>
                  <TableCell className="min-w-56"><Person id={m.user_id} size="default" /><span className="block pl-10 text-xs text-muted-foreground">{m.profile.email}{m.status !== "active" && ` (${m.status})`}</span></TableCell>
                  <TableCell>{me.isAdmin ? <Pick label={`Role of ${nameOf(m.profile)}`} className="h-7" disabled={busy} value={m.role} items={ROLES} onChange={(role) => { if (role && role !== m.role) void update(m, { role: role as Member["role"] }, "Role updated"); }} /> : ROLE_LABEL[m.role]}</TableCell>
                  <TableCell className="max-w-48 truncate" title={names.join(", ")}>{names.length ? names.join(", ") : <span className="text-muted-foreground">None</span>}</TableCell>
                  {cells.map((c) => <TableCell key={c} className={`text-right tabular-nums ${c === "overdue" && s?.overdue ? "font-medium text-st-red" : ""}`}>{s?.[c] ?? 0}</TableCell>)}
                  <TableCell className="text-muted-foreground">{ago(m.profile.last_active_at)}</TableCell>
                  {me.isAdmin && <TableCell>
                    <DropdownMenu>
                      <DropdownMenuTrigger render={<Button size="icon-sm" variant="ghost" aria-label={`Actions for ${nameOf(m.profile)}`} />}><MoreHorizontal /></DropdownMenuTrigger>
                      <DropdownMenuContent align="end" className="w-52">
                        <DropdownMenuItem onClick={() => router.push(`/tasks/?assignee=${m.user_id}`)}>View task history</DropdownMenuItem>
                        <DropdownMenuItem onClick={() => router.push(`/reports/?kind=member&member=${m.user_id}`)}>View productivity report</DropdownMenuItem>
                        <DropdownMenuItem onClick={() => setAssigning(m)}>Assign projects</DropdownMenuItem>
                        {m.status !== "inactive" && m.user_id !== me.id && <DropdownMenuItem onClick={() => run(async () => { const r = await manageMembers({ action: "link", organization_id: me.orgId, user_id: m.user_id }); setLink({ url: linkFor(r), name: nameOf(m.profile) }); })}>{m.status === "invited" ? "Create new invite link" : "Create password reset link"}</DropdownMenuItem>}
                        {m.status === "invited" && <DropdownMenuItem variant="destructive" onClick={() => confirm({ title: "Cancel this invitation?", body: `${m.profile.email} won't be able to join, and any task assignments made for them are removed.`, action: "Cancel invitation", done: "Invitation cancelled", work: () => manageMembers({ action: "cancel_invite", organization_id: me.orgId, user_id: m.user_id }) })}>Cancel invitation</DropdownMenuItem>}
                        {m.status === "active" && m.user_id !== me.id && <DropdownMenuItem variant="destructive" onClick={() => confirm({ title: `Deactivate ${nameOf(m.profile)}?`, body: "They lose access immediately. Their tasks and history stay in reports, and you can reactivate them later.", action: "Deactivate", done: "Member deactivated", work: () => mustChange(supabase.from("organization_members").update({ status: "inactive" }).eq("id", m.id).select("id")) })}>Deactivate</DropdownMenuItem>}
                        {m.status === "inactive" && <DropdownMenuItem onClick={() => update(m, { status: "active" }, "Member activated")}>Activate</DropdownMenuItem>}
                      </DropdownMenuContent>
                    </DropdownMenu>
                  </TableCell>}
                </TableRow>);
            })}</TableBody>
          </Table>
          {!shown.length && <p className="p-6 text-center text-sm text-muted-foreground">No members match “{text}”</p>}
        </div>
      </Load>
      <InviteDialog open={inviting} onClose={() => setInviting(false)} onLink={setLink} />
      <LinkDialog link={link} onClose={() => setLink(null)} />
      <ProjectsDialog member={assigning} onClose={() => setAssigning(null)} />
    </>
  );
}
