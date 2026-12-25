"use client";

import { useState } from "react";
import { Load, Person } from "@/components/shared";
import { Button } from "@/components/ui/button";
import { MILESTONE_STATUS, PROJECT_STATUS, ROLE_LABEL, SPRINT_STATUS, TASK_STATUS } from "@/config/constants";
import { useQuery } from "@/hooks/use-query";
import { useMembers } from "@/lib/permissions/auth";
import { must, supabase } from "@/lib/supabase/client";
import { ago, showDateTime } from "@/lib/utils/dates";
import type { Activity, OrgRole } from "@/types";

const LABELS: Record<string, { label: string }> = { ...PROJECT_STATUS, ...MILESTONE_STATUS, ...SPRINT_STATUS, ...TASK_STATUS };
const status = (s?: string) => (s ? LABELS[s]?.label ?? s : "");
/** Turns the stored "role / status" pair into words. */
const standing = (s = "") => { const [role, state] = s.split(" / "); return `${ROLE_LABEL[role as OrgRole]?.toLowerCase() ?? role} (${state})`; };
const fieldName = (f: string) => f.replace(/_id$/, "").replaceAll("_", " ");

export function describe(a: Pick<Activity, "action" | "entity_type" | "metadata">, inTask = false): string {
  const m = a.metadata;
  const what = inTask && a.entity_type === "task" ? "this task" : `${a.entity_type} “${m.name ?? ""}”`;
  switch (a.action) {
    case "status_changed": case "subtask_status_changed": return `moved ${what} from ${status(m.from)} to ${status(m.to)}`;
    case "updated": return `updated ${m.fields ? m.fields.map(fieldName).join(", ") + " on " : ""}${what}`;
    case "assigned": return `assigned ${m.member} to ${inTask ? "this task" : `“${m.name}”`}`;
    case "unassigned": return `unassigned ${m.member} from ${inTask ? "this task" : `“${m.name}”`}`;
    case "member_added": return `added ${m.member} to ${what}`;
    case "member_removed": return `removed ${m.member} from ${what}`;
    case "commented": return inTask ? "commented" : `commented on “${m.name}”`;
    case "membership_changed": return `changed ${m.name} from ${standing(m.from)} to ${standing(m.to)}`;
    case "subtask_added": return `added ${what}`;
    case "subtask_updated": return `updated ${what}`;
    case "subtask_deleted": return `deleted ${what}`;
    default: return `${a.action.replaceAll("_", " ")} ${what}`;
  }
}

export function ActivityList({ by, value, inTask }: { by: "organization_id" | "project_id" | "task_id" | "actor_id"; value: string; inTask?: boolean }) {
  const [limit, setLimit] = useState(20);
  const { name } = useMembers();
  const query = useQuery(value ? `activity:${by}:${value}:${limit}` : null, () =>
    must<Activity[]>(supabase.from("task_activity_logs").select("*").eq(by, value).order("created_at", { ascending: false }).order("id", { ascending: false }).limit(limit)));
  return (
    <Load query={query} rows={3}>
      {query.data?.length ? (
        <ol className="space-y-3">
          {query.data.map((a) => (
            <li key={a.id} className="flex items-start gap-2.5 text-sm">
              <Person id={a.actor_id ?? "none"} showName={false} />
              <p className="min-w-0 wrap-anywhere"><span className="font-medium">{a.actor_id ? name(a.actor_id) : "System"}</span> {describe(a, inTask)}<time dateTime={a.created_at} title={showDateTime(a.created_at)} className="block text-xs text-muted-foreground">{ago(a.created_at)}</time></p>
            </li>
          ))}
        </ol>
      ) : <p className="text-sm text-muted-foreground">No activity yet</p>}
      {query.data?.length === limit && <Button variant="outline" size="sm" className="mt-3" onClick={() => setLimit(limit + 30)}>Show more</Button>}
    </Load>
  );
}
