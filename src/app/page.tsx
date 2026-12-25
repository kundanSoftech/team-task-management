"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { useAuth } from "@/lib/permissions/auth";

export default function Home() {
  const { ready, session } = useAuth();
  const router = useRouter();
  useEffect(() => { if (ready) router.replace(session ? "/dashboard/" : "/login/"); }, [ready, session, router]);
  return <p role="status" className="p-8 text-sm text-muted-foreground">Loading</p>;
}
