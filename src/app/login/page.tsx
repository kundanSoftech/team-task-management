"use client";

import { Loader2 } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { AuthCard } from "@/components/layout/auth-card";
import { Field } from "@/components/shared";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useAuth } from "@/lib/permissions/auth";
import { errorMessage, supabase } from "@/lib/supabase/client";

export default function LoginPage() {
  const { ready, session } = useAuth();
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!ready || !session) return;
    // Only same-app paths are followed after sign-in.
    const next = new URLSearchParams(window.location.search).get("next");
    router.replace(next && /^\/(?![/\\])/.test(next) ? next : "/dashboard/");
  }, [ready, session, router]);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true); setError("");
    const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
    if (error) { setError(error.message === "Invalid login credentials" ? "That email and password don't match." : errorMessage(error)); setBusy(false); }
  }

  return (
    <AuthCard title="Sign in">
      <form onSubmit={submit} className="space-y-4">
        <Field label="Email">{(id) => <Input id={id} type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} className="h-10 bg-card" />}</Field>
        <Field label="Password">{(id) => <Input id={id} type="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} className="h-10 bg-card" />}</Field>
        {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
        <Button type="submit" disabled={busy} className="h-10 w-full">{busy && <Loader2 className="animate-spin" />}Sign in</Button>
        <p className="text-center text-sm"><Link href="/forgot-password/" className="text-primary underline-offset-4 hover:underline">Forgot your password?</Link></p>
      </form>
    </AuthCard>
  );
}
