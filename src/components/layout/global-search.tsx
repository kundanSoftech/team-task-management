"use client";

import { BookOpen, CheckSquare, Flag, FolderKanban, Plus, Repeat, Search, Terminal, User } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { type FormRequest, useForms } from "@/components/forms";
import { Button } from "@/components/ui/button";
import { Command, CommandDialog, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { NAV } from "@/config/constants";
import { useQuery } from "@/hooks/use-query";
import { useMe, useProjects } from "@/lib/permissions/auth";
import { must, supabase } from "@/lib/supabase/client";

type Hit = { kind: string; id: string; title: string; subtitle: string };
const KINDS: Record<string, { label: string; icon: typeof Search; href: (id: string) => string }> = {
  task: { label: "Tasks", icon: CheckSquare, href: (id) => `/tasks/?task=${id}` },
  project: { label: "Projects", icon: FolderKanban, href: (id) => `/projects/view/?id=${id}` },
  milestone: { label: "Milestones", icon: Flag, href: (id) => `/tasks/?milestone=${id}` },
  sprint: { label: "Sprints", icon: Repeat, href: (id) => `/sprints/view/?id=${id}` },
  member: { label: "Team members", icon: User, href: (id) => `/tasks/?assignee=${id}` },
  note: { label: "Notes", icon: BookOpen, href: (id) => `/knowledge-base/?open=${id}` },
  command: { label: "Saved commands", icon: Terminal, href: (id) => `/knowledge-base/?tab=commands&open=${id}` },
};

function useQuickActions(): { label: string; request: FormRequest }[] {
  const { canCreateProjects } = useMe();
  const { projects, managed } = useProjects();
  return [
    ...(projects.length ? [{ label: "Create task", request: { kind: "task" } as const }] : []),
    ...(canCreateProjects ? [{ label: "Create project", request: { kind: "project" } as const }] : []),
    ...(managed.length ? [{ label: "Create milestone", request: { kind: "milestone" } as const }, { label: "Create sprint", request: { kind: "sprint" } as const }] : []),
    { label: "Add note", request: { kind: "note" } }, { label: "Save command", request: { kind: "command" } },
  ];
}

export function QuickCreate() {
  const actions = useQuickActions();
  const open = useForms();
  return (
    <DropdownMenu>
      <DropdownMenuTrigger render={<Button aria-label="Create" />}><Plus /><span className="hidden sm:inline">Create</span></DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-44">
        {actions.map((a) => <DropdownMenuItem key={a.label} onClick={() => open(a.request)}>{a.label}</DropdownMenuItem>)}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

export function GlobalSearch() {
  const [open, setOpen] = useState(false);
  const [text, setText] = useState("");
  const [term, setTerm] = useState("");
  const { orgId, isAdmin } = useMe();
  const actions = useQuickActions();
  const form = useForms();
  const router = useRouter();

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") { e.preventDefault(); setOpen((o) => !o); } };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
  useEffect(() => { const t = setTimeout(() => setTerm(text.trim()), 250); return () => clearTimeout(t); }, [text]);

  const { data, loading, error } = useQuery(open && term.length >= 2 ? `search:${term}` : null, () => must<Hit[]>(supabase.rpc("search_all", { p_org: orgId, p_query: term })));
  const go = (href: string) => { setOpen(false); setText(""); router.push(href); };
  const q = text.trim().toLowerCase();
  const pages = NAV.filter((n) => (!n.adminOnly || isAdmin) && n.label.toLowerCase().includes(q));
  const quick = actions.filter((a) => a.label.toLowerCase().includes(q));

  return (
    <>
      <Button variant="outline" className="w-full max-w-md justify-start bg-card font-normal text-muted-foreground" onClick={() => setOpen(true)}>
        <Search /><span className="truncate">Search<span className="hidden sm:inline"> tasks, projects, notes</span></span>
        <kbd className="ml-auto hidden rounded border bg-muted px-1.5 font-sans text-xs sm:inline">⌘K</kbd>
      </Button>
      <CommandDialog open={open} onOpenChange={setOpen} title="Search" description="Search everything or run a quick action" className="sm:max-w-xl">
        <Command shouldFilter={false}>
          <CommandInput value={text} onValueChange={setText} placeholder="Search tasks, projects, people, notes and commands" />
          <CommandList className="max-h-96">
            {!quick.length && !pages.length && <CommandEmpty>{error ?? (loading || text.trim() !== term ? "Searching" : "No matches")}</CommandEmpty>}
            {Object.entries(KINDS).map(([kind, meta]) => {
              const hits = (term.length >= 2 ? data ?? [] : []).filter((h) => h.kind === kind);
              return hits.length > 0 && (
                <CommandGroup key={kind} heading={meta.label}>
                  {hits.map((h) => <CommandItem key={h.id} value={h.id} onSelect={() => go(meta.href(h.id))}><meta.icon /><span className="truncate">{h.title}</span><span className="ml-auto pl-3 text-xs text-muted-foreground">{h.subtitle}</span></CommandItem>)}
                </CommandGroup>
              );
            })}
            {quick.length > 0 && <CommandGroup heading="Quick actions">{quick.map((a) => <CommandItem key={a.label} value={a.label} onSelect={() => { setOpen(false); setText(""); form(a.request); }}><Plus />{a.label}</CommandItem>)}</CommandGroup>}
            {pages.length > 0 && <CommandGroup heading="Go to">{pages.map((n) => <CommandItem key={n.href} value={n.href} onSelect={() => go(n.href)}><n.icon />{n.label}</CommandItem>)}</CommandGroup>}
          </CommandList>
        </Command>
      </CommandDialog>
    </>
  );
}
