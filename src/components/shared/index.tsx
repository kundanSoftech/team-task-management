"use client";

import { AlertCircle, Check, ChevronDown, Inbox, Loader2 } from "lucide-react";
import { createContext, useCallback, useContext, useId, useRef, useState } from "react";
import { toast } from "sonner";
import { AlertDialog, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { MILESTONE_STATUS, PRIORITY, PROJECT_STATUS, SPRINT_STATUS, TASK_STATUS, TONE_CLASS } from "@/config/constants";
import { refresh } from "@/hooks/use-query";
import { nameOf, useMembers } from "@/lib/permissions/auth";
import { errorMessage } from "@/lib/supabase/client";
import { cn } from "@/lib/utils";

export function PageHeader({ title, description, children }: { title: string; description?: React.ReactNode; children?: React.ReactNode }) {
  return (
    <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
      <div className="min-w-0">
        <h1 className="text-2xl font-semibold tracking-tight text-balance">{title}</h1>
        {description && <p className="mt-1 max-w-prose text-sm text-muted-foreground">{description}</p>}
      </div>
      <div className="no-print flex flex-wrap items-center gap-2">{children}</div>
    </div>
  );
}

export function Panel({ title, action, className, children }: { title?: React.ReactNode; action?: React.ReactNode; className?: string; children: React.ReactNode }) {
  return (
    <section className={cn("print-keep min-w-0 rounded-xl border bg-card p-4 text-card-foreground", className)}>
      {(title || action) && (
        <div className="mb-3 flex items-center justify-between gap-2"><h2 className="text-sm font-semibold">{title}</h2>{action}</div>
      )}
      {children}
    </section>
  );
}

const META = { task: TASK_STATUS, priority: PRIORITY, project: PROJECT_STATUS, milestone: MILESTONE_STATUS, sprint: SPRINT_STATUS } as const;
export function Pill({ kind, value, className }: { kind: keyof typeof META; value: string; className?: string }) {
  const meta = (META[kind] as Record<string, { label: string; tone: keyof typeof TONE_CLASS }>)[value];
  if (!meta) return null;
  return (
    <span className={cn("inline-flex h-5.5 shrink-0 items-center gap-1.5 rounded-md px-2 text-xs font-medium whitespace-nowrap", TONE_CLASS[meta.tone], className)}>
      <span aria-hidden className={cn("size-1.5 bg-current", kind === "priority" ? "rotate-45" : "rounded-full")} />
      {meta.label}
    </span>
  );
}

export function Person({ id, size = "sm", showName = true }: { id: string | null | undefined; size?: "sm" | "default" | "lg"; showName?: boolean }) {
  const { byId } = useMembers();
  if (!id) return <span className="text-sm text-muted-foreground">Unassigned</span>;
  const profile = byId.get(id)?.profile;
  const name = nameOf(profile);
  const initials = name.split(/[\s@.]+/).slice(0, 2).map((w) => w[0]?.toUpperCase()).join("");
  return (
    <span className="inline-flex min-w-0 items-center gap-2" title={name}>
      <Avatar size={size}>
        {profile?.avatar_url && <AvatarImage src={profile.avatar_url} alt="" />}
        <AvatarFallback className="bg-accent text-accent-foreground">{initials}</AvatarFallback>
      </Avatar>
      {showName ? <span className="truncate text-sm">{name}</span> : <span className="sr-only">{name}</span>}
    </span>
  );
}

export function People({ ids, max = 3 }: { ids: string[]; max?: number }) {
  if (!ids.length) return <span className="text-sm text-muted-foreground">Unassigned</span>;
  if (ids.length === 1) return <Person id={ids[0]} />;
  return (
    <span className="flex items-center -space-x-1.5">
      {ids.slice(0, max).map((id) => <Person key={id} id={id} showName={false} />)}
      {ids.length > max && <span className="pl-3 text-xs text-muted-foreground">+{ids.length - max}</span>}
    </span>
  );
}

export function Bar({ value, label, className }: { value: number; label?: string; className?: string }) {
  return (
    <div className={cn("flex items-center gap-2", className)}>
      <div role="progressbar" aria-label={label ?? "Progress"} aria-valuenow={value} aria-valuemin={0} aria-valuemax={100} className="h-1.5 min-w-12 flex-1 overflow-hidden rounded-full bg-secondary">
        <div className="h-full rounded-full bg-primary transition-[width]" style={{ width: `${value}%` }} />
      </div>
      <span className="w-9 text-right text-xs text-muted-foreground tabular-nums">{value}%</span>
    </div>
  );
}

export function Empty({ title, children, action }: { title: string; children?: React.ReactNode; action?: React.ReactNode }) {
  return (
    <div className="flex flex-col items-center gap-2 rounded-xl border border-dashed px-6 py-12 text-center">
      <Inbox aria-hidden className="size-6 text-muted-foreground" />
      <p className="font-medium">{title}</p>
      {children && <p className="max-w-sm text-sm text-muted-foreground">{children}</p>}
      {action}
    </div>
  );
}

export function Failed({ message }: { message: string }) {
  return (
    <div role="alert" className="flex flex-wrap items-center gap-3 rounded-xl border border-destructive/40 bg-destructive/5 p-4 text-sm">
      <AlertCircle aria-hidden className="size-4 text-destructive" /><span className="flex-1">{message}</span>
      <Button size="sm" variant="outline" onClick={refresh}>Try again</Button>
    </div>
  );
}

export function Loading({ rows = 4 }: { rows?: number }) {
  return <div role="status" aria-label="Loading" className="space-y-3">{Array.from({ length: rows }, (_, i) => <Skeleton key={i} className="h-14 w-full rounded-xl" />)}</div>;
}

/** Standard loading / error / content switch for a query. */
export function Load({ query, rows, children }: { query: { data: unknown; error?: string; loading: boolean }; rows?: number; children: React.ReactNode }) {
  if (query.error) return <Failed message={query.error} />;
  if (query.data === undefined) return <Loading rows={rows} />;
  return <>{children}</>;
}

type Option = { value: string; label: string };
/** Labelled select. `empty` adds a choice that maps to null. */
export function Pick({ value, onChange, items, empty, label, className, disabled, id, invalid }: {
  value: string | null | undefined; onChange: (v: string | null) => void; items: Option[]; empty?: string; label: string;
  className?: string; disabled?: boolean; id?: string; invalid?: boolean;
}) {
  const all = [...(empty !== undefined ? [{ value: null as string | null, label: empty }] : []), ...items];
  return (
    <Select items={all} value={value ?? null} onValueChange={(v) => onChange(v as string | null)} disabled={disabled}>
      <SelectTrigger id={id} aria-label={id ? undefined : label} aria-invalid={invalid} className={cn("bg-card", className)}><SelectValue placeholder={label} /></SelectTrigger>
      <SelectContent alignItemWithTrigger={false} align="start">
        {all.map((o) => <SelectItem key={o.value ?? ""} value={o.value}>{o.label}</SelectItem>)}
      </SelectContent>
    </Select>
  );
}

export function PeoplePick({ value, onChange, id }: { value: string[]; onChange: (ids: string[]) => void; id?: string }) {
  const { assignable, byId, name } = useMembers();
  const extra = value.filter((v) => !assignable.some((m) => m.user_id === v)).map((v) => byId.get(v)).filter((m) => !!m);
  return (
    <Popover>
      <PopoverTrigger id={id} render={<Button variant="outline" className="w-full justify-between bg-card font-normal" />}>
        <span className="truncate">{value.length === 0 ? "Choose people" : value.length <= 2 ? value.map(name).join(", ") : `${value.length} people`}</span>
        <ChevronDown className="text-muted-foreground" />
      </PopoverTrigger>
      <PopoverContent align="start" className="max-h-72 w-72 gap-0 overflow-y-auto p-1">
        {[...assignable, ...extra].map((m) => {
          const on = value.includes(m.user_id);
          return (
            <button key={m.user_id} type="button" role="checkbox" aria-checked={on} onClick={() => onChange(on ? value.filter((v) => v !== m.user_id) : [...value, m.user_id])}
              className="flex w-full items-center justify-between gap-2 rounded-md px-2 py-1.5 text-left hover:bg-accent focus-visible:bg-accent focus-visible:outline-none">
              <Person id={m.user_id} />{on && <Check aria-hidden className="size-4 text-primary" />}
            </button>
          );
        })}
      </PopoverContent>
    </Popover>
  );
}

export function Field({ label, error, hint, className, children }: { label: string; error?: string; hint?: string; className?: string; children: (id: string) => React.ReactNode }) {
  const id = useId();
  return (
    <div className={cn("min-w-0 space-y-1.5", className)}>
      <Label htmlFor={id}>{label}</Label>
      {children(id)}
      {error ? <p role="alert" className="text-xs text-destructive">{error}</p> : hint && <p className="text-xs text-muted-foreground">{hint}</p>}
    </div>
  );
}

/** Runs a write with a busy flag, a toast and a data refresh. Resolves to true on success. */
export function useAction() {
  const [busy, setBusy] = useState(false);
  const run = useCallback(async (work: () => Promise<unknown>, done?: string) => {
    setBusy(true);
    try { await work(); refresh(); if (done) toast.success(done); return true; }
    catch (e) { toast.error(errorMessage(e)); return false; }
    finally { setBusy(false); }
  }, []);
  return { busy, run };
}

type Confirm = { title: string; body: string; action: string; work: () => Promise<unknown>; done: string };
const ConfirmContext = createContext<(c: Confirm) => void>(() => undefined);
export const useConfirm = () => useContext(ConfirmContext);
export function ConfirmProvider({ children }: { children: React.ReactNode }) {
  const [ask, setAsk] = useState<Confirm | null>(null);
  const [open, setOpen] = useState(false);
  const { busy, run } = useAction();
  const show = useCallback((c: Confirm) => { setAsk(c); setOpen(true); }, []);
  return (
    <ConfirmContext.Provider value={show}>
      {children}
      <AlertDialog open={open} onOpenChange={setOpen}>
        <AlertDialogContent>
          <AlertDialogHeader><AlertDialogTitle>{ask?.title}</AlertDialogTitle><AlertDialogDescription>{ask?.body}</AlertDialogDescription></AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Keep it</AlertDialogCancel>
            <Button variant="destructive" disabled={busy} onClick={async () => { if (ask && (await run(ask.work, ask.done))) setOpen(false); }}>
              {busy && <Loader2 className="animate-spin" />}{ask?.action}
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </ConfirmContext.Provider>
  );
}

const TestedContext = createContext<() => Promise<boolean>>(async () => false);
/** Asks "Have you tested this task?" before it is completed. Resolves to true only on Yes. */
export const useAskTested = () => useContext(TestedContext);
export function TestedProvider({ children }: { children: React.ReactNode }) {
  const [open, setOpen] = useState(false);
  const settle = useRef<((yes: boolean) => void) | null>(null);
  const ask = useCallback(() => new Promise<boolean>((resolve) => { settle.current?.(false); settle.current = resolve; setOpen(true); }), []);
  const answer = (yes: boolean) => {
    if (!settle.current) return;
    settle.current(yes); settle.current = null; setOpen(false);
    if (!yes) toast.info("Not completed. Test the task first, then mark it as completed.");
  };
  return (
    <TestedContext.Provider value={ask}>
      {children}
      <AlertDialog open={open} onOpenChange={(o) => { if (!o) answer(false); }}>
        <AlertDialogContent>
          <AlertDialogHeader><AlertDialogTitle>Have you tested this task?</AlertDialogTitle><AlertDialogDescription>Only tested tasks can be marked as completed.</AlertDialogDescription></AlertDialogHeader>
          <AlertDialogFooter>
            <Button variant="outline" onClick={() => answer(false)}>No</Button>
            <Button onClick={() => answer(true)}>Yes</Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </TestedContext.Provider>
  );
}
