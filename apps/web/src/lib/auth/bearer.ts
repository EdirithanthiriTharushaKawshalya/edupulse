import "server-only";

import { createClient } from "@supabase/supabase-js";
import { z } from "zod";
import { getSupabaseBrowserEnv } from "../supabase/config";
import { createAdminSupabase } from "../supabase/server";

const identityClaimsSchema = z.object({ sub: z.uuid(), session_id: z.uuid() });
const roleSchema = z.enum(["student", "teacher", "marker", "technical_admin"]);

export async function resolveBearerActor(request: Request) {
  const match = /^Bearer ([^\s,]+)$/i.exec(request.headers.get("authorization") ?? "");
  if (!match) return null;

  const { url, publishableKey } = getSupabaseBrowserEnv();
  const client = createClient(url, publishableKey, {
    auth: { autoRefreshToken: false, persistSession: false, detectSessionInUrl: false },
  });

  const { data, error } = await client.auth.getClaims(match[1]);
  const identity = identityClaimsSchema.safeParse(data?.claims);
  if (error || !identity.success) return null;

  const session = await createAdminSupabase().rpc("resolve_application_session", {
    p_session_id: identity.data.session_id,
    p_user_id: identity.data.sub,
  });
  if (session.error) throw new Error("Application session lookup failed.");

  const role = roleSchema.safeParse(session.data);
  return role.success ? { id: identity.data.sub, sessionId: identity.data.session_id, role: role.data } : null;
}
