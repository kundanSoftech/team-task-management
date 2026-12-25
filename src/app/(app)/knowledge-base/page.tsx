"use client";

import { useEffect, useState } from "react";
import { useForms } from "@/components/forms";
import { KnowledgeCard } from "@/components/knowledge";
import { Empty, Load, PageHeader, Pick } from "@/components/shared";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { COMMAND_CATEGORIES, NOTE_CATEGORIES } from "@/config/constants";
import { useParamState } from "@/hooks/use-params";
import { useQuery } from "@/hooks/use-query";
import { useMe } from "@/lib/permissions/auth";
import { must, supabase } from "@/lib/supabase/client";
import type { Command } from "@/types";

const PAGE = 24;

export default function KnowledgeBasePage() {
  const { orgId } = useMe();
  const { get, set } = useParamState();
  const form = useForms();
  const kind = get("tab") === "commands" ? "command" : "note";
  const [text, setText] = useState("");
  const [term, setTerm] = useState("");
  const [limit, setLimit] = useState(PAGE);
  useEffect(() => { const t = setTimeout(() => setTerm(text.trim()), 300); return () => clearTimeout(t); }, [text]);
  const [category, visibility, tag, open] = [get("category"), get("visibility"), get("tag"), get("open")];

  const query = useQuery(orgId ? `knowledge:${kind}:${term}:${category}:${visibility}:${tag}:${limit}` : null, () => {
    let q = supabase.from(kind === "note" ? "saved_notes" : "saved_commands").select("*").eq("organization_id", orgId);
    if (term) {
      // Quoted so commas and brackets in the search text stay literal in the filter.
      const like = `"%${term.replace(/[\\%_]/g, "\\$&").replace(/[\\"]/g, "\\$&")}%"`;
      q = q.or(`title.ilike.${like},content.ilike.${like}`);
    }
    if (category) q = q.eq("category", category);
    if (visibility) q = q.eq("visibility", visibility);
    if (tag) q = q.contains("tags", [tag]);
    return must<Command[]>(q.order("is_pinned", { ascending: false }).order("updated_at", { ascending: false }).limit(limit));
  });
  const linked = useQuery(open ? `entry:${kind}:${open}` : null, () => must<Command | null>(supabase.from(kind === "note" ? "saved_notes" : "saved_commands").select("*").eq("id", open!).maybeSingle()));
  const items = [...(linked.data && !query.data?.some((i) => i.id === open) ? [linked.data] : []), ...(query.data ?? [])];
  const ready = !!query.data;
  useEffect(() => { if (open && ready) document.getElementById(`entry-${open}`)?.scrollIntoView({ block: "center" }); }, [open, ready]);
  const filtered = !!(term || category || visibility || tag);
  const add = <Button onClick={() => form({ kind })}>{kind === "note" ? "Add note" : "Save command"}</Button>;

  return (
    <>
      <PageHeader title="Knowledge base" description="Notes and commands your team reaches for often.">{add}</PageHeader>
      <Tabs value={kind} onValueChange={(v) => { setLimit(PAGE); set({ tab: v === "command" ? "commands" : null, category: null, tag: null, open: null }); }} className="mb-4"><TabsList><TabsTrigger value="note">Important notes</TabsTrigger><TabsTrigger value="command">Saved commands</TabsTrigger></TabsList></Tabs>
      <div className="mb-4 flex flex-wrap gap-2">
        <Input aria-label={`Search ${kind}s`} placeholder={`Search ${kind}s`} className="w-full bg-card sm:w-64" value={text} onChange={(e) => setText(e.target.value)} />
        <Pick label="Category" empty="All categories" value={category} onChange={(v) => set({ category: v })} items={(kind === "note" ? NOTE_CATEGORIES : COMMAND_CATEGORIES).map((c) => ({ value: c, label: c }))} />
        <Pick label="Visibility" empty="Private and shared" value={visibility} onChange={(v) => set({ visibility: v })} items={[{ value: "private", label: "Private" }, { value: "shared", label: "Shared" }]} />
        {tag && <Button variant="secondary" onClick={() => set({ tag: null })}>Tag: {tag}, clear</Button>}
      </div>
      <Load query={query}>
        {items.length ? <div className="grid gap-3 lg:grid-cols-2">{items.map((i) => <KnowledgeCard key={i.id} item={i} kind={kind} open={open === i.id} onToggle={() => set({ open: open === i.id ? null : i.id })} onTag={(t) => set({ tag: t })} />)}</div>
          : <Empty title={filtered ? "Nothing matches" : kind === "note" ? "No notes yet" : "No saved commands yet"} action={!filtered && add}>{filtered ? "Try another word or clear a filter." : kind === "note" ? "Save meeting notes, instructions and links worth keeping." : "Save the commands you look up again and again."}</Empty>}
        {query.data?.length === limit && <Button variant="outline" className="mt-4" onClick={() => setLimit(limit + PAGE)}>Show more</Button>}
      </Load>
    </>
  );
}
