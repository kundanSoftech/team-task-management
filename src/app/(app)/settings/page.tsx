"use client";

import { useTheme } from "next-themes";
import { useRef, useState } from "react";
import { Field, PageHeader, Panel, Person, Pick, useAction } from "@/components/shared";
import { ActivityList } from "@/components/shared/activity";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { ROLE_LABEL } from "@/config/constants";
import { useParamState } from "@/hooks/use-params";
import { useMe } from "@/lib/permissions/auth";
import { must, mustChange, supabase } from "@/lib/supabase/client";
import { showDate, showDateTime } from "@/lib/utils/dates";
import { password as passwordRule } from "@/lib/validations";

export default function SettingsPage() {
  const { get, set } = useParamState();
  const me = useMe();
  return (
    <>
      <PageHeader title="Settings" />
      <Tabs value={get("tab") ?? "profile"} onValueChange={(v) => set({ tab: v === "profile" ? null : String(v) })}>
        <TabsList><TabsTrigger value="profile">Profile</TabsTrigger><TabsTrigger value="security">Security</TabsTrigger>{me.isAdmin && <><TabsTrigger value="organization">Organization</TabsTrigger><TabsTrigger value="activity">Activity log</TabsTrigger></>}</TabsList>
        <TabsContent value="profile" className="max-w-2xl pt-4"><ProfileForm /></TabsContent>
        <TabsContent value="security" className="max-w-2xl pt-4"><PasswordForm /></TabsContent>
        {me.isAdmin && <><TabsContent value="organization" className="max-w-2xl pt-4"><OrganizationForm /></TabsContent><TabsContent value="activity" className="max-w-2xl pt-4"><Panel><ActivityList by="organization_id" value={me.orgId} /></Panel></TabsContent></>}
      </Tabs>
    </>
  );
}

/** Shrinks photos in the browser so avatars stay tiny in storage. */
async function toAvatar(file: File): Promise<Blob> {
  const image = await createImageBitmap(file).catch(() => { throw new Error("That file isn't an image we can read. Try a JPG or PNG."); });
  const side = Math.min(image.width, image.height), canvas = document.createElement("canvas");
  canvas.width = canvas.height = 256;
  canvas.getContext("2d")!.drawImage(image, (image.width - side) / 2, (image.height - side) / 2, side, side, 0, 0, 256, 256);
  return new Promise((ok, no) => canvas.toBlob((b) => (b ? ok(b) : no(new Error("Couldn't process that image."))), "image/jpeg", 0.85));
}

function ProfileForm() {
  const me = useMe();
  const { theme, setTheme } = useTheme();
  const { busy, run } = useAction();
  const input = useRef<HTMLInputElement>(null);
  const [draft, setDraft] = useState<{ full_name?: string; job_title?: string; phone?: string }>({});
  const p = me.profile!;
  const bucket = supabase.storage.from("avatars");
  const saveProfile = (change: Record<string, string | null>) => mustChange(supabase.from("profiles").update(change).eq("id", me.id).select("id"));
  const clearOld = async (keep?: string) => {
    const files = await must<{ name: string }[]>(bucket.list(me.id));
    const old = files.map((f) => `${me.id}/${f.name}`).filter((f) => f !== keep);
    if (old.length) await must(bucket.remove(old));
  };
  const upload = (file: File) => run(async () => {
    const path = `${me.id}/${crypto.randomUUID()}.jpg`;
    await must(bucket.upload(path, await toAvatar(file), { contentType: "image/jpeg" }));
    await saveProfile({ avatar_url: bucket.getPublicUrl(path).data.publicUrl });
    await clearOld(path);
  }, "Photo updated");
  return (
    <div className="space-y-4">
      <Panel>
        <div className="mb-5 flex flex-wrap items-center gap-3"><Person id={me.id} size="lg" />
          <input ref={input} type="file" accept="image/png,image/jpeg,image/webp" className="sr-only" tabIndex={-1} aria-label="Profile photo" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) void upload(f); }} />
          <Button variant="outline" size="sm" disabled={busy} onClick={() => input.current?.click()}>Change photo</Button>
          {p.avatar_url && <Button variant="ghost" size="sm" disabled={busy} onClick={() => run(async () => { await saveProfile({ avatar_url: null }); await clearOld(); }, "Photo removed")}>Remove photo</Button>}</div>
        <form className="grid gap-4 sm:grid-cols-2" onSubmit={async (e) => { e.preventDefault(); if (await run(() => saveProfile(Object.fromEntries(Object.entries(draft).map(([k, v]) => [k, v.trim()]))), "Profile saved")) setDraft({}); }}>
          <Field label="Full name">{(id) => <Input id={id} maxLength={120} autoComplete="name" value={draft.full_name ?? p.full_name} onChange={(e) => setDraft({ ...draft, full_name: e.target.value })} />}</Field>
          <Field label="Email" hint="Ask your administrator to change this">{(id) => <Input id={id} value={p.email} disabled />}</Field>
          <Field label="Job title">{(id) => <Input id={id} maxLength={120} value={draft.job_title ?? p.job_title ?? ""} onChange={(e) => setDraft({ ...draft, job_title: e.target.value })} />}</Field>
          <Field label="Phone">{(id) => <Input id={id} type="tel" maxLength={40} value={draft.phone ?? p.phone ?? ""} onChange={(e) => setDraft({ ...draft, phone: e.target.value })} />}</Field>
          <div className="col-span-full"><Button type="submit" disabled={busy || !Object.keys(draft).length}>Save profile</Button></div>
        </form>
      </Panel>
      <Panel title="Account"><dl className="grid grid-cols-2 gap-3 text-sm">{[["Role", ROLE_LABEL[me.role]], ["Status", "Active"], ["Last sign-in", showDateTime(p.last_login_at)], ["Member since", showDate(p.created_at)]].map(([k, v]) => <div key={k}><dt className="text-xs text-muted-foreground">{k}</dt><dd>{v}</dd></div>)}</dl></Panel>
      <Panel title="Appearance"><Field label="Theme">{(id) => <Pick id={id} label="Theme" value={theme} onChange={(t) => setTheme(t ?? "system")} items={[{ value: "system", label: "Match my device" }, { value: "light", label: "Light" }, { value: "dark", label: "Dark" }]} />}</Field></Panel>
    </div>
  );
}

function PasswordForm() {
  const me = useMe();
  const { busy, run } = useAction();
  const [v, setV] = useState({ current: "", next: "", again: "" });
  const [error, setError] = useState("");
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const check = passwordRule.safeParse(v.next);
    if (!check.success) return setError(check.error.issues[0].message);
    if (v.next !== v.again) return setError("The two passwords don't match.");
    const ok = await run(async () => {
      const { error: wrong } = await supabase.auth.signInWithPassword({ email: me.profile!.email, password: v.current });
      if (wrong) throw new Error("Your current password isn't right.");
      await must(supabase.auth.updateUser({ password: v.next }));
      await supabase.auth.signOut({ scope: "others" });
    }, "Password changed. Other devices were signed out.");
    if (ok) setV({ current: "", next: "", again: "" });
  }
  return (
    <Panel title="Change password"><form onSubmit={submit} className="max-w-sm space-y-4">
      {([["current", "Current password", "current-password"], ["next", "New password", "new-password"], ["again", "Repeat new password", "new-password"]] as const).map(([k, label, auto]) =>
        <Field key={k} label={label} hint={k === "next" ? "At least 10 characters" : undefined}>{(id) => <Input id={id} type="password" required autoComplete={auto} value={v[k]} onChange={(e) => { setError(""); setV({ ...v, [k]: e.target.value }); }} />}</Field>)}
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      <Button type="submit" disabled={busy}>Change password</Button></form></Panel>
  );
}

function OrganizationForm() {
  const me = useMe();
  const { busy, run } = useAction();
  const [name, setName] = useState<string | null>(null);
  return (
    <Panel title="Organization"><form className="max-w-sm space-y-4" onSubmit={async (e) => { e.preventDefault(); if (name?.trim() && (await run(() => mustChange(supabase.from("organizations").update({ name: name.trim() }).eq("id", me.orgId).select("id")), "Organization saved"))) setName(null); }}>
      <Field label="Organization name">{(id) => <Input id={id} required maxLength={120} value={name ?? me.orgName} onChange={(e) => setName(e.target.value)} />}</Field>
      <Button type="submit" disabled={busy || !name?.trim()}>Save organization</Button></form></Panel>
  );
}
