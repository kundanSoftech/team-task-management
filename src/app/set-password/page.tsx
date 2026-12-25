"use client";

import { Loader2 } from "lucide-react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useRef, useState } from "react";
import { AuthCard } from "@/components/layout/auth-card";
import { Field } from "@/components/shared";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useAuth } from "@/lib/permissions/auth";
import { errorMessage, supabase } from "@/lib/supabase/client";
import { password as passwordRule } from "@/lib/validations";

/**
 * Used by invitations and password resets. Links carry a one-time token that is only redeemed when the form is
 * submitted, so link previews in chat and mail apps cannot use it up.
 */
function SetPassword() {
  const params = useSearchParams();
  const { ready, session } = useAuth();
  const router = useRouter();
  const token = params.get("token_hash");
  const invited = params.get("type") === "invite";
  const redeemed = useRef(false);
  const [password, setPassword] = useState("");
  const [again, setAgain] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const check = passwordRule.safeParse(password);
    if (!check.success) return setError(check.error.issues[0].message);
    if (password !== again) return setError("The two passwords don't match.");
    setBusy(true); setError("");
    try {
      if (token && !redeemed.current) {
        const { error } = await supabase.auth.verifyOtp({ token_hash: token, type: invited ? "invite" : "recovery" });
        if (error) throw new Error("This link has expired or was already used. Ask your administrator for a new one.");
        redeemed.current = true;
      }
      const { error } = await supabase.auth.updateUser({ password });
      if (error) throw error;
      const { error: joinError } = await supabase.rpc("accept_invitation");
      if (joinError) throw joinError;
      router.replace("/dashboard/");
    } catch (e) { setError(errorMessage(e)); setBusy(false); }
  }

  if (!token && ready && !session) {
    return <AuthCard title="This link isn't valid" description="It may have expired or already been used. Request a new one, or ask your administrator."><Link href="/forgot-password/" className="text-sm text-primary underline">Request a reset link</Link></AuthCard>;
  }
  return (
    <AuthCard title={invited ? "Welcome to the team" : "Choose a new password"} description={invited ? "Choose a password to finish setting up your account." : undefined}>
      <form onSubmit={submit} className="space-y-4">
        <Field label="New password" hint="At least 10 characters">{(id) => <Input id={id} type="password" autoComplete="new-password" required value={password} onChange={(e) => setPassword(e.target.value)} className="h-10 bg-card" />}</Field>
        <Field label="Repeat password">{(id) => <Input id={id} type="password" autoComplete="new-password" required value={again} onChange={(e) => setAgain(e.target.value)} className="h-10 bg-card" />}</Field>
        {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
        <Button type="submit" disabled={busy} className="h-10 w-full">{busy && <Loader2 className="animate-spin" />}{invited ? "Join the team" : "Save password"}</Button>
      </form>
    </AuthCard>
  );
}

export default function SetPasswordPage() { return <Suspense><SetPassword /></Suspense>; }
