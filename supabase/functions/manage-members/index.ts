// Invitations and reset links need the Auth admin API, so they run here with the service role key that Supabase
// injects into Edge Functions. The key never reaches the browser. Every call re-checks that the caller is a superuser.
import { createClient } from "npm:@supabase/supabase-js@2";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const reply = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });
const ROLES = ["superuser", "project_manager", "team_lead", "member"];
const UUID = /^[0-9a-f]{8}-([0-9a-f]{4}-){3}[0-9a-f]{12}$/i;

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return reply({ error: "Method not allowed" }, 405);
  try {
    const url = Deno.env.get("SUPABASE_URL")!;
    const token = (req.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, "");
    const options = { auth: { persistSession: false, autoRefreshToken: false } };
    const admin = createClient(url, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, options);
    const caller = createClient(url, Deno.env.get("SUPABASE_ANON_KEY")!, { ...options, global: { headers: { Authorization: `Bearer ${token}` } } });

    const { data: { user } } = await admin.auth.getUser(token);
    if (!user) return reply({ error: "Sign in again to continue." }, 401);
    const body = await req.json().catch(() => ({}));
    const org = String(body.organization_id ?? "");
    if (!UUID.test(org)) return reply({ error: "Missing organization." }, 400);
    const { data: allowed } = await caller.rpc("is_org_admin", { p_org: org });
    if (allowed !== true) return reply({ error: "Only superusers can manage members." }, 403);

    const audit = (action: string, id: string | null, name: string) => admin.from("task_activity_logs")
      .insert({ organization_id: org, actor_id: user.id, action, entity_type: "member", entity_id: id, metadata: { name } });
    const member = async (id: string) => {
      if (!UUID.test(id)) return null;
      const { data } = await admin.from("organization_members").select("user_id, status, role, profile:profiles(email, last_login_at)").eq("organization_id", org).eq("user_id", id).maybeSingle();
      return data as { user_id: string; status: string; role: string; profile: { email: string; last_login_at: string | null } } | null;
    };

    if (body.action === "invite") {
      const email = String(body.email ?? "").trim().toLowerCase();
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254) return reply({ error: "Enter a valid email address." }, 400);
      if (!ROLES.includes(body.role)) return reply({ error: "Choose a role." }, 400);
      const { data: existing } = await admin.from("profiles").select("id").eq("email", email).maybeSingle();
      if (existing) return reply({ error: "That person already has an account. Find them in the member list." }, 409);
      const projects = (Array.isArray(body.project_ids) ? body.project_ids : []).filter((p: unknown) => typeof p === "string" && UUID.test(p));
      await admin.from("invitations").update({ status: "revoked" }).eq("organization_id", org).eq("email", email).eq("status", "pending");
      const { data: invitation, error } = await admin.from("invitations")
        .insert({ organization_id: org, email, full_name: String(body.full_name ?? "").trim().slice(0, 120), role: body.role, project_ids: projects, invited_by: user.id }).select("id").single();
      if (error) throw error;
      const { data: link, error: linkError } = await admin.auth.admin.generateLink({ type: "invite", email });
      if (linkError) {
        await admin.from("invitations").update({ status: "revoked" }).eq("id", invitation.id);
        throw linkError;
      }
      await audit("invited", link.user.id, email);
      return reply({ token_hash: link.properties.hashed_token, type: "invite" });
    }

    const target = await member(String(body.user_id ?? ""));
    if (!target) return reply({ error: "That person isn't in this organization." }, 404);

    if (body.action === "link") {
      if (target.status === "inactive") return reply({ error: "Activate this member first." }, 409);
      if (target.status === "invited") { // renew the invitation so accept_invitation succeeds
        const { data: open } = await admin.from("invitations").select("id").eq("organization_id", org).eq("email", target.profile.email).eq("status", "pending").maybeSingle();
        const expires_at = new Date(Date.now() + 7 * 864e5).toISOString();
        const { error } = open ? await admin.from("invitations").update({ expires_at }).eq("id", open.id)
          : await admin.from("invitations").insert({ organization_id: org, email: target.profile.email, role: target.role, invited_by: user.id, expires_at });
        if (error) throw error;
      }
      const { data: link, error } = await admin.auth.admin.generateLink({ type: "recovery", email: target.profile.email });
      if (error) throw error;
      await audit("reset_link_created", target.user_id, target.profile.email);
      return reply({ token_hash: link.properties.hashed_token, type: "recovery" });
    }

    if (body.action === "cancel_invite") {
      if (target.status !== "invited" || target.profile.last_login_at) return reply({ error: "This invitation was already used. Deactivate the member instead." }, 409);
      await admin.from("invitations").update({ status: "revoked" }).eq("organization_id", org).eq("email", target.profile.email).eq("status", "pending");
      const { error } = await admin.auth.admin.deleteUser(target.user_id);
      if (error) throw error;
      await audit("invitation_cancelled", null, target.profile.email);
      return reply({ ok: true });
    }
    return reply({ error: "Unknown action." }, 400);
  } catch (e) {
    console.error(e);
    return reply({ error: "The request couldn't be completed. Try again." }, 500);
  }
});
