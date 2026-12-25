"use client";

import { PageHeader } from "@/components/shared";
import { TaskViews } from "@/components/tasks/task-views";

export default function CalendarPage() { return <><PageHeader title="Calendar" /><TaskViews only="calendar" /></>; }
