import Link from "next/link";
import { AuthCard } from "@/components/layout/auth-card";
import { buttonVariants } from "@/components/ui/button";

export default function NotFound() {
  return <AuthCard title="Page not found" description="The address may be mistyped, or the page may have moved."><Link href="/dashboard/" className={buttonVariants()}>Go to dashboard</Link></AuthCard>;
}
