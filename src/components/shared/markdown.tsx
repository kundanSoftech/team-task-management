"use client";

import { Bold, Code, Heading2, Italic, Link2, List, ListOrdered } from "lucide-react";
import { useRef, useState } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";

/** Raw HTML is not rendered, so stored content cannot inject markup or scripts. */
export function Markdown({ children }: { children: string }) {
  return (
    <div className="markdown text-sm leading-relaxed">
      <ReactMarkdown remarkPlugins={[remarkGfm]} components={{
        a: ({ href, children }) => <a href={href} target="_blank" rel="noopener noreferrer">{children}</a>,
        img: ({ src, alt }) => <a href={typeof src === "string" ? src : undefined} target="_blank" rel="noopener noreferrer">{alt || "Image"}</a>,
      }}>{children}</ReactMarkdown>
    </div>
  );
}

const TOOLS = [
  { label: "Heading", icon: Heading2, before: "## ", after: "" }, { label: "Bold", icon: Bold, before: "**", after: "**" },
  { label: "Italic", icon: Italic, before: "_", after: "_" }, { label: "Bulleted list", icon: List, before: "- ", after: "" },
  { label: "Numbered list", icon: ListOrdered, before: "1. ", after: "" }, { label: "Link", icon: Link2, before: "[", after: "](https://)" },
  { label: "Code", icon: Code, before: "`", after: "`" },
];

export function MarkdownEditor({ value, onChange, id, rows = 6 }: { value: string; onChange: (v: string) => void; id?: string; rows?: number }) {
  const ref = useRef<HTMLTextAreaElement>(null);
  const [preview, setPreview] = useState(false);
  const wrap = (before: string, after: string) => {
    const el = ref.current;
    if (!el) return;
    const { selectionStart: s, selectionEnd: e } = el;
    onChange(value.slice(0, s) + before + value.slice(s, e) + after + value.slice(e));
    requestAnimationFrame(() => { el.focus(); el.setSelectionRange(s + before.length, e + before.length); });
  };
  return (
    <div className="rounded-lg border border-input bg-card">
      <div className="flex flex-wrap items-center gap-0.5 border-b p-1">
        {TOOLS.map((t) => <Button key={t.label} type="button" size="icon-sm" variant="ghost" aria-label={t.label} title={t.label} disabled={preview} onClick={() => wrap(t.before, t.after)}><t.icon /></Button>)}
        <Button type="button" size="sm" variant="ghost" className="ml-auto" aria-pressed={preview} onClick={() => setPreview(!preview)}>{preview ? "Write" : "Preview"}</Button>
      </div>
      {preview ? <div className="min-h-32 p-3">{value ? <Markdown>{value}</Markdown> : <p className="text-sm text-muted-foreground">Nothing to preview</p>}</div>
        : <Textarea ref={ref} id={id} rows={rows} value={value} onChange={(e) => onChange(e.target.value)} placeholder="Markdown is supported" className="rounded-t-none border-0 bg-transparent shadow-none focus-visible:ring-0" />}
    </div>
  );
}
