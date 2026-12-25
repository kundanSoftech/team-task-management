"use client";

import { Input } from "@/components/ui/input";
import { useParamState } from "@/hooks/use-params";
import { type Period, periodDays, PERIODS, today } from "@/lib/utils/dates";
import { Pick } from "./index";

/** Period selector whose state lives in the URL. */
export function usePeriod(fallback: Period = "30d") {
  const { get, set } = useParamState();
  const raw = get("period") as Period | null;
  const period = PERIODS.some((p) => p.value === raw) ? raw! : fallback;
  const valid = (d: string | null) => (d && /^\d{4}-\d{2}-\d{2}$/.test(d) ? d : today());
  const days = periodDays(period, valid(get("from")), valid(get("to")));
  const control = (
    <>
      <Pick label="Period" value={period} items={PERIODS} onChange={(v) => set(v === "custom" ? { period: v, from: days.from, to: days.to } : { period: v, from: null, to: null })} />
      {period === "custom" && <>
        <Input type="date" aria-label="From" className="w-auto bg-card" value={days.from} max={days.to} onChange={(e) => { if (e.target.value) set({ from: e.target.value }); }} />
        <Input type="date" aria-label="To" className="w-auto bg-card" value={days.to} min={days.from} onChange={(e) => { if (e.target.value) set({ to: e.target.value }); }} />
      </>}
    </>
  );
  return { days, control };
}
