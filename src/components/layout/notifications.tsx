"use client";

import { Bell } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { Empty, Failed, Loading, useAction } from "@/components/shared";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { refresh, useQuery } from "@/hooks/use-query";
import { useMe } from "@/lib/permissions/auth";
import { must, supabase } from "@/lib/supabase/client";
import { cn } from "@/lib/utils";
import { ago, today } from "@/lib/utils/dates";
import type { Notification } from "@/types";

export function useMarkRead() {
  const { id } = useMe();
  const { run } = useAction();
  return {
    all: () => run(() => must(supabase.from("notifications").update({ read_at: new Date().toISOString() }).eq("user_id", id).is("read_at", null)), "All caught up"),
    one: (n: Notification) => { if (!n.read_at) void supabase.from("notifications").update({ read_at: new Date().toISOString() }).eq("id", n.id).then(refresh); },
  };
}

export function NotificationRow({ n, onOpen }: { n: Notification; onOpen?: () => void }) {
  const router = useRouter();
  const mark = useMarkRead();
  const href = n.task_id ? `/tasks/?task=${n.task_id}` : n.sprint_id ? `/sprints/view/?id=${n.sprint_id}` : n.project_id ? `/projects/view/?id=${n.project_id}` : "/notifications/";
  return (
    <button type="button" onClick={() => { mark.one(n); onOpen?.(); router.push(href); }} className="flex w-full items-start gap-2.5 rounded-lg p-2.5 text-left hover:bg-accent focus-visible:bg-accent focus-visible:outline-none">
      <span aria-hidden className={cn("mt-1.5 size-2 shrink-0 rounded-full", n.read_at ? "bg-transparent" : "bg-st-blue")} />
      <span className="min-w-0 flex-1">
        <span className={cn("block text-sm", !n.read_at && "font-semibold")}>{n.title}{!n.read_at && <span className="sr-only"> (unread)</span>}</span>
        <span className="line-clamp-2 text-sm text-muted-foreground">{n.body}</span>
        <span className="text-xs text-muted-foreground">{ago(n.created_at)}</span>
      </span>
    </button>
  );
}

export function NotificationBell() {
  const { id, isActive } = useMe();
  const mark = useMarkRead();
  const { data, error } = useQuery(isActive ? `bell:${id}` : null, async () => {
    const [items, unread] = await Promise.all([
      must<Notification[]>(supabase.from("notifications").select("*").order("created_at", { ascending: false }).limit(8)),
      supabase.from("notifications").select("id", { count: "exact", head: true }).is("read_at", null),
    ]);
    return { items, unread: unread.count ?? 0 };
  });
  // Polling every two minutes while the tab is visible keeps the free plan's realtime quota untouched.
  useEffect(() => {
    if (!isActive) return;
    void supabase.rpc("refresh_deadline_notifications", { p_today: today() }).then(refresh);
    const timer = setInterval(() => { if (document.visibilityState === "visible") refresh(); }, 120_000);
    return () => clearInterval(timer);
  }, [isActive]);
  const unread = data?.unread ?? 0;
  return (
    <Popover>
      <PopoverTrigger render={<Button variant="ghost" size="icon" className="relative" aria-label={unread ? `Notifications, ${unread} unread` : "Notifications"} />}>
        <Bell />{unread > 0 && <span aria-hidden className="absolute -top-0.5 -right-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-destructive px-1 text-[10px] font-semibold text-white dark:text-black">{unread > 99 ? "99+" : unread}</span>}
      </PopoverTrigger>
      <PopoverContent align="end" className="w-[min(22rem,calc(100vw-2rem))] gap-1 p-1.5">
        <div className="flex items-center justify-between px-2 py-1"><span className="font-semibold">Notifications</span>{unread > 0 && <Button size="xs" variant="ghost" onClick={mark.all}>Mark all read</Button>}</div>
        <div className="max-h-96 overflow-y-auto">
          {error ? <Failed message={error} /> : !data ? <Loading rows={2} /> : data.items.length ? data.items.map((n) => <NotificationRow key={n.id} n={n} />) : <Empty title="No notifications yet" />}
        </div>
        <Link href="/notifications/" className="rounded-md p-2 text-center text-sm text-primary hover:bg-accent">See all notifications</Link>
      </PopoverContent>
    </Popover>
  );
}
