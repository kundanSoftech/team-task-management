"use client";

import { Check, Copy, Loader2 } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { Field, Pick, useAction } from "@/components/shared";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { options, ROLE_LABEL } from "@/config/constants";
import { useQuery } from "@/hooks/use-query";
import { nameOf, useMe, useProjects } from "@/lib/permissions/auth";
import { basePath, must, supabase } from "@/lib/supabase/client";
import { email as emailRule } from "@/lib/validations";
import type { Member, OrgRole } from "@/types";

const ROLES = options(Object.fromEntries(Object.entries(ROLE_LABEL).map(([k, label]) => [k, { label }])) as Record<OrgRole, { label: string }>);
export { ROLES };

/** Calls the Edge Function that owns privileged account operations. */
export async function manageMembers(body: Record<string, unknown>): Promise<{ token_hash?: string; type?: string }> {
  const { data, error } = await supabase.functions.invoke("manage-members", { body });
  if (error) {
    const detail = await (error as { context?: Response }).context?.json?.().catch(() => null);
    throw new Error(detail?.error ?? "The request couldn't be completed. Try again.");
  }
  return data;
}
export const linkFor = (r: { token_hash?: string; type?: string }) => `${window.location.origin}${basePath}/set-password/?token_hash=${r.token_hash}&type=${r.type}`;

export function CopyButton({ text, label = "Copy" }: { text: string; label?: string }) {
  const [done, setDone] = useState(false);
  return (
    <Button type="button" size="sm" variant="outline" onClick={async () => {
      try { await navigator.clipboard.writeText(text); setDone(true); setTimeout(() => setDone(false), 1500); } catch { toast.error("Couldn't copy. Select the text and copy it yourself."); }
    }}>{done ? <Check /> : <Copy />}<span aria-live="polite">{done ? "Copied" : label}</span></Button>
  );
}

export function LinkDialog({ link, onClose }: { link: { url: string; name: string } | null; onClose: () => void }) {
  return (
    <Dialog open={!!link} onOpenChange={(o) => { if (!o) onClose(); }}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader><DialogTitle>Send this link to {link?.name}</DialogTitle><DialogDescription>It lets them choose a password and works once. Share it privately: anyone with the link can use it.</DialogDescription></DialogHeader>
        <Input readOnly aria-label="One-time link" value={link?.url ?? ""} onFocus={(e) => e.target.select()} className="font-mono text-xs" />
        <div className="flex justify-end gap-2"><CopyButton text={link?.url ?? ""} label="Copy link" /><Button size="sm" onClick={onClose}>Done</Button></div>
      </DialogContent>
    </Dialog>
  );
}

function ProjectChecks({ value, onChange }: { value: string[]; onChange: (v: string[]) => void }) {
  const { projects } = useProjects();
  const open = projects.filter((p) => p.status !== "archived" || value.includes(p.id));
  if (!open.length) return <p className="text-sm text-muted-foreground">No projects yet</p>;
  return <div className="max-h-56 space-y-1 overflow-y-auto rounded-lg border p-2">{open.map((p) => (
    <label key={p.id} className="flex items-center gap-2 rounded px-1.5 py-1 text-sm hover:bg-accent"><Checkbox checked={value.includes(p.id)} onCheckedChange={(on) => onChange(on ? [...value, p.id] : value.filter((v) => v !== p.id))} />{p.name}</label>))}</div>;
}

export function InviteDialog({ open, onClose, onLink }: { open: boolean; onClose: () => void; onLink: (l: { url: string; name: string }) => void }) {
  return (
    <Dialog open={open} onOpenChange={(o) => { if (!o) onClose(); }}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader><DialogTitle>Invite a team member</DialogTitle><DialogDescription>You&apos;ll get a private link to send them. It expires if unused.</DialogDescription></DialogHeader>
        <InviteForm onClose={onClose} onLink={onLink} />
      </DialogContent>
    </Dialog>
  );
}
function InviteForm({ onClose, onLink }: { onClose: () => void; onLink: (l: { url: string; name: string }) => void }) {
  const { orgId } = useMe();
  const { busy, run } = useAction();
  const [v, setV] = useState({ email: "", full_name: "", role: "member", project_ids: [] as string[] });
  const [error, setError] = useState("");
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const check = emailRule.safeParse(v.email.trim());
    if (!check.success) return setError(check.error.issues[0].message);
    await run(async () => {
      const url = linkFor(await manageMembers({ action: "invite", organization_id: orgId, ...v }));
      onClose(); onLink({ url, name: v.full_name.trim() || v.email.trim() });
    }, "Invitation created");
  }
  return (
    <form onSubmit={submit} noValidate className="space-y-4">
      <Field label="Full name">{(id) => <Input id={id} maxLength={120} value={v.full_name} onChange={(e) => setV({ ...v, full_name: e.target.value })} />}</Field>
      <Field label="Email" error={error}>{(id) => <Input id={id} type="email" value={v.email} onChange={(e) => { setError(""); setV({ ...v, email: e.target.value }); }} />}</Field>
      <Field label="Role">{(id) => <Pick id={id} label="Role" className="w-full" value={v.role} onChange={(role) => setV({ ...v, role: role ?? "member" })} items={ROLES} />}</Field>
      <div className="space-y-1.5"><p className="text-sm font-medium">Projects</p><ProjectChecks value={v.project_ids} onChange={(project_ids) => setV({ ...v, project_ids })} /></div>
      <div className="flex justify-end gap-2"><Button type="button" variant="outline" onClick={onClose}>Cancel</Button><Button type="submit" disabled={busy}>{busy && <Loader2 className="animate-spin" />}Create invitation</Button></div>
    </form>
  );
}

export function ProjectsDialog({ member, onClose }: { member: Member | null; onClose: () => void }) {
  return (
    <Dialog open={!!member} onOpenChange={(o) => { if (!o) onClose(); }}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader><DialogTitle>Projects for {nameOf(member?.profile)}</DialogTitle><DialogDescription>They can open the projects you select. Removing one hides it but keeps their work history.</DialogDescription></DialogHeader>
        {member && <ProjectsForm key={member.user_id} member={member} onClose={onClose} />}
      </DialogContent>
    </Dialog>
  );
}
function ProjectsForm({ member, onClose }: { member: Member; onClose: () => void }) {
  const query = useQuery(`member-projects:${member.user_id}`, async () => (await must<{ project_id: string }[]>(supabase.from("project_members").select("project_id").eq("user_id", member.user_id))).map((r) => r.project_id));
  const [draft, setDraft] = useState<string[] | null>(null);
  const { busy, run } = useAction();
  const before = query.data ?? [], value = draft ?? before;
  const save = () => run(async () => {
    const add = value.filter((p) => !before.includes(p)), drop = before.filter((p) => !value.includes(p));
    if (add.length) await must(supabase.from("project_members").insert(add.map((project_id) => ({ project_id, user_id: member.user_id }))));
    if (drop.length) await must(supabase.from("project_members").delete().eq("user_id", member.user_id).in("project_id", drop));
    onClose();
  }, "Projects updated");
  return <><ProjectChecks value={value} onChange={setDraft} /><div className="flex justify-end gap-2"><Button variant="outline" onClick={onClose}>Cancel</Button><Button disabled={busy || !draft || !query.data} onClick={save}>Save projects</Button></div></>;
}
