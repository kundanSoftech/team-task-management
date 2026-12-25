"use client";

import { useForms } from "@/components/forms";
import { MilestoneCards, Timeline, usePlan } from "@/components/projects/plan";
import { Empty, Load, PageHeader, Panel, Pick } from "@/components/shared";
import { Button } from "@/components/ui/button";
import { MILESTONE_STATUS, options } from "@/config/constants";
import { useParamState } from "@/hooks/use-params";
import { useProjects } from "@/lib/permissions/auth";
import type { Milestone } from "@/types";

export default function MilestonesPage() {
  const { get, set } = useParamState();
  const { projects, managed } = useProjects();
  const form = useForms();
  const query = usePlan<Milestone>("milestone_overview", get("project"));
  const list = (query.data ?? []).filter((m) => !get("status") || m.effective_status === get("status"));
  const count = (s: string) => (query.data ?? []).filter((m) => m.effective_status === s).length;
  const create = managed.length > 0 && <Button onClick={() => form({ kind: "milestone", defaults: { project_id: get("project") ?? undefined } })}>Create milestone</Button>;
  return (
    <>
      <PageHeader title="Milestones" description={query.data?.length ? `${count("completed")} completed, ${count("in_progress") + count("upcoming")} pending, ${count("delayed")} delayed` : undefined}>{create}</PageHeader>
      <div className="mb-4 flex flex-wrap gap-2">
        <Pick label="Project" empty="All projects" value={get("project")} onChange={(v) => set({ project: v })} items={projects.map((p) => ({ value: p.id, label: p.name }))} />
        <Pick label="Status" empty="Any status" value={get("status")} onChange={(v) => set({ status: v })} items={options(MILESTONE_STATUS)} />
      </div>
      <Load query={query}>
        {list.length ? <div className="space-y-4">
          <Panel title="Timeline"><Timeline items={list.map((m) => ({ id: m.id, name: m.name, start: m.start_date, end: m.due_date, progress: m.progress, late: m.effective_status === "delayed" }))} /></Panel>
          <MilestoneCards list={list} showProject />
        </div> : <Empty title={query.data?.length ? "No milestones match" : "No milestones yet"} action={!query.data?.length && create}>{query.data?.length ? "Change the project or status filter." : "Milestones group tasks toward a dated goal."}</Empty>}
      </Load>
    </>
  );
}
