"use client";

import { Loader2 } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { AuthCard } from "@/components/layout/auth-card";
import { Field } from "@/components/shared";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { basePath, errorMessage, supabase } from "@/lib/supabase/client";

export default function ForgotPasswordPage() {
  const [email, setEmail] = useState("");
  const [state, setState] = useState<"idle" | "busy" | "sent">("idle");
  const [error, setError] = useState("");

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setState("busy"); setError("");
    const { error } = await supabase.auth.resetPasswordForEmail(email.trim(), { redirectTo: `${window.location.origin}${basePath}/set-password/` });
    if (error) { setError(error.status === 429 ? "Too many reset emails were requested. Wait an hour, or ask your administrator for a reset link." : errorMessage(error)); setState("idle"); }
    else setState("sent");
  }

  return (
    <AuthCard title={state === "sent" ? "Check your email" : "Reset your password"}
      description={state === "sent" ? `If ${email.trim()} has an account, a reset link is on its way. Nothing after a few minutes? Your administrator can create a reset link for you.` : "Enter your email and we'll send you a link to choose a new password."}>
      {state !== "sent" && (
        <form onSubmit={submit} className="space-y-4">
          <Field label="Email" error={error}>{(id) => <Input id={id} type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} className="h-10 bg-card" />}</Field>
          <Button type="submit" disabled={state === "busy"} className="h-10 w-full">{state === "busy" && <Loader2 className="animate-spin" />}Send reset link</Button>
        </form>
      )}
      <p className="mt-4 text-center text-sm"><Link href="/login/" className="text-primary underline-offset-4 hover:underline">Back to sign in</Link></p>
    </AuthCard>
  );
}
