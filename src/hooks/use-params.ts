"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useCallback, useSyncExternalStore } from "react";

/** Filters and the open task live in the URL, so every view can be linked, bookmarked and refreshed. */
export function useParamState() {
  const params = useSearchParams();
  const router = useRouter();
  const path = usePathname();
  const set = useCallback((changes: Record<string, string | null | undefined>, push = false) => {
    const next = new URLSearchParams(window.location.search);
    for (const [k, v] of Object.entries(changes)) { if (v) next.set(k, v); else next.delete(k); }
    const url = next.size ? `${path}?${next}` : path;
    if (push) router.push(url, { scroll: false }); else router.replace(url, { scroll: false });
  }, [path, router]);
  return { get: (k: string) => params.get(k), set, openTask: useCallback((id: string) => set({ task: id }, true), [set]) };
}

const subs = new Set<() => void>();
/** A string preference remembered on this device. */
export function usePreference(key: string, fallback: string) {
  const value = useSyncExternalStore((l) => { subs.add(l); return () => { subs.delete(l); }; }, () => localStorage.getItem(key) ?? fallback, () => fallback);
  return [value, (v: string) => { localStorage.setItem(key, v); subs.forEach((l) => l()); }] as const;
}
