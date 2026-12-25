import { Suspense } from "react";
import { AppShell } from "@/components/layout/app-shell";

export default function AppLayout({ children }: { children: React.ReactNode }) {
  return <Suspense fallback={<p role="status" className="p-8 text-sm text-muted-foreground">Loading</p>}><AppShell>{children}</AppShell></Suspense>;
}
