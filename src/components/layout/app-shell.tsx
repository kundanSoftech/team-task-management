"use client";

import { LogOut, Menu, Moon, Sun, UserRound } from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useTheme } from "next-themes";
import { useEffect, useState } from "react";
import { FormProvider } from "@/components/forms";
import { AuthCard, Logo } from "@/components/layout/auth-card";
import { GlobalSearch, QuickCreate } from "@/components/layout/global-search";
import { NotificationBell } from "@/components/layout/notifications";
import { ConfirmProvider, Failed, Person, TestedProvider, useAction } from "@/components/shared";
import { TaskPanel } from "@/components/tasks/task-panel";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Sheet, SheetContent, SheetTitle } from "@/components/ui/sheet";
import { NAV } from "@/config/constants";
import { nameOf, useAuth, useMe } from "@/lib/permissions/auth";
import { basePath, must, supabase } from "@/lib/supabase/client";
import { cn } from "@/lib/utils";

const signOut = () => supabase.auth.signOut({ scope: "local" });

function NavLinks({ onNavigate }: { onNavigate?: () => void }) {
  const path = usePathname();
  const { isAdmin } = useMe();
  return (
    <nav aria-label="Main" className="space-y-0.5">
      {NAV.filter((n) => !n.adminOnly || isAdmin).map((n) => {
        const active = path.startsWith(n.href.slice(0, -1));
        return (
          <Link key={n.href} href={n.href} onClick={onNavigate} aria-current={active ? "page" : undefined}
            className={cn("flex items-center gap-3 rounded-lg px-3 py-2 text-sm outline-none focus-visible:ring-2 focus-visible:ring-sidebar-ring", active ? "bg-sidebar-accent font-medium text-white" : "hover:bg-sidebar-accent/60 hover:text-white")}>
            <n.icon aria-hidden className="size-4" />{n.label}
          </Link>
        );
      })}
    </nav>
  );
}

export function AppShell({ children }: { children: React.ReactNode }) {
  const { ready, session } = useAuth();
  const me = useMe();
  const router = useRouter();
  const { resolvedTheme, setTheme } = useTheme();
  const [menu, setMenu] = useState(false);
  const { busy, run } = useAction();

  useEffect(() => {
    if (ready && !session) router.replace(`/login/?next=${encodeURIComponent(window.location.pathname.slice(basePath.length) + window.location.search)}`);
  }, [ready, session, router]);

  if (!ready || !session || me.loading) return <p role="status" className="p-8 text-sm text-muted-foreground">Loading</p>;
  if (me.error && !me.profile) return <div className="p-8"><Failed message={me.error} /></div>;
  if (!me.isActive) {
    return (
      <AuthCard title={me.invited ? "You've been invited" : "No access yet"} description={me.invited ? "Join to start working with your team." : "Your account isn't active in any organization. Ask your administrator to invite or reactivate you."}>
        <div className="flex gap-2">
          {me.invited && <Button disabled={busy} onClick={() => run(async () => { if (!(await must<boolean>(supabase.rpc("accept_invitation")))) throw new Error("This invitation has expired. Ask your administrator for a new one."); })}>Join the team</Button>}
          <Button variant="outline" onClick={signOut}>Sign out</Button>
        </div>
      </AuthCard>
    );
  }

  return (
    <ConfirmProvider><TestedProvider>
      <FormProvider>
        <a href="#main" className="sr-only z-50 rounded-md bg-primary px-3 py-2 text-primary-foreground focus:not-sr-only focus:absolute focus:top-2 focus:left-2">Skip to content</a>
        <aside className="no-print fixed inset-y-0 left-0 hidden w-56 flex-col bg-sidebar p-3 text-sidebar-foreground lg:flex">
          <Link href="/dashboard/" className="mb-5 px-3 pt-2 text-white"><Logo /></Link>
          <NavLinks />
          <p className="mt-auto truncate px-3 pb-1 text-xs">{me.orgName}</p>
        </aside>
        <Sheet open={menu} onOpenChange={setMenu}>
          <SheetContent side="left" className="border-none bg-sidebar p-3 text-sidebar-foreground"><SheetTitle className="px-3 pt-2 text-white"><Logo /></SheetTitle><NavLinks onNavigate={() => setMenu(false)} /></SheetContent>
        </Sheet>
        <div className="lg:pl-56 print:pl-0">
          <header className="no-print sticky top-0 z-30 flex h-14 items-center gap-2 border-b bg-background/90 px-4 backdrop-blur lg:px-6">
            <Button variant="ghost" size="icon" className="lg:hidden" aria-label="Open menu" onClick={() => setMenu(true)}><Menu /></Button>
            <div className="min-w-0 flex-1"><GlobalSearch /></div>
            <QuickCreate />
            <NotificationBell />
            <Button variant="ghost" size="icon" className="hidden sm:inline-flex" aria-label="Switch between light and dark" onClick={() => setTheme(resolvedTheme === "dark" ? "light" : "dark")}><Sun className="dark:hidden" /><Moon className="hidden dark:block" /></Button>
            <DropdownMenu>
              <DropdownMenuTrigger aria-label="Your account" className="rounded-full outline-none focus-visible:ring-3 focus-visible:ring-ring/50"><Person id={me.id} size="default" showName={false} /></DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-56">
                <div className="px-2 py-1.5"><p className="truncate text-sm font-medium">{nameOf(me.profile)}</p><p className="truncate text-xs text-muted-foreground">{me.profile?.email}</p></div>
                <DropdownMenuItem onClick={() => router.push("/settings/")}><UserRound />Profile and settings</DropdownMenuItem>
                <DropdownMenuItem onClick={() => setTheme(resolvedTheme === "dark" ? "light" : "dark")} className="sm:hidden"><Moon />Switch theme</DropdownMenuItem>
                <DropdownMenuItem onClick={signOut}><LogOut />Sign out</DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </header>
          <main id="main" className="mx-auto w-full max-w-[90rem] p-4 lg:p-6">{children}</main>
        </div>
        <TaskPanel />
      </FormProvider>
    </TestedProvider></ConfirmProvider>
  );
}
