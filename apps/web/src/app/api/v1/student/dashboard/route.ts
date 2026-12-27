import { studentDashboardSchema } from "@edupulse/validation";
import { apiResponseHeaders } from "@/lib/api/cors";
import { resolveBearerActor } from "@/lib/auth/bearer";
import { createAdminSupabase } from "@/lib/supabase/server";

export function OPTIONS(request: Request) {
  const headers = apiResponseHeaders(request);
  if (!headers) return new Response(null, { status: 403 });
  headers.set("Access-Control-Allow-Methods", "GET");
  headers.set("Access-Control-Allow-Headers", "Authorization");
  return new Response(null, { status: 204, headers });
}

export async function GET(request: Request) {
  const headers = apiResponseHeaders(request);
  if (!headers) return new Response(null, { status: 403 });
  try {
    const actor = await resolveBearerActor(request);
    if (!actor || actor.role !== "student") return Response.json({ code: "UNAUTHENTICATED" }, { status: 401, headers });
    const dashboard = await createAdminSupabase().rpc("web_dashboard", { p_user_id: actor.id, p_session_id: actor.sessionId });
    if (dashboard.error || !dashboard.data) return Response.json({ code: "DASHBOARD_UNAVAILABLE" }, { status: 503, headers });
    const parsed = studentDashboardSchema.safeParse(dashboard.data);
    if (!parsed.success) return Response.json({ code: "DASHBOARD_UNAVAILABLE" }, { status: 503, headers });
    return Response.json(parsed.data, { headers });
  } catch {
    return Response.json({ code: "DASHBOARD_UNAVAILABLE" }, { status: 503, headers });
  }
}
