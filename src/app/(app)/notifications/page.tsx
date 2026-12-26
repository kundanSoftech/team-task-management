"use client";

import { useState } from "react";
import { NotificationRow, useMarkRead } from "@/components/layout/notifications";
import { Empty, Load, PageHeader, Panel, Pick } from "@/components/shared";
import { Button } from "@/components/ui/button";
import { useQuery } from "@/hooks/use-query";
import { useMe } from "@/lib/permissions/auth";
import { must, supabase } from "@/lib/supabase/client";
import type { Notification } from "@/types";

export default function NotificationsPage() {
  const { id } = useMe();
  const mark = useMarkRead();
  const [limit, setLimit] = useState(30);
  const [filter, setFilter] = useState<string | null>(null);
  const query = useQuery(id ? `notifications:${id}:${filter}:${limit}` : null, () => {
    const q = supabase.from("notifications").select("*").order("created_at", { ascending: false }).limit(limit);
    return must<Notification[]>(filter ? q.is("read_at", null) : q);
  });
  return (
    <div className="max-w-3xl">
      <PageHeader title="Notifications"><Pick label="Show" empty="All" value={filter} onChange={setFilter} items={[{ value: "unread", label: "Unread" }]} /><Button variant="outline" onClick={mark.all}>Mark all read</Button></PageHeader>
      <Load query={query}>
        {query.data?.length ? <Panel className="p-1.5">{query.data.map((n) => <NotificationRow key={n.id} n={n} />)}</Panel> : <Empty title={filter ? "No unread notifications" : "No notifications yet"}>Assignments, comments and completed tasks show up here.</Empty>}
        {query.data?.length === limit && <Button variant="outline" className="mt-3" onClick={() => setLimit(limit + 30)}>Show more</Button>}
      </Load>
    </div>
  );
}
