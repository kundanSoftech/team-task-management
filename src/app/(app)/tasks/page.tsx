"use client";

import { useForms } from "@/components/forms";
import { PageHeader } from "@/components/shared";
import { TaskViews } from "@/components/tasks/task-views";
import { Button } from "@/components/ui/button";
import { useProjects } from "@/lib/permissions/auth";

export default function TasksPage() {
  const { projects } = useProjects();
  const form = useForms();
  return <><PageHeader title="Tasks">{projects.length > 0 && <Button onClick={() => form({ kind: "task" })}>Create task</Button>}</PageHeader><TaskViews /></>;
}
