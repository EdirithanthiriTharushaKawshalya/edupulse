import "server-only";

import { createServerClient } from "@supabase/ssr";
import { createClient } from "@supabase/supabase-js";
import { cookies } from "next/headers";
import { getSupabaseBrowserEnv } from "./config";
import type { Database } from "./database";

export async function createRequestSupabase(writable = true) {
  const { url, publishableKey } = getSupabaseBrowserEnv();
  const cookieStore = await cookies();
  return createServerClient<Database>(url, publishableKey, {
    cookies: {
      getAll: () => cookieStore.getAll(),
      setAll: (values) => {
        if (!writable) return;
        for (const { name, value, options } of values) {
          cookieStore.set(name, value, { ...options, secure: true, httpOnly: true, sameSite: "lax" });
        }
      },
    },
  });
}

export function createAdminSupabase() {
  const { url } = getSupabaseBrowserEnv();
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  if (!key) throw new Error("The Supabase server key is not configured.");
  return createClient<Database>(url, key, {
    auth: { autoRefreshToken: false, persistSession: false, detectSessionInUrl: false },
  });
}
