"use client";

import { createBrowserClient } from "@supabase/ssr";
import { getSupabaseBrowserEnv } from "./config";
import type { Database } from "./database";

export function createBrowserSupabase() {
  const { url, publishableKey } = getSupabaseBrowserEnv();
  return createBrowserClient<Database>(url, publishableKey);
}
