import { createClient } from "@supabase/supabase-js";

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
if (!url || !key) {
  throw new Error("Set NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY (see .env.local.example).");
}

// The anon key is public by design. Every table is protected by Row Level Security.
export const supabase = createClient(url, key);

export const basePath = process.env.NEXT_PUBLIC_BASE_PATH || "";

/** Turn database and network errors into something a person can act on. */
export function errorMessage(error: unknown): string {
  const e = error as { message?: string; code?: string } | null;
  const message = e?.message ?? "Something went wrong. Try again.";
  if (e?.code === "23505") {
    if (message.includes("code")) return "That project code is already in use. Choose another.";
    if (message.includes("number")) return "That sprint number is already used in this project.";
    return "That already exists.";
  }
  if (message.includes("row-level security") || message.startsWith("permission denied")) return "You don't have permission to do that.";
  if (message.includes("Failed to fetch")) return "Can't reach the server. Check your connection and try again.";
  if (message.includes("violates check constraint")) return "Some values aren't valid. Check the dates and required fields.";
  return message;
}

/** Unwrap a Supabase response, throwing on error. */
export async function must<T>(query: PromiseLike<{ data: unknown; error: unknown }>): Promise<T> {
  const { data, error } = await query;
  if (error) throw error;
  return data as T;
}

/** Like `must`, but treats "no rows changed" as a refusal: RLS filters forbidden updates and deletes silently. */
export async function mustChange(query: PromiseLike<{ data: unknown; error: unknown }>): Promise<void> {
  const rows = await must<unknown[]>(query);
  if (!rows?.length) throw new Error("You don't have permission to do that.");
}
