"use client";

import type { Session } from "@supabase/supabase-js";
import { createContext, useContext, useEffect, useMemo, useState } from "react";
import { clearCache, useQuery } from "@/hooks/use-query";
import { must, supabase } from "@/lib/supabase/client";
import type { Member, OrgRole, Profile, Project } from "@/types";

type Membership = { organization_id: string; role: OrgRole; status: string; organization: { name: string } | null };
type Auth = { ready: boolean; session: Session | null };
const AuthContext = createContext<Auth>({ ready: false, session: null });

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [auth, setAuth] = useState<Auth>({ ready: false, session: null });
  useEffect(() => {
    let userId: string | undefined;
    const { data } = supabase.auth.onAuthStateChange((event, session) => {
      if (session?.user.id !== userId) clearCache(); // never show one person's data to the next
      userId = session?.user.id;
      setAuth({ ready: true, session });
      // Deferred: calling Supabase inside this callback would wait on its own auth lock.
      if (event === "SIGNED_IN") setTimeout(() => {
        const mark = `login:${session?.user.last_sign_in_at}`;
        const isLogin = sessionStorage.getItem("login-mark") !== mark;
        sessionStorage.setItem("login-mark", mark);
        void supabase.rpc("touch_activity", { p_login: isLogin }).then(() => undefined);
      }, 0);
    });
    return () => data.subscription.unsubscribe();
  }, []);
  return <AuthContext.Provider value={auth}>{children}</AuthContext.Provider>;
}

export const useAuth = () => useContext(AuthContext);

/** The signed-in person, their organization and role. These drive what the UI offers; RLS decides what is allowed. */
export function useMe() {
  const { session } = useAuth();
  const id = session?.user.id ?? "";
  const { data, error, loading } = useQuery(id ? `me:${id}` : null, async () => {
    const [profile, memberships] = await Promise.all([
      must<Profile | null>(supabase.from("profiles").select("*").eq("id", id).maybeSingle()),
      must<Membership[]>(supabase.from("organization_members").select("organization_id, role, status, organization:organizations(name)").eq("user_id", id).order("created_at")),
    ]);
    return { profile, membership: memberships.find((m) => m.status === "active") ?? null, invited: memberships.some((m) => m.status === "invited") };
  });
  const m = data?.membership;
  return {
    id, profile: data?.profile ?? null, invited: data?.invited ?? false, error, loading: loading && !data,
    orgId: m?.organization_id ?? "", orgName: m?.organization?.name ?? "", role: m?.role ?? "member",
    isAdmin: m?.role === "superuser", isActive: !!m, canCreateProjects: m?.role === "superuser" || m?.role === "project_manager",
  };
}

export function useMembers() {
  const { orgId } = useMe();
  const { data, error, loading } = useQuery(orgId ? `members:${orgId}` : null, () =>
    must<Member[]>(supabase.from("organization_members").select("id, user_id, role, status, joined_at, profile:profiles!inner(*)").eq("organization_id", orgId)));
  return useMemo(() => {
    const members = [...(data ?? [])].sort((a, b) => nameOf(a.profile).localeCompare(nameOf(b.profile)));
    const byId = new Map(members.map((m) => [m.user_id, m]));
    return { members, assignable: members.filter((m) => m.status !== "inactive"), byId, error, loading: loading && !data,
      name: (id: string | null | undefined) => (id ? nameOf(byId.get(id)?.profile) : "Nobody") };
  }, [data, error, loading]);
}

export const nameOf = (p: { full_name: string; email: string } | null | undefined) => p?.full_name || p?.email || "Former member";

/** All projects the caller may see, plus which of them they manage. */
export function useProjects() {
  const me = useMe();
  const { data, error, loading } = useQuery(me.orgId ? `projects:${me.orgId}` : null, async () => {
    const [projects, mine] = await Promise.all([
      must<Project[]>(supabase.from("project_overview").select("*").eq("organization_id", me.orgId).order("name")),
      must<{ project_id: string }[]>(supabase.from("project_members").select("project_id").eq("user_id", me.id)),
    ]);
    return { projects, mine: new Set(mine.map((m) => m.project_id)) };
  });
  return useMemo(() => {
    const leads = me.role === "project_manager" || me.role === "team_lead";
    const manages = (p: Project | undefined) => !!p && (me.isAdmin || p.manager_id === me.id || (leads && !!data?.mine.has(p.id)));
    const projects = data?.projects ?? [];
    const byId = new Map(projects.map((p) => [p.id, p]));
    return { projects, byId, managed: projects.filter(manages), manages: (id: string | null | undefined) => manages(byId.get(id ?? "")), error, loading: loading && !data };
  }, [data, error, loading, me.id, me.isAdmin, me.role]);
}
