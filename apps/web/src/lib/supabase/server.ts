import "server-only";

import { createServerClient } from "@supabase/ssr";
import { createClient } from "@supabase/supabase-js";
import { cookies } from "next/headers";
import { logAuthFailure } from "../auth/diagnostics";
import { getSupabaseBrowserEnv } from "./config";
import type { Database } from "./database";

function requestConfig() {
  try {
    return getSupabaseBrowserEnv();
  } catch (error) {
    const code = !process.env.NEXT_PUBLIC_SUPABASE_URL?.trim() ? "CONFIG_SUPABASE_URL_MISSING"
      : !process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY?.trim() ? "CONFIG_SUPABASE_PUBLISHABLE_KEY_MISSING"
        : "CONFIG_SUPABASE_URL_INVALID";
    logAuthFailure("supabase-client-config", { code });
    throw error;
  }
}

export async function createRequestSupabase(writable = true) {
  const { url, publishableKey } = requestConfig();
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
  const { url } = requestConfig();
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  if (!key) {
    logAuthFailure("supabase-admin-config", { code: "CONFIG_SUPABASE_SERVER_KEY_MISSING" });
    throw new Error("The Supabase server key is not configured.");
  }
  return createClient<Database>(url, key, {
    auth: { autoRefreshToken: false, persistSession: false, detectSessionInUrl: false },
  });
}
