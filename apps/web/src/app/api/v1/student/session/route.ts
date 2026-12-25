import { createClient } from "@supabase/supabase-js";
import { z } from "zod";
import { apiResponseHeaders } from "@/lib/api/cors";
import { readBoundedJson } from "@/lib/api/request";
import { approvedSyntheticTarget, isOwnedSyntheticIdentity, isSyntheticEmail } from "@/lib/auth/dev-auth";
import { resolveBearerActor } from "@/lib/auth/bearer";
import { getSupabaseBrowserEnv } from "@/lib/supabase/config";
import { createAdminSupabase } from "@/lib/supabase/server";

const credentials = z.strictObject({ email: z.email().max(254), password: z.string().min(1).max(128) });
const identity = z.object({ sub: z.uuid(), session_id: z.uuid() });

export function OPTIONS(request: Request) {
  const headers = apiResponseHeaders(request);
  if (!headers) return new Response(null, { status: 403 });
  headers.set("Access-Control-Allow-Methods", "POST, DELETE");
  headers.set("Access-Control-Allow-Headers", "Authorization, Content-Type");
  return new Response(null, { status: 204, headers });
}

export async function POST(request: Request) {
  const headers = apiResponseHeaders(request);
  if (!headers) return new Response(null, { status: 403 });
  let input;
  try {
    input = credentials.parse(await readBoundedJson(request, 2048));
  } catch {
    return Response.json({ code: "INVALID_CREDENTIALS" }, { status: 400, headers });
  }
  try {
    const synthetic = isSyntheticEmail(input.email);
    const devRef = synthetic ? await approvedSyntheticTarget(input.email) : null;
    if (synthetic ? !devRef : process.env.EDUPULSE_PASSWORD_HOOK_VERIFIED !== "true") {
      return Response.json({ code: "AUTH_UNAVAILABLE" }, { status: 503, headers });
    }
    const admin = createAdminSupabase();
    const { url, publishableKey } = getSupabaseBrowserEnv();
    const auth = createClient(url, publishableKey, { auth: {
      autoRefreshToken: false, persistSession: false, detectSessionInUrl: false,
    } });
    const login = await auth.auth.signInWithPassword(input);
    if (login.error || !login.data.session) {
      return Response.json({ code: "SIGN_IN_FAILED" }, { status: 401, headers });
    }
    if (devRef && !isOwnedSyntheticIdentity(login.data.user, devRef)) {
      await auth.auth.signOut({ scope: "local" });
      return Response.json({ code: "SIGN_IN_FAILED" }, { status: 401, headers });
    }
    const session = login.data.session;
    const claims = await auth.auth.getClaims(session.access_token);
    const actor = identity.safeParse(claims.data?.claims);
    if (!claims.error && actor.success && actor.data.sub === login.data.user.id) {
      const result = await admin.rpc("admit_student_session", {
        p_user_id: actor.data.sub, p_session_id: actor.data.session_id,
      });
      if (!result.error && result.data === "ADMITTED") {
        return Response.json({ accessToken: session.access_token }, { headers });
      }
      await auth.auth.signOut({ scope: "local" });
      if (result.data === "FIRST_LOGIN_REQUIRED" || result.data === "DEVICE_LIMIT") {
        return Response.json({ code: result.data }, { status: 409, headers });
      }
    } else {
      await auth.auth.signOut({ scope: "local" });
    }
    return Response.json({ code: "SIGN_IN_FAILED" }, { status: 401, headers });
  } catch {
    return Response.json({ code: "AUTH_UNAVAILABLE" }, { status: 503, headers });
  }
}

export async function DELETE(request: Request) {
  const headers = apiResponseHeaders(request);
  if (!headers) return new Response(null, { status: 403 });
  try {
    const actor = await resolveBearerActor(request);
    if (!actor || actor.role !== "student") return Response.json({ code: "UNAUTHENTICATED" }, { status: 401, headers });
    const result = await createAdminSupabase().rpc("revoke_web_session", { p_user_id: actor.id, p_session_id: actor.sessionId });
    if (!result.error) return new Response(null, { status: 204, headers });
  } catch {}
  return Response.json({ code: "AUTH_UNAVAILABLE" }, { status: 503, headers });
}
