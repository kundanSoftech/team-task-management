"use client";

import { useForms } from "@/components/forms";
import { SprintCards, usePlan } from "@/components/projects/plan";
import { Empty, Load, PageHeader, Pick } from "@/components/shared";
import { Button } from "@/components/ui/button";
import { options, SPRINT_STATUS } from "@/config/constants";
import { useParamState } from "@/hooks/use-params";
import { useProjects } from "@/lib/permissions/auth";
import type { Sprint } from "@/types";

export default function SprintsPage() {
  const { get, set } = useParamState();
  const { projects, managed } = useProjects();
  const form = useForms();
  const query = usePlan<Sprint>("sprint_overview", get("project"));
  const order = { active: 0, planned: 1, completed: 2, cancelled: 3 };
  const list = (query.data ?? []).filter((s) => !get("status") || s.status === get("status")).sort((a, b) => order[a.status] - order[b.status]);
  const create = managed.length > 0 && <Button onClick={() => form({ kind: "sprint", defaults: { project_id: get("project") ?? undefined } })}>Create sprint</Button>;
  return (
    <>
      <PageHeader title="Sprints">{create}</PageHeader>
      <div className="mb-4 flex flex-wrap gap-2">
        <Pick label="Project" empty="All projects" value={get("project")} onChange={(v) => set({ project: v })} items={projects.map((p) => ({ value: p.id, label: p.name }))} />
        <Pick label="Status" empty="Any status" value={get("status")} onChange={(v) => set({ status: v })} items={options(SPRINT_STATUS)} />
      </div>
      <Load query={query}>
        {list.length ? <SprintCards list={list} showProject /> : <Empty title={query.data?.length ? "No sprints match" : "No sprints yet"} action={!query.data?.length && create}>{query.data?.length ? "Change the project or status filter." : "Sprints plan work in short, fixed periods."}</Empty>}
      </Load>
    </>
  );
}
