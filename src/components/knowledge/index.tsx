"use client";

import hljs from "highlight.js/lib/core";
import bash from "highlight.js/lib/languages/bash";
import dockerfile from "highlight.js/lib/languages/dockerfile";
import javascript from "highlight.js/lib/languages/javascript";
import json from "highlight.js/lib/languages/json";
import python from "highlight.js/lib/languages/python";
import sql from "highlight.js/lib/languages/sql";
import typescript from "highlight.js/lib/languages/typescript";
import yaml from "highlight.js/lib/languages/yaml";
import { Lock, Pencil, Pin, PinOff, Trash2, Users } from "lucide-react";
import { useForms } from "@/components/forms";
import { Person, useAction, useConfirm } from "@/components/shared";
import { Markdown } from "@/components/shared/markdown";
import { CopyButton } from "@/components/team";
import { Button } from "@/components/ui/button";
import { useMe } from "@/lib/permissions/auth";
import { mustChange, supabase } from "@/lib/supabase/client";
import { cn } from "@/lib/utils";
import { showDate } from "@/lib/utils/dates";
import type { Command } from "@/types";

Object.entries({ bash, dockerfile, javascript, json, python, sql, typescript, yaml }).forEach(([name, lang]) => hljs.registerLanguage(name, lang));

/** highlight.js escapes its input, so the generated markup only contains its own spans. */
function Code({ text, language }: { text: string; language: string }) {
  const props = "overflow-x-auto rounded-lg bg-muted p-3 font-mono text-xs leading-relaxed";
  if (!hljs.getLanguage(language)) return <pre className={props}><code>{text}</code></pre>;
  return <pre className={props}><code dangerouslySetInnerHTML={{ __html: hljs.highlight(text, { language, ignoreIllegals: true }).value }} /></pre>;
}

export function KnowledgeCard({ item, kind, open, onToggle, onTag }: { item: Command; kind: "note" | "command"; open: boolean; onToggle: () => void; onTag: (t: string) => void }) {
  const me = useMe();
  const form = useForms();
  const confirm = useConfirm();
  const { busy, run } = useAction();
  const table = kind === "note" ? "saved_notes" : "saved_commands";
  const editable = item.created_by === me.id || (me.isAdmin && item.visibility === "shared");
  const long = kind === "note" && (item.content.length > 280 || item.content.split("\n").length > 5);
  return (
    <article id={`entry-${item.id}`} className={cn("flex min-w-0 flex-col gap-3 rounded-xl border bg-card p-4", open && "ring-2 ring-ring/40")}>
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0"><h2 className="font-medium wrap-anywhere">{item.is_pinned && <Pin aria-label="Pinned" className="mr-1.5 inline size-3.5 text-primary" />}{item.title}</h2>
          <p className="flex flex-wrap items-center gap-x-3 text-xs text-muted-foreground"><span>{item.category}</span><span className="inline-flex items-center gap-1">{item.visibility === "shared" ? <><Users className="size-3" />Shared</> : <><Lock className="size-3" />Private</>}</span></p></div>
        <div className="flex shrink-0 gap-0.5">
          {kind === "command" && <CopyButton text={item.content} />}
          {editable && <>
            <Button size="icon-sm" variant="ghost" disabled={busy} aria-label={item.is_pinned ? `Unpin ${item.title}` : `Pin ${item.title}`} onClick={() => run(() => mustChange(supabase.from(table).update({ is_pinned: !item.is_pinned }).eq("id", item.id).select("id")), item.is_pinned ? "Unpinned" : "Pinned")}>{item.is_pinned ? <PinOff /> : <Pin />}</Button>
            <Button size="icon-sm" variant="ghost" aria-label={`Edit ${item.title}`} onClick={() => form({ kind, record: item } as Parameters<typeof form>[0])}><Pencil /></Button>
            <Button size="icon-sm" variant="ghost" aria-label={`Delete ${item.title}`} onClick={() => confirm({ title: `Delete this ${kind}?`, body: `“${item.title}” will be permanently deleted${item.visibility === "shared" ? " for everyone" : ""}.`, action: `Delete ${kind}`, done: kind === "note" ? "Note deleted" : "Command deleted", work: () => mustChange(supabase.from(table).delete().eq("id", item.id).select("id")) })}><Trash2 /></Button>
          </>}
        </div>
      </div>
      {kind === "command" ? <>{item.description && <p className="text-sm text-muted-foreground">{item.description}</p>}<Code text={item.content} language={item.language} /></>
        : <><div className={cn(long && !open && "max-h-28 overflow-hidden [mask-image:linear-gradient(black_60%,transparent)]")}><Markdown>{item.content || "_Empty note_"}</Markdown></div>{long && <Button size="sm" variant="ghost" className="self-start" aria-expanded={open} onClick={onToggle}>{open ? "Show less" : "Read note"}</Button>}</>}
      <div className="mt-auto flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
        <span className="flex flex-wrap gap-1">{item.tags.map((t) => <button key={t} type="button" onClick={() => onTag(t)} className="rounded-md bg-secondary px-1.5 py-0.5 text-foreground hover:bg-accent">{t}</button>)}</span>
        <span className="inline-flex items-center gap-1.5"><Person id={item.created_by ?? "none"} showName={false} />{showDate(item.updated_at)}</span>
      </div>
    </article>
  );
}
