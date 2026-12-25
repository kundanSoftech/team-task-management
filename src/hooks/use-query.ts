"use client";

import { useCallback, useEffect, useRef, useSyncExternalStore } from "react";
import { errorMessage } from "@/lib/supabase/client";

type Entry = { data?: unknown; error?: string; loading: boolean; version: number };

const EMPTY: Entry = { loading: true, version: -1 };
const cache = new Map<string, Entry>();
const listeners = new Set<() => void>();
let version = 0;

const emit = () => listeners.forEach((l) => l());
const subscribe = (l: () => void) => { listeners.add(l); return () => { listeners.delete(l); }; };

/** Call after any write: queries on screen reload, everything else reloads when next shown. */
export function refresh() { version += 1; emit(); }
export function clearCache() { cache.clear(); version += 1; emit(); }

/**
 * Small keyed cache shared by all components. Stale data stays visible while a reload runs,
 * and components asking for the same key share one request.
 */
export function useQuery<T>(key: string | null, load: () => Promise<T>) {
  const loadRef = useRef(load);
  useEffect(() => { loadRef.current = load; });
  const entry = useSyncExternalStore(subscribe, useCallback(() => (key ? cache.get(key) : undefined) ?? EMPTY, [key]), () => EMPTY);
  const current = useSyncExternalStore(subscribe, () => version, () => 0);

  useEffect(() => {
    if (!key) return;
    const known = cache.get(key);
    if (known && known.version === current) return;
    const started: Entry = { ...known, loading: true, version: current };
    cache.set(key, started);
    emit();
    loadRef.current().then(
      (data) => { if (cache.get(key) === started) { cache.set(key, { data, loading: false, version: current }); emit(); } },
      (e) => { if (cache.get(key) === started) { cache.set(key, { data: known?.data, error: errorMessage(e), loading: false, version: current }); emit(); } },
    );
  }, [key, current]);

  return { data: entry.data as T | undefined, error: entry.error, loading: entry.loading };
}
